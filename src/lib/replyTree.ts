import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';

import { asComment, timeOf } from '@/ankh/lib/bodies';
import { ankhParentOf, nostrEventUri, tryUriOfEvent } from '@/ankh/lib/subject';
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
 * Which events are copies of Ankh records, by their ids, and what each is a
 * copy of. Only those that are known to be their author's (see `useCopiesAmong`).
 */
export type Copies = ReadonlyMap<string, string>;

const NO_COPIES: Copies = new Map();

/** A post and its copy are one thing, so what answers either is under the original. */
function originals(copies: Copies): <T extends string | undefined>(uri: T) => T | string {
  const byUri = new Map([...copies].map(([id, uri]) => [nostrEventUri(id), uri]));
  return (uri) => (uri === undefined ? uri : byUri.get(uri) ?? uri);
}

function byParent(comments: readonly AnkhRecord[], originalOf: ReturnType<typeof originals>): Map<string, AnkhRecord[]> {
  const answers = new Map<string, AnkhRecord[]>();
  for (const comment of comments) {
    const parent = originalOf(asComment(comment)?.parent);
    if (parent) answers.set(parent, [...(answers.get(parent) ?? []), comment]);
  }
  return answers;
}

/**
 * Puts Ankh comments where they belong among the replies to something, which
 * may themselves be on Nostr. `uri` is what the thread is under. A comment on
 * one that isn't in the thread, such as a muted reply, is left out with it.
 *
 * `roots` may have Nostr comments on any of the Ankh ones too, each with what's
 * under it, and they go below what they answer.
 *
 * Something said on both networks is shown once, on Ankh, with the answers that
 * its copy got. If the original isn't in the thread, the copy stays.
 */
export function withAnkhReplies(uriOfRoot: string | undefined, roots: readonly ReplyNode[], comments: readonly AnkhRecord[], copies: Copies = NO_COPIES): ReplyNode[] {
  const originalOf = originals(copies);
  const uri = originalOf(uriOfRoot);
  const answers = byParent(comments, originalOf);
  const shown = new Set(comments.map(uriOf));
  const fromNostr = new Map<string, ReplyNode[]>();
  const put = (parent: string, node: ReplyNode) => fromNostr.set(parent, [...(fromNostr.get(parent) ?? []), node]);

  /** Takes copies out, and moves what's under each to its original. */
  const once = (nodes: readonly ReplyNode[]): ReplyNode[] => nodes.flatMap((node) => {
    const original = node.event && copies.get(node.event.id);
    const below = once([...node.children, ...(node.hiddenChildren ?? [])]);
    if (original && shown.has(original)) {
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
 * `withAnkhReplies` to place. With `copyId`, the answers to that event too, for
 * the thread of the record that it's a copy of.
 */
export function nostrAnswersToAnkh(events: readonly NostrEvent[], copyId?: string): NostrReplyNode[] {
  const children = new Map<string, NostrEvent[]>();
  const roots: NostrEvent[] = [];
  for (const event of [...events].sort((a, b) => a.created_at - b.created_at)) {
    const parent = COMMENT_KINDS.has(event.kind) ? event.tags.find(([name]) => name === 'e')?.[1] : getParentEventId(event);
    if (ankhParentOf(event) || (copyId && parent === copyId)) roots.push(event);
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
  const answers = byParent(comments, originalOf);
  const records = new Map(comments.map((e) => [uriOf(e), e]));
  /** The original of a copy, if it's in the thread. */
  const recordOf = (event: NostrEvent | undefined) => records.get((event && copies.get(event.id)) ?? '');
  const underCopies = new Map<string, NostrEvent>();
  for (const { reply, firstSubReply } of replies) if (recordOf(reply) && firstSubReply) underCopies.set(copies.get(reply.id)!, firstSubReply);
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
  const onAnkh = (uri ? answers.get(uri) ?? [] : []).map((record): FlatReply => ({ reply: { record }, firstSubReply: firstUnder({ record }) }));
  if (onAnkh.length === 0) return onNostr;
  return [...onNostr, ...onAnkh].sort((a, b) => (newestFirst ? oldestFirst(b.reply, a.reply) : oldestFirst(a.reply, b.reply)));
}
