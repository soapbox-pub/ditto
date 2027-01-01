import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';

import { asComment, timeOf } from '@/ankh/lib/bodies';
import { ankhParentOf, tryUriOfEvent } from '@/ankh/lib/subject';
import { COMMENT_KINDS, getParentEventId } from '@/lib/nostrEvents';

/** One answer in a thread. It stays what it is, and is drawn by its own protocol's card. */
export type Reply =
  | { event: NostrEvent; record?: undefined }
  | { event?: undefined; record: AnkhRecord };

/** An answer, the first answer to it, and the others, which are hidden until asked for. */
export type ReplyNode = Reply & { children: ReplyNode[]; hiddenChildren?: ReplyNode[] };

/** A thread of only Nostr events. */
export interface NostrReplyNode {
  event: NostrEvent;
  children: NostrReplyNode[];
  hiddenChildren?: NostrReplyNode[];
}

export const replyKey = (reply: Reply): string => (reply.event ? reply.event.id : uriOf(reply.record));

const uriOfReply = (reply: Reply): string | undefined => (reply.event ? tryUriOfEvent(reply.event) : uriOf(reply.record));

/** Unix milliseconds. */
const timeOfReply = (reply: Reply): number => (reply.event ? reply.event.created_at * 1000 : timeOf(reply.record));

const oldestFirst = (a: Reply, b: Reply) => timeOfReply(a) - timeOfReply(b);

/**
 * What was posted on both networks: the URI of each copy, and that of its
 * original, either of which may be the event. Only those that are known to be
 * their author's (see `useCopiesAmong`).
 */
export type Copies = ReadonlyMap<string, string>;

const NO_COPIES: Copies = new Map();

/** `copies` and one more, if there is one: the same post on both networks, whichever is the original. */
export function withPair(copies: Copies, copy: string | undefined, original: string | undefined): Copies {
  return copy && original && copies.get(original) !== copy ? new Map(copies).set(copy, original) : copies;
}

/** A post and its copy are one thing, so what answers either is under the original. */
const originals = (copies: Copies) => <T extends string | undefined>(uri: T): T | string => (uri === undefined ? uri : copies.get(uri) ?? uri);

function byParent(comments: readonly AnkhRecord[], originalOf: ReturnType<typeof originals>): Map<string, AnkhRecord[]> {
  const answers = new Map<string, AnkhRecord[]>();
  for (const comment of comments) {
    const parent = originalOf(asComment(comment)?.parent);
    if (parent) answers.set(parent, [...(answers.get(parent) ?? []), comment]);
  }
  return answers;
}

const urisIn = (nodes: readonly ReplyNode[]): (string | undefined)[] =>
  nodes.flatMap((node) => [uriOfReply(node), ...urisIn(node.children), ...urisIn(node.hiddenChildren ?? [])]);

/**
 * Puts Ankh comments where they belong among the replies to something, which
 * may themselves be on Nostr. `uri` is what the thread is under. A comment on
 * one that isn't in the thread, such as a muted reply, is left out with it.
 *
 * `roots` may have Nostr comments on any of the Ankh ones too, each with what's
 * under it, and they go below what they answer.
 *
 * Something said on both networks is shown once, as the original, with the
 * answers that its copy got. If the original isn't in the thread, the copy stays.
 */
export function withAnkhReplies(uriOfRoot: string | undefined, roots: readonly ReplyNode[], comments: readonly AnkhRecord[], copies: Copies = NO_COPIES): ReplyNode[] {
  const originalOf = originals(copies);
  const uri = originalOf(uriOfRoot);
  const shown = new Set(copies.size > 0 ? [...comments.map(uriOf), ...urisIn(roots)] : []);
  /** The original of a copy that isn't shown, as the original is. */
  const shownFor = (uri: string | undefined): string | undefined => {
    const original = uri && copies.get(uri);
    return original && shown.has(original) ? original : undefined;
  };
  const answers = byParent(comments.filter((c) => !shownFor(uriOf(c))), originalOf);
  const fromNostr = new Map<string, ReplyNode[]>();
  const put = (parent: string, node: ReplyNode) => fromNostr.set(parent, [...(fromNostr.get(parent) ?? []), node]);

  /** Takes copies out, and moves what's under each to its original. */
  const once = (nodes: readonly ReplyNode[]): ReplyNode[] => nodes.flatMap((node) => {
    const original = shownFor(uriOfReply(node));
    const below = once([...node.children, ...(node.hiddenChildren ?? [])]);
    if (original) {
      for (const child of below) put(original, child);
      return [];
    }
    const [first, ...rest] = below;
    return [{ ...node, children: first ? [first] : [], hiddenChildren: rest.length > 0 ? rest : undefined }];
  });

  const direct: ReplyNode[] = [];
  for (const root of copies.size > 0 ? once(roots) : roots) {
    const parent = root.event && originalOf(ankhParentOf(root.event));
    if (!parent || parent === uri) direct.push(root);
    else put(parent, root);
  }
  if (comments.length === 0) return direct;
  const seen = new Set<string>();

  const under = (parent: string | undefined): ReplyNode[] => {
    if (!parent) return [];
    const nodes: ReplyNode[] = [...(answers.get(parent) ?? []).map((record) => ({ record, children: [] })), ...(fromNostr.get(parent) ?? [])];
    return nodes.flatMap((node) => {
      // Edits can make comments answer each other in a circle.
      const { id } = node.event ?? node.record;
      if (seen.has(id)) return [];
      seen.add(id);
      return [place(node)];
    });
  };

  const place = (node: ReplyNode): ReplyNode => {
    const own = [...node.children, ...(node.hiddenChildren ?? [])].map(place);
    const added = under(originalOf(uriOfReply(node)));
    if (added.length === 0 && own.length === 0) return node;
    const [first, ...rest] = added.length > 0 ? [...own, ...added].sort(oldestFirst) : own;
    return { ...node, children: [first], hiddenChildren: rest.length > 0 ? rest : undefined };
  };

  const placed = direct.map(place);
  const added = under(uri);
  return added.length > 0 ? [...placed, ...added].sort(oldestFirst) : placed;
}

