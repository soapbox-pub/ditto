import process from "node:process";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { build, defineConfig, loadEnv, runnerImport, type Plugin } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

import { DittoConfigSchema } from "./src/lib/schemas";
import staticRoutes from "./static-routes.json";

/**
 * Load and validate the build-time ditto.json configuration file.
 * Returns the parsed config object, or `undefined` if the file doesn't exist.
 * Set the DITTO_CONFIG_FILE env var to override the default path ("./ditto.json").
 *
 * Why DITTO_CONFIG_FILE and not CONFIG_FILE: GitLab Runner sets CONFIG_FILE in
 * its job environment to point at its own TOML config (~/.gitlab-runner/config.toml),
 * so a generic name silently breaks every CI build that runs on a self-hosted runner.
 */
function loadDittoConfig(): object | undefined {
  const configPath = path.resolve(process.env.DITTO_CONFIG_FILE ?? "./ditto.json");

  let raw: string;
  try {
    raw = fs.readFileSync(configPath, "utf-8");
  } catch {
    // File not found — no build-time config
    return undefined;
  }

  const json = JSON.parse(raw);
  const result = DittoConfigSchema.parse(json);
  return result;
}

/**
 * Copy all files from `src` into `dest`, overwriting existing files.
 * Recursively handles subdirectories.
 */
function copyDirSync(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    // A symlink-to-file reports isDirectory() === false, so it would otherwise
    // fall through to copyFileSync — which copies the *target's* contents into
    // dist/ as a real file. One planted link and the build bakes an arbitrary
    // host file into the artifact CI then publishes.
    if (entry.isSymbolicLink()) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Resolve a request path inside `root`, or return `null` if it escapes.
 *
 * Decode *then* normalise, and assert containment afterwards. Doing it the
 * other way round is what made this a traversal: `new URL()` collapses `../`
 * and `%2e%2e` segments, but it does not decode `%2f`, so running
 * `decodeURIComponent` afterwards turned `/..%2fsecret` back into `/../secret`
 * — reconstituting the escape after the only thing that looked like a check.
 */
function resolveWithinDir(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null; // malformed percent-encoding
  }
  if (decoded.includes("\0")) return null;

  const resolved = path.resolve(root, "." + path.posix.normalize(decoded));
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

/**
 * Vite plugin that merges an external public directory on top of the default one.
 * Set the PUBLIC_DIR env var to a directory path. Files in that directory take
 * precedence over files in the built-in `public/` directory.
 *
 * - In build mode, files are copied into the output after the default public dir.
 * - In dev mode, the external directory is served with higher priority.
 */
function mergePublicDir(externalDir: string): Plugin {
  const resolved = path.resolve(externalDir);

  return {
    name: "ditto:merge-public-dir",

    configureServer(server) {
      // Serve files from the external public dir before the default public dir.
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();

        const { pathname } = new URL(req.url, "http://localhost");
        const filePath = resolveWithinDir(resolved, pathname);
        if (!filePath) return next();

        try {
          // lstat, not stat: a symlink planted in the public dir would
          // otherwise be followed straight back out of it at serve time. This
          // middleware runs ahead of Vite's own server.fs deny-list, so
          // nothing downstream would catch it.
          const stat = fs.lstatSync(filePath);
          if (stat.isFile()) {
            // Let Vite's static middleware handle it by pointing to the file.
            res.setHeader("X-Content-Type-Options", "nosniff");
            const stream = fs.createReadStream(filePath);
            stream.pipe(res);
            return;
          }
        } catch {
          // File not found in external dir — fall through to default public dir
        }

        next();
      });
    },

    writeBundle(options) {
      const outDir = options.dir ?? path.resolve("dist");
      copyDirSync(resolved, outDir);
    },
  };
}

const dittoConfig = loadDittoConfig();
const publicDir = process.env.PUBLIC_DIR;
const require = createRequire(import.meta.url);
const pkg = require("./package.json") as { version: string };

/** Short commit SHA — prefer CI env var, fall back to git. */
function getCommitSha(): string {
  if (process.env.CI_COMMIT_SHORT_SHA) return process.env.CI_COMMIT_SHORT_SHA;
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf-8" }).trim();
  } catch {
    return "";
  }
}

