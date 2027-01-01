#!/usr/bin/env node
/**
 * Copies the Ankh protocol's reference implementation into `vendor/ankh`.
 *
 *   npm run ankh:vendor              # the latest commit
 *   npm run ankh:vendor -- <commit>  # or a commit, branch or tag
 *
 * It's fetched from Ankh's public repository, so no checkout of it is needed.
 *
 * Ankh is a draft: kinds and wire formats still change, so the copy is taken
 * whole, never edited, and says which commit it is. Its dependencies come from
 * upstream's package.json, as they differ in major version from Ditto's own;
 * run `npm install` afterwards.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const REPOSITORY = 'https://github.com/ankh-protocol/ankh.git';
const revision = process.argv[2] ?? 'HEAD';

const temporary = mkdtempSync(path.join(tmpdir(), 'ankh-vendor-'));
process.on('exit', () => rmSync(temporary, { recursive: true, force: true }));
const from = path.join(temporary, 'ankh');
const to = path.resolve(import.meta.dirname, '../vendor/ankh');

const git = (...args) => execFileSync('git', ['-C', from, ...args], { encoding: 'utf8' }).trim();
mkdirSync(from);
git('init', '--quiet');
git('fetch', '--quiet', '--depth=1', REPOSITORY, revision);
git('checkout', '--quiet', '--detach', 'FETCH_HEAD');
// For its compiler and the types its sources need.
execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: path.join(from, 'ref'), stdio: 'inherit' });

const upstream = JSON.parse(readFileSync(path.join(from, 'ref/package.json'), 'utf8'));

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
// `described.ts` reads the spec from disk, for upstream's own scripts, and
// `relay-tests` is a tool of upstream's site.
const LEFT_OUT = ['described', 'relay-tests'];
cpSync(path.join(from, 'ref/src'), path.join(to, 'src'), {
  recursive: true,
  filter: (file) => !LEFT_OUT.includes(path.basename(file, '.ts')),
});
// Upstream is checked under stricter options than Ditto's, so its types come
// from declarations made by its own compiler. Bundlers take the sources. Its
// own config has its tests and scripts too, so this one names only the sources.
const config = path.join(temporary, 'tsconfig.json');
writeFileSync(config, JSON.stringify({
  extends: path.join(from, 'ref/tsconfig.json'),
  compilerOptions: {
    noEmit: false, declaration: true, emitDeclarationOnly: true, resolveJsonModule: true,
    typeRoots: [path.join(from, 'ref/node_modules/@types')],
    rootDir: path.join(from, 'ref'), outDir: path.join(to, 'types'),
  },
  include: [path.join(from, 'ref/src')],
}));
execFileSync(path.join(from, 'ref/node_modules/.bin/tsc'), ['-p', config], { stdio: 'inherit' });
for (const name of LEFT_OUT) {
  rmSync(path.join(to, 'types/src', name), { recursive: true, force: true });
  rmSync(path.join(to, 'types/src', name + '.d.ts'), { force: true });
}

cpSync(path.join(from, 'LICENSE'), path.join(to, 'LICENSE'));

writeFileSync(path.join(to, 'package.json'), `${JSON.stringify({
  name: '@ankh/ref',
  version: upstream.version,
  description: upstream.description,
  private: true,
  license: upstream.license,
  type: 'module',
  sideEffects: false,
  exports: {
    './*': { types: './types/src/*.d.ts', default: './src/*.ts' },
  },
  dependencies: upstream.dependencies,
}, null, 2)}\n`);
writeFileSync(path.join(to, 'README.md'), `# Ankh reference implementation

Vendored, unedited, from \`ref/\` of the [Ankh protocol](https://github.com/ankh-protocol/ankh) at commit
\`${git('rev-parse', 'HEAD')}\`.

To update it: \`npm run ankh:vendor && npm install\`.
`);
console.log(`vendor/ankh is now ${git('rev-parse', '--short', 'HEAD')}`);
