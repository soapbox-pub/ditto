// What someone is up to right now, on their profile and in the menus where one
// sets one's own. Nostr and Ankh each say what's in these.

import { useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Loader2 } from 'lucide-react';

import { EmojifiedText } from '@/components/CustomEmoji';
import { Input } from '@/components/ui/input';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { usePublishStatus } from '@/hooks/usePublishStatus';
import { useToast } from '@/hooks/useToast';
import { useUserStatus } from '@/hooks/useUserStatus';
import { cn } from '@/lib/utils';

/** The most characters that Ditto writes. */
const MAX_LENGTH = 80;

/**
 * A speech bubble beside the avatar, over the banner. Goes in the avatar's
 * `relative` parent, in a `@container` as wide as the profile's column.
 *
 * `w-max` is load-bearing: `left` puts this past the right edge of its parent,
 * so the available width for shrink-to-fit clamps to 0 and a status that is
 * only a custom-emoji image collapses to nothing. The max width is measured
 * against the container (cqw) so the pill never runs off the column's edge.
 */
export function StatusBubble({ children }: { children: ReactNode }) {
  return (
    <div className="absolute top-3 md:top-4 left-[calc(100%+12px)] z-10 w-max max-w-[min(280px,calc(100cqw-6rem-12px))] md:max-w-[min(360px,calc(100cqw-8rem-12px))] animate-in fade-in slide-in-from-left-1 duration-300 [filter:drop-shadow(0_0_1px_hsl(var(--foreground)/0.3))_drop-shadow(0_4px_10px_rgb(0_0_0/0.18))]">
      {/* Pill and tail are one borderless silhouette; the drop-shadow filter on
          the wrapper outlines and lifts them together, so there's no seam where
          the tail joins. */}
      <div className="relative bg-background rounded-full px-4 py-1.5">
        <p className="text-sm md:text-base font-medium text-foreground truncate">{children}</p>
        {/* Speech tail — hangs from the bottom-left edge and curves down-left
            toward the avatar. Its base reaches up into the pill so it meets the
            rounded corner wherever it falls. */}
        <svg aria-hidden="true" className="absolute top-[calc(100%-6px)] left-1 w-5 h-[18px]" viewBox="0 -6 20 18">
          <path d="M18 -6V0Q15 8.5 0 11Q6.5 6 5.5 0V-6Z" className="fill-background" />
        </svg>
      </div>
    </div>
  );
}

/** A status in someone's hover card. */
export function StatusLine({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted-foreground italic mt-2 truncate pr-1">{children}</p>;
}

interface StatusEditorViewProps {
  /** One's status as it's shown, or nothing without one. */
  shown?: ReactNode;
  /** The same as text, to edit. */
  text: string;
  /** Publishes it, or takes it back if it's empty. Says whether that worked, having told the user if it didn't. */
  onSave: (text: string) => Promise<boolean>;
  /** Of the row that shows it, and of the form that takes its place. */
  className?: string;
  formClassName?: string;
  /** What stands there without a status. */
  prompt?: ReactNode;
}

/** One's own status in a menu: tapping it edits it in place. */
export function StatusEditorView({ shown, text, onSave, className, formClassName, prompt }: StatusEditorViewProps) {
  const intl = useIntl();
  const { toast } = useToast();
  const [draft, setDraft] = useState<string>();
  const [isPending, setPending] = useState(false);

  const save = async (next: string) => {
    if (isPending) return;
    setPending(true);
    const ok = await onSave(next);
    setPending(false);
    if (!ok) return;
    setDraft(undefined);
    toast({
      title: next
        ? intl.formatMessage({ id: 'sidebar.statusUpdated', defaultMessage: 'Status updated' })
        : intl.formatMessage({ id: 'sidebar.statusCleared', defaultMessage: 'Status cleared' }),
    });
  };

  if (draft === undefined) {
    return (
      <button type="button" onClick={() => setDraft(text)} className={cn('flex items-center text-left text-sm hover:bg-secondary/60 transition-colors', className)}>
        {shown
          ? <span className="truncate text-muted-foreground italic text-xs pr-1">{shown}</span>
          : <span className="text-muted-foreground">{prompt ?? <FormattedMessage id="sidebar.setStatus" defaultMessage="Set a status" />}</span>}
      </button>
    );
  }

  return (
    <div className={cn('space-y-2', formClassName)}>
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value.slice(0, MAX_LENGTH))}
        placeholder={intl.formatMessage({ id: 'sidebar.statusPlaceholder', defaultMessage: 'What are you up to?' })}
        className="h-8 text-base md:text-sm"
        maxLength={MAX_LENGTH}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void save(draft.trim());
          } else if (e.key === 'Escape') {
            // The menu that it's in stays open.
            e.stopPropagation();
            setDraft(undefined);
          }
        }}
      />
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => void save(draft.trim())} disabled={isPending} className="text-xs font-medium text-primary hover:underline disabled:opacity-50">
          {isPending ? <Loader2 className="size-3 animate-spin" /> : <FormattedMessage id="common.save" defaultMessage="Save" />}
        </button>
        {shown && (
          <button type="button" onClick={() => void save('')} disabled={isPending} className="text-xs font-medium text-destructive hover:underline disabled:opacity-50">
            <FormattedMessage id="common.clear" defaultMessage="Clear" />
          </button>
        )}
        <button type="button" onClick={() => setDraft(undefined)} className="text-xs text-muted-foreground hover:underline ml-auto">
          <FormattedMessage id="common.cancel" defaultMessage="Cancel" />
        </button>
      </div>
    </div>
  );
}

export type StatusEditorProps = Pick<StatusEditorViewProps, 'className' | 'formClassName' | 'prompt'>;

/** The status of the Nostr account in use (NIP-38). */
export function StatusEditor(props: StatusEditorProps) {
  const intl = useIntl();
  const { toast } = useToast();
  const { user } = useCurrentUser();
  const { status, tags } = useUserStatus(user?.pubkey);
  const { mutateAsync: publish } = usePublishStatus();
  return (
    <StatusEditorView
      {...props}
      shown={status && <EmojifiedText tags={tags}>{status}</EmojifiedText>}
      text={status ?? ''}
      onSave={(text) => publish({ status: text }).then(() => true, () => {
        toast({ title: intl.formatMessage({ id: 'widgets.status.updateFailed', defaultMessage: 'Failed to update status' }), variant: 'destructive' });
        return false;
      })}
    />
  );
}

/** Someone's status on Nostr, with what it links to. */
export function NostrStatus({ status, url, tags }: { status: string; url: string | null; tags: string[][] }) {
  const text = <EmojifiedText tags={tags}>{status}</EmojifiedText>;
  return url ? <a href={url} target="_blank" rel="noopener noreferrer" className="hover:underline" onClick={(e) => e.stopPropagation()}>{text}</a> : text;
}