/** Git tag for the current commit — prefer CI env var, fall back to git. Empty string if untagged. */
function getCommitTag(): string {
  if (process.env.CI_COMMIT_TAG) return process.env.CI_COMMIT_TAG;
  try {
    return execSync("git describe --exact-match --tags HEAD 2>/dev/null", { encoding: "utf-8" }).trim();
  } catch {
    return "";
  }
}

/**
 * Vite plugin that removes legacy `.woff` fallback sources from @font-face
 * `src` lists in imported CSS (the static @fontsource packages ship each font
 * as `url(x.woff2) format('woff2'), url(x.woff) format('woff')`).
 *
 * Every runtime Ditto supports — modern browsers, iOS WKWebView, Android
 * WebView — supports WOFF2 (universal since ~2016; the app's `esnext` build
 * target excludes anything older), so the `format()` negotiation never selects
 * the WOFF branch. Stripping the reference before Vite's CSS pipeline resolves
 * `url()`s means the ~46 duplicate .woff assets (~1 MB) are never emitted:
 * they'd otherwise be packed verbatim into the APK/IPA (already-compressed
 * font data, so zip can't shrink it) and published to nsite.
 *
 * Variable fonts (@fontsource-variable/*) are woff2-only and unaffected.
 */
function stripWoffFallbacks(): Plugin {
  return {
    name: "ditto:strip-woff-fallbacks",
    enforce: "pre", // run before vite:css resolves url() references
    transform(code, id) {
      if (!id.includes("@fontsource") || !/\.css(\?|$)/.test(id)) return;
      // Remove `, url(<anything>.woff) format('woff')` fallback clauses.
      // Only matches bare .woff (the woff2 clause says format('woff2')).
      const stripped = code.replace(
        /,\s*url\([^)]+\.woff\)\s*format\(['"]woff['"]\)/g,
        "",
      );
      if (stripped === code) return;
      return { code: stripped, map: null };
    },
  };
}

/**
 * GNU LibreJS support. LibreJS blocks every *external* script that doesn't
 * carry a machine-readable free-license declaration — for external scripts it
 * skips the triviality heuristic entirely, so there is no "too small to
 * matter" escape hatch. Firefox types both `<script type="module">` and
 * dynamic `import()` subresources as `script`, so every one of the ~330 chunks
 * is checked individually. A blocked chunk isn't cancelled, it's replaced with
 * a comment, which means the importing module dies on a missing export: one
 * unlabelled chunk breaks the whole app.
 *
 * Two mechanisms, deliberately both:
 *
 *  - The per-chunk `@license` comment is the reliable one, and it survives a
 *    file being copied somewhere else.
 *  - The Web Labels table lets LibreJS accept a chunk from its `onHeadersReceived`
 *    handler without buffering and regex-scanning the response body, which it
 *    otherwise does for all ~12 MB of output.
 *
 * `scripts/check-librejs.mjs` verifies the result against LibreJS's own
 * regexes; run it after touching anything here.
 */
const LIBREJS_MAGNET =
  "magnet:?xt=urn:btih:0b31508aeb0634b347b8270c7bee4d411b5d4109&dn=agpl-3.0.txt";
/** Must match a `canonicalUrl` in LibreJS's license_definitions.json verbatim — http, not https. */
const LIBREJS_LICENSE_URL = "http://www.gnu.org/licenses/agpl-3.0.html";
const LIBREJS_LICENSE_LABEL = "AGPL-3.0-or-later";

/**
 * Corresponding-source URL for this exact build, per AGPL-3.0 section 7.
 * Memoized: it appears once per Web Labels row, and each call would otherwise
 * shell out to git twice (`git describe` throws when HEAD is untagged, which
 * is the common case, so the fallback to `rev-parse` always runs too).
 */
let cachedSourceUrl: string | undefined;
function sourceUrl(): string {
  if (cachedSourceUrl === undefined) {
    const ref = getCommitTag() || getCommitSha() || "main";
    cachedSourceUrl = `https://gitlab.com/soapbox-pub/ditto/-/tree/${ref}`;
  }
  return cachedSourceUrl;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** `.js` files copied verbatim from a public dir, which never pass through the bundler. */
function publicScripts(): string[] {
  const dirs = [path.resolve("public"), ...(publicDir ? [path.resolve(publicDir)] : [])];
  const names = new Set<string>();
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".js")) names.add(entry.name);
    }
  }
  return [...names].sort();
}

