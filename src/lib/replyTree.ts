import { uriOf, type AnkhRecord } from '@ankh/ref/record';
import type { NostrEvent } from '@nostrify/nostrify';

import { asComment, timeOf } from '@/ankh/lib/bodies';
import { ankhParentOf, tryUriOfEvent } from '@/ankh/lib/subject';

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

function byParent(comments: readonly AnkhRecord[]): Map<string, AnkhRecord[]> {
  const answers = new Map<string, AnkhRecord[]>();
  for (const comment of comments) {
    const parent = asComment(comment)?.parent;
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
 */
export function withAnkhReplies(uri: string | undefined, roots: readonly ReplyNode[], comments: readonly AnkhRecord[]): ReplyNode[] {
  const answers = byParent(comments);
  const fromNostr = new Map<string, ReplyNode[]>();
  const direct: ReplyNode[] = [];
  for (const root of roots) {
    const parent = root.event && ankhParentOf(root.event);
    if (!parent || parent === uri) direct.push(root);
    else fromNostr.set(parent, [...(fromNostr.get(parent) ?? []), root]);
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
    const added = under(uriOfReply(node));
    if (added.length === 0 && own.length === 0) return node;
    const [first, ...rest] = added.length > 0 ? [...own, ...added].sort(oldestFirst) : own;
    return { ...node, children: [first], hiddenChildren: rest.length > 0 ? rest : undefined };
  };

  const placed = direct.map(place);
  const added = under(uri);
  return added.length > 0 ? [...placed, ...added].sort(oldestFirst) : placed;
}

/** Nostr comments on Ankh records, each with what's under it, for `withAnkhReplies` to place. */
export function nostrAnswersToAnkh(events: readonly NostrEvent[]): NostrReplyNode[] {
  const children = new Map<string, NostrEvent[]>();
  const roots: NostrEvent[] = [];
  for (const event of [...events].sort((a, b) => a.created_at - b.created_at)) {
    const parent = event.tags.find(([name]) => name === 'e')?.[1];
    if (ankhParentOf(event)) roots.push(event);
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
): FlatReply[] {
  const answers = byParent(comments);
  const firstUnder = (reply: Reply): Reply | undefined => {
    const [record] = [...(answers.get(uriOfReply(reply) ?? '') ?? [])].sort((a, b) => timeOf(a) - timeOf(b));
    return record && { record };
  };
  const onNostr = replies.map(({ reply, firstSubReply }): FlatReply => ({
    reply: { event: reply },
    firstSubReply: firstSubReply ? { event: firstSubReply } : firstUnder({ event: reply }),
  }));
  const onAnkh = (uri ? answers.get(uri) ?? [] : []).map((record): FlatReply => ({ reply: { record }, firstSubReply: firstUnder({ record }) }));
  if (onAnkh.length === 0) return onNostr;
  return [...onNostr, ...onAnkh].sort((a, b) => (newestFirst ? oldestFirst(b.reply, a.reply) : oldestFirst(a.reply, b.reply)));
}
