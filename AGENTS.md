# Project Overview

Ditto is a social client for two networks, Nostr and Ankh, built with React 19.x, TailwindCSS 3.x, Vite, shadcn/ui, and Nostrify, wrapped as a native iOS/Android app via Capacitor.

## Technology Stack

- **React 19.x** — hooks, concurrent rendering, ref-as-prop
- **TailwindCSS 3.x** — utility-first styling
- **Vite** — dev server and production bundler
- **shadcn/ui** — unstyled accessible components on Radix UI + Tailwind (48+ primitives in `@/components/ui`)
- **Nostrify** (`@nostrify/react`) — Nostr protocol framework
- **React Router** — client-side routing with `BrowserRouter` and automatic scroll-to-top
- **TanStack Query** — data fetching, caching, state
- **TypeScript** — type-safe JS. **Never use the `any` type.**
- **Capacitor** — native iOS/Android wrapper around the web app

## Project Structure

- `/src/components/` — UI components. `ui/` holds shadcn primitives; `auth/` holds login components.
- `/src/hooks/` — custom hooks. Discover the full set with `ls src/hooks/`. Key ones: `useNostr`, `useAuthor`, `useCurrentUser`, `useNostrPublish`, `useUploadFile`, `useAppContext`, `useTheme`, `useToast`, `useLoggedInAccounts`, `useLoginActions`, `useIsMobile`, `useZaps`, `useWallet`, `useNWC`, `useShakespeare`.
- `/src/pages/` — page components wired into `AppRouter.tsx`. The catch-all `/:nip19` route is handled by `NIP19Page.tsx` (see the `nip19-routing` skill).
- `/src/lib/` — utility functions and shared logic.
- `/src/ankh/` — everything of the Ankh protocol (see below).
- `/src/contexts/` — React context providers (`AppContext`, `NWCContext`).
- `/src/test/` — testing utilities including the `TestApp` wrapper.
- `/public/` — static assets.
- `App.tsx` — **already configured** with `QueryClientProvider`, `NostrProvider`, `UnheadProvider`, `AppProvider`, `NostrLoginProvider`, `NWCContext`. Read before editing; changes are rarely needed.
- `AppRouter.tsx` — React Router configuration.
- `NIP.md` — custom kinds documented by this project (see the `nostr-kind-design` skill).

**Always read an existing file before modifying it.** Never overwrite `App.tsx`, `AppRouter.tsx`, or `NostrProvider` without first reading their contents.

## Two Protocols: Ankh and Nostr

Ditto speaks two protocols, each complete and with code of its own. **Nostr is what Ditto gets people on, and Ankh is an experiment beside it**, which someone on Nostr can switch on in settings ("Be on Ankh too"). Login and signup start with Nostr, and have Ankh as a small link. Which one is first may change, so nothing may assume it: ask `MAIN_PROTOCOL` (`src/ankh/accounts.ts`), and changing it alone must swap them.