/** Public path of the Web Labels page. Referenced by the link in index.html. */
const JSLICENSE_PAGE = "jslicense.html";

/**
 * Render the Web Labels page.
 *
 * `scripts` are paths relative to the site root. The href in the first cell has
 * to resolve to the exact URL of the script request: LibreJS keys the table on
 * the absolute `a.href` and looks each script up by URL. The row selector is
 * `table#jslicense-labels1 > tbody > tr`, so the <tbody> must be explicit.
 */
function renderJsLicensePage(scripts: string[], { dev }: { dev: boolean }): string {
  const rows = scripts.map((name) =>
    [
      "        <tr>",
      `          <td><a href="/${escapeHtml(name)}">${escapeHtml(name)}</a></td>`,
      `          <td><a href="${escapeHtml(LIBREJS_LICENSE_URL)}">${LIBREJS_LICENSE_LABEL}</a></td>`,
      `          <td><a href="${escapeHtml(sourceUrl())}">Ditto source</a></td>`,
      "        </tr>",
    ].join("\n"),
  );

  const scope = dev
    ? `<p><strong>This is a development server.</strong> Vite serves unbundled ES
      modules straight from <code>src/</code> and pre-bundled dependencies from
      <code>node_modules/.vite/deps/</code>. Those are not passed through the
      bundler, carry no <code>@license</code> tags, and are <em>not</em> listed
      below — LibreJS will block them. Only a production build is compliant.
      The table below covers the static scripts served verbatim from
      <code>public/</code>.</p>`
    : `<p>Each file below is a bundled, minified combined work. Alongside Ditto's
      own code it contains dependencies under the Expat (MIT), ISC, Apache-2.0,
      BSD-2-Clause, BSD-3-Clause and MPL-2.0 licenses, all of which are
      GPL-compatible; the combined work is distributed under the AGPL. Their
      individual copyright notices are in the source tree linked above.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>JavaScript License Information — Ditto</title>
  </head>
  <body>
    <h1>JavaScript License Information</h1>
    <p>
      Ditto is free software, licensed under the
      <a href="${escapeHtml(LIBREJS_LICENSE_URL)}">GNU Affero General Public License</a>,
      version 3 or later. The complete corresponding source for this build is at
      <a href="${escapeHtml(sourceUrl())}">${escapeHtml(sourceUrl())}</a>.
    </p>
    ${scope}
    <table id="jslicense-labels1">
      <tbody>
${rows.join("\n")}
      </tbody>
    </table>
  </body>
</html>
`;
}

/**
 * Serve and emit `monero-ts`'s prebuilt web worker **verbatim**.
 *
 * The worker has to be a *classic* worker: emscripten's HTTP glue in
 * `monero.js` reads its collaborators off `this`, which only resolves to
 * `globalThis` in sloppy mode, and a module worker is always strict. See the
 * long note in `src/lib/monero/client.ts`.
 *
 * That rules out every way of letting Vite process the file:
 *
 *  - `new Worker(new URL(...))` makes Vite re-bundle 3.6 MB of someone else's
 *    webpack output, and the format is then governed by `worker.format`.
 *  - `import '...?url'` works in a production build, but in dev it resolves to
 *    `/node_modules/monero-ts/dist/monero.worker.js`, which the dev server
 *    hands to the transform pipeline and returns as ESM. The classic worker
 *    then dies on `Cannot use import statement outside a module`.
 *
 * So the file is served straight from `node_modules` in dev and emitted as a
 * root-level asset in build, byte-for-byte in both. This mirrors what
 * upstream's own Vite sample does by copying it into `public/`, without
 * vendoring 3.6 MB into the repo.
 *
 * Emitting during `generateBundle` (default order) means `librejsLicense()`,
 * which runs `post`, still sees it as a `.js` asset — so it gets the AGPL
 * banner and a Web Labels row like every other script.
 */
