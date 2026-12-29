/** The Nostr URL of the relay at a URL, if its information document says that it's on Nostr. */
export declare function nostrRelayOf(relay: string, info: unknown): string | undefined;
/**
 * The URL of the Ankh relay at a Nostr relay's, if its NIP-11 document says
 * that there's one. It's only a hint: Ankh's own document there is what counts.
 */
export declare function ankhRelayOf(url: string, nip11: unknown): string | undefined;
