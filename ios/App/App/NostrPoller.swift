import Foundation
import UserNotifications

// MARK: - NostrPoller

/// Polls Nostr relays for notification events and displays native iOS
/// notifications with author names, content previews, and iOS thread grouping.
///
/// Improvements over the Android implementation:
/// - Fetches kind 0 metadata so notifications show "Alice reacted" not "Someone reacted"
/// - Uses iOS thread identifiers for native notification grouping per category+post
/// - Caches author metadata in UserDefaults (24h TTL) to minimise relay queries
/// - Designed to complete within the ~30s BGAppRefreshTask budget
final class NostrPoller {

    // MARK: - Constants

    private static let prefsKey = "ditto_notifications"
    private static let lastSeenKey = "nostr:notification-last-seen"
    private static let metadataCacheKey = "nostr:author-metadata-cache"
    private static let metadataTTL: TimeInterval = 24 * 60 * 60 // 24 hours

    // Fetch a batch rather than a handful, so the crowd-based flood detector
    // can see a spam wall (ECHO needs 3+ copies across 3+ authors) and fold it
    // out before any notification fires. Mirrors Android's BACKFILL_LIMIT.
    private static let fetchLimit = 50
    private static let wsTimeout: TimeInterval = 10
    private static let metadataFetchTimeout: TimeInterval = 5

    // MARK: - Notification Categories (registered by AppDelegate)

    /// Category identifiers used for UNNotificationCategory registration.
    static let categoryReactions  = "reactions"
    static let categoryReposts    = "reposts"
    static let categoryZaps       = "zaps"
    static let categoryMentions   = "mentions"
    static let categoryComments   = "comments"
    static let categoryBadges     = "badges"
    static let categoryLetters    = "letters"

    // MARK: - Types

    /// Minimal parsed Nostr event used during polling.
    struct NostrEvent {
        let id: String
        let pubkey: String
        let kind: Int
        let createdAt: Int
        let content: String
        let tags: [[String]]

        init?(json: [String: Any]) {
            guard let id = json["id"] as? String,
                  let pubkey = json["pubkey"] as? String,
                  let kind = json["kind"] as? Int,
                  let createdAt = json["created_at"] as? Int else { return nil }
            self.id = id
            self.pubkey = pubkey
            self.kind = kind
            self.createdAt = createdAt
            self.content = json["content"] as? String ?? ""
            self.tags = (json["tags"] as? [[String]]) ?? []
        }
    }

    /// The user's mute list — a port of `createMuteMatcher` in
    /// `src/lib/muteHelpers.ts` (and Android's `MuteFilter.java`), so a
    /// notification the in-app list hides is never shown. Handed over by the
    /// JS layer with the private half decrypted; it stays on the device.
    struct MuteFilter {
        static let empty = MuteFilter(json: [:])

        /// Tags whose value is text a client shows in place of, or beside, the content.
        private static let textTags: Set<String> = [
            "title", "summary", "name", "description", "subject", "location", "content-warning",
        ]

        let pubkeys: Set<String>
        let threads: Set<String>
        let hashtags: Set<String>
        let words: [String]
        /// Skip hashtag, word, and profile mutes for people the user follows.
        let exemptFollows: Bool
        /// Also mute authors whose profile contains a muted word.
        let profiles: Bool

        init(json: [String: Any]) {
            func strings(_ key: String) -> [String] {
                (json[key] as? [Any])?.compactMap { $0 as? String }.filter { !$0.isEmpty } ?? []
            }
            pubkeys = Set(strings("pubkeys"))
            threads = Set(strings("threads"))
            hashtags = Set(strings("hashtags").map { $0.lowercased() })
            words = Array(Set(strings("words").map { $0.lowercased() }))
            exemptFollows = json["exemptFollows"] as? Bool ?? false
            profiles = json["profiles"] as? Bool ?? false
        }

        var isEmpty: Bool {
            pubkeys.isEmpty && threads.isEmpty && hashtags.isEmpty && words.isEmpty
        }

        /// Whether the mute list hides `event`. `sender` is who it is from — for
        /// a zap, the zapper rather than the receipt's signer — and `followed`
        /// whether the user follows them.
        func isMuted(_ event: NostrEvent, sender: String, followed: Bool) -> Bool {
            if isEmpty { return false }
            if pubkeys.contains(event.pubkey) || pubkeys.contains(sender) { return true }

            if isInMutedThread(event) { return true }

            if exemptFollows && followed { return false }

            for tag in event.tags where tag.count >= 2 && tag[0] == "t" {
                if hashtags.contains(tag[1].lowercased()) { return true }
            }

            if words.isEmpty { return false }
            let text = Self.mutableText(event)
            return words.contains { text.contains($0) }
        }