const MONERO_WORKER_MODULE = "virtual:monero-worker-url";
const MONERO_WORKER_FILE = "monero.worker.js";
const MONERO_WORKER_SRC = path.resolve("node_modules/monero-ts/dist/monero.worker.js");

function moneroWorker(): Plugin {
  const resolvedId = "\0" + MONERO_WORKER_MODULE;

  /** Cache-bust on dependency version rather than content hash. */
  function publicPath(): string {
    let version = "0";
    try {
      version = (require("monero-ts/package.json") as { version: string }).version;
    } catch {
      // Dependency missing; the import will fail with a clearer error anyway.
    }
    return `/${MONERO_WORKER_FILE}?v=${version}`;
  }

  return {
    name: "ditto:monero-worker",

    resolveId(id) {
      if (id === MONERO_WORKER_MODULE) return resolvedId;
    },

    load(id) {
      if (id === resolvedId) return `export default ${JSON.stringify(publicPath())};`;
    },

    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();
        const { pathname } = new URL(req.url, "http://localhost");
        if (pathname !== `/${MONERO_WORKER_FILE}`) return next();

        res.setHeader("Content-Type", "text/javascript; charset=utf-8");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.end(fs.readFileSync(MONERO_WORKER_SRC));
      });
    },

    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: MONERO_WORKER_FILE,
        source: fs.readFileSync(MONERO_WORKER_SRC),
      });
    },
  };
}

/**
 * Build `src/sw/worker.ts` into a single self-contained `/sw.js`.
 *
 * A second, separate build rather than another input to the app's: the app
 * build splits shared code into chunks, and a worker that `import`s chunks has
 * to be registered with `type: 'module'`, which not every browser that does
 * Web Push supports for service workers. As one IIFE the worker stays a
 * classic script at a fixed, unhashed root path — the path push subscriptions
 * were made against, and the only place a `/`-scoped worker can live.
 *
 * Emitted during `generateBundle` (default order) like `moneroWorker()`, so
 * `librejsLicense()` banners it and lists it in the Web Labels. In dev it is
 * rebuilt on every request, which is cheap and only happens when the browser
 * checks for a worker update.
 */
const SERVICE_WORKER_FILE = "sw.js";
const SERVICE_WORKER_ENTRY = path.resolve(import.meta.dirname, "src/sw/worker.ts");

async function buildServiceWorker(mode: string): Promise<string> {
  const dev = mode === "development";
  const result = await build({
    configFile: false,
    mode,
    logLevel: "warn",
    publicDir: false,
    resolve: {
      alias: [{ find: "@", replacement: path.resolve(import.meta.dirname, "./src") }],
    },
    define: {
      "process.env.NODE_ENV": JSON.stringify(dev ? "development" : "production"),
    },
    build: {
      write: false,
      target: "esnext",
      minify: !dev,
      sourcemap: false,
      emptyOutDir: false,
      copyPublicDir: false,
      reportCompressedSize: false,
      rollupOptions: {
        treeshake: {
          // Nostrify ships no `sideEffects` field, so importing `NSchema` from
          // its root would otherwise keep every module the root re-exports —
          // relay pools, signers, their WebSocket and cipher dependencies.
          // None of them do anything on import.
          moduleSideEffects: (id: string) => !id.includes("/node_modules/@nostrify/nostrify/"),
        },
      },
      lib: {
        entry: SERVICE_WORKER_ENTRY,
        formats: ["iife"],
        name: "dittoServiceWorker",
        fileName: () => SERVICE_WORKER_FILE,
      },
    },
  });

  for (const output of Array.isArray(result) ? result : [result]) {
    if (!("output" in output)) continue;
    const entry = output.output.find((file) => file.type === "chunk" && file.isEntry);
    if (entry?.type === "chunk") return entry.code;
  }
  throw new Error("Service worker build produced no entry chunk");
}

