import type { NostrEvent } from '@nostrify/nostrify';
import { useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { ShieldAlert, UserX } from 'lucide-react';
import { NoteCard } from '@/components/NoteCard';
import { ZAP_KINDS } from '@/lib/feedUtils';
import { cn } from '@/lib/utils';

/** Maximum nesting depth before collapsing the rest of the thread. */
const MAX_RENDER_DEPTH = 3;

export interface ReplyNode {
  event: NostrEvent;
  children: ReplyNode[];
  /** Sibling replies hidden from the inline thread chain. Revealed on demand. */
  hiddenChildren?: ReplyNode[];
}

/** Renders a fully threaded reply tree with collapsible deep branches. */
export function ThreadedReplyList({ roots }: { roots: ReplyNode[] }) {
  return (
    <div>
      {roots.map((node) => (
        <ReplyThread key={node.event.id} node={node} depth={0} />
      ))}
    </div>
  );
}

/**
 * Renders flood-flagged replies (`src/lib/replyFlood.ts`) as one quiet inline
 * line — "…and N other replies marked as spam" — that reveals the replies as a
 * normal threaded list on click. A DISPLAY fold only: nothing is dropped, and
 * one click shows every flagged reply.
 *
 * With `reason="network"` it holds link replies from outside the reader's web
 * of trust instead (`src/lib/untrustedLinks.ts`), and says so.
 */
export function CollapsedFloodReplies({ roots, reason = 'spam' }: { roots: ReplyNode[]; reason?: 'spam' | 'network' }) {
  const [expanded, setExpanded] = useState(false);

  if (roots.length === 0) return null;

  return (
    <div>
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center gap-2 px-4 py-3 w-full text-left text-sm text-muted-foreground hover:text-foreground transition-colors group border-b border-border-subtle"
      >
        {reason === 'network' ? <UserX className="size-4 shrink-0" /> : <ShieldAlert className="size-4 shrink-0" />}
        <span className="group-hover:underline">
          {reason === 'network' ? (
            expanded ? (
              <FormattedMessage
                id="thread.untrustedHide"
                defaultMessage="Hide {count} {count, plural, one {reply} other {replies}} with links from outside your network"
                values={{ count: roots.length }}
              />
            ) : (
              <FormattedMessage
                id="thread.untrustedShow"
                defaultMessage="…and {count} {count, plural, one {reply} other {replies}} with links from outside your network"
                values={{ count: roots.length }}
              />
            )
          ) : expanded ? (
            <FormattedMessage
              id="thread.floodHide"
              defaultMessage="Hide {count} {count, plural, one {reply} other {replies}} marked as spam"
              values={{ count: roots.length }}
            />
          ) : (
            <FormattedMessage
              id="thread.floodShow"
              defaultMessage="…and {count} other {count, plural, one {reply} other {replies}} marked as spam"
              values={{ count: roots.length }}
            />
          )}
        </span>
      </button>
      {expanded && <ThreadedReplyList roots={roots} />}
    </div>
  );
}

function ReplyThread({ node, depth, depthless }: { node: ReplyNode; depth: number; depthless?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const hasChildren = node.children.length > 0;
  const hiddenCount = node.hiddenChildren?.length ?? 0;
  const shouldCollapse = !depthless && depth >= MAX_RENDER_DEPTH && hasChildren && !expanded;

  if (shouldCollapse) {
    return (
      <div>
        <NoteCard event={node.event} threaded />
        <ExpandThreadButton count={countDescendants(node)} onClick={() => setExpanded(true)} isLast />
      </div>
    );
  }

  if (!hasChildren) {
    // Zaps injected into the thread as leaf nodes render like a normal reply.
    return <NoteCard event={node.event} zapAsReply={ZAP_KINDS.has(node.event.kind)} />;
  }

  // Once expanded past the depth cap, skip further caps for this subtree
  const childDepthless = depthless || expanded;

  return (
    <div>
      <NoteCard event={node.event} threaded />
      {/* Show hidden sibling count between parent and first child */}
      {hiddenCount > 0 && !showHidden && (
        <ExpandThreadButton count={hiddenCount} onClick={() => setShowHidden(true)} />
      )}
      {/* Revealed hidden siblings render as threaded items before the inline child */}
      {showHidden && node.hiddenChildren!.map((child) => (
        <NoteCard key={child.event.id} event={child.event} threaded threadedLineClassName="bg-primary/30" />
      ))}
      {node.children.map((child) => (
        <ReplyThread key={child.event.id} node={child} depth={depth + 1} depthless={childDepthless} />
      ))}
    </div>
  );
}

function countDescendants(node: ReplyNode): number {
  let count = 0;
  for (const child of node.children) {
    count += 1 + countDescendants(child);
  }
  return count;
}

function ExpandThreadButton({ count, onClick, isLast }: { count: number; onClick: () => void; isLast?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 px-4 pt-0 pb-2.5 w-full hover:bg-secondary/30 transition-colors group",
        isLast && "border-b border-border-subtle",
      )}
    >
      <div className="flex flex-col items-center w-10">
        <div className="w-0.5 flex-1 mb-1 bg-foreground/20" />
        <div className="size-1.5 rounded-full bg-foreground/30 my-0.5" />
        <div className="size-1.5 rounded-full bg-foreground/20 my-0.5" />
        <div className="size-1.5 rounded-full bg-foreground/10 my-0.5" />
      </div>
      <span className="text-sm text-primary font-medium group-hover:underline">
        <FormattedMessage
          id="threadedReplies.showMore"
          defaultMessage="Show {count} more {count, plural, one {reply} other {replies}}"
          values={{ count }}
        />
      </span>
    </button>
  );
}

// ── Flat interface (for pages that don't need full threading) ──

export interface ThreadedReply {
  reply: NostrEvent;
  firstSubReply?: NostrEvent;
}

/** Renders replies as a flat list, each with at most one sub-reply hint. */
export function FlatThreadedReplyList({
  replies,
  focusedEventId,
}: {
  replies: ThreadedReply[];
  /** Highlight the reply (or sub-reply) matching this id, if present. */
  focusedEventId?: string;
}) {
  return (
    <div>
      {replies.map(({ reply, firstSubReply }) => (
        <div key={reply.id}>
          <NoteCard event={reply} threaded={!!firstSubReply} highlight={reply.id === focusedEventId} />
          {firstSubReply && (
            <NoteCard event={firstSubReply} threadedLast highlight={firstSubReply.id === focusedEventId} />
          )}
        </div>
      ))}
    </div>
  );
}