        /// Whether `event` is a muted thread or a reply inside one. Checked
        /// against the post a reaction, repost, or zap targets, so acting on
        /// any reply in a muted thread is hidden too, not only on its root.
        func isInMutedThread(_ event: NostrEvent) -> Bool {
            if threads.isEmpty { return false }
            if threads.contains(event.id) { return true }
            // A NIP-10 reply names the thread in its `e` tags; a NIP-22
            // comment names the root in `E`. NIP-10 `mention` e-tags are
            // inline quotes.
            for tag in event.tags where tag.count >= 2 {
                let isThread = (tag[0] == "e" && (tag.count < 4 || tag[3] != "mention")) || tag[0] == "E"
                if isThread && threads.contains(tag[1]) { return true }
            }
            return false
        }

        /// Whether the author's profile contains a muted word, when the user
        /// asked for profiles to be checked. `profileText` comes from
        /// `profileText(_:)`.
        func isProfileMuted(_ profileText: String?, followed: Bool) -> Bool {
            guard profiles, !words.isEmpty, let profileText else { return false }
            if exemptFollows && followed { return false }
            return words.contains { profileText.contains($0) }
        }

        /// Profile fields shown to people, matched instead of the raw kind 0 JSON.
        private static let profileTextFields = ["name", "display_name", "about", "nip05", "website"]

        /// The lowercased text muted words are matched against in a kind 0's
        /// content: the name, bio, and other visible fields, not the JSON keys.
        static func profileText(_ content: String) -> String {
            guard let data = content.data(using: .utf8),
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                return content.lowercased()
            }
            return profileTextFields.compactMap { json[$0] as? String }.joined(separator: "\n").lowercased()
        }