function serviceWorker(): Plugin {
  let mode = "production";

  return {
    name: "ditto:service-worker",

    configResolved(config) {
      mode = config.mode;
    },

    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();
        const { pathname } = new URL(req.url, "http://localhost");
        if (pathname !== `/${SERVICE_WORKER_FILE}`) return next();

        buildServiceWorker(mode).then((code) => {
          res.setHeader("Content-Type", "text/javascript; charset=utf-8");
          res.setHeader("X-Content-Type-Options", "nosniff");
          res.setHeader("Cache-Control", "no-cache");
          res.end(code);
        }, next);
      });
    },

    async generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: SERVICE_WORKER_FILE,
        source: await buildServiceWorker(mode),
      });
    },
  };
}

/**
 * Serve the definition of every Ankh kind that Ditto uses at
 * `/files/<kind>.json`, much as Ankh's relays do. See `src/ankh/kinds/files.ts`.
 */
function ankhKindFiles(): Plugin {
  const load = async () => {
    const { module } = await runnerImport<typeof import("./src/ankh/kinds/files")>(
      path.resolve(import.meta.dirname, "src/ankh/kinds/files.ts"),
    );
    return module.kindFiles();
  };

  return {
    name: "ditto:ankh-kind-files",

    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const { pathname } = new URL(req.url ?? "/", "http://localhost");
        if (!pathname.startsWith("/files/")) return next();

        load().then((files) => {
          const file = files.get(pathname.slice(1));
          if (!file) return next();
          res.setHeader("Content-Type", "application/json");
          res.end(file);
        }, next);
      });
    },

    async generateBundle() {
      for (const [fileName, source] of await load()) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}

/**
 * Build `src/npanel/preview.ts` into `/.well-known/npanel/preview.js`: the
 * script npanel runs to show crawlers Ditto's link previews. One
 * self-contained ES module, since npanel's scripts import nothing. Text it
 * draws, the emoji of avatar shapes and color moments included, is in the
 * fonts installed on the gateway.
 *
 * Emitted during `generateBundle` like `serviceWorker()`, so
 * `librejsLicense()` banners it.
 */
const NPANEL_PREVIEW_FILE = ".well-known/npanel/preview.js";
const NPANEL_PREVIEW_ENTRY = path.resolve(import.meta.dirname, "src/npanel/preview.ts");

async function buildNpanelPreview(mode: string): Promise<string> {
  const result = await build({
    configFile: false,
    mode,
    logLevel: "warn",
    publicDir: false,
    resolve: {
      alias: [{ find: "@", replacement: path.resolve(import.meta.dirname, "./src") }],
      // npanel's sandbox has no DOM, like a worker: a package whose `browser`
      // build reaches for `document` is given its plain one.
      conditions: ["worker", "module", "import", "default"],
    },
    // For the app's name, which previews' titles carry.
    define: {
      "import.meta.env.DITTO_CONFIG": JSON.stringify(JSON.stringify(dittoConfig ?? null)),
    },
    build: {
      write: false,
      target: "es2022",
      // Half the bytes, and half of what QuickJS parses on every preview.
      minify: mode !== "development",
      sourcemap: false,
      emptyOutDir: false,
      copyPublicDir: false,
      reportCompressedSize: false,
      rolldownOptions: {
        // A package is only what's used of it. Barrels like Nostrify's would
        // otherwise run every module they re-export — AES tables, a relay
        // pool — on every preview, for a tenth of a second of nothing.
        treeshake: { moduleSideEffects: (id: string) => !id.includes("/node_modules/") },
        // What's imported later is in the one file too, and runs only then.
        output: { codeSplitting: false },
      },
      lib: {
        entry: NPANEL_PREVIEW_ENTRY,
        formats: ["es"],
        fileName: () => "preview.js",
      },
    },
  });

  for (const output of Array.isArray(result) ? result : [result]) {
    if (!("output" in output)) continue;
    const entry = output.output.find((file) => file.type === "chunk" && file.isEntry);
    if (entry?.type === "chunk") return entry.code;
  }
  throw new Error("npanel preview build produced no entry chunk");
}