/**
 * Nostr comments on Ankh records, each with what's under it, for
 * `withAnkhReplies` to place. With `versionId`, the answers to that event too,
 * for the thread of the record that's the same post.
 */
export function nostrAnswersToAnkh(events: readonly NostrEvent[], versionId?: string): NostrReplyNode[] {
  const children = new Map<string, NostrEvent[]>();
  const roots: NostrEvent[] = [];
  for (const event of [...events].sort((a, b) => a.created_at - b.created_at)) {
    const parent = COMMENT_KINDS.has(event.kind) ? event.tags.find(([name]) => name === 'e')?.[1] : getParentEventId(event);
    if (ankhParentOf(event) || (versionId && parent === versionId)) roots.push(event);
    else if (parent) children.set(parent, [...(children.get(parent) ?? []), event]);
  }
  const node = (event: NostrEvent): NostrReplyNode => {
    const [first, ...rest] = (children.get(event.id) ?? []).map(node);
    return { event, children: first ? [first] : [], ...(rest.length > 0 ? { hiddenChildren: rest } : {}) };
  };
  return roots.map(node);
}

/** An answer with at most one of the answers to it, for lists that aren't whole threads. */
export interface FlatReply {
  reply: Reply;
  firstSubReply?: Reply;
}

/** The same for a flat list, in whichever order it's in. */
export function withFlatAnkhReplies(
  uri: string | undefined,
  replies: readonly { reply: NostrEvent; firstSubReply?: NostrEvent }[],
  comments: readonly AnkhRecord[],
  newestFirst: boolean,
  copies: Copies = NO_COPIES,
): FlatReply[] {
  const originalOf = originals(copies);
  const records = new Map(comments.map((e) => [uriOf(e), e]));
  /** The original of a copy, if it's in the thread. */
  const recordOf = (event: NostrEvent | undefined) => records.get((event && copies.get(tryUriOfEvent(event) ?? '')) ?? '');
  const onNostrToo = new Set(copies.size > 0 ? replies.flatMap(({ reply, firstSubReply }) => [reply, ...(firstSubReply ? [firstSubReply] : [])]).map(tryUriOfEvent) : []);
  const answers = byParent(comments.filter((c) => {
    const original = copies.get(uriOf(c));
    return !original || !onNostrToo.has(original);
  }), originalOf);
  const underCopies = new Map<string, NostrEvent>();
  for (const { reply, firstSubReply } of replies) {
    const original = recordOf(reply);
    if (original && firstSubReply) underCopies.set(uriOf(original), firstSubReply);
  }
  const firstUnder = (reply: Reply): Reply | undefined => {
    const uri = originalOf(uriOfReply(reply)) ?? '';
    const [record] = [...(answers.get(uri) ?? [])].sort((a, b) => timeOf(a) - timeOf(b));
    const event = underCopies.get(uri);
    return record ? { record } : event && { event };
  };
  const onNostr = replies.filter(({ reply }) => !recordOf(reply)).map(({ reply, firstSubReply }): FlatReply => {
    const original = recordOf(firstSubReply);
    return {
      reply: { event: reply },
      firstSubReply: original ? { record: original } : firstSubReply ? { event: firstSubReply } : firstUnder({ event: reply }),
    };
  });
  const root = originalOf(uri);
  const onAnkh = (root ? answers.get(root) ?? [] : []).map((record): FlatReply => ({ reply: { record }, firstSubReply: firstUnder({ record }) }));
  if (onAnkh.length === 0) return onNostr;
  return [...onNostr, ...onAnkh].sort((a, b) => (newestFirst ? oldestFirst(b.reply, a.reply) : oldestFirst(a.reply, b.reply)));
}