        /// The lowercased text muted words are matched against: the content plus
        /// the visible text some kinds keep in tags. A reaction's `+` or empty
        /// content is a 👍 like, so a muted 👍 hides those too.
        private static func mutableText(_ event: NostrEvent) -> String {
            if event.kind == 7 {
                let trimmed = event.content.trimmingCharacters(in: .whitespacesAndNewlines)
                if trimmed == "+" || trimmed.isEmpty { return "👍" }
            }
            var parts = [event.content]
            for tag in event.tags where tag.count >= 2 {
                let name = tag[0]
                // A zap receipt's `description` is the zap request JSON, not prose.
                if textTags.contains(name) && !(name == "description" && event.kind == 9735) {
                    parts.append(tag[1])
                } else if name == "option" && tag.count >= 3 {
                    parts.append(tag[2])
                } else if name == "imeta" {
                    for entry in tag.dropFirst() where entry.hasPrefix("alt ") {
                        parts.append(String(entry.dropFirst(4)))
                    }
                }
            }
            return parts.joined(separator: "\n").lowercased()
        }
    }

    /// Cached author display name, and the profile's text for profile word
    /// mutes (nil in entries cached before it was kept).
    private struct AuthorCache: Codable {
        let name: String
        var text: String?
        let timestamp: TimeInterval
    }

    /// One relay and every subscription filter aimed at it.
    struct RelayFilters {
        let relayUrl: String
        let filters: [[String: Any]]
    }

    // MARK: - Public API

    /// Group napp subscriptions (`[{ filters, relays }]`, as the JS layer
    /// builds them for every push transport) by relay, in the order the
    /// relays first appear.
    static func relayFilters(from subscriptions: [[String: Any]]) -> [RelayFilters] {
        var order = [String]()
        var byRelay = [String: [[String: Any]]]()
        for sub in subscriptions {
            guard let filters = sub["filters"] as? [[String: Any]],
                  let relays = sub["relays"] as? [String] else { continue }
            for relay in relays where !relay.isEmpty {
                if byRelay[relay] == nil { order.append(relay) }
                byRelay[relay, default: []].append(contentsOf: filters)
            }
        }
        return order.map { RelayFilters(relayUrl: $0, filters: byRelay[$0] ?? []) }
    }

    /// Run a single poll cycle: fetch events from a relay, resolve metadata,
    /// and display notifications. Returns the number of notifications shown.
    @discardableResult
    func poll(
        userPubkey: String,
        relays: [RelayFilters],
        follows: Set<String>? = nil,
        onlyFollowing: Bool = false,
        mutes: MuteFilter = .empty
    ) async -> Int {
        guard !relays.isEmpty else { return 0 }

        let since = lastSeenTimestamp
        let effectiveSince = since > 0 ? since : Int(Date().timeIntervalSince1970) - 300

        if since == 0 {
            setLastSeenTimestamp(effectiveSince)
        }

        // Try each relay in order until one succeeds.
        for relay in relays {
            let relayUrl = relay.relayUrl
            guard let events = await fetchEvents(
                relayUrl: relayUrl,
                filters: relay.filters,
                since: effectiveSince
            ) else {
                continue // Try next relay on failure.
            }

            // Deduplicate + filter self-interactions, and re-check "only from
            // people I follow" for when the follow set was too big to send as
            // the filters' `authors`.
            var seenIds = Set<String>()
            let filtered = events.filter { ev in
                let sender = Self.senderPubkey(of: ev)
                guard sender != userPubkey, !seenIds.contains(ev.id) else { return false }
                if onlyFollowing, let follows, !follows.isEmpty, !follows.contains(sender) { return false }
                if mutes.isMuted(ev, sender: sender, followed: follows?.contains(sender) ?? false) { return false }
                seenIds.insert(ev.id)
                return true
            }

            guard !filtered.isEmpty else {
                // Successful fetch but nothing new — update timestamp and return.
                return 0
            }

            // Flood suppression: fold out likely-spam floods before doing any
            // further work, so a wall of throwaway-key spam never fires a
            // notification. Two orthogonal detectors run and their verdicts are
            // unioned, mirroring the web client's useNotificationFlood and the
            // Android service:
            //   - FloodDetector (reply flood) reads CONTENT — one pitch echoed
            //     across a crowd, or hammered by a single key.
            //   - MentionSwarmDetector reads the ENVELOPE — a burst of one-shot
            //     strangers all naming the same co-victims, which catches a
            //     mad-libs generator that writes a unique message every time
            //     (content clustering has nothing to hold onto).
            // The reader's own events and events from people they follow are
            // never suppressed by either. Last-seen still advances over the
            // flooded events below so they aren't re-fetched.
            let floodInput = filtered.map {
                FloodDetector.Event(id: $0.id, pubkey: $0.pubkey, content: $0.content)
            }
            var flooded = FloodDetector.floodIds(
                floodInput, selfPubkey: userPubkey, follows: follows
            )
            let swarmInput = filtered.map {
                MentionSwarmDetector.Event(
                    id: $0.id,
                    pubkey: $0.pubkey,
                    createdAt: $0.createdAt,
                    pTags: $0.tags.filter { $0.first == "p" && $0.count > 1 }.map { $0[1] }
                )
            }
            flooded.formUnion(MentionSwarmDetector.swarmIds(
                swarmInput, selfPubkey: userPubkey, follows: follows
            ))
            let deflooded = flooded.isEmpty
                ? filtered
                : filtered.filter { !flooded.contains($0.id) }

            // Verify referenced events for reactions/reposts/zaps.
            let notifiable = await verifyReferencedEvents(
                events: deflooded,
                userPubkey: userPubkey,
                relayUrl: relayUrl,
                mutes: mutes
            )

            // Update last-seen to newest event in the full filtered set (not
            // just notifiable, and including flooded events) so we don't
            // re-fetch already-seen events.
            let newestTs = filtered.map(\.createdAt).max() ?? effectiveSince
            if newestTs > lastSeenTimestamp {
                setLastSeenTimestamp(newestTs)
            }

            guard !notifiable.isEmpty else { return 0 }

            // Fetch author metadata for unique pubkeys, and for zaps the sender
            // too, whose profile is the one profile word mutes judge.
            let pubkeys = Array(Set(notifiable.flatMap { [$0.pubkey, Self.senderPubkey(of: $0)] }))
            let authors = await resolveAuthors(pubkeys: pubkeys, relayUrl: relayUrl)

            let shown = notifiable.filter { ev in
                let sender = Self.senderPubkey(of: ev)
                return !mutes.isProfileMuted(authors.texts[sender], followed: follows?.contains(sender) ?? false)
            }

            // Display notifications.
            await displayNotifications(events: shown, authorNames: authors.names, userPubkey: userPubkey)

            return shown.count
        }

        return 0 // All relays failed.
    }

    // MARK: - Relay Communication

    /// Fetch notification events from a single relay. Returns nil on failure.
    private func fetchEvents(
        relayUrl: String,
        filters: [[String: Any]],
        since: Int
    ) async -> [NostrEvent]? {
        guard let url = URL(string: relayUrl), !filters.isEmpty else { return nil }

        let windowed = filters.map { source -> [String: Any] in
            var filter = source
            // A filter's own `since` is honoured when it is later, as napp does.
            filter["since"] = max(since + 1, source["since"] as? Int ?? 0)
            filter["limit"] = Self.fetchLimit
            return filter
        }

        return await relayQuery(url: url, filters: windowed)
    }

    /// Who an event is *from*. For a zap receipt that is the sender named in
    /// the zap request, not the event's author — which is the LNURL server's key.
    static func senderPubkey(of event: NostrEvent) -> String {
        guard event.kind == 9735,
              let description = event.tags.first(where: { $0.first == "description" && $0.count > 1 })?[1],
              let data = description.data(using: .utf8),
              let request = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let pubkey = request["pubkey"] as? String else { return event.pubkey }
        return pubkey
    }

    /// Fetch events by IDs from a relay for referenced-event verification.
    private func fetchEventsByIds(ids: [String], relayUrl: String) async -> [String: NostrEvent] {
        guard !ids.isEmpty, let url = URL(string: relayUrl) else { return [:] }

        let filter: [String: Any] = [
            "ids": ids,
            "limit": ids.count,
        ]

        guard let events = await relayQuery(url: url, filters: [filter], timeout: Self.metadataFetchTimeout) else {
            return [:]
        }

        var map = [String: NostrEvent]()
        for ev in events {
            map[ev.id] = ev
        }
        return map
    }

    /// Fetch kind 0 metadata events for a set of pubkeys.
    private func fetchMetadata(pubkeys: [String], relayUrl: String) async -> [String: NostrEvent] {
        guard !pubkeys.isEmpty, let url = URL(string: relayUrl) else { return [:] }

        let filter: [String: Any] = [
            "kinds": [0],
            "authors": pubkeys,
            "limit": pubkeys.count,
        ]

        guard let events = await relayQuery(url: url, filters: [filter], timeout: Self.metadataFetchTimeout) else {
            return [:]
        }

        var map = [String: NostrEvent]()
        for ev in events {
            // Keep only the newest kind 0 per pubkey.
            if let existing = map[ev.pubkey], existing.createdAt > ev.createdAt {
                continue
            }
            map[ev.pubkey] = ev
        }
        return map
    }

    /// Low-level relay query: open WebSocket, send REQ, collect events until
    /// EOSE, close. Returns nil on connection/timeout failure.
    private func relayQuery(
        url: URL,
        filters: [[String: Any]],
        timeout: TimeInterval = wsTimeout
    ) async -> [NostrEvent]? {
        await withCheckedContinuation { continuation in
            var events = [NostrEvent]()
            var resumed = false
            let subId = "ditto-\(UInt64.random(in: 0...UInt64.max))"

            let session = URLSession(configuration: .default)
            let task = session.webSocketTask(with: url)
            task.resume()

            // Build REQ message: ["REQ", subId, filter1, filter2, ...]
            var reqArray: [Any] = ["REQ", subId]
            reqArray.append(contentsOf: filters)

            guard let reqData = try? JSONSerialization.data(withJSONObject: reqArray),
                  let reqStr = String(data: reqData, encoding: .utf8) else {
                continuation.resume(returning: nil)
                return
            }

            // Timeout guard.
            let timeoutWork = DispatchWorkItem { [weak task] in
                guard !resumed else { return }
                resumed = true
                task?.cancel(with: .goingAway, reason: nil)
                session.invalidateAndCancel()
                continuation.resume(returning: events.isEmpty ? nil : events)
            }
            DispatchQueue.global().asyncAfter(deadline: .now() + timeout, execute: timeoutWork)

            func finish(result: [NostrEvent]?) {
                timeoutWork.cancel()
                guard !resumed else { return }
                resumed = true
                // Send CLOSE and disconnect.
                if let closeData = try? JSONSerialization.data(withJSONObject: ["CLOSE", subId]),
                   let closeStr = String(data: closeData, encoding: .utf8) {
                    task.send(.string(closeStr)) { _ in }
                }
                task.cancel(with: .normalClosure, reason: nil)
                session.invalidateAndCancel()
                continuation.resume(returning: result)
            }

            func receiveNext() {
                task.receive { result in
                    switch result {
                    case .success(.string(let text)):
                        guard let data = text.data(using: .utf8),
                              let arr = try? JSONSerialization.jsonObject(with: data) as? [Any],
                              let type = arr.first as? String else {
                            receiveNext()
                            return
                        }

                        if type == "EVENT", arr.count >= 3,
                           let evJson = arr[2] as? [String: Any],
                           let ev = NostrEvent(json: evJson) {
                            events.append(ev)
                            receiveNext()
                        } else if type == "EOSE" || type == "CLOSED" {
                            finish(result: events)
                        } else {
                            receiveNext()
                        }

                    case .failure:
                        finish(result: nil)

                    default:
                        receiveNext()
                    }
                }
            }

            task.send(.string(reqStr)) { error in
                if error != nil {
                    finish(result: nil)
                } else {
                    receiveNext()
                }
            }
        }
    }

    // MARK: - Event Verification

    /// For reactions (7), reposts (6, 16), and zaps (9735), verify that the
    /// referenced event was authored by the current user and isn't in a muted
    /// thread. Events that pass verification or don't need it are returned.
    private func verifyReferencedEvents(
        events: [NostrEvent],
        userPubkey: String,
        relayUrl: String,
        mutes: MuteFilter
    ) async -> [NostrEvent] {
        let needsVerification: Set<Int> = [7, 6, 16, 9735]

        // Collect referenced IDs that need verification.
        var refIdsNeeded = Set<String>()
        for ev in events where needsVerification.contains(ev.kind) {
            if let refId = referencedEventId(from: ev) {
                refIdsNeeded.insert(refId)
            }
        }

        let refMap: [String: NostrEvent]
        if !refIdsNeeded.isEmpty {
            refMap = await fetchEventsByIds(ids: Array(refIdsNeeded), relayUrl: relayUrl)
        } else {
            refMap = [:]
        }

        return events.filter { ev in
            guard needsVerification.contains(ev.kind) else { return true }

            let refEvent = referencedEventId(from: ev).flatMap { refMap[$0] }
            // Acting on any post inside a muted thread, not only its root.
            if let refEvent, mutes.isInMutedThread(refEvent) { return false }

            // Zaps with #p tag targeting the user are valid (profile zaps have no e tag).
            if ev.kind == 9735 {
                return true
            }

            guard referencedEventId(from: ev) != nil else { return false }
            guard let refEvent else {
                // Couldn't fetch — keep the notification rather than silently dropping it.
                return true
            }
            return refEvent.pubkey == userPubkey
        }
    }

    /// Whether a NIP-84 highlight tags `pubkey` only because its comment mentions
    /// them, mirroring `isHighlightMention` in the web app.
    private func isHighlightMention(_ event: NostrEvent, of pubkey: String) -> Bool {
        let tags = event.tags.filter { $0.first == "p" && $0.count > 1 && $0[1] == pubkey }
        return !tags.isEmpty && tags.allSatisfy { $0.count > 2 && $0.last == "mention" }
    }

    /// Returns the last `e` tag value from an event's tags.
    private func referencedEventId(from event: NostrEvent) -> String? {
        event.tags.last(where: { $0.first == "e" && $0.count > 1 })?[1]
    }

    // MARK: - Author Metadata Resolution

    /// Resolve display names, and profile text for profile word mutes, for a
    /// set of pubkeys, using cache where possible.
    private func resolveAuthors(
        pubkeys: [String],
        relayUrl: String
    ) async -> (names: [String: String], texts: [String: String]) {
        var result = [String: String]()
        var texts = [String: String]()
        var uncached = [String]()

        let cache = loadMetadataCache()
        let now = Date().timeIntervalSince1970

        for pk in pubkeys {
            if let cached = cache[pk], now - cached.timestamp < Self.metadataTTL {
                result[pk] = cached.name
                if let text = cached.text { texts[pk] = text }
            } else {
                uncached.append(pk)
            }
        }

        // Fetch uncached metadata from the relay.
        if !uncached.isEmpty {
            let metadataEvents = await fetchMetadata(pubkeys: uncached, relayUrl: relayUrl)
            var updatedCache = cache

            for pk in uncached {
                let text = metadataEvents[pk].map { MuteFilter.profileText($0.content) }
                if let text { texts[pk] = text }
                if let ev = metadataEvents[pk], let name = parseDisplayName(from: ev) {
                    result[pk] = name
                    updatedCache[pk] = AuthorCache(name: name, text: text, timestamp: now)
                } else {
                    // Fall back to truncated npub-style identifier.
                    let fallback = formatPubkey(pk)
                    result[pk] = fallback
                    // Don't cache failures — retry next time.
                }
            }

            saveMetadataCache(updatedCache)
        }

        return (result, texts)
    }

    /// Parse display_name or name from a kind 0 event's content JSON.
    private func parseDisplayName(from event: NostrEvent) -> String? {
        guard let data = event.content.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }
        // Prefer display_name, fall back to name.
        if let displayName = json["display_name"] as? String, !displayName.isEmpty {
            return displayName
        }
        if let name = json["name"] as? String, !name.isEmpty {
            return name
        }
        return nil
    }

    /// Format a hex pubkey as a short identifier: first 8 + "..." + last 4.
    private func formatPubkey(_ pubkey: String) -> String {
        guard pubkey.count >= 12 else { return pubkey }
        let start = pubkey.prefix(8)
        let end = pubkey.suffix(4)
        return "\(start)...\(end)"
    }

    // MARK: - Metadata Cache (UserDefaults)

    private func loadMetadataCache() -> [String: AuthorCache] {
        let defaults = UserDefaults.standard
        guard let data = defaults.data(forKey: Self.metadataCacheKey),
              let cache = try? JSONDecoder().decode([String: AuthorCache].self, from: data) else {
            return [:]
        }
        return cache
    }

    private func saveMetadataCache(_ cache: [String: AuthorCache]) {
        guard let data = try? JSONEncoder().encode(cache) else { return }
        UserDefaults.standard.set(data, forKey: Self.metadataCacheKey)
    }

    // MARK: - Notification Display

    /// Display native iOS notifications for a batch of verified events.
    private func displayNotifications(events: [NostrEvent], authorNames: [String: String], userPubkey: String) async {
        let center = UNUserNotificationCenter.current()

        for event in events {
            let authorName = authorNames[event.pubkey] ?? formatPubkey(event.pubkey)
            let (title, body, categoryId, threadId) = notificationContent(
                event: event,
                authorName: authorName,
                userPubkey: userPubkey
            )

            let content = UNMutableNotificationContent()
            content.title = title
            content.body = body
            content.sound = .default
            content.categoryIdentifier = categoryId
            content.threadIdentifier = threadId
            content.userInfo = ["url": "/notifications"]

            let identifier = "ditto-\(event.id.prefix(16))"
            let request = UNNotificationRequest(
                identifier: identifier,
                content: content,
                trigger: nil // Deliver immediately.
            )

            try? await center.add(request)
        }
    }

    /// Build notification title, body, category ID, and thread identifier for an event.
    private func notificationContent(
        event: NostrEvent,
        authorName: String,
        userPubkey: String
    ) -> (title: String, body: String, categoryId: String, threadId: String) {
        let refId = referencedEventId(from: event) ?? ""

        switch event.kind {
        case 7:
            // Reaction — show the reaction content (emoji) if available.
            let reaction = event.content.isEmpty || event.content == "+" ? "❤️" : event.content
            return (
                "\(authorName) reacted \(reaction)",
                "Reacted to your post",
                Self.categoryReactions,
                "reactions:\(refId)"
            )

        case 6, 16:
            return (
                "\(authorName) reposted your note",
                "",
                Self.categoryReposts,
                "reposts:\(refId)"
            )

        case 9735:
            let sats = zapAmount(from: event)
            if sats > 0 {
                return (
                    "\(formatSats(sats)) sats from \(authorName)",
                    "You received a zap",
                    Self.categoryZaps,
                    "zaps"
                )
            }
            return (
                "\(authorName) zapped you",
                "",
                Self.categoryZaps,
                "zaps"
            )

        case 1:
            let hasETag = event.tags.contains(where: { $0.first == "e" })
            let preview = contentPreview(event.content, maxLength: 120)
            if hasETag {
                return (
                    "\(authorName) replied to you",
                    preview,
                    Self.categoryMentions,
                    "mentions"
                )
            }
            return (
                "\(authorName) mentioned you",
                preview,
                Self.categoryMentions,
                "mentions"
            )

        case 1111, 1222, 1244:
            let preview = contentPreview(event.content, maxLength: 120)
            // Check if this is a reply to another comment (k tag == "1111").
            let isReply = event.tags.contains(where: { $0.first == "k" && $0.count > 1 && $0[1] == "1111" })
            let action = isReply ? "replied to your comment" : "commented on your post"
            return (
                "\(authorName) \(action)",
                preview,
                Self.categoryComments,
                "comments:\(refId)"
            )

        case 8333:
            // The amount is self-reported until checked on-chain, so it isn't shown.
            return (
                "\(authorName) sent you an on-chain zap",
                "",
                Self.categoryZaps,
                "zaps"
            )

        case 9802:
            if isHighlightMention(event, of: userPubkey) {
                let comment = event.tags.first(where: { $0.first == "comment" && $0.count > 1 })?[1] ?? ""
                return (
                    "\(authorName) mentioned you",
                    contentPreview(comment, maxLength: 120),
                    Self.categoryMentions,
                    "mentions"
                )
            }
            return (
                "\(authorName) highlighted your post",
                contentPreview(event.content, maxLength: 120),
                Self.categoryMentions,
                "highlights:\(refId)"
            )

        case 7849:
            return (
                "\(authorName) took your quiz",
                "",
                Self.categoryMentions,
                "quizzes:\(refId)"
            )

        case 8:
            return (
                "\(authorName) awarded you a badge",
                "You received a new badge",
                Self.categoryBadges,
                "badges"
            )

        case 8211:
            return (
                "\(authorName) sent you a letter",
                "You have a new letter waiting for you",
                Self.categoryLetters,
                "letters"
            )

        default:
            return (
                "\(authorName) interacted with you",
                "",
                Self.categoryMentions,
                "mentions"
            )
        }
    }

    /// Truncate content for notification body preview.
    private func contentPreview(_ content: String, maxLength: Int) -> String {
        let trimmed = content.trimmingCharacters(in: .whitespacesAndNewlines)
        // Replace newlines with spaces for a single-line preview.
        let singleLine = trimmed.replacingOccurrences(
            of: "\\s*\\n+\\s*",
            with: " ",
            options: .regularExpression
        )
        guard singleLine.count > maxLength else { return singleLine }
        return String(singleLine.prefix(maxLength)) + "…"
    }

    // MARK: - Zap Amount Extraction

    /// Extract zap amount in sats from a kind 9735 zap receipt event.
    /// Checks the "amount" tag first (millisats), then falls back to
    /// parsing the "description" tag's zap request JSON.
    private func zapAmount(from event: NostrEvent) -> Int {
        // Check for direct "amount" tag (value in millisats).
        for tag in event.tags where tag.first == "amount" && tag.count > 1 {
            if let msats = Int(tag[1]), msats > 0 {
                return msats / 1000
            }
        }

        // Fall back to "description" tag (zap request JSON) -> amount tag.
        for tag in event.tags where tag.first == "description" && tag.count > 1 {
            guard let data = tag[1].data(using: .utf8),
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let reqTags = json["tags"] as? [[String]] else { continue }
            for reqTag in reqTags where reqTag.first == "amount" && reqTag.count > 1 {
                if let msats = Int(reqTag[1]), msats > 0 {
                    return msats / 1000
                }
            }
        }

        return 0
    }

    /// Format sats for compact display: 500 -> "500", 1500 -> "1.5K", 1000000 -> "1M".
    private func formatSats(_ sats: Int) -> String {
        if sats >= 1_000_000 {
            let val = Double(sats) / 1_000_000.0
            if val == val.rounded(.down) {
                return "\(Int(val))M"
            }
            return String(format: "%.1fM", val).replacingOccurrences(of: ".0M", with: "M")
        } else if sats >= 1_000 {
            let val = Double(sats) / 1_000.0
            if val == val.rounded(.down) {
                return "\(Int(val))K"
            }
            return String(format: "%.1fK", val).replacingOccurrences(of: ".0K", with: "K")
        }
        return "\(sats)"
    }

    // MARK: - Last-Seen Timestamp

    var lastSeenTimestamp: Int {
        UserDefaults.standard.integer(forKey: Self.lastSeenKey)
    }

    func setLastSeenTimestamp(_ ts: Int) {
        UserDefaults.standard.set(ts, forKey: Self.lastSeenKey)
    }
}