function npanelPreview(): Plugin {
  let mode = "production";

  return {
    name: "ditto:npanel-preview",
    apply: "build",

    configResolved(config) {
      mode = config.mode;
    },

    async generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: NPANEL_PREVIEW_FILE,
        source: await buildNpanelPreview(mode),
      });
    },
  };
}

function librejsLicense(): Plugin {
  return {
    name: "ditto:librejs-license",

    // generateBundle is build-only, so without this the page 404s in dev (and
    // the SPA fallback serves index.html for it, which is worse than a 404).
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();
        const { pathname } = new URL(req.url, "http://localhost");
        if (pathname !== `/${JSLICENSE_PAGE}`) return next();

        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.end(renderJsLicensePage(publicScripts(), { dev: true }));
      });
    },

    generateBundle: {
      // Rolldown's minifier runs during the renderChunk stage, so a banner added
      // there gets stripped. generateBundle is after all of it.
      order: "post",
      handler(_options, bundle) {
        const banner =
          `// @license ${LIBREJS_MAGNET} ${LIBREJS_LICENSE_LABEL}\n` +
          `// @source: ${sourceUrl()}\n`;

        const chunks: string[] = [];
        for (const [fileName, output] of Object.entries(bundle)) {
          if (output.type === "chunk") {
            chunks.push(fileName);
            // Nothing but whitespace may follow @license-end, and both tags must
            // start their own line (LibreJS matches /^\s*\/\/\s*@license.../m).
            output.code = `${banner}${output.code}\n// @license-end\n`;
            // The banner pushes the code down two lines; shift the source map
            // to match, or every mapped frame lands two lines off. Rolldown has
            // already emitted the map as its own asset by now, so edit that.
            const map = output.sourcemapFileName ? bundle[output.sourcemapFileName] : undefined;
            if (map?.type === "asset" && typeof map.source === "string") {
              const json = JSON.parse(map.source);
              json.mappings = `;;${json.mappings}`;
              map.source = JSON.stringify(json);
            }
            continue;
          }

          // Emitted `.js` *assets* are scripts too, and LibreJS makes no
          // distinction: `new Worker(new URL('…/monero.worker.js', …))` lands
          // here rather than in `chunks`, so without this branch the Monero
          // wallet's 3.6 MB wasm worker ships unlabelled and LibreJS replaces
          // its body with a comment — the worker then never boots.
          //
          // Like the bundled chunks, these are combined works redistributed
          // under the AGPL; the Web Labels page below spells out the upstream
          // licenses they carry.
          if (!fileName.endsWith(".js")) continue;
          const { source } = output;
          const code = typeof source === "string"
            ? source
            : new TextDecoder().decode(source);
          chunks.push(fileName);
          output.source = `${banner}${code}\n// @license-end\n`;
        }

        // Chunk fileNames are already `assets/…`; public scripts sit at the root.
        this.emitFile({
          type: "asset",
          fileName: JSLICENSE_PAGE,
          source: renderJsLicensePage(
            [...chunks.sort(), ...publicScripts()],
            { dev: false },
          ),
        });
      },
    },
  };
}

/**
 * Per-route copies of index.html carrying that route's Open Graph metadata,
 * so a link to `/settings` unfurls as "Settings – Ditto" with its own card
 * instead of the generic homepage one. This replaces the HTML rewriting
 * ditto-server used to do at request time for the same fixed routes.
 *
 * `/settings` is emitted as `settings.html` and `/settings/profile` as
 * `settings/profile.html`; nsite gateways (and Netlify, Caddy `try_files`,
 * etc.) resolve an extensionless path to its `.html` file. index.html gets the
 * `/` entry, and 404.html — the fallback for every other path, i.e. every
 * NIP-19 link — keeps the template's generic metadata.
 *
 * The images live on Blossom rather than in `public/`, so they cost nothing
 * in the repo or the APK/IPA. Every one is a 1200×630 JPEG, which is what the
 * template's `og:image:*` and `twitter:card` tags already declare. To add or
 * change one, upload it to blossom.ditto.pub and put its URL in
 * static-routes.json.
 *
 * The site origin is read from the template's `og:url`, so it stays in one
 * place.
 */