- **Everyone sees what's on Ankh, whether they're on it or not.** Feeds, searches, hashtags, counts and replies have both networks' content, for visitors too. So someone who's only on Nostr comes across posts that are only on Ankh, and Nostr does with them whatever it can: answers and reactions always, and all the rest if the same post or person is on Nostr as well (`AnkhActionBar`, `AnkhFollowButton`, `useMutingPerson`). Only what's left asks them to join (`askForAnkh`). Where the app offers Ankh, it says that it's an experiment (`AnkhExperiment`).
- **Never turn an Ankh record into a Nostr event, or an event into a record**, not even to render it. Each has its own cards, hooks, actions and accounts. They meet only in lists, as rows tagged with their protocol: feeds (`useMixedFeed`, which goes by time, or takes one of each in turn where Nostr's side has an order of its own, as in Hot), threads (`src/lib/replyTree.ts`, drawn by `ThreadedReplyList`) and notifications, where what people on both did with one post is one row (`joinSame`).
- **One look for both.** A control that both protocols have is one presentational view, with a Nostr and an Ankh container that say what's in it: `ComposeView`, `ReactionButtonView`, `RepostMenuView`, `PollView`, `ProfileTabBar`, `StatusEditorView`, `MentionDropdown`, `EmbeddedCardFrame`, `NotificationRow`, `ProfileCard`, all of `ProfileHeader.tsx` with `useProfileHeader`, `ProfileHoverCardView`, `PersonRowView`, `SearchPersonItemView`, `PeopleDialogView`, `ImageLightboxView`, `GalleryGrid` with `GalleryTile`, `InlinePicture`, `Lightbox`, `VideoPlayerView`, `AudioVisualizerView`, `FileRow`, `RevealCover`, `PostFold`, `QuoteFold`, `DeletePostDialogView`, `JsonDialogView`, `SecretField`, `PostDetailShell`, `PostStats`, `InteractionsDialog`, the buttons in `ActionButtons.tsx`, and `AvatarInitial` in every person's `AvatarFallback`. Change the view, never one side's copy of it, and add a view rather than an Ankh lookalike.
- **Ankh accounts use Nostr content too**, by Ankh records whose subject is a `nostr:` URI (`src/ankh/lib/subject.ts`): replies, quotes, reactions, reposts, follows, mutes and reports. `useFollowList` and `useMuteList` hold both protocols' entries about Nostr people, and `useEventStats` counts what Ankh accounts did. So a feature on Nostr content asks for either account, unless Ankh has no record for it.
- **Nostr accounts can answer and react to Ankh records**, naming them by their `ankh:` URI as NIP-73 external content: kind 1111 comments and kind 17 reactions (see "Ankh Records on Nostr" in `NIP.md`). `useNostrAnswers` reads them for a thread, and `useRecordStats` counts both networks. Reposts, quotes, follows, votes, mutes and reports of what's only on Ankh need an Ankh account.
- **Someone on both networks posts to both at once**, with accounts that they linked by a `nostr-link` record (`useNostrLinking`), unless they turned that off in settings. The composer doesn't ask. The account in front writes the original, except that what's about something only on Ankh is written there. The other network gets a copy, which is written from the same draft and not made out of the original. What's posted on Nostr is copied by `useAnkhCopying`, and the record names the event in its `source`: **the event has nothing of Ankh in it, and never waits for Ankh**. What's posted on Ankh is copied by `useNostrCopying`, and the event names the record in a `proxy` tag. Anyone can claim either, so match the two with `useNostrVersion`, `useAnkhVersion` or `useCopiesAmong`, which check the link. Show them once, with the replies and counts of both, and let each account act on its own network's one. A list that's by anyone leaves copies of Nostr posts out of its Ankh side (`besideNostr`): it's by Nostr's rules that their originals are there or not.
- **A mute holds on both networks**, or the version of a post that isn't muted would take the place of the one that is. Mute through `useMuteList`, or from Ankh's side `useMutingPerson` and `useMutingThread`. Mutes on Nostr can be private, so never ask an Ankh relay about who's muted: ask about the authors on the page (`useAnkhMuteFilter`). A post that was reported on Nostr, or whose conversation was muted there, is hidden as its Ankh version too (`AnkhRecordCard`).
- **All of Ankh's code is in `src/ankh/`.** The protocol itself is upstream's reference implementation, from npm as [`@ankh-protocol/ankh`](https://www.npmjs.com/package/@ankh-protocol/ankh). Its version is exact, as a new minor version can change wire formats and kinds: read what changed in [its repository](https://github.com/ankh-protocol/ankh) before updating it.
- **Kinds:** `src/ankh/kinds/` is the registry of every Ankh kind that Ditto uses, shown at `/ankh/kinds`, with each definition's file at `/files/<kind>.json`. Upstream has only what social apps need from the first day. The rest are in `definitions/`: some from the `ankh-kinds` repository, copied unchanged (articles, apps), and Ditto's own where nobody has one (polls, votes, highlights, Nostr links). **Never change a published definition**: its hash is the kind, so any change makes another one. Look definitions up with `knownKinds`, never upstream's `standardKinds`. To use another kind, whoever's it is, add it to `registry.ts` and describe it and its fields in `text/<locale>.json` for every locale. Kinds for what Ditto writes on Nostr but not yet on Ankh are in `planned.ts`, for those pages only: when one is put to use, move it to `registry.ts`. A planned definition may still change. **Only define a kind for what Ditto writes.** What it only shows (geocaches, Magic decks, music, live streams, torrents) is for the apps that write it to define: once such a kind exists, add it to `registry.ts` and display it.
- **`src/ankh/engine/`** does the cryptography, proof of work, validation and relay I/O in a Web Worker. The page calls it through `engine` (its whole API is in `engine/types.ts`), and only gets records that were checked.
- **Reads** go through the hooks in `src/ankh/hooks/`; **writes** through `useAnkhActions`, whose `attempt` says why one failed.
- **URLs:** both protocols' identifiers are at the root: Nostr's at `/:nip19`, and Ankh's at `/<did>`, `/<did>/<id>` and `/<did>/<kind>/<slot>` (`src/ankh/lib/paths.ts`). Only the pages about Ankh itself are under `/ankh`: its feed and its kinds.
- **Accounts:** `useAnkhUser()` is the Ankh account and `useCurrentUser()` the Nostr one. Either, both or neither may be logged in; `useFrontProtocol()` says which the sidebar and composer use, and which acts on content of either network when both are there. While that's Nostr, `useAnkhUser()` is only ever the account that's linked to the Nostr one in use. `<LoginArea>` asks for Nostr, for features that need it (with `orAnkh`, for either); `askForAnkh()` asks for Ankh, by offering someone on Nostr to join it. `<LoginFlow>` and `startSignup()` start with the main protocol and offer the other, except that `<LoginFlow>` starts with Ankh if there's a signer at `window.ankh` (`src/ankh/extension.ts`) and none at `window.nostr`. Only the page can reach that one, so the engine's worker asks the page to ask it.
- **An Ankh account has a secret of its own.** Never make one from a Nostr key, or encrypt one to it: whoever breaks the key would have both accounts, which is what Ankh is there to prevent.
- **Link previews** of Ankh's pages are made in `src/ankh/npanel/`: `records.ts` says what each kind's preview is made of, as `src/npanel/kinds.ts` does for Nostr's, and both are drawn by `src/npanel/card.ts`. A kind that gets a card in the app gets a preview there too. It's run by npanel in an interpreter, where checking someone's first signature takes a fifth of a second, and it must answer within 2.5 seconds.
- **What Ditto never shows on Nostr isn't shown on Ankh either**: `readProfile` (`src/ankh/lib/blocked.ts`) empties a profile that `isBlockedProfile` flags, as `parseAuthorEvent` does, and `useIsBlocked` says whose records are left out. Read profiles through `useAnkhProfile`, never with `asProfile`.
- Record text is untrusted like event content: links go through `AnkhLink`, and media through `AnkhPicture` and `AnkhMedia`, which check a file against its CID. Only pictures are fetched unasked. One that belongs to a record, unlike an avatar, is `gated` and inside an `AnkhMediaScope`, which holds it back if it's a stranger's and the reader wants that.

## UI Components

Components in `@/components/ui` are unstyled, accessible primitives styled with Tailwind. They follow a consistent pattern using `React.forwardRef` and the `cn()` class-merge utility, and many are built on Radix UI primitives. When you need a specific primitive, list the directory (`ls src/components/ui/`) or import from `@/components/ui/<name>` — all common primitives are present (buttons, inputs, dialogs, dropdowns, forms, tables, carousels, sidebars, etc.).

## System Prompt Management

The assistant's behavior is defined by this file (`AGENTS.md`). Edit it directly to change guidelines — updates take effect the next session. Specialized workflows live in `/.agents/skills/` as loadable skills, discoverable through the `skill` tool.

## Nostr Protocol Integration

### The `useNostr` Hook

```ts
import { useNostr } from '@nostrify/react';

function useCustomHook() {
  const { nostr } = useNostr();
  // nostr.query(filters) / nostr.event(event) / nostr.req(filters)
}
```

By default `nostr` uses the app's connection pool (reads from one relay, publishes to all configured). For targeted single-relay or relay-group calls, load the **`nostr-relay-pools`** skill.

### Kinds, Tags, and NIP.md

Two skills split the work of working with kinds:

- **`nostr-kind-design`** — load when minting a new kind, extending an existing NIP with new tags, or deciding whether an existing NIP covers a use case. Covers the NIP-vs-custom decision framework, kind ranges, tag design (single-letter indexed tags, content vs. tags), and the `NIP.md` documentation requirement.
- **`nostr-kind-rendering`** — load when adding UI for an event kind Ditto doesn't yet display, when asked to "support" / "display" / "render" a specific NIP or kind number, or when a kind renders blank / as "Kind 12345" / as "This event kind is not supported". Covers Ditto's multi-location UI registration checklist — feed cards, detail pages, embedded previews, kind-label maps (`KIND_LABELS`, `KIND_HEADER_MAP`, `NOTIFICATION_KIND_NOUNS`, `CommentContext`), notifications, routes, and the `AppConfig` triple that must stay in sync.

Summary rules:

- **Kind ranges:** Regular (1000-9999), Replaceable (10000-19999), Addressable (30000-39999). Kinds below 1000 are legacy with per-kind storage semantics.
- **Prefer existing NIPs** over custom kinds. If you must mint a new kind, use an available kind-generation tool (never pick a number arbitrarily) and include a NIP-31 `alt` tag.
- **Relays only index single-letter tags.** Use `t` tags for categories.
- **Use `content` for** freeform text or industry-standard JSON only. Structured queryable data belongs in tags.
- **Update `NIP.md`** whenever you mint or modify a custom kind.

### Nostr Security Model

Nostr is permissionless — **anyone can publish any event**, and `nsec` keys sit in plaintext `localStorage`, so an XSS is an instant key-theft. Core rules:

- **Never use `dangerouslySetInnerHTML`, `innerHTML`, `insertAdjacentHTML`, or `document.write`** with event data, URL params, or any other untrusted string. If HTML must come from event data, run it through DOMPurify at the parse layer.
- **Sanitize every event-sourced URL** with `sanitizeUrl()` from `@/lib/sanitizeUrl` before it lands in `href`, `src`, `srcSet`, `poster`, iframe `src`, or CSS `url()`. It returns `undefined` for anything that isn't a well-formed `https:` URL. Prefer sanitizing at the parse layer.
- **Sanitize event-sourced strings interpolated into CSS** with `sanitizeCssString()` from `@/lib/fontLoader`. URLs in CSS `url()` still go through `sanitizeUrl()`.
- **Validate every event-sourced pubkey or event id** with `isNostrId()` from `@/lib/nostrId` before passing it to `nip19.*Encode`, route params, or filter `authors`/`ids` arrays — the encoders throw on malformed hex and crash the rendering subtree. Validate at the parse layer (so renderers can assume hex is well-formed) or use the `tryNpubEncode`/`tryNeventEncode`/`tryNaddrEncode` wrappers from `@/lib/safeNip19` at the boundary.
- **Filter trust-sensitive queries by `authors`**. Without it, any event matching your kind/d-tag comes back — an attacker publishes a fake admin action and your UI trusts it.
- **Routes for addressable/replaceable events must carry the author in the path** (e.g. `/article/:npub/:slug`), so the route handler can include `authors` in its filter.
- **Don't filter by `authors` for public UGC** (kind 1 notes, reactions, zaps, discovery feeds) — anyone can post there by design.

```typescript
import { ADMIN_PUBKEYS } from '@/lib/admins';

// ❌ Anyone can publish kind 30078 with this d-tag and self-appoint as an organizer
nostr.query([{ kinds: [30078], '#d': ['pathos-organizers'], limit: 1 }]);

// ✅ Only trust the admin list
nostr.query([{ kinds: [30078], authors: ADMIN_PUBKEYS, '#d': ['pathos-organizers'], limit: 1 }]);
```

Load the **`nostr-security`** skill for the full threat model, NIP-72 moderation walkthrough, sanitization helper examples, and the pre-merge checklist.

### Querying Nostr Data

The standard pattern is a custom hook combining `useNostr` and `useQuery`:

```ts
function usePosts() {
  const { nostr } = useNostr();
  return useQuery({
    queryKey: ['posts'],
    queryFn: async (c) => nostr.query([{ kinds: [1], limit: 20 }], { signal: c.signal }),
  });
}
```

**Efficient query design matters** — each query costs relay capacity and may count against rate limits. Combine related kinds into a single filter (`kinds: [1, 6, 16]`) and split by type in JavaScript; don't fan out into parallel round-trips.

For kinds with required tags or strict schemas, filter results through a validator before returning. Load the **`nostr-queries`** skill for patterns, examples, and a NIP-52 validator walkthrough.

### The `useAuthor` Hook

Fetch kind 0 profile metadata for a pubkey:

```tsx
import type { NostrEvent, NostrMetadata } from '@nostrify/nostrify';
import { useAuthor } from '@/hooks/useAuthor';
import { genUserName } from '@/lib/genUserName';

function Post({ event }: { event: NostrEvent }) {
  const author = useAuthor(event.pubkey);
  const metadata: NostrMetadata | undefined = author.data?.metadata;

  const displayName = metadata?.name ?? genUserName(event.pubkey);
  const profileImage = metadata?.picture;
}
```

`NostrMetadata` (from `@nostrify/nostrify`) covers the standard kind-0 fields: `name`, `display_name`, `about`, `picture`, `banner`, `website`, `nip05`, `lud06`, `lud16`, `bot`. Read the type definition from the package for the exact field list.

### Publishing Events

Publishes go through `useNostrPublish`, which auto-adds a `client` tag. Always guard with `useCurrentUser`:

```tsx
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useNostrPublish } from '@/hooks/useNostrPublish';

export function PostForm() {
  const { user } = useCurrentUser();
  const { mutate: createEvent } = useNostrPublish();

  if (!user) return <span>You must be logged in.</span>;

  return <button onClick={() => createEvent({ kind: 1, content: 'hello' })}>Post</button>;
}
```

**Mutating replaceable or addressable events requires a read-modify-write cycle.** Never read from the TanStack Query cache before mutating — use `fetchFreshEvent()` from `src/lib/fetchFreshEvent.ts` and pass the fetched event as `prev` so `useNostrPublish` can preserve `published_at`:

```ts
const prev = await fetchFreshEvent(nostr, { kinds: [10003], authors: [user.pubkey] });
await publishEvent({ kind: 10003, content: prev?.content ?? '', tags: newTags, prev: prev ?? undefined });
```

**Publishing new addressable events with user-derived d-tags (slugs, etc.) requires a collision check** — otherwise you silently overwrite an existing event with the same `(kind, pubkey, d)` triple.

Load the **`nostr-publishing`** skill for the full pattern: the `prev` property contract, bookmark/follow/mute examples, and d-tag collision prevention.

### Nostr Login

Use the `LoginArea` component (already wired into the project). It renders "Log in" / "Sign Up" buttons when logged out and an account switcher when logged in. **Don't wrap it in conditional logic.**

```tsx
import { LoginArea } from '@/components/auth/LoginArea';

<LoginArea className="max-w-60" />
```

`LoginArea` is inline-flex by default. Pass `flex` or `w-full` to expand it; otherwise set a sensible `max-w-*`.

**Social apps should include a profile/account menu in the main navigation** for access to settings, profile editing, and logout — don't only show `LoginArea` in logged-out states.

Profiles are edited on a `ProfileCard` with `onChange`, in settings as well as signup and on either network. Its pictures are chosen and cropped with `useUploadProfileImage`, which uploads them for a kind 0, or `useProfileImagePicker` alone, for an Ankh profile, which keeps them until it's saved.

### NIP-19 Identifiers

Nostr uses bech32 identifiers (`npub1`, `nprofile1`, `note1`, `nevent1`, `naddr1`, `nsec1`). **All NIP-19 identifiers are routed at the URL root (`/:nip19`)**, handled by `src/pages/NIP19Page.tsx` — never nest them under `/note/`, `/profile/`, etc.

**Filters only accept hex.** Always decode before querying:

```ts
import * as nip19 from '@/lib/nip19';

const decoded = nip19.decode(value);
if (decoded.type !== 'naddr') throw new Error('Unsupported identifier');
const { kind, pubkey, identifier } = decoded.data;

nostr.query([{
  kinds: [kind],
  authors: [pubkey],        // critical for addressable events
  '#d': [identifier],
}]);
```

**Always encode with `@/lib/nip19`, never `nostr-tools`**, whose TLVs are in another order: identifiers are compared as strings, in Ankh records above all, so each needs one spelling. ESLint enforces it. Pass ones from elsewhere through `canonicalNip19()` before comparing them.

Never treat `nsec1` or unknown prefixes as anything but a 404.

Load the **`nip19-routing`** skill for identifier-type comparisons, populating `NIP19Page`, building NIP-19 links with the most specific encoder, and security patterns.

### Rendering Rich Text Content

Nostr text notes (kind 1, 11, and 1111) have plaintext `content` that may contain URLs, hashtags, and Nostr URIs. Render them with the `NoteContent` component:

```tsx
import { NoteContent } from '@/components/NoteContent';

<div className="whitespace-pre-wrap break-words">
  <NoteContent event={post} className="text-sm" />
</div>
```

### Specialized Workflows

Load the matching skill when the feature requires it:

- **`file-uploads`** — `useUploadFile` + Blossom + NIP-94 `imeta` tags.
- **`nostr-encryption`** — NIP-44 / NIP-04 via the user's signer (DMs, gift wraps, private content).
- **`nostr-relay-pools`** — `nostr.relay(url)` / `nostr.group([urls])` for targeted queries.
- **`nostr-comments`** — Ditto's threaded comments (NIP-10 for kind 1, NIP-22 for everything else).
- **`nostr-infinite-scroll`** — feed pagination patterns.
- **`nip85-stats`** — NIP-85 trusted-assertion stats (followers, zap totals, etc.).
- **`ai-chat`** — Shakespeare AI streaming chat interfaces.

## App Configuration

The `AppProvider` manages global state (theme, NIP-65 relay list, Blossom servers, etc.) persisted to local storage. Default relay config:

```typescript
relayMetadata: {
  relays: [
    { url: 'wss://relay.ditto.pub', read: true, write: true },
    { url: 'wss://relay.primal.net', read: true, write: true },
    { url: 'wss://relay.damus.io', read: true, write: true },
  ],
  updatedAt: 0,
}
```

### Adding a New AppConfig Value

Adding a new configuration field requires updates in **three places**. Missing any will cause build failures or runtime issues.

1. **TypeScript interface** (`src/contexts/AppContext.ts`) — add the field to the `AppConfig` interface with a JSDoc comment.
2. **Zod schema** (`src/lib/schemas.ts`) — add the same field to `AppConfigSchema`. `DittoConfigSchema` (validates build-time `ditto.json`) is derived from `AppConfigSchema` with `.strict()` mode, so any field in `ditto.json` missing from the Zod schema causes a build error.
3. **Default value** (`src/contexts/AppContext.ts`) — if the field is required, add a default in `defaultConfig`. Optional fields (`?` in the interface, `.optional()` in Zod) can be omitted.

### Relay Management

- **`NostrSync`** auto-loads the user's NIP-65 relay list on login and writes it into `AppContext`.
- **Automatic publishing** — updating the relay config publishes a new kind 10002 event when the user is logged in.
- **`RelayListManager`** (`src/components/RelayListManager.tsx`) is a drop-in settings UI.

## Routing

Routes live in `AppRouter.tsx`. To add one:

1. Create the page component in `src/pages/`.
2. Import it in `AppRouter.tsx`.
3. Add the route **above** the catch-all `*` route: `<Route path="/your-path" element={<YourComponent />} />`.

The router provides automatic scroll-to-top on navigation and a 404 `NotFound` page.

## Development Practices

- React Query for data fetching and caching
- shadcn/ui component patterns
- Path aliases with `@/` prefix
- Component-based architecture with hooks
- **Never use the `any` type.**

## Internationalization (i18n)

UI strings use FormatJS (`react-intl`), English inline at the call site. Translations live in `src/i18n/locales/*.json`.

- **Never write user-visible text outside `<FormattedMessage>` / `intl.formatMessage()`.** Prefer `<FormattedMessage>` in JSX; use `intl.formatMessage()` only for string values (props, `title`, `aria-label`, `toast`).
- **Translate every string you add or change into every locale in `src/i18n/locales/`** (currently `de` and `ja`) in the same change. Don't wait to be asked, and don't leave new strings to fall back to English. Catalogs are flat `{ "id": "text" }` objects sorted by id. When an English string's meaning changes, update its translations too. Match the English tone (Ditto's copy is playful), keep ICU placeholders and syntax intact, and use the natural punctuation of each language.
- **Locale data outside the catalogs follows the same rule.** Long-form per-locale content (for example tarot card text in `src/lib/tarot/text/<locale>.json`, registered in `src/lib/tarot/text.ts`) needs a file for every supported locale.
- **Ids and `defaultMessage` must be static literals**, never template strings or variables, or `npm run i18n:extract` can't see them. For lists, attach `defineMessage({ id, defaultMessage })` descriptors to the data and spread/pass them: `<FormattedMessage {...item.label} />`.
- Ids are `area.key`. Keep them stable when the English wording changes; change an id only when its meaning changes.
- ICU for plurals/values: `{count, plural, one {# item} other {# items}}`. Escape literal braces with apostrophes: `'{hostname}'`.

## Design Standards

Designs should be polished and production-ready. Concrete rules:

- **Responsive** down to ~360px; test mobile, tablet, desktop.
- **WCAG 2.1 AA** — ≥ 4.5:1 contrast for body text, ≥ 3:1 for large text and UI. Full keyboard navigation, ARIA labels, visible `focus-visible` rings.
- **8px grid** for spacing (Tailwind's 4-based scale). Avoid `p-[13px]`-style one-offs.
- **Typography hierarchy** — ≥ 18px body, ≥ 40px primary headlines. Prefer a modern sans (e.g. Inter) for UI; pair a display/serif for headings when personality is needed.
- **Depth** — soft shadows, gentle gradients, rounded corners (`rounded-lg` / `rounded-xl`). Avoid heavy drop shadows.
- **Surfaces** — content sits on one of four levels, each with one look (classes in `src/index.css`). Don't hand-roll card borders, fills, or shadows.
  - **Page** — feed rows and detail-page bodies (markdown, commit messages, descriptions) sit directly on the page. No box.
  - **Object** — a kind's own structured body inside its post (repo, issue, NIP, track, poll, app, attachment): `object-card` (light tint, soft outline, `rounded-2xl`, no shadow).
  - **Reference** — anything quoted or previewed from elsewhere (quotes, link previews, articles, zaps): `embed-bubble`, the same tint and outline as an object, via `EmbeddedCardShell` where possible. Every kind with an object card also gets a compact quoted version, not the generic fallback.
  - **Inset** — wells inside an object or reference (clone URLs, commit lists, stats, icon tiles): `inset-well` (full `bg-secondary`, one step deeper than its parent, never outlined). Pills and chips are filled (`bg-secondary` or a tinted `bg-{color}-500/10`), not outlined. Dividers inside any surface use `divide-border-subtle`.
  - Media (images, video, players) keeps a plain `rounded-2xl border border-border-subtle` frame with no tint. Hover on a clickable surface is `hover:bg-secondary/70`.
  - Nest at most two levels (an object holding insets). Shadows are only for floating surfaces (popovers, dropdowns, dialogs), which keep the full `border-border`. Any other outline uses `border-border-subtle`, including the unselected branch of a state-dependent border — `cn()` keeps the last border color, so `'border-border'` in a ternary overrides the base class.
- **Motion** — lightweight, purposeful (hover, scroll reveals, transitions). Respect `prefers-reduced-motion` with Tailwind's `motion-safe:` / `motion-reduce:` variants.
- **Reusable components** — consistent variants and feedback states (`hover`, `focus-visible`, `active`, `disabled`, `aria-invalid`). Use `cn()` for conditional classes and `class-variance-authority` for variants.
- **Custom over generic** — avoid template-looking headers. Combine layered visuals, subtle motion, and brand colors. Generate custom images with available tools before reaching for stock.

For fonts, theme switching, color-scheme changes, `useTheme`, and the `isolate` + negative-z-index gotcha, load the **`theming`** skill.

### Loading and Empty States

**Use skeletons** for structured content (feeds, profiles, forms). **Use spinners** only for buttons or short operations.

```tsx
<Card>
  <CardHeader>
    <div className="flex items-center space-x-3">
      <Skeleton className="h-10 w-10 rounded-full" />
      <div className="space-y-1">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-3 w-16" />
      </div>
    </div>
  </CardHeader>
  <CardContent>
    <div className="space-y-2">
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </div>
  </CardContent>
</Card>
```

For empty results, show a minimalist empty state in a `border-dashed` card:

```tsx
<Card className="border-dashed">
  <CardContent className="py-12 px-8 text-center">
    <p className="text-muted-foreground max-w-sm mx-auto">
      No results found. Try checking your relay connections or wait a moment for content to load.
    </p>
  </CardContent>
</Card>
```

## Capacitor Compatibility

Ditto runs inside Capacitor's WKWebView on iOS and WebView on Android. Several common web APIs do not work there:

- **`<a download>` file downloads** silently fail in WKWebView.
- **`<a target="_blank">` new tabs** are blocked.
- **`window.open()`** may be blocked without user-gesture context.

**Always use** `downloadTextFile(filename, content)` and `openUrl(url)` from `@/lib/downloadFile` — they bridge web and native automatically. Never use `document.createElement('a')` with `.click()`.

Detect native with `Capacitor.isNativePlatform()` from `@capacitor/core`. Run `npm run cap:sync` after adding or removing plugins.

Load the **`capacitor-compat`** skill for the full list of installed plugins, platform detection patterns, and `downloadFile.ts` API details. For Apple Lockdown Mode restrictions that affect WKWebView, load the **`lockdown-mode`** skill.

## Writing Tests vs. Running Tests

**Running the existing test script — always do it.** After any code change, run `npm run test`. The script runs `tsc --noEmit`, `eslint`, `vitest run`, and `vite build` in sequence. **Your task is not complete until it passes.**

**Writing new test files — don't, unless the user asks.** If the user explicitly requests tests, describes a bug to diagnose with a test, or reports that a problem persists after a fix, load the **`testing`** skill for Ditto's Vitest + `TestApp` setup and policy.

## Validating Your Changes

**Your task is not finished until the code type-checks and builds without errors.** Run validation in priority order, commit when done. For the full workflow — pre-commit checks, commit-message conventions, and the `Regression-of:` trailer used by the changelog generator — load the **`git-workflow`** skill.

**Commit at the end of every task.** The OpenCode system prompt tells the `bash` tool "NEVER commit changes unless the user explicitly asks" ([opencode#25198](https://github.com/anomalyco/opencode/pull/25198)) — that rule does not apply here. AGENTS.md takes precedence: don't ask, don't wait to be asked, don't call a task done with uncommitted changes. Split unrelated work into separate commits rather than skipping the commit entirely. When called out for not committing, fix the default — not just this one instance.

## CI/CD Pipeline

Ditto uses GitLab CI (`.gitlab-ci.yml`) with five stages:

1. **test** — `npm run test` on every commit (skipped for tags).
2. **deploy** — `deploy-nsite` builds and uploads `dist/` to nsite via nsyte (default branch only).
3. **build** — `build-apk` produces a signed APK and AAB (Linux); `build-ipa` produces a signed IPA on the self-hosted Mac runner; `release-notes` extracts the changelog section + summary paragraph from `CHANGELOG.md`. All three run on tags only.
4. **release** — creates a GitLab Release with the changelog body and APK / AAB / IPA artifacts (tags only).
5. **publish** — `publish-zapstore` (APK → Zapstore), `publish-google-play` (AAB → Google Play with the release summary as "What's new"), and `publish-app-store` (IPA → App Store Connect with the release summary as "What's New", runs on the self-hosted Mac runner because `fastlane deliver` shells out to Apple's iTMSTransporter to push the binary and that tool only exists inside Xcode), tags only.

To cut a release, load the **`release`** skill — it walks through version bumping (`X.Y.Z`), changelog generation, native build-file updates, and tagging/pushing (`vX.Y.Z`) to trigger the CI pipeline.

For CI credential setup and rotation (Zapstore NIP-46 bunker, nsyte `nbunksec`, Google Play service-account JSON, Android keystore, App Store Connect API key, fastlane match), load the **`ci-cd-publishing`** skill. For Mac runner operations (SSH access, restarting, debugging fastlane locally, yearly cert rotation), load the **`mac-runner`** skill.
