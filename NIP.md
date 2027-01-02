# NIP: Custom Event Kinds

## Event Kinds Overview

### Ditto Kinds

| Kind  | Name                 | Description                                           |
|-------|----------------------|-------------------------------------------------------|
| 8333  | Onchain Zap          | Attestation that an on-chain BTC tx paid a target     |
| 15683 | Love List            | The people the user truly loves (one per user)        |
| 18678 | Top 8                | The user's ranked eight favorite people (one per user)|
| 36767 | Theme Definition     | Shareable, named custom UI theme                      |
| 16767 | Active Profile Theme | The user's currently active theme (one per user)      |
| 16769 | Profile Tabs         | The user's custom profile page tabs (one per user)    |
| 37849 | Quiz                 | Shareable quiz with weighted-scoring questions        |
| 7849  | Quiz Result          | A user's computed result for a quiz                   |
| 38192 | PS Memory Card       | One 8 KB block of a PlayStation 1 memory card         |
| 13473 | Posting Streak       | The user's self-reported posting streak (one per user)|
| 10077 | Quick Reactions      | The user's ordered quick-react emojis (one per user)  |

### Community Kinds

These event kinds were created by community contributors and are supported by Ditto. Full specifications are maintained by their respective authors.

| Kind  | Name                   | Description                                                      | Spec                                                                                      |
|-------|------------------------|------------------------------------------------------------------|-------------------------------------------------------------------------------------------|
| 1853  | Ocarina Song           | Short melody for a five-hole ocarina, stored as `note` tags      | [oota](https://oota.app); see [Kind 1853: Ocarina Song](#kind-1853-ocarina-song) below    |
| 2473  | Bird Detection         | Bird-by-ear observation log (species heard in the wild)          | [NIP](https://gitlab.com/alexgleason/birdstar/-/blob/main/NIP.md)                         |
| 12473 | Birdex                 | Author's cumulative life list of confirmed bird species          | [NIP](https://gitlab.com/alexgleason/birdstar/-/blob/main/NIP.md)                         |
| 3367  | Color Moment           | Color palette post expressing a mood                             | [NIP](https://gitlab.com/chad.curtis/espy/-/blob/main/NIP.md)                            |
| 4223  | Weather Reading        | Sensor readings from a weather station                           | [Draft NIP](https://github.com/nostr-protocol/nips/pull/2163)                            |
| 7516  | Found Log              | Log entry recording a user finding a geocache                    | [NIP-GC](https://gitlab.com/chad.curtis/treasures/-/blob/main/NIP-GC.md)                 |
| 8211  | Encrypted Letter       | Encrypted personal letter with visual stationery                 | [NIP](https://gitlab.com/chad.curtis/lief/-/blob/main/NIP.md)                            |
| 1124  | Blobbi Social Interaction | Immutable interaction log for Blobbi social interactions       | See [Blobbi Social Interaction](#kind-1124-blobbi-social-interaction) below                |
| 10133 | Payment Targets        | Donation endpoints (Bitcoin, Lightning, Monero, …) per RFC-8905 | [NIP-A3](https://github.com/ATXMJ/nips/blob/main/A3.md); see [Kind 10133](#kind-10133-payment-targets-nip-a3) below |
| 11125 | Blobbonaut Profile     | Owner profile with achievements, owned Blobbis, and progression  | [NIP-BB](https://github.com/Danidfra/nostr-pet/blob/production/NIP.md)                   |
| 14919 | Blobbi Interaction     | Individual pet interaction (feed, play, clean, etc.)             | [NIP-BB](https://github.com/Danidfra/nostr-pet/blob/production/NIP.md)                   |
| 14920 | Blobbi Breeding        | Breeding event between two adult Blobbis                         | [NIP-BB](https://github.com/Danidfra/nostr-pet/blob/production/NIP.md)                   |
| 14921 | Blobbi Record          | Immutable lifecycle record (birth, evolution, adoption)          | [NIP-BB](https://github.com/Danidfra/nostr-pet/blob/production/NIP.md)                   |
| 16158 | Weather Station        | Weather station metadata (location, sensors, connectivity)       | [Draft NIP](https://github.com/nostr-protocol/nips/pull/2163)                            |
| 31124 | Blobbi Pet State       | Current state of a virtual Blobbi pet (addressable)              | [NIP-BB](https://github.com/Danidfra/nostr-pet/blob/production/NIP.md)                   |
| 33863 | Fundraiser             | Self-authored Bitcoin fundraising campaign                       | See [Kind 33863: Fundraiser](#kind-33863-fundraiser) below                                |
| 37516 | Geocache               | Geocache listing for real-world treasure hunting                 | [NIP-GC](https://gitlab.com/chad.curtis/treasures/-/blob/main/NIP-GC.md)                 |
| 36787 | Music Track            | Addressable event for a music audio file with metadata           | See [Music Tracks & Playlists](#music-tracks--playlists) below                            |
| 34139 | Music Playlist         | Ordered list of music track references (also used for albums)    | See [Music Tracks & Playlists](#music-tracks--playlists) below                            |
| 30621 | Custom Constellation   | User-drawn star figure with Hipparcos-numbered edges             | [NIP](https://gitlab.com/alexgleason/birdstar/-/blob/main/NIP.md)                         |
| 34609 | Magazine               | Parent record grouping issues of a magazine/periodical           | [PressStr NIP](https://pressstr.shakespeare.wtf)                                          |
| 39731 | Magazine Issue         | A single PDF issue of a magazine (kind 34609)                    | [PressStr NIP](https://pressstr.shakespeare.wtf)                                          |
| 33953 | Ebook                  | A standalone ebook distributed as PDF or EPUB                    | [PressStr NIP](https://pressstr.shakespeare.wtf)                                          |

---

## Kind 8333: Onchain Zap

### Summary

Regular event kind that records a **Bitcoin on-chain payment** ("onchain zap") sent in appreciation of a Nostr event or profile. Functions as the on-chain analogue of NIP-57 zap receipts (kind 9735), but without the LNURL round-trip: the event is self-attested by the sender and references a real Bitcoin transaction that clients can verify directly on-chain.

The kind number mirrors the convention of NIP-57: kind **9735** is the Lightning P2P port (per BOLT spec), and kind **8333** is the Bitcoin mainnet P2P port — a natural semantic pairing for Lightning vs. on-chain settlement.

Because every Nostr keypair deterministically maps to a Bitcoin Taproot (P2TR) address (both use 32-byte x-only secp256k1 keys, per BIP-340/BIP-341), an on-chain zap is simply a Bitcoin transaction whose output pays the recipient's derived Taproot address. The kind 8333 event links that transaction to the Nostr event or profile being zapped.

### Event Structure

Single-recipient zap (the common case — tipping a post or profile):

```json
{
  "kind": 8333,
  "pubkey": "<sender-pubkey>",
  "content": "Great post!",
  "tags": [
    ["i", "bitcoin:tx:<txid>"],
    ["p", "<recipient-pubkey>"],
    ["amount", "<sats>"],
    ["e", "<target-event-id>", "<relay-hint>"],
    ["alt", "Onchain zap: 25000 sats"]
  ]
}
```

Multi-recipient zap — one Bitcoin transaction paying multiple recipients in a single batch (e.g. "zap all members of a follow set"):

```json
{
  "kind": 8333,
  "pubkey": "<sender-pubkey>",
  "content": "Great list!",
  "tags": [
    ["i", "bitcoin:tx:<txid>"],
    ["p", "<recipient-1-pubkey>"],
    ["p", "<recipient-2-pubkey>"],
    ["p", "<recipient-3-pubkey>"],
    ["amount", "<total-sats-paid-to-all-recipients>"],
    ["a", "30000:<author>:<d-tag>"],
    ["alt", "Onchain zap: 75000 sats across 3 recipients"]
  ]
}
```

### Content

The `content` field is a human-readable comment from the sender (may be empty). It is NOT a zap request JSON (unlike NIP-57 kind 9735).

### Tags

| Tag      | Required | Description                                                                                  |
|----------|----------|----------------------------------------------------------------------------------------------|
| `i`      | Yes      | NIP-73 external content identifier. MUST be `bitcoin:tx:<txid>` where `<txid>` is a 64-char lowercase hex Bitcoin transaction ID. |
| `p`      | Yes (≥1) | 32-byte hex pubkey of a zap **recipient**. A single event MAY include multiple `p` tags when the transaction has one output per recipient (multi-recipient form). Each `p` tag MUST correspond to at least one tx output paying that recipient's derived Taproot address. |
| `amount` | Yes      | **Total** amount paid in satoshis (decimal integer). This is the sum of outputs in the tx paying the derived Taproot addresses of **all** listed `p` recipients combined — *not* the total tx value. The sender's change output MUST NOT be included. For single-recipient events this is simply the amount paid to that one recipient. |
| `e`      | If zapping an event | 32-byte hex ID of the event being zapped. Include a relay hint as the 3rd element where possible. |
| `a`      | If zapping an addressable event | Addressable event coordinate `<kind>:<pubkey>:<d-tag>`. Used instead of (or alongside) `e` for kinds 30000–39999. |
| `k`      | No       | The stringified `kind` of the target event, mirroring NIP-57.                                |
| `alt`    | Yes      | NIP-31 human-readable fallback.                                                              |

If neither `e` nor `a` is present, the zap targets the recipients' **profiles** (i.e. a tip to the pubkey(s), not to a specific event).

Per-recipient amounts are not encoded in the event. Clients that need them (e.g. attributing a multi-recipient donation to one recipient's profile zap history) recompute them from the on-chain transaction by matching each recipient's derived Taproot address against the tx outputs.

### Publishing Flow

1. Sender builds a Bitcoin transaction paying each recipient's derived Taproot address (`nostrPubkeyToBitcoinAddress(recipientPubkey)`). A single-recipient zap has one recipient output; a multi-recipient batch zap has one output per recipient.
2. Sender broadcasts the transaction to the Bitcoin network and obtains the `txid`.
3. Sender signs and publishes a kind 8333 event referencing that `txid` with the appropriate `e`/`a`/`p` tags. For batch zaps, every recipient gets its own `p` tag in the single event.
4. The event is published **after** broadcast; the txid is already final at that point.

### Client Behavior

**Querying onchain zaps for an event:**

```json
{ "kinds": [8333], "#e": ["<target-event-id>"], "limit": 100 }
```

For addressable events, use `"#a": ["<kind>:<pubkey>:<d-tag>"]` instead. For profile-level zaps, use `"#p": ["<pubkey>"]` — this matches both single-recipient events tagging that user and multi-recipient events where the user is one of several recipients.

**Verification (REQUIRED before trusting amounts):**

Clients MUST verify a kind 8333 event on-chain before counting it toward a zap total or displaying its amount. The `amount` tag is self-reported by the sender and would otherwise be trivially spoofable. To verify:

1. Extract the txid from the `i` tag.
2. Fetch the transaction from a Bitcoin data source (e.g. a mempool.space-compatible Esplora API).
3. For each `p` tag, derive the recipient's expected Taproot address from the pubkey.
4. Sum the values of all outputs in the transaction that pay **any** of the listed recipients' derived addresses. This is the **verified amount**. Change outputs paying back to the **sender's** derived Taproot address MUST NOT be counted toward the verified amount.
5. If the verified amount is 0 (none of the listed recipients received anything on-chain), the event SHOULD be discarded.
6. If the sender's `amount` tag exceeds the verified amount, clients MAY discard the event or MAY display the smaller verified amount (capping). Clients MUST NOT display or count the claimed amount when it exceeds the verified amount.
7. Unconfirmed transactions MAY be displayed as pending; clients MAY require confirmation before counting them toward public totals. Because unconfirmed transactions can be evicted (RBF, double-spend), clients SHOULD either exclude them from aggregate zap totals or clearly label them as pending.

When a client needs to attribute a multi-recipient event to one specific recipient (e.g. rendering a profile zap-history entry), it MAY sum only the tx outputs paying that one recipient's derived Taproot address. Per-recipient amounts are recomputed from the transaction at display time.

**Sender/recipient identity:** Clients SHOULD reject events where the sender's pubkey (`event.pubkey`) appears in **any** `p` tag. Self-zaps are trivial to fabricate (the sender already controls the destination address) and contribute nothing meaningful to zap totals.

Anyone can publish a kind 8333 naming someone else's transaction, so clients MUST NOT credit `event.pubkey` as the sender unless at least one of the transaction's inputs spends from the sender's derived Taproot address. Events that fail this check SHOULD be discarded (Ditto discards them).

**Deduplication:** One transaction is one zap. Clients SHOULD deduplicate events that reference the same `txid` across **all** targets (a sender could otherwise publish many events pointing at one real transaction). Among the events for a `txid` whose author funded the transaction, the earliest (`created_at`, then lowest id) is canonical; events from authors who didn't fund it never displace it.

**Network scope:** This specification applies to Bitcoin **mainnet** only. Testnet, signet, and other networks are out of scope; addresses and txids on those networks MUST NOT be used in kind 8333 events.

### Comparison with NIP-57 (Lightning Zaps)

| Aspect | NIP-57 (kind 9735) | This spec (kind 8333) |
|--------|---------------------|------------------------|
| Settlement | Lightning Network | Bitcoin L1 |
| Invoice / payment | LNURL + BOLT-11 invoice | Raw Bitcoin tx |
| Event issuer | Recipient's LNURL provider | Sender |
| Availability | Requires `lud06`/`lud16` on recipient profile | Always available (every Nostr pubkey has a derived Taproot addr) |
| Verification | Recipient zap-provider pubkey + bolt11 amount | On-chain tx verified against derived recipient address |
| Finality | Instant | Confirms in ~10 min (mempool first) |
| Fees | Sub-satoshi typical | Significant at low amounts |

The two zap kinds are complementary. Clients SHOULD sum verified amounts from both kinds when displaying total zap stats for a post or profile.

---

## Kind 15683: Love List

### Summary

Replaceable event listing the people the user **truly loves** — a tier above an ordinary follow. Structured exactly like a NIP-51 standard people list (`p` tags), with one list per user (latest event wins).

The kind number spells **"1·LOVE"**: on a phone keypad L=5, O=6, V=8, E=3 → `5683`, with a leading `1` to land in the replaceable range (10000–19999) — *One Love*.

### Event Structure

```json
{
  "kind": 15683,
  "pubkey": "<author-pubkey>",
  "content": "",
  "tags": [
    ["p", "<loved-pubkey-1>"],
    ["p", "<loved-pubkey-2>"],
    ["alt", "Love list: the people this user truly loves"]
  ]
}
```

### Tags

| Tag   | Required | Description                                                          |
|-------|----------|----------------------------------------------------------------------|
| `p`   | Yes (≥0) | 32-byte hex pubkey of a loved person. Per NIP-51, new entries are appended to the end so the list stays in chronological order of being added. |
| `alt` | Yes      | NIP-31 human-readable fallback.                                      |

### Content

Empty by convention. Clients MAY use the NIP-51 private-items scheme (NIP-44-encrypted stringified tag array) for loves the user prefers to keep private; Ditto currently publishes public entries only and ignores ciphertext it cannot decrypt.

### Client Behavior

- **Feed priority:** people on the viewer's Love List get a dedicated **Loved** feed tab, placed before the Follows tab. The tab shows posts from loved people only — including people the viewer doesn't follow. Reposts and reactions are excluded: the tab surfaces what loved people post, not what they boost or react to.
- **Updates as content:** a kind 15683 event itself renders in feeds as a "love letter" card listing the loved people (avatar + name per `p` tag).
- **Mutations** MUST follow read-modify-write: fetch the freshest kind 15683 for the author, rebuild the `p` tags, preserve unknown tags and `content`, and republish.
- Clients SHOULD hide kind 15683 events with zero `p` tags (an emptied list has nothing to display).

---

## Kind 18678: Top 8

### Summary

Replaceable event listing the author's **eight favorite people, in rank order** — a revival of the MySpace "Top 8". Structured like a NIP-51 standard people list (`p` tags), with one list per user (latest event wins).

Unlike a Love List or a follow list, **order is the whole point**: the first `p` tag is the author's number one, the second is number two, and so on. Rearranging a Top 8 is a meaningful social act, and clients surface the update in feeds so it can be noticed.

The kind number keypad-spells **"1·TOP8"**: T=8, O=6, P=7 → `867`, followed by the literal `8` → `8678`, with a leading `1` to land in the replaceable range (10000–19999).

### Event Structure

```json
{
  "kind": 18678,
  "pubkey": "<author-pubkey>",
  "content": "",
  "tags": [
    ["p", "<number-one-pubkey>"],
    ["p", "<number-two-pubkey>"],
    ["p", "<number-three-pubkey>"],
    ["alt", "Top 8: this user's eight favorite people, in order"]
  ]
}
```

### Tags

| Tag   | Required | Description                                                          |
|-------|----------|----------------------------------------------------------------------|
| `p`   | Yes (0–8) | 32-byte hex pubkey of a person in the Top 8. **Tag order is rank order** — the first `p` tag is rank 1. Duplicates are ignored (first occurrence wins). |
| `alt` | Yes      | NIP-31 human-readable fallback.                                      |

### Content

Empty by convention. Clients MAY use the NIP-51 private-items scheme (NIP-44-encrypted stringified tag array); Ditto publishes public entries only and ignores ciphertext it cannot decrypt.

### Client Behavior

- **Cap at eight.** Clients MUST NOT publish more than eight `p` tags, and SHOULD ignore `p` tags past the eighth when reading (a malicious or buggy publisher could include hundreds).
- **Order is rank.** Clients MUST preserve `p` tag order on read and on write. Reordering is a first-class operation, not a side effect of add/remove.
- **Updates as content:** a kind 18678 event itself renders in feeds as a card showing the ranked eight, so followers see when someone shuffles their Top 8.
- **Mutations** MUST follow read-modify-write: fetch the freshest kind 18678 for the author, rebuild the `p` tags, preserve unknown tags and `content`, and republish.
- Clients SHOULD hide kind 18678 events with zero `p` tags (an emptied list has nothing to display).

---

## Kind 10077: Quick Reactions

### Summary

Replaceable event listing the reactions the user wants a client to offer first (e.g. the row that opens from a react button), **in the user's order**. Structured like a NIP-51 standard list, with one list per user (latest event wins). Each entry is a value a client can publish directly as a NIP-25 reaction `content`.

### Event Structure

```json
{
  "kind": 10077,
  "pubkey": "<author-pubkey>",
  "content": "",
  "tags": [
    ["reaction", "🔥"],
    ["reaction", "+"],
    ["reaction", ":soapbox:", "https://example.com/soapbox.png", "30030:<set-author-pubkey>:<d-tag>"],
    ["alt", "Quick reactions: the emoji reactions this user wants offered first"]
  ]
}
```

### Tags

| Tag        | Required | Description |
|------------|----------|-------------|
| `reaction` | Yes (≥0) | `["reaction", <content>, <image-url>?, <emoji-set-address>?]`. `<content>` is a NIP-25 reaction content: an emoji, `+`, `-`, or a NIP-30 `:shortcode:`. A custom `:shortcode:` carries its image URL as the 3rd element (so the reaction can include the matching `emoji` tag) and MAY carry the `30030:<pubkey>:<d>` address of the emoji set it came from as the 4th. **Tag order is display order.** Duplicate contents are ignored (first occurrence wins). |
| `alt`      | Yes      | NIP-31 human-readable fallback. |

### Content

Empty by convention.

### Client Behavior

- **Order is display order.** Clients MUST preserve `reaction` tag order on read and write. Clients that show fewer reactions than the list holds SHOULD take them from the front.
- **Sanitize image URLs.** Clients MUST only render `https:` image URLs and SHOULD drop the URL (keeping the shortcode) otherwise.
- **Mutations** MUST follow read-modify-write: fetch the freshest kind 10077 for the author, rebuild the `reaction` tags, preserve unknown tags and `content`, and republish. Entries the client can't currently show (e.g. custom emojis while the user hides them) SHOULD be kept rather than dropped.
- **Ditto migration:** earlier Ditto builds kept pinned quick reactions in the user's encrypted app settings. Until a kind 10077 exists, Ditto reads that copy, and publishes kind 10077 on the first edit.

---

## Kind 13473: Posting Streak

### Summary

Replaceable event recording the author's current **posting streak**: an unbroken run of creative activity with no gap longer than 36 hours. One per user (latest event wins).

Streaks are **self-reported and trust-based**. There is no server computing them: the author's client maintains the event from the author's own events, and other clients display it as-is. A forged streak only changes how the forger's own profile looks.

The kind number keypad-spells **"1·FIRE"**: F=3, I=4, R=7, E=3 → `3473`, with a leading `1` to land in the replaceable range (10000–19999).

### Event Structure

```json
{
  "kind": 13473,
  "pubkey": "<author-pubkey>",
  "content": "",
  "tags": [
    ["start", "1758844800"],
    ["end", "1759000000"],
    ["alt", "Posting streak"]
  ]
}
```

### Tags

| Tag     | Required | Description                                                              |
|---------|----------|--------------------------------------------------------------------------|
| `start` | Yes      | Unix timestamp (seconds) of the first creative event in the streak.      |
| `end`   | Yes      | Unix timestamp (seconds) of the latest creative event in the streak.     |
| `alt`   | Yes      | NIP-31 human-readable fallback.                                          |

### Reading

With `W = 129600` (36 hours):

- The streak is **live** while `now - end <= W`. Once that window passes, the streak is broken and clients MUST display nothing (or zero), even though the event still exists.
- **Days** = `max(1, ceil((end - start) / 86400))` for a live streak.
- It **expires at** `end + W`.
- Clients SHOULD reject events where `start` or `end` isn't a non-negative integer, `start > end`, or `end` is more than a few minutes in the future.

The rules are timezone-independent, so every client computes the same value from the same event.

### Qualifying Events

Only **creative** events extend a streak: notes and comments (1, 1111), photos and videos (20, 21, 22, 34236), voice messages (1222, 1244), articles (30023), polls (1068), highlights (9802), music and podcasts (36787, 34139, 30054), webxdc apps (1063), themes (36767), calendar events (31922, 31923), listings (30402), fundraisers (33863), color moments (3367), geocaches (37516), quizzes (37849), badge definitions (30009), git repositories, patches and issues (30617, 1617, 1621), and custom NIPs (30817).

Reactions, reposts, zaps, follows, lists, profile and relay metadata, votes, RSVPs, reports, and deletions do not count.

### Maintaining the Streak

For each new qualifying event at time `t`, the author's client updates `(start, end)`:

- No streak yet: `start = end = t`.
- `t <= end`: no change (streaks never move backwards).
- `t - end > W`: the streak broke; `start = end = t`.
- Otherwise: `end = t`.

Deleting events never shortens a streak.

Because users post from multiple clients, most of which don't know about this kind, the author's client SHOULD **repair** the streak from the author's own events: fold in qualifying events newer than `end`, and walk backward from `start` while earlier qualifying events chain within `W`. Before recording a break, a client SHOULD check the author's relays for qualifying events since `end`.

When two versions disagree (multiple devices), merge them: if the later-starting streak begins within `W` of the other's `end`, join them into `(min start, max end)`; otherwise keep the later one. Clients SHOULD batch updates (Ditto waits about a minute after the last qualifying event) rather than publishing after every post.

---

## Kind 10133: Payment Targets (NIP-A3)

**Author:** ATXMJ
**Spec:** https://github.com/ATXMJ/nips/blob/main/A3.md

### Summary

Replaceable event (one per user) that declares a user's donation endpoints — "payment targets" — as `(type, authority)` pairs in `payto` tags, following the [RFC-8905 `payto:` URI scheme](https://www.rfc-editor.org/rfc/rfc8905.html). In Ditto's UI this is surfaced as the **"Accept Donations"** section of the Edit Profile screen; the term *payment targets* is used only in code.

### Event Structure

```json
{
  "kind": 10133,
  "pubkey": "<user-pubkey>",
  "content": "",
  "tags": [
    ["payto", "bitcoin", "bc1qxq66e0t8d7ugdecwnmv58e90tpry23nc84pg9k"],
    ["payto", "lightning", "user@walletofsatoshi.com"],
    ["payto", "monero", "4..."],
    ["alt", "Payment targets"]
  ]
}
```

### Tags

| Tag     | Required | Description                                                                                  |
|---------|----------|----------------------------------------------------------------------------------------------|
| `payto` | Yes (≥1) | `["payto", "<type>", "<authority>", …]`. Element 1 is the lowercase payment type, element 2 the address/handle/lightning address. Elements beyond index 2 are reserved per RFC-8905 and ignored. |
| `alt`   | Recommended | NIP-31 human-readable fallback.                                                           |

`type` is case-insensitive and normalized to lowercase. `authority` format is payment-system-specific.

### Ditto Implementation Notes

Ditto restricts the **editable** set to a curated allowlist of recognized types and renders only those it recognizes (forward-compatible: unknown types in a fetched event are ignored, not rendered as garbage):

| Type       | Label      | Kind in Ditto | Clickable URI                         |
|------------|------------|---------------|----------------------------------------|
| `bitcoin`  | Bitcoin    | native        | n/a (uses the built-in send flow)      |
| `lightning`| Lightning  | native        | n/a (uses the built-in zap flow)       |
| `monero`   | Monero     | generic       | `monero:<address>`                     |
| `ethereum` | Ethereum   | generic       | `ethereum:<address>`                   |
| `nano`     | Nano       | generic       | `nano:<address>`                       |
| `cashme`   | Cash App   | generic       | `https://cash.app/$<handle>`           |
| `venmo`    | Venmo      | generic       | `https://venmo.com/u/<handle>`         |
| `revolut`  | Revolut    | generic       | `https://revolut.me/<handle>`          |

Rules Ditto enforces:

- **At most one target per type.** When parsing, the first valid target of each type wins; the editor enforces uniqueness on save.
- **Validation per type** — each authority is validated (bech32(m)/SP checksum for Bitcoin, lightning-address/LNURL shape for Lightning, base58 for Monero, etc.). Invalid entries are dropped on parse and rejected in the editor.
- **Precedence over derived/kind-0 values.** A `bitcoin` payment target overrides the recipient's pubkey-derived Taproot address in the zap flow; a `lightning` payment target takes precedence over the kind-0 `lud16`/`lud06`.
- **Bitcoin target rail.** A `bc1q…`/`bc1p…` Bitcoin target sends on-chain and still publishes a kind 8333 attribution. An `sp1…` (BIP-352 silent payment) Bitcoin target sends on the silent-payment rail and publishes **no** kind 8333 event, preserving unlinkability.
- **Native vs. generic rendering.** Bitcoin and Lightning reuse Ditto's existing purpose-built flows (no extra clickable button). Generic methods render a QR code, a copyable address, and a button that opens the **native URI** (preferred over `payto:` per the user's request) — falling back to the method's web payment page for custodial handles.
- **Zap dialog switcher.** When a recipient has more than one available method, the zap dialog's title becomes a dropdown switcher (Bitcoin icon + down chevron) for choosing between Bitcoin, Lightning, and any declared payment targets.

Ditto does **not** generate or render `payto://` URIs; it prefers each method's native scheme.

---

## Kind 36767: Theme Definition

### Summary

Addressable event kind for publishing shareable custom UI themes. A single user may publish multiple themes, each identified by a unique `d` tag.

A theme consists of colors, optional fonts, and an optional background. Colors are stored in `c` tags, fonts in `f` tags, and background in a `bg` tag.

### Event Structure

```json
{
  "kind": 36767,
  "content": "",
  "tags": [
    ["d", "mk-dark-theme"],
    ["c", "#1a1a2e", "background"],
    ["c", "#e0e0e0", "text"],
    ["c", "#6c3ce0", "primary"],
    ["f", "Inter", "https://example.com/inter.woff2", "body"],
    ["f", "Playfair Display", "https://example.com/playfair.woff2", "title"],
    ["bg", "url https://example.com/bg.jpg", "mode cover", "m image/jpeg", "dim 1920x1080"],
    ["title", "MK Dark Theme"],
    ["alt", "Custom theme: MK Dark Theme"]
  ]
}
```

### Content

The `content` field is unused and MUST be an empty string (`""`).

### Tags

| Tag     | Required | Description                                                                           |
|---------|----------|---------------------------------------------------------------------------------------|
| `d`     | Yes      | Unique identifier (slug) for this theme, e.g. `"mk-dark-theme"`                      |
| `c`     | Yes (×3) | Hex color with marker. See [Color Tags](#color-tags).                                 |
| `f`     | No       | Font declaration. See [Font Tag](#font-tag).                                          |
| `bg`    | No       | Background media. See [Background Tag](#background-tag).                              |
| `title` | Yes      | Human-readable theme name                                                             |
| `alt`   | Yes      | NIP-31 human-readable fallback                                                        |

### Multiple Themes Per User

Since kind 36767 is addressable, a user can publish multiple themes by using different `d` tag values. Publishing a new event with the same `d` tag replaces the previous version (this is how editing works).

---

## Kind 16767: Active Profile Theme

### Summary

Replaceable event that represents the user's currently active profile theme. Only one per user. When other users visit a profile, they query this kind to determine what theme to display.

### Event Structure

```json
{
  "kind": 16767,
  "content": "",
  "tags": [
    ["c", "#1a1a2e", "background"],
    ["c", "#e0e0e0", "text"],
    ["c", "#6c3ce0", "primary"],
    ["f", "Inter", "https://example.com/inter.woff2", "body"],
    ["f", "Playfair Display", "https://example.com/playfair.woff2", "title"],
    ["bg", "url https://example.com/bg.jpg", "mode cover", "m image/jpeg"],
    ["title", "MK Dark Theme"],
    ["alt", "Active profile theme"]
  ]
}
```

### Content

The `content` field is unused and MUST be an empty string (`""`).

### Tags

| Tag     | Required | Description                                                                           |
|---------|----------|---------------------------------------------------------------------------------------|
| `c`     | Yes (×3) | Hex color with marker. See [Color Tags](#color-tags).                                 |
| `f`     | No       | Font declaration. See [Font Tag](#font-tag).                                          |
| `bg`    | No       | Background media. See [Background Tag](#background-tag).                              |
| `title` | No       | Human-readable name for the theme                                                     |
| `description` | No | Description of the theme                                                              |
| `a`     | No       | `36767:<pubkey>:<d>` of the theme definition this theme was adopted from              |
| `p`     | No       | Pubkey of the theme's original creator, when it was adopted from another user         |
| `alt`   | Yes      | NIP-31 human-readable fallback                                                        |

### Attribution

Because other clients look up a user's active theme by `authors: [pubkey]`, adopting someone else's theme copies its tags into a 16767 signed by the adopter. The adopter is wearing the theme, not claiming it:

- When the theme was adopted from another user, include a `p` tag with the creator's pubkey, plus an `a` tag if it came from a kind 36767 definition. Copying another user's 16767 carries its `a`/`p` tags forward, or credits that user if it has none.
- A 16767 whose `a`/`p` creator differs from the event author SHOULD be displayed as "<title> by <creator>", and SHOULD NOT be listed as a new theme in theme galleries.
- Clients drop the attribution once the user edits the theme's colors, fonts, or background.

### Client Behavior

- When visiting a profile, clients query `{ kinds: [16767], authors: [pubkey], limit: 1 }` to get the active theme.
- Clients read the `c` tags to extract colors, `f` tags for fonts, and `bg` tag for the background.
- Setting a new active theme publishes a new kind 16767 event (replacing the old one). Clients SHOULD let users preview themes locally and only publish once one is chosen, and SHOULD NOT republish when the chosen theme matches the current event.
- To remove the active theme, publish a kind 5 deletion event targeting kind 16767.

---

## Shared Tag Definitions

The following tag definitions apply to both kind 36767 and kind 16767.

### Color Tags

Format: `["c", "#rrggbb", "<marker>"]`

| Index | Required | Description                                                                                   |
|-------|----------|-----------------------------------------------------------------------------------------------|
| 0     | Yes      | Tag name: `"c"`                                                                               |
| 1     | Yes      | Lowercase 6-digit hex color code including the `#` sign (e.g. `"#ff0000"`)                    |
| 2     | Yes      | Color role marker: one of `"primary"`, `"text"`, or `"background"`                            |

- All three markers (`"primary"`, `"text"`, `"background"`) MUST be present.
- Only one `c` tag per marker is allowed.

### Font Tag

Format: `["f", "<family>", "<url>", "<role>"]`

| Index | Required | Description                                                                                   |
|-------|----------|-----------------------------------------------------------------------------------------------|
| 0     | Yes      | Tag name: `"f"`                                                                               |
| 1     | Yes      | CSS `font-family` name (e.g. `"Inter"`)                                                       |
| 2     | Yes      | Direct URL to a font file (`.woff2`, `.ttf`, `.otf`)                                          |
| 3     | Yes      | Font role: `"body"` or `"title"`                                                              |

**Roles:**

| Role      | Applies to                                      |
|-----------|--------------------------------------------------|
| `"body"`  | All text globally (body, headings, UI elements)  |
| `"title"` | The user's profile display name                  |

**Rules:**

- The `f` tag is optional on the event.
- At most one `f` tag per role is allowed (i.e. one body font and one title font).
- The `"body"` font tag MUST be ordered before the `"title"` font tag. This ensures backward-compatible clients that only read the first `f` tag will pick up the body font.
- If the URL fails to load, the client SHOULD fall back to a default font gracefully.
- Clients SHOULD NOT register the font under the event's family name, which could replace one of the client's own fonts, and SHOULD keep drawing emoji with the device's emoji font.
- Clients that do not recognize a role SHOULD ignore that `f` tag.
- Legacy events with an `f` tag that has no role marker (only 3 elements) SHOULD be treated as `"body"`.
- Variable font files (covering multiple weights in a single file) are preferred.

### Background Tag

The `bg` tag uses an `imeta`-style variadic format where each entry (after the tag name) is a space-delimited key/value pair.

Format: `["bg", "url <url>", "mode <mode>", "m <mime-type>", ...]`

| Key         | Required | Description                                                                              |
|-------------|----------|------------------------------------------------------------------------------------------|
| `url`       | Yes      | URL to an image or video file                                                            |
| `mode`      | Yes      | Display mode: `"cover"` or `"tile"`                                                      |
| `m`         | Yes      | MIME type (e.g. `"image/jpeg"`, `"image/png"`, `"video/mp4"`)                            |
| `dim`       | No       | Dimensions in pixels: `"<width>x<height>"` (e.g. `"1920x1080"`)                          |
| `blurhash`  | No       | Blurhash placeholder string for progressive loading                                      |
| `surface`   | No       | Opacity of the theme's background color on content panels drawn over the media, from `0` to `1` (e.g. `"0.6"`). When absent, clients use their own default |

- At most one `bg` tag is allowed per event.
- Clients MAY raise a low `surface` value to keep text readable.
- Clients MAY choose not to render video backgrounds for performance or bandwidth reasons.
- Unknown keys SHOULD be ignored for forward compatibility.

---

## Kind 16769: Profile Tabs

### Summary

Replaceable event kind for publishing a user's custom profile page tabs. Exactly one event per user (no `d` tag). Each tab defines a Nostr filter (NIP-01) that clients execute to populate the tab's content.

Visitors who load a profile fetch this event to display the custom tabs alongside the standard Posts / Media / Likes / Wall tabs.

### Event Structure

```json
{
  "kind": 16769,
  "content": "",
  "tags": [
    ["var", "$follows", "p", "a:3:$me:"],
    ["tab", "Bitcoin Posts", "{\"kinds\":[1],\"authors\":[\"$me\"],\"search\":\"bitcoin\"}"],
    ["tab", "Feed", "{\"kinds\":[1,6],\"authors\":[\"$follows\"],\"limit\":40}"],
    ["alt", "Custom profile tabs"]
  ]
}
```

### Content

The `content` field is unused and MUST be an empty string (`""`).

### Tags

| Tag   | Format                                         | Description                                                    |
|-------|------------------------------------------------|----------------------------------------------------------------|
| `tab` | `["tab", "<label>", "<filterJSON>"]`           | One tag per custom tab. Order defines display order.           |
| `var` | `["var", "<$name>", "<tag>", "<pointer>"]`     | Variable definition. See [Variable Tags](#variable-tags).      |
| `alt` | `["alt", "Custom profile tabs"]`               | NIP-31 human-readable fallback. Required.                      |

### Tab Filter JSON

The third element of each `tab` tag is a JSON-encoded **NIP-01 filter object**, optionally extended with the NIP-50 `search` field. Variable placeholders (strings starting with `$`) may appear wherever a string value is expected.

```json
{
  "kinds": [1],
  "authors": ["$me"],
  "search": "bitcoin",
  "limit": 20
}
```

Supported filter fields: `ids`, `authors`, `kinds`, `#<tag>` (e.g. `#t`, `#e`, `#p`), `since`, `until`, `limit`, `search`.

### Variable Tags

Variable tags define named placeholders that are resolved before the filter is executed. Each `var` tag extracts tag values from a referenced Nostr event.

Format: `["var", "$name", "<tag-to-extract>", "<event-pointer>"]`

| Index | Description                                                                                      |
|-------|--------------------------------------------------------------------------------------------------|
| 0     | Tag name: `"var"`                                                                                |
| 1     | Variable name, starting with `$` (e.g. `"$follows"`)                                            |
| 2     | Tag name to extract values from in the referenced event (e.g. `"p"`)                             |
| 3     | Event pointer: `e:<event-id>` for a specific event, or `a:<kind>:<pubkey>:<d-tag>` for an addressable/replaceable event coordinate. Variables like `$me` may appear in the pubkey position. |

Example — extract follow list pubkeys:
```json
["var", "$follows", "p", "a:3:$me:"]
```

This means: fetch the kind 3 event authored by `$me`, extract all `p` tag values, and bind them to `$follows`.

### Reserved Variable: `$me`

The `$me` variable is the only runtime-provided variable. It resolves to the **profile owner's pubkey** (the author of the kind 16769 event). It does not require a `var` tag definition.

### Variable Resolution

When a variable appears in a filter field that expects an array (e.g. `authors`, `ids`, `#p`), the variable is **expanded in-place** (spliced into the array). Literal values may be mixed with variables.

```json
["tab", "Mixed", "{\"authors\":[\"$follows\",\"abc123...\"],\"kinds\":[1]}"]
```

After resolution (assuming `$follows` = `["pk1", "pk2"]`):
```json
{"authors": ["pk1", "pk2", "abc123..."], "kinds": [1]}
```

### Behavior

- To **add or update** tabs: publish a new kind 16769 event with all current `tab` and `var` tags.
- To **clear** all tabs: publish a kind 16769 event with no `tab` tags (only `alt`).
- Clients MUST filter by `authors: [pubkey]` when querying to prevent spoofing.
- `var` tags are shared across all `tab` tags in the same event.

---

## Kind 0 Extension: Avatar Shape

### Summary

An optional `shape` property on kind 0 (profile metadata) that controls how the user's avatar is masked/clipped when displayed. The value is an emoji character whose silhouette is used as a mask over the avatar image. When absent, the avatar renders as the standard circle.

### Metadata Field

The `shape` field is added to the JSON content of a kind 0 event alongside standard fields like `name`, `picture`, etc. Its value is a single emoji character (including multi-codepoint emoji such as flags, ZWJ sequences, and skin-tone variants).

```json
{
  "kind": 0,
  "content": "{\"name\":\"Luna\",\"picture\":\"https://example.com/luna.jpg\",\"shape\":\"🌙\"}"
}
```

### Client Behavior

- When `shape` is absent, clients SHOULD render the avatar as a circle (the current universal default).
- When `shape` is a valid emoji, clients SHOULD use the emoji's silhouette as an alpha mask over the avatar image. The specific rendering technique is platform-dependent (see below).
- When `shape` is set to an unrecognized or invalid value, clients MUST fall back to a circle. This ensures forward compatibility.
- The `shape` field is purely cosmetic and has no protocol-level significance.
- Clients MAY choose not to support this extension, in which case avatars render as circles as usual.

---

## Kind 0 Extension: Picture and Banner `imeta`

### Summary

A kind 0 MAY carry [NIP-92](https://github.com/nostr-protocol/nips/blob/master/92.md) `imeta` tags describing the files named by its `picture` and `banner` fields, exactly as a note describes its attachments. This gives profile images what every other attached image already has: declared `fallback` hosts, a `blurhash` placeholder, `dim`, `alt`, and — with the encryption properties proposed for NIP-94 in [nostr-protocol/nips#2437](https://github.com/nostr-protocol/nips/pull/2437) — an encrypted avatar or banner, whose blob on the media server is ciphertext.

### Event Structure

```json
{
  "kind": 0,
  "content": "{\"name\":\"Luna\",\"picture\":\"https://blossom.example/1f2e…a9.jpg\",\"banner\":\"https://blossom.example/7c3d…04\"}",
  "tags": [
    ["imeta",
      "url https://blossom.example/1f2e…a9.jpg",
      "m image/jpeg",
      "x 1f2e…a9",
      "size 48213",
      "dim 400x400",
      "blurhash LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      "fallback https://mirror.example/1f2e…a9.jpg"
    ],
    ["imeta",
      "url https://blossom.example/7c3d…04",
      "m image/webp",
      "x 7c3d…04",
      "ox 9b81…e2",
      "encryption-algorithm aes-gcm",
      "decryption-key 5f0c…",
      "decryption-nonce 8a21…"
    ]
  ]
}
```

### Tags

- An `imeta` tag describes a profile field only when its `url` equals that field's value exactly. Tags whose `url` matches neither field are ignored.
- Fields are as in NIP-94. When encrypted, `m` is the plaintext type, `x` the ciphertext hash, and `ox` the plaintext hash, which clients SHOULD verify after decrypting.

### Client Behavior

- Clients SHOULD try declared `fallback` URLs when the primary fails to load.
- Clients MUST NOT render an encrypted image's URL directly. They fetch it, decrypt it, and display the plaintext, or show the usual placeholder (initial, gradient) if they can't.
- Since kind 0 is replaceable, clients publishing a new kind 0 SHOULD carry over the `imeta` tags for a `picture` and `banner` that haven't changed, and drop the tags for images no longer in use.
- Clients that don't support this extension see the `picture` and `banner` URLs as usual. An unencrypted image renders normally, and an encrypted one fails to load like any broken image.

---

## Kind 38192: PlayStation Memory Card

### Summary

A PlayStation 1 memory card published to Nostr one block at a time. A physical card is 16 × 8192-byte blocks: block 0 is the header/directory (allocation table), and blocks 1–15 hold saves. Each block is a separate addressable event, so a full card is a set of up to 16 events sharing a common card id. Clients decode each save block's BIOS title and animated 16×16 icon straight from the raw bytes, and can reconstruct a downloadable `.mcd` image from the block set.

### Event Structure

- **Kind:** 38192 (addressable, 30000–39999).
- **`content`:** the block's 8192 bytes encoded as 16384 lowercase hex characters.

```jsonc
{
  "kind": 38192,
  "content": "534301...", // 16384 hex chars = 8192 bytes
  "tags": [
    ["d", "main-1"],            // <card-id>-<block>
    ["m", "main"],              // card id
    ["block", "1"],             // block index 0–15
    ["state", "first"],         // directory allocation state
    ["name", "My Card"],        // optional human card name
    ["filename", "BASLUS-00067..."], // save filename / product code
    ["region", "NTSC-U"],       // optional region string
    ["x", "<sha256-of-bytes>"], // content integrity hash
    ["alt", "PlayStation memory card save block"]
  ]
}
```

### Tags

- **`d`** (required): the address, `"<card-id>-<block>"` (e.g. `main-1`). The trailing `-<digits>` is the block index, so card ids MUST NOT contain spaces or themselves end with `-<number>`.
- **`m`** (required): the card id shared by every block of the same card. Clients group blocks into cards by `(pubkey, m)`.
- **`block`** (required): the block index `0`–`15`. Clients fall back to the numeric suffix of `d` when absent.
- **`state`**: directory allocation state — `header`, `first`, `middle`, `last`, or `free`. `first` starts a save; `middle`/`last` are continuation blocks of a multi-block save.
- **`name`**: optional human-readable card name for the gallery.
- **`filename`**: the save's on-card filename / product code (used for region detection).
- **`region`**: optional region string (`NTSC-U`, `PAL`, `NTSC-J`, …).
- **`title`**: optional fallback title when the BIOS title can't be decoded.
- **`x`**: integrity hash of the content bytes. Re-publishing a block under a new key or address leaves `content` (and thus `x`) unchanged.
- **`alt`** (recommended): NIP-31 human-readable fallback.

Save blocks begin with the ASCII magic `SC`. The BIOS title is Shift-JIS at offset `0x04` (64 bytes); the 16-colour BGR555 palette is at `0x60`; 1–3 4bpp 16×16 icon frames start at `0x80`.

### Client Behavior

- To view one card, filter by `authors: [pubkey]` (and optionally `#m: [cardId]`) and collapse to the newest event per block index using the relay's last-writer-wins rule for addressable events.
- To reconstruct a `.mcd` image, zero-fill any unpublished blocks. Block 0 (header/directory) SHOULD be present or emulators may reject the image.
- Copying/cloning re-publishes existing blocks under the acting user's key at a chosen card id; only the address tags (`d`, `m`, `block`) are rewritten — the `content` and `x` tag are preserved.
- To publish or update a card from a raw 128 KB image, split it into 16 blocks, read each block's allocation `state`, `filename`, and `region` from block 0's directory frames (each 128-byte frame `n` describes block `n`; allocation dword `0x51`/`0x52`/`0x53` = first/middle/last, `0xA0`+ = free), and publish the header plus every non-free block. Re-publishing to an existing card id updates it.

---

## Community NIP Specifications

The following specifications are maintained by their respective authors. Ditto implements these kinds but does not own the specs. See each link for the full event structure, tags, and client behavior.

### Tarot Readings (Kind 2256, NIP-TR)

**Spec:** `nostr:naddr1qvzqqqrcvypzppscgyy746fhmrt0nq955z6xmf80pkvrat0yq0hpknqtd00z8z68qqfhgctjda6z6cmpwfjz6un9v9jxjmn8wvxwl7dc`

A tarot reading is a regular kind 2256 event. The drawn cards are ordered `c` tags — `["c", "<card-identifier>", "<orientation>"]` — where the identifier is the card's traditional English name kebab-cased (`the-fool`, `two-of-cups`) and the orientation is `reversed` or omitted for upright. The n-th `c` tag is the n-th card drawn; position is positional, carried by order rather than labels. The spread is named by a single `s` tag (Ditto draws `past-present-future`), the cadence by `t` tags (`daily`/`weekly`), and `alt` gives a NIP-31 fallback. The spec allows optional prose in `content` and an `imeta` image, but the draw is fully reconstructable from the tags alone — Nostr is the database, no other storage exists.

Ditto publishes readings with empty `content` (the cards and their meanings render from the tags) and shows them as face-up card art in draw order (feed, detail, and compact quote embeds). The logged-in user's current sealed reading is restored across devices by querying `kinds: [2256]`, `authors: [<user>]`, `#t: [<daily|weekly>]` with a `since` of 24 hours (daily) or 7 days (weekly).

### Color Moments (Kind 3367)

**Author:** Chad Curtis
**Spec:** https://gitlab.com/chad.curtis/espy/-/blob/main/NIP.md
**App:** https://espy.you

Color palette posts capturing 3-6 colors from a beautiful moment, optionally accompanied by an emoji and layout preference. Supports horizontal, vertical, grid, star, checkerboard, and diagonal stripe layouts. A form of pre-verbal visual communication through color and emotion.

### Birdstar (Kinds 2473, 12473, 30621)

**Author:** Alex Gleason
**Spec:** https://gitlab.com/alexgleason/birdstar/-/blob/main/NIP.md
**App:** https://birdstar.app

Birdstar merges Birdsong Spotter (a bird-by-ear checklist) and Starpoint (an interactive sky map with community constellations) into a single client.

- **Kind 2473 — Bird Detection.** A regular event representing a single identified bird observation. The species is identified by a NIP-73 `i`/`k` pair pointing at the species' Wikidata entity URI (e.g. `https://www.wikidata.org/entity/Q26825` for the American Robin). The `content` field holds an optional freeform human note about the detection. Required tags: NIP-31 `alt`, NIP-73 `i` (Wikidata URL) + `k` (`web`). Ditto renders detections as a species card with the Wikipedia thumbnail, common/scientific name, and article summary.
- **Kind 12473 — Birdex.** A replaceable event (one per author) indexing every distinct species the author has ever confirmed via kind 2473. Each species is a positional `i`/`n` pair — the Wikidata entity URI followed immediately by the scientific binomial name — emitted in chronological order of first detection. Ditto renders a Birdex as a tiled grid of species, each tile showing the Wikipedia thumbnail with the common name overlaid. In feeds, only the most recent few tiles are shown with a "+N" capstone mirroring how kind 3 follow lists preview members; the post-detail page shows every species.
- **Kind 30621 — Custom Constellation.** An addressable event (`d` tag) representing a single user-drawn star figure. Each `edge` tag (`["edge", from, to]`) references two Hipparcos catalog numbers as decimal strings — e.g. `["edge", "32349", "37279"]` for Sirius → Procyon. Required tags: `d`, `title`, `alt`, and at least one valid `edge`. The `content` field is a freeform description. Ditto renders constellations as a stylized SVG star-map (gnomonically projected onto a tangent plane at the figure's centroid, with stars sized by magnitude) using a bundled Hipparcos catalog that is code-split so the data only loads when a constellation is actually viewed.

### Geocaching (Kinds 37516, 7516)

**Author:** Chad Curtis
**Spec:** https://gitlab.com/chad.curtis/treasures/-/blob/main/NIP-GC.md
**App:** https://treasures.to

NIP-GC defines geocaching on Nostr. Kind 37516 (addressable) is a geocache listing with location (geohash), difficulty/terrain scores, size, and type. Kind 7516 is a found log recording a successful visit. The spec also covers comment logs (kind 1111 via NIP-22), verified finds with cryptographic proof (kind 7517), and cache retirement.

### Personal Letters (Kind 8211)

**Author:** Chad Curtis
**Spec:** https://gitlab.com/chad.curtis/lief/-/blob/main/NIP.md
**App:** https://lief.to

NIP-44 encrypted personal letters with visual stationery, hand-drawn stickers, decorative frames, and custom fonts. Letters render as 5:4 landscape postcards. The privacy model is intentionally postcard-like: sender/recipient metadata is visible, content is encrypted.

### Weather Station (Kinds 4223, 16158)

**Author:** Sam Thomson
**Spec:** https://github.com/nostr-protocol/nips/pull/2163
**App:** https://weather.shakespeare.wtf
**Firmware:** https://github.com/samthomson/weather-station

Kind 16158 (replaceable) describes a weather station's configuration: name, geohash location, elevation, power source, connectivity, and sensor inventory. Kind 4223 (regular) carries individual sensor readings as 3-parameter tags `[sensor_type, value, model]`, enabling historical queries and cross-station comparison. Each station has its own keypair.

### Blobbi Virtual Pet (Kinds 31124, 14919, 14920, 14921, 11125)

**Author:** Danifra
**Spec:** https://github.com/Danidfra/nostr-pet/blob/production/NIP.md
**App:** https://nostr-pet.vercel.app
**See also:** [Blobbi tag schema](docs/blobbi/blobbi-tag-schema.md) (Ditto-specific integration details)

NIP-BB defines a virtual pet lifecycle on Nostr. Kind 31124 (addressable) holds the current pet state across three stages (egg, baby, adult) with stats, appearance, and personality traits. Kind 14919 logs individual interactions, kind 14920 records breeding events, kind 14921 stores immutable lifecycle records, and kind 11125 (replaceable) holds the owner's profile with achievements, owned Blobbis, and progression. Ditto neither grants, spends, nor reads Blobbi Coins on this event — the active Coin balance lives in Blobbi Island's economy, outside Ditto.

#### Consumable inventory and Blobbi Coins are not part of Ditto's kind 11125 model

Kind 11125 stores Blobbi owner profile data such as achievements, XP, level, owned Blobbis, and room selection. **Ditto does not read or write consumable inventory or Blobbi Coins on this event.** Care items are free and infinitely available, so there is no quantity, stock, or consumption model: nothing decrements on use and nothing is written on purchase.

Pre-existing `storage` tags (written by earlier Ditto versions) and legacy `coins` tags (from the pre-reset onboarding economy) are **preserved opaquely as unknown extension tags**. They are not in the managed tag set, so profile republishes carry them through tag-for-tag, in order, without parsing, normalizing, or deleting them — and a republish can never create or mutate them. Consumable inventory and the Coin balance are no longer part of Ditto's active kind 11125 model.

This is scoped to *consumable* inventory and the Coin balance only. Other item-like concepts are unaffected and live elsewhere: room customization (`room_layouts`, `room_furniture_v2` in `content`, documented below), owned Blobbis (`has` tags), and any host-specific cosmetic or accessory extension tags — such as Blobbi Island's `inv` tag, which Ditto neither writes nor interprets — remain independent of this event's consumable-inventory semantics.

#### Kind 11125 `content` JSON — `missions` field

The `content` of kind 11125 is a JSON object. Ditto extends it with a `missions` field that tracks daily and evolution mission progress:

```jsonc
{
  "missions": {
    "date": "2026-04-16",       // ISO date string for the current daily mission set
    "daily": [ /* Mission[] */ ],
    "evolution": [ /* Mission[] — active hatch/evolve tasks, cleared on stage transition */ ],
    "rerolls": 2                // remaining daily mission rerolls
  }
  // ...other profile fields (achievements, room customization, etc.)
}
```

Each `Mission` is either a **TallyMission** (`{ id, target, count }`) or an **EventMission** (`{ id, target, events: string[] }`) where `events` contains Nostr event IDs that satisfy the mission. Evolution missions are populated when incubation or evolution begins and cleared when the stage transition completes or is cancelled.

#### Kind 11125 `content` JSON — `room_layouts` field

The `content` of kind 11125 MAY include a `room_layouts` field for per-room visual customization:

```json
{
  "room_layouts": {
    "v": 1,
    "by_room": {
      "home": {
        "wall": {
          "style": "stripes",
          "palette": ["#2a1f4e", "#3d2d6b"],
          "variant": "narrow",
          "angle": 45
        },
        "floor": {
          "style": "wood",
          "palette": ["#8b5e3c", "#6b4226"],
          "variant": "medium"
        }
      }
    }
  }
}
```

**Top-level shape:**

| Field     | Type | Description |
|-----------|------|-------------|
| `v`       | `1`  | Schema version. MUST be `1`. |
| `by_room` | `Partial<Record<BlobbiRoomId, RoomLayout>>` | Per-room layouts keyed by room ID. |

**`RoomLayout` shape:** `{ wall: RoomSurfaceLayout, floor: RoomSurfaceLayout }`

**`RoomSurfaceLayout` fields:**

| Field     | Required | Description |
|-----------|----------|-------------|
| `style`   | Yes      | Surface style. Walls: `solid`, `stripes`, `dots`, `gradient`. Floors: `solid`, `wood`, `tile`, `carpet`. |
| `palette` | Yes      | Array of 1–4 hex colors. |
| `variant` | No       | One of: `soft`, `medium`, `bold`, `wide`, `narrow`. |
| `angle`   | No       | Pattern rotation in degrees, normalized to 0–359. |

**Hex color validation:** Colors MUST match `/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/` (3, 6, or 8 hex digits with a leading `#`).

**Angle validation:** Angles MUST be finite numbers. Clients normalize by rounding and wrapping into 0–359: `((Math.round(angle) % 360) + 360) % 360`.

**Parser behavior:** Unrecognized room IDs are skipped. Surfaces with an invalid `style` or `palette` cause the entire room entry to be discarded. Invalid `variant` or `angle` values are ignored (treated as absent). The parser never throws — malformed data falls back to defaults. If `v` is not `1`, the entire `room_layouts` object is ignored.

Clients MUST fall back to built-in defaults for any room without a valid layout entry.

#### Kind 11125 `content` JSON — `room_furniture_v2` field

The `content` of kind 11125 MAY include a `room_furniture_v2` field for per-room decorative furniture placements.

It has its own key, separate from version 1's `room_furniture`, because clients that only understand version 1 rewrite `room_furniture` whole when they save a room; under a shared key they would wipe every other room. Writers MUST write `room_furniture_v2` and MUST NOT modify `room_furniture`. When saving a room, writers SHOULD replace only that room's array and keep every other room, field and placement in `room_furniture_v2` as stored, including any they don't understand. Writers MUST NOT save when `room_furniture_v2.v` is a number greater than the version they write. The first write converts every version 1 room (see below).

A room is a square floor of 8×8 tiles with two back walls meeting in a corner. Tile coordinates: the floor spans `x` and `z` from 0 to 8; the **left** wall stands at `x = 0` (running along `z`), the **right** wall at `z = 0` (running along `x`); walls are 5 tiles high.

```json
{
  "room_furniture_v2": {
    "v": 2,
    "by_room": {
      "home": [
        { "id": "official:bed-single", "at": "floor", "x": 1.5, "y": 3, "rot": 1 },
        { "id": "official:clock-wall", "at": "right", "x": 3, "y": 3.5 },
        { "id": "official:picture-frame", "at": "left", "x": 4.5, "y": 3, "content": { "imageUrl": "https://cdn.example.com/photo.jpg" } }
      ]
    }
  }
}
```

**Top-level shape:**

| Field     | Type | Description |
|-----------|------|-------------|
| `v`       | `2`  | Schema version. Writers MUST write `2`. |
| `by_room` | `Partial<Record<BlobbiRoomId, FurniturePlacement[]>>` | Per-room placement arrays keyed by room ID. |

**`FurniturePlacement` fields:**

| Field     | Required | Description |
|-----------|----------|-------------|
| `id`      | Yes      | Namespaced furniture ID. MUST match `/^[a-z][a-z0-9]*:[a-z][a-z0-9-]*$/` (e.g. `official:plant-small`) and be at most 256 characters. |
| `at`      | Yes      | `floor`, `left` (wall), or `right` (wall). |
| `x`       | Yes      | Center of the item, in tiles. Floor: world `x`. Wall: distance along the wall from the corner. Clamped to [0, 8]. |
| `y`       | Yes      | Floor: world `z`, clamped to [0, 8]. Wall: height of the item's center, clamped to [0, 5]. |
| `rot`     | No       | Floor items only: quarter turns clockwise seen from above, `1`–`3`. Default `0`. |
| `scale`   | No       | Size multiplier. Clamped to [0.5, 2.0]. Default `1`. |
| `content` | No       | Dynamic per-instance content. See below. |

Clients snap items to the tile grid when rendering, so stored positions need not be exact. Small items (lamps, plants, table clocks) placed over a table stand on it.

**Version 1 (read-only):** When `room_furniture_v2` is absent or invalid, readers SHOULD fall back to `room_furniture` — except when `room_furniture_v2.v` is a number greater than the version they read, where they SHOULD show defaults instead: stale version 1 rooms would mislead, and saving is refused anyway. Earlier clients wrote it as `"v": 1` with screen-space placements: `x`/`y` normalized 0–1 across a front-facing room, a `layer` of `back` (wall), `floor`, or `front`, and optional `flip`/`variant`. Readers SHOULD convert these: `back` items, and wall pieces on any layer, go on the left or right wall by which half of the screen they were in (or, for items that now stand on the floor, on the floor against that wall); other items go on the floor. Rooms converted from version 1 that lack their room's usable piece (the kitchen's fridge, the care room's bathtub, the bedroom's bed, the home's toy box) get it added in a clear floor spot. Writers MUST NOT write version 1.

**`FurnitureContent` fields:**

| Field      | Required | Description |
|------------|----------|-------------|
| `imageUrl` | No       | Image URL for picture frames. MUST be a valid `https:` URL; non-https URLs are rejected. Clients drawing frames with WebGL can only show images served with CORS headers (Blossom servers send them); others show a blank card. |

**ID namespaces:**

- `official:<slug>` — an item from the client's built-in catalog.
- `sno:<naddr>` — a Simple Nostr Object (kind 33331, Cyberspace DECK-0003) named by a relay-less `naddr` of its address. Clients fetch it with an `authors` filter on the decoded pubkey, render it in 3D, and skip the placement if it can't be fetched, fails SNO validation, is encrypted, or is too big to draw (Ditto's limits: 60,000 vertices and 100,000 faces across the object and everything it places). Clients that don't render 3D objects SHOULD skip these placements.

**Per-room cap:** A maximum of 20 placements per room is enforced. Excess items beyond the cap are dropped (first 20 kept).

**Parser behavior:** Unrecognized room IDs are skipped. Items with an invalid `id`, non-finite `x`/`y`, or unrecognized `at` are silently dropped, as are known items on a surface they don't mount on (a wall piece on the floor, or a floor piece on a wall). Invalid optional fields (`rot`, `scale`, `content`) are ignored (treated as absent). `imageUrl` values that are not valid `https:` URLs are rejected. The parser never throws — malformed data falls back to defaults. If `room_furniture_v2.v` is not `2`, that object is ignored; if `room_furniture.v` is not `1`, so is that one (clients MAY also accept `2` there).

Clients MUST fall back to built-in defaults for any room without a valid furniture entry.

#### Kind 1124: Blobbi Social Interaction

Immutable, regular (non-replaceable) event that logs a single interaction with a Blobbi. These events form an append-only interaction log. They do **not** directly mutate the canonical kind 31124 state — the owner's client consolidates pending interactions into canonical stats via a checkpoint-based system.

**Event structure:**

```json
{
  "kind": 1124,
  "content": "",
  "tags": [
    ["a", "31124:<owner-pubkey>:<blobbi-d-tag>"],
    ["p", "<owner-pubkey>"],
    ["action", "feed"],
    ["source", "blobbi-page"],
    ["blobbi", "<short-id>"],
    ["item", "<item-id>"],
    ["alt", "Blobbi interaction: feed"]
  ]
}
```

**Content:** Empty string (`""`).

**Required tags:**

| Tag      | Description                                                                     |
|----------|---------------------------------------------------------------------------------|
| `a`      | Coordinate of the target Blobbi: `31124:<owner-pubkey>:<blobbi-d-tag>`          |
| `p`      | Owner pubkey of the target Blobbi                                               |
| `action` | Interaction action. Values: `feed`, `play`, `clean`, `medicate`, `boost`        |
| `source` | UI surface that originated the interaction (e.g. `blobbi-page`, `companion`)    |

**Optional tags:**

| Tag      | Description                                                        |
|----------|--------------------------------------------------------------------|
| `blobbi` | Short Blobbi identifier (10-hex petId extracted from canonical d-tag) |
| `item`   | Shop item ID used in the interaction, when applicable              |
| `client` | Client identifier (added automatically by the publishing hook)     |

**Action values:**

| Action     | Description                              |
|------------|------------------------------------------|
| `feed`     | Feeding the Blobbi                       |
| `play`     | Playing with the Blobbi (includes music and singing) |
| `clean`    | Cleaning the Blobbi                      |
| `medicate` | Administering medicine to the Blobbi     |
| `boost`    | Recharging the Blobbi's energy           |

The `pet` action is reserved for a future version.

**Processing model:**

- Events are processed in ascending `created_at` order with event `id` (hex string comparison) as tie-breaker
- Cooldown, dedup, and clamping logic live in the projection layer, not at publish time
- Clients MUST apply a bounded recency window (6 hours) when querying kind 1124 events, regardless of checkpoint state. If a valid checkpoint `processed_until` is more recent than the window floor, clients use the checkpoint as the `since` bound instead. Interactions older than the recency window are considered stale and MUST NOT be projected onto current stats.
- Owner consolidation writes processed stats back to kind 31124 and advances the checkpoint (stored in the event's `content` JSON). This happens automatically when the owner opens the dashboard.
- After consolidation, kind 1124 events remain available as history but MUST NOT be re-applied to canonical stats. The checkpoint's `last_event_id` and `processed_until` fields delineate the boundary.

---

## Kind 1853: Ocarina Song

### Summary

A short melody for a five-hole ocarina, from [oota](https://oota.app). Ditto renders songs in feeds, quotes and search, plays them, and can make one from any post (its words read into one of the shapes the games' songs use, the same way oota reads them) and publish it crediting the post's author.

### Event Structure

Regular event. Content is empty; the song is in the tags.

```json
{
  "kind": 1853,
  "content": "",
  "tags": [
    ["note", "74", "2"],
    ["note", "81", "1"],
    ["note", "86", "3"],
    ["bpm", "100"],
    ["title", "song of lanterns"],
    ["e", "<event-id>", "<relay-url>", "<pubkey>"],
    ["p", "<pubkey>"],
    ["k", "1"],
    ["alt", "Ocarina song \"song of lanterns\": D5 A5 D6"]
  ]
}
```

### Tags

| Tag | Required | Description |
| --- | --- | --- |
| `note` | yes, 3 to 16 | `["note", <midi>, <beats>]` in playing order. `midi` is a whole number from 71 to 89 (B4 to F6); `beats` is one of `0.5`, `1`, `1.5`, `2`, `3`, `4`. Notes follow each other with no rests. |
| `bpm` | no | Whole number, 40 to 220. Default `100` |
| `title` | no | At most 40 characters |
| `e` | no | The event the song was made of, or answers |
| `a` | no | That event's address, when it is addressable |
| `p` | should, with an `e` that names a pubkey | The linked event's author, credited |
| `k` | should, with an `e` | The linked event's kind, as a string |
| `alt` | should | NIP-31 description |

### Client Behavior

- Drop a song unless it has 3 to 16 valid `note` tags. Clamp `bpm` to 40–220; ignore one that isn't a number.
- The five holes are D5 F5 A5 B5 D6 (MIDI 74 77 81 83 86); other notes are those holes bent up to three semitones.
- Sharing a song made from a post also opens a quote of that post with the song embedded (`nostr:nevent…` in the content).

---

## Kind 33863: Fundraiser

**Author:** Agora
**App:** https://agora.spot

### Summary

Addressable event representing a **self-authored fundraising campaign**. A campaign carries marketing-style metadata (title, summary, banner image, markdown story, optional goal, optional deadline, optional country) and one or two Bitcoin wallet endpoints declared in `w` tags. Each wallet endpoint is either a public on-chain bech32(m) address (`bc1q…`, `bc1p…`) or a silent-payment code (`sp1…`, per BIP-352). The mode of each endpoint is inferred from the prefix — the client renders a QR code that combines the present endpoints and adjusts the donation-progress UI accordingly. A campaign MAY declare **at most one** endpoint per mode (at most one on-chain address and at most one silent-payment code).

The author of the event is also the beneficiary. Campaigns are never authored on behalf of someone else; the event creator owns the wallet declared in `w` and receives the donations. To stop accepting donations, the creator publishes a NIP-09 kind 5 deletion request referencing the campaign's `a` coordinate.

The kind is addressable so the creator can edit the story, banner, goal, deadline, and wallet over the life of the campaign without minting new identifiers. The `d` tag is the campaign's slug.

### Event Structure

```json
{
  "kind": 33863,
  "pubkey": "<creator-pubkey>",
  "content": "<markdown story>",
  "tags": [
    ["d", "save-the-last-bookstore"],

    ["title", "Save the Last Bookstore"],
    ["summary", "Help our 40-year-old neighborhood bookstore make rent through winter."],
    ["banner", "https://blossom.example/abc123.jpg"],
    ["imeta",
      "url https://blossom.example/abc123.jpg",
      "m image/jpeg",
      "x abc123def456...",
      "dim 1600x900",
      "blurhash LKO2?U%2Tw=w]~RBVZRi};RPxuwH",
      "alt Storefront of the Last Bookstore at dusk"
    ],
    ["alt", "Fundraising campaign: Save the Last Bookstore"],

    ["w", "bc1p7w2k3xq9...xyz"],
    ["w", "sp1qq...verylongsilentpaymentcode..."],

    ["goal", "25000"],
    ["deadline", "1735689600"],

    ["i", "iso3166:US"],
    ["k", "iso3166"],
    ["t", "legal-defense"],
    ["t", "mutual-aid"]
  ]
}
```

A silent-payment-only campaign omits the `bc1…` `w` tag and carries only the `sp1…`:

```json
["w", "sp1qq...verylongsilentpaymentcode..."]
```

An on-chain-only campaign omits the `sp1…` `w` tag and carries only the `bc1…`:

```json
["w", "bc1p7w2k3xq9...xyz"]
```

### Content

The `content` field is the **campaign story**, formatted as Markdown. Clients SHOULD render it with the same Markdown renderer they use for NIP-23 long-form content. Empty content is permitted (e.g. for a campaign that lives entirely in its summary).

### Tags

| Tag       | Required | Description                                                                                                                                                                                                                  |
|-----------|----------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `d`       | Yes      | Campaign slug, unique per author. Forms the addressable coordinate `33863:<pubkey>:<d>`.                                                                                                                                     |
| `title`   | Yes      | Display title of the campaign (plain text, max ~200 chars).                                                                                                                                                                  |
| `w`       | Yes      | Bitcoin wallet endpoint. The 2nd element is a single bech32(m) string: a mainnet on-chain address starting with `bc1q` (P2WPKH/P2WSH) or `bc1p` (P2TR), **or** a silent-payment code starting with `sp1` per BIP-352. A campaign MUST carry at least one `w` tag and MAY carry up to two — at most one per mode (on-chain and silent payment). |
| `summary` | Recommended | Short one-paragraph tagline shown in feed cards and previews.                                                                                                                                                              |
| `banner`  | Recommended | HTTPS URL of the wide banner image. Clients MUST sanitize the URL before rendering, and SHOULD pair the URL with a NIP-92 `imeta` tag for dimensions, blurhash, MIME type, and SHA-256.                                    |
| `imeta`   | Recommended | NIP-92 media metadata for the banner. The first `url <value>` pair MUST match the `banner` URL; clients SHOULD ignore an `imeta` whose URL does not match.                                                                  |
| `goal`    | Optional | Fundraising goal in **integer US Dollars** (no unit suffix, no decimals). Clients MAY display an estimated sat-equivalent at view time using a live exchange rate.                                                          |
| `deadline`| Optional | Unix timestamp (seconds) at which the campaign closes for new donations. After the deadline, clients SHOULD show the campaign as ended but MAY still accept donations.                                                       |
| `i`       | Recommended | NIP-73 country identifier. SHOULD be `iso3166:<code>` with an uppercase ISO 3166-1 alpha-2 country code (e.g. `iso3166:VE`).                                                                                          |
| `k`       | Recommended if `i` is present | NIP-73 external content kind. For country identifiers this SHOULD be `iso3166`.                                                                                                              |
| `t`       | Optional | User-entered discovery/category tags such as `legal-defense` or `mutual-aid`. Agora additionally tags every campaign with `t:agora` as its app marker. |
| `alt`     | Recommended | NIP-31 human-readable fallback.                                                                                                                                                                                            |

### Wallet Modes

The prefix of each `w` value selects one of two donation modes. Clients MUST detect the mode from the prefix; the event carries no other mode discriminator.

| Prefix              | Mode      | Description                                                                                                                              |
|---------------------|-----------|------------------------------------------------------------------------------------------------------------------------------------------|
| `bc1q…` / `bc1p…`   | On-chain  | Public mainnet bech32(m) address. Donations are traceable; clients show a progress bar, total raised, and donation list.                |
| `sp1…`              | Silent payment | BIP-352 silent-payment code. Donations are **unlinkable by design**. Clients MUST hide all aggregate totals and progress UI.          |

Other prefixes (`tb1…`, `bcrt1…`, `tsp1…`, lightning invoices, etc.) MUST be rejected at parse time; the campaign does not render. A campaign carrying two `w` tags of the same mode (e.g., two `bc1…` addresses) is invalid and MUST NOT render — only one endpoint per mode is permitted.

Clients SHOULD validate the bech32(m) checksum of each `w` value, not just its prefix.

### Combined QR

When a campaign declares both endpoints, clients SHOULD render a single BIP-21 URI that combines them:

```
bitcoin:<bc1-address>?sp=<sp1-code>
```

BIP-352-aware wallets pick the `sp=` parameter and use the silent-payment flow; legacy wallets fall back to the on-chain address. A single-endpoint campaign uses the standard form: `bitcoin:<bc1-address>` (on-chain only) or `bitcoin:?sp=<sp1-code>` (silent payment only).

### Donation Receipts

Donations to a campaign's on-chain endpoint MAY be acknowledged by publishing a kind 8333 receipt (see *Kind 8333: Onchain Zap* above) targeting the campaign's `a` coordinate. Receipts MUST NOT carry `p` tags — campaigns are not Nostr-identity recipients. The `amount` tag is the sum of tx outputs paying the campaign's `w` address (excluding the donor's change output).

Silent-payment donations MUST NOT publish a Nostr receipt. Doing so would defeat the unlinkability that the silent-payment mode is designed to provide.

### Querying

**Fetch a specific campaign:**

```json
{ "kinds": [33863], "authors": ["<creator-pubkey>"], "#d": ["<slug>"], "limit": 1 }
```

**Aggregate donations for an on-chain campaign:**

```json
{ "kinds": [8333], "#a": ["33863:<creator-pubkey>:<slug>"], "limit": 500 }
```

Clients MUST verify each kind 8333 event on-chain before counting it toward the campaign total, per the verification rules in the Kind 8333 section above. The campaign-wallet verification mode matches tx outputs against the campaign's declared `w` address rather than against derived Taproot addresses.

### Ditto Implementation Notes

Ditto is not a campaign-management app — Agora is the canonical place to author campaigns. Ditto renders kind 33863 events:

- in the home feed and profile feeds (toggle: `feedIncludeCampaigns`, default on);
- on a campaign's `/:nip19` route (its `naddr1…` link) via the standard addressable-event detail page, which renders the markdown story through the same pipeline as NIP-23 articles;
- as quote-embeds inside other notes, with banner + title + summary;
- as `Commenting on @{author}'s fundraiser` in NIP-22 comment threads anchored to the campaign coordinate.

Ditto **does** support donating to a campaign from inside the app:

- The action-bar zap button on a campaign post and the in-dialog **Zap** button route through `useCampaignZap` to send Bitcoin to the campaign's declared `w` endpoint. On-chain donations publish a campaign-mode kind 8333 receipt (with `a` and `K` tags, no `p` tag). Silent-payment donations publish no Nostr event, preserving SP unlinkability.
- The Donate dialog also exposes a BIP-21 QR + "Open native wallet" path for users without a PSBT-capable signer.
- The "raised" headline on the campaign card is fetched directly from the on-chain `w` address (cumulative `funded_txo_sum` from the configured Esplora endpoint, default mempool.space). Donations count regardless of whether the donor published a Nostr receipt; the number does not regress when the beneficiary spends from the address. Silent-payment-only campaigns show no aggregate.

Ditto does NOT consult `agora.moderation` labels for surfacing decisions — every parseable kind 33863 event renders.

---

## Music Tracks & Playlists

### Kind 36787: Music Track

An addressable event containing metadata about an audio file. Full spec maintained externally.

**Required tags:** `d`, `title`, `artist`, `url`, `t` (with value `"music"`)

**Optional tags:** `image`, `video`, `album`, `track_number`, `released`, `duration`, `format`, `bitrate`, `sample_rate`, `language`, `explicit`, `zap`, `alt`

### Kind 34139: Music Playlist

An addressable event containing an ordered list of music track references.

**Required tags:** `d`, `title`, `alt`

**Optional tags:** `description`, `image`, `a` (track references), `t`, `public`, `private`, `collaborative`

Track references use `a` tags in the format `["a", "36787:<pubkey>:<d-tag>"]`.

### Albums (Convention)

Albums are represented as kind 34139 playlist events with a `["t", "album"]` tag. This reuses the existing playlist infrastructure while allowing clients to distinguish albums from user-curated playlists.

**Additional optional tags for albums:**
- `released` — ISO 8601 release date (e.g. `"2024-06-15"`)
- `label` — Record label name

**Example album event:**

```json
{
  "kind": 34139,
  "content": "Debut studio album featuring 12 tracks of ambient electronic music.",
  "tags": [
    ["d", "endless-summer-2024"],
    ["title", "Endless Summer"],
    ["image", "https://cdn.blossom.example/img/album-art.jpg"],
    ["t", "album"],
    ["t", "electronic"],
    ["t", "ambient"],
    ["released", "2024-06-15"],
    ["label", "Sunset Records"],
    ["a", "36787:abc123...:track-1"],
    ["a", "36787:abc123...:track-2"],
    ["a", "36787:abc123...:track-3"],
    ["alt", "Album: Endless Summer by The Midnight Collective"]
  ]
}
```

**Client behavior:**
- Clients detect albums by checking for a `t` tag with value `"album"` (case-insensitive)
- Albums display release date and label information when available
- Track ordering follows the order of `a` tags in the event
- The same detail view, playback, and commenting features apply to both albums and playlists


---

## Quizzes

Two kinds implement shareable social quizzes: **kind 37849** (Quiz, addressable) defines the quiz, and **kind 7849** (Quiz Result, regular) records a user's computed result. The numbers spell QUIZ on a phone keypad (7-8-4-9).

The data model covers weighted-scoring quizzes: every question's options add weighted points to named **dimensions**, and the final result maps dimension totals to **outcomes**. This expresses category quizzes (Sorting Hat), axis tests (Political Compass), typologies (16personalities-style), and trivia scores (a "correct" dimension with range buckets) without any executable scoring logic in events.

### Kind 37849: Quiz

An addressable event defining a quiz. `content` is an optional freeform plaintext description.

**Identifiers** (`<id>` values in the tags below) MUST match `[a-zA-Z0-9_-]+` so that `:`-delimited tag values parse unambiguously.

| Tag         | Required | Description |
|-------------|----------|-------------|
| `d`         | Yes      | Quiz slug. |
| `title`     | Yes      | Quiz title. |
| `summary`   | No       | Short description for cards/previews. |
| `image`     | No       | Cover image URL. |
| `t`         | No       | Topic tags. |
| `dimension` | Yes (≥1) | `["dimension", "<id>", "<label>"]` — a named scoring dimension. Display order = tag order. |
| `question`  | Yes (≥1) | `["question", "<id>", "<text>"]` — presentation order = tag order. |
| `option`    | Yes (≥2 per question) | `["option", "<question-id>", "<option-id>", "<label>", "<dim>:<weight>", …]` — an answer choice. Weight entries from index 4 add `<weight>` (decimal, may be negative) to dimension `<dim>` when this option is chosen. Omitted dimensions contribute 0. |
| `scoring`   | No       | `["scoring", "<mode>"]` — `argmax` (default), `ranges`, or `scores`. |
| `outcome`   | Depends  | `["outcome", "<id>", "<label>", "<description>", "<image>", "<condition>", …]` — result definition. `<image>` is an optional HTTPS URL shown with the result (use an empty string as a placeholder when conditions follow but there is no image). See below. |
| `alt`       | Yes      | NIP-31 fallback. |

**Scoring modes** — after summing weights for the taker's chosen options into per-dimension totals:

- **`argmax`** — the highest-scoring dimension wins (ties broken by dimension tag order). The outcome whose `<id>` equals the winning dimension's id applies. Category quizzes ("which house are you").
- **`ranges`** — every outcome whose conditions all hold applies. Conditions occupy tag indices ≥ 5 in the form `<dim>:<min>:<max>` (inclusive bounds; empty string = unbounded, e.g. `econ:0:` means econ ≥ 0). Multiple conditions in one outcome are ANDed; multiple outcomes may match (per-axis pole labels, quadrant labels, score buckets).
- **`scores`** — no outcomes; clients display the dimension totals themselves (raw axis/coordinate results). Clients derive display bounds for each dimension by summing the min/max option weight per question.

Quizzes are addressable so authors can fix typos. Results SHOULD pin the exact revision taken via an `e` tag (see below).

### Kind 7849: Quiz Result

A regular event recording the publisher's own result for a quiz. `content` is an optional freeform comment from the taker.

| Tag       | Required | Description |
|-----------|----------|-------------|
| `a`       | Yes      | Quiz coordinate `37849:<pubkey>:<d>`, with optional relay hint. |
| `e`       | Recommended | Event id of the exact quiz revision taken. |
| `p`       | Recommended | Quiz author's pubkey (enables notifications). |
| `outcome` | No       | `["outcome", "<id>", "<label>", "<image>"]` — a matched outcome. Label and optional image URL are denormalized so the result renders without fetching the quiz. |
| `score`   | No       | `["score", "<dim-id>", "<value>", "<dim-label>", "<min>", "<max>"]` — per-dimension total. Label and bounds (indices 3-5) are optional denormalizations for standalone rendering. |
| `answer`  | No       | `["answer", "<question-id>", "<option-id>"]` — the taker's raw answers. **Opt-in**: clients MUST NOT publish answers without explicit user consent (answers to e.g. medical-adjacent quizzes are sensitive). When present, clients MAY recompute scores to verify the claimed result. |
| `alt`     | Yes      | NIP-31 fallback. |

**Client behavior:**

- One result per pubkey per quiz: when multiple kind 7849 events from the same pubkey reference the same quiz coordinate, only the one with the largest `created_at` counts (NIP-88-style dedupe). Retaking a quiz publishes a new event.
- Results are self-attested. Clients MAY verify a result by recomputing from `answer` tags against the pinned quiz revision, but for social quizzes unverified results are acceptable.
- Sharing a result MUST be an explicit user action after taking the quiz, never automatic.
- "Friends' results" views SHOULD query `{ kinds: [7849], '#a': [<coordinate>], authors: [<follow list>] }`.

**Example quiz (argmax):**

```json
{
  "kind": 37849,
  "content": "Which element are you? Four questions, zero rigor.",
  "tags": [
    ["d", "element-quiz"],
    ["title", "Which Element Are You?"],
    ["summary", "Fire, water, earth, or air — settle it forever."],
    ["dimension", "fire", "Fire"],
    ["dimension", "water", "Water"],
    ["question", "q1", "Pick a vacation:"],
    ["option", "q1", "a", "Volcano hike", "fire:2"],
    ["option", "q1", "b", "Lake cabin", "water:2"],
    ["scoring", "argmax"],
    ["outcome", "fire", "Fire", "You burn bright and occasionally down.", "https://cdn.example/fire.webp"],
    ["outcome", "water", "Water", "You go with the flow.", "https://cdn.example/water.webp"],
    ["alt", "Quiz: Which Element Are You?"]
  ]
}
```

**Example result:**

```json
{
  "kind": 7849,
  "content": "no notes, this is accurate",
  "tags": [
    ["a", "37849:<author-pubkey>:element-quiz"],
    ["e", "<quiz-event-id>"],
    ["p", "<author-pubkey>"],
    ["outcome", "fire", "Fire", "https://cdn.example/fire.webp"],
    ["score", "fire", "6", "Fire", "0", "8"],
    ["score", "water", "2", "Water", "0", "8"],
    ["alt", "Quiz result: Fire on \"Which Element Are You?\""]
  ]
}
```

---

## Replies: NIP-22 Everywhere

Ditto publishes **every** reply as a NIP-22 comment — kind 1111 for text, kind
1244 for voice — including replies to kind 1 notes, where NIP-22 currently says
"Comments MUST NOT be used to reply to kind 1 notes. NIP-10 should instead be
followed."

This is a deliberate divergence. NIP-10's positional/marked `e` tags are
ambiguous and give a thread no stable root, and maintaining two threading models
side by side means every reply-aware surface has to implement both. Amethyst has
made kind 1111 its default reply kind, and Ditto follows: the network migrates
by clients producing the new form, not by amending the spec first. Clients that
only understand NIP-10 (e.g. Primal) will not show these replies.

Top-level posts remain **kind 1**. Only replies change.

### What Ditto Produces

Replying to a top-level kind 1 note — root scope and parent are the same item:

```json
{
  "kind": 1111,
  "content": "Great post!",
  "tags": [
    ["E", "<note-id>", "", "<note-author>"],
    ["K", "1"],
    ["P", "<note-author>"],
    ["e", "<note-id>", "", "<note-author>"],
    ["k", "1"],
    ["p", "<note-author>"]
  ]
}
```

Replying to a **NIP-10 kind 1 reply** — the new comment inherits the parent's
thread root rather than starting a new thread at the parent. The root reference
is read from the parent's marked `e`/`a` root tag (falling back to the
deprecated positional scheme, where the first `e` tag is the root), and `K` is
the parent's own kind, since NIP-10 threads are homogeneous:

```json
{
  "kind": 1111,
  "content": "Agreed.",
  "tags": [
    ["E", "<thread-root-id>", "<relay-hint>", "<root-author>"],
    ["K", "1"],
    ["P", "<root-author>"],
    ["e", "<parent-reply-id>", "", "<parent-author>"],
    ["k", "1"],
    ["p", "<parent-author>"]
  ]
}
```

`P` is omitted when the parent's NIP-10 `e` tag carries no pubkey hint — NIP-22
only requires it "when one is available".

Replying to a kind 1111 comment copies the parent's uppercase root scope forward
verbatim, hints included; the root of a NIP-22 thread is stable at every depth.

Unlike Ditto's old NIP-10 replies, a reply does **not** `p`-tag every
participant in the thread — only the parent author (`p`) and the root author
(`P`), per NIP-22, plus any NIP-21 mentions in the content.

### Ankh Records on Nostr

Ditto also shows [Ankh](https://ditto.pub/ankh/kinds) records, which aren't Nostr
events. Nostr users comment on them and react to them as NIP-73 external content:

- The `i`/`I` value is the record's canonical URI, byte for byte:
  `ankh:<did>/<kind>/<slot>` for an addressable record, `ankh:<did>/<id>` for any
  other. No relay hints or query string.
- The `k`/`K` value is `ankh`.

A comment on a record that starts its thread:

```json
{
  "kind": 1111,
  "content": "Hello from Nostr!",
  "tags": [
    ["I", "ankh:<did>/<kind>/<slot>"],
    ["K", "ankh"],
    ["i", "ankh:<did>/<kind>/<slot>"],
    ["k", "ankh"]
  ]
}
```

An Ankh comment can be part of a thread that starts elsewhere: at another record,
at a web page, or at a Nostr event. An answer to it keeps that first item as its
root scope, and only the parent is the Ankh comment. So under a Nostr event the
root is an ordinary `E` or `A`:

```json
{
  "kind": 1111,
  "content": "Agreed.",
  "tags": [
    ["E", "<note-id>", "", "<note-author>"],
    ["K", "1"],
    ["P", "<note-author>"],
    ["i", "ankh:<did>/<kind>/<slot>"],
    ["k", "ankh"]
  ]
}
```

Someone with accounts on both networks can post to both at once. What's written on
Nostr is an ordinary event with nothing about Ankh in it: the record that's its
copy names it. What's written on Ankh is copied to Nostr, as an ordinary kind 1,
1111, 1222 or 1244 with a NIP-48 `proxy` tag that names the record, by its
canonical URI:

```json
["proxy", "ankh:<did>/<kind>/<slot>", "ankh"]
```

Anyone can write that tag. An event is only treated as the record's copy (sharing
its replies and counts) if the record's author has a valid `nostr-link` record
for the event's `pubkey`: that account signs a kind 26540 event with an `i` tag that
has the Ankh identity, which the record has whole and which is never published. The
address of an Ankh file ends in a hash, so a copy writes it with the usual extension
as a fragment (`…/files/<cid>#.webp`), in `content` and `imeta` alike. In feeds a copy is hidden whenever the record it names is in the same feed. Where a
record has a copy, Nostr users comment on and react to the copy, as with any other
event, and not to the `ankh:` URI.

A reaction is a NIP-25 external content reaction, kind 17:

```json
{
  "kind": 17,
  "content": "❤️",
  "tags": [
    ["k", "ankh"],
    ["i", "ankh:<did>/<kind>/<slot>"]
  ]
}
```

There is no repost: NIP-18 reposts need the `e` tag of a Nostr event.

### What Ditto Consumes

Reading is unchanged and remains permissive: kind 1 NIP-10 replies still render,
thread, and count as replies everywhere they did before. Thread queries for a
kind 1 root ask for both forms:

```json
[
  { "kinds": [1, 1111], "#e": ["<root-id>"] },
  { "kinds": [1111], "#E": ["<root-id>"] }
]
```