interface StaticRouteMeta {
  title: string;
  description: string;
  image: string;
}

const STATIC_ROUTES: Record<string, StaticRouteMeta> = staticRoutes;

/** `/settings/profile` → `settings/profile.html`. */
function staticRouteFileName(route: string): string {
  return route === "/" ? "index.html" : `${route.slice(1)}.html`;
}

/**
 * Replace the `content` of a `<meta>` tag the template already has. Throws
 * if it's missing, so a template edit that drops a tag fails the build rather
 * than silently shipping pages without it.
 */
function setMetaContent(html: string, attr: "name" | "property", key: string, value: string): string {
  const pattern = new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`);
  if (!pattern.test(html)) throw new Error(`index.html has no <meta ${attr}="${key}"> to fill in`);
  return html.replace(pattern, (_match, open: string, close: string) => `${open}${escapeHtml(value)}${close}`);
}

function renderStaticRoute(template: string, meta: StaticRouteMeta, url: string): string {
  let html = template.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(meta.title)}</title>`);
  html = setMetaContent(html, "name", "description", meta.description);
  html = setMetaContent(html, "property", "og:title", meta.title);
  html = setMetaContent(html, "property", "og:description", meta.description);
  html = setMetaContent(html, "property", "og:image", meta.image);
  html = setMetaContent(html, "property", "og:url", url);
  html = setMetaContent(html, "name", "twitter:title", meta.title);
  html = setMetaContent(html, "name", "twitter:description", meta.description);
  html = setMetaContent(html, "name", "twitter:image", meta.image);
  return html;
}

function staticRoutePages(): Plugin {
  return {
    name: "ditto:static-route-pages",
    apply: "build",

    generateBundle: {
      // After Vite has injected the script and stylesheet tags into index.html.
      order: "post",
      handler(_options, bundle) {
        const index = bundle["index.html"];
        if (index?.type !== "asset" || typeof index.source !== "string") {
          throw new Error("index.html missing from the bundle");
        }
        const template = index.source;

        const ogUrl = template.match(/<meta property="og:url" content="([^"]*)"/)?.[1];
        if (!ogUrl) throw new Error('index.html has no <meta property="og:url">');
        const origin = new URL(ogUrl).origin;

        this.emitFile({ type: "asset", fileName: "404.html", source: template });

        for (const [route, meta] of Object.entries(STATIC_ROUTES)) {
          const html = renderStaticRoute(template, meta, `${origin}${route}`);
          if (route === "/") {
            index.source = html;
          } else {
            this.emitFile({ type: "asset", fileName: staticRouteFileName(route), source: html });
          }
        }

        const urls = Object.keys(STATIC_ROUTES)
          .map((route) => `  <url><loc>${escapeHtml(`${origin}${route}`)}</loc></url>`)
          .join("\n");
        this.emitFile({
          type: "asset",
          fileName: "sitemap.xml",
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
        });
      },
    },
  };
}

/**
 * `npm run build:profile`: a production build that can be profiled. Two
 * differences, each of which a profile of the normal build is missing:
 *
 *  - function and class names kept through minification, so components, and
 *    every frame of a CPU profile, read as names instead of `Xe`;
 *  - source maps, so a Performance-panel flame graph maps back to `src/`.
 *
 * `VITE_PROFILE_REACT=1` on top swaps in react-dom's profiling build, so every
 * fiber carries its render time and the React DevTools Profiler works against
 * it. Opt-in, because React 19.2's profiling build also logs every component
 * render to the Performance timeline, which inflates the CPU a profile measures.
 *
 * Never a release build — it is larger and a little slower.
 */
const PROFILE_BUILD = process.env.VITE_PROFILE === "1";
const PROFILE_REACT = PROFILE_BUILD && process.env.VITE_PROFILE_REACT === "1";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
  server: {
    host: "::",
    port: 8080,
    allowedHosts: env.ALLOWED_HOSTS === "*" ? true : undefined,
  },
  plugins: [
    react(),
    // `monero-ts` is a CommonJS build of monero-project's wallet2 compiled to
    // WebAssembly, and it reaches for Node builtins the way the upstream C++
    // does: `fs` for the wallet file, `http`/`https` + `stream` for daemon
    // RPC, `path`/`util` throughout. Only these six are needed — the wider
    // default polyfill set (crypto, buffer, process, …) would shadow browser
    // globals the rest of Ditto relies on.
    //
    // Excluded under Vitest. The tests run in Node and several of them read
    // fixtures off disk; shimming `fs` with a browser stub there breaks them
    // with "readFileSync is not a function". Nothing in the test suite
    // exercises monero-ts, so the polyfills are pure downside in that mode.
    ...(mode === "test"
      ? []
      : [nodePolyfills({ include: ["http", "https", "fs", "stream", "util", "path"] })]),
    stripWoffFallbacks(),
    moneroWorker(),
    serviceWorker(),
    npanelPreview(),
    ankhKindFiles(),
    librejsLicense(),
    staticRoutePages(),
    visualizer({
      filename: "dist/bundle.html",
      template: "treemap",
      gzipSize: true,
    }),
    ...(publicDir ? [mergePublicDir(publicDir)] : []),
  ],
  define: {
    'import.meta.env.DITTO_CONFIG': JSON.stringify(JSON.stringify(dittoConfig ?? null)),
    'import.meta.env.VERSION': JSON.stringify(pkg.version),
    'import.meta.env.BUILD_DATE': JSON.stringify(new Date().toISOString()),
    'import.meta.env.COMMIT_SHA': JSON.stringify(getCommitSha()),
    'import.meta.env.COMMIT_TAG': JSON.stringify(getCommitTag()),
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    // Only run Ditto's own tests. Blobbi lives in the published @blobbi-kit/*
    // packages (node_modules), whose internal tests are not part of this run.
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    onConsoleLog(log) {
      return !log.includes("React Router Future Flag Warning");
    },
    env: {
      DEBUG_PRINT_LIMIT: '0', // Suppress DOM output that exceeds AI context windows
    },
    server: {
      deps: {
        // Inline the published @blobbi-kit packages so Vitest transforms them
        // through its pipeline. Without this they resolve as externalized
        // node_modules, and `vi.mock()` calls in tests (e.g. mocking
        // '@nostrify/react') never intercept the imports made inside them.
        inline: [/@blobbi-kit\//],
      },
    },
  },
  build: {
    target: 'esnext',
    // monero-ts ships CommonJS that mixes `require()` with ES syntax; without
    // this its `require("#monero-ts/monero.js")` wasm loader is left untouched
    // and throws at runtime.
    commonjsOptions: { transformMixedEsModules: true },
    sourcemap: PROFILE_BUILD,
    rollupOptions: {
      output: {
        ...(PROFILE_BUILD ? { keepNames: true } : {}),
        manualChunks(id: string) {
          // Consolidate lucide icons into a single chunk instead of 60+ micro-chunks.
          if (id.includes('node_modules/lucide-react')) {
            return 'lucide-icons';
          }
        },
      },
    },
  },
  optimizeDeps: {
    // Vite doesn't look into workers for what to prebundle. It would find out what Ankh's engine needs only once that starts, and reload the
    // page then, in the middle of whatever someone was doing.
    entries: ['index.html', 'src/ankh/engine/*worker.ts'],
    exclude: ['@capacitor/filesystem', '@capacitor/share', '@capacitor/app-launcher'],
  },
  resolve: {
    alias: [
      // @blobbi-kit/core and @blobbi-kit/react resolve through their installed
      // package exports in node_modules (published npm packages), not source aliases.
      { find: "@", replacement: path.resolve(import.meta.dirname, "./src") },
      // react-dom/profiling is react-dom/client plus fiber timings.
      ...(PROFILE_REACT ? [{ find: /^react-dom\/client$/, replacement: "react-dom/profiling" }] : []),
    ],
    // Dedupe the React-context-bearing singletons so a dependency can't pull in a
    // second copy of them (which breaks useContext).
    dedupe: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      '@nostrify/react',
      '@tanstack/react-query',
    ],
  },
};
});