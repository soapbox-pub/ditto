import { useCallback, useState } from 'react';
import { X } from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';
import { FormattedMessage, useIntl } from 'react-intl';

import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';

import { AnkhQuote } from '@/ankh/components/AnkhRecordCard';
import { isRecord } from '@/ankh/lib/subject';
import {
  Dialog,
  DialogTitle,
} from '@/components/ui/dialog';
import { ComposeDialogContent } from '@/components/ComposeDialogContent';
import { PortalContainerProvider } from '@/hooks/usePortalContainer';
import { EmbeddedPost } from '@/components/EmbeddedPost';
import { ComposeBox, type ExternalReplyRoot } from '@/components/ComposeBox';
import { LinkEmbed } from '@/components/LinkEmbed';
import { MountOnOpen } from '@/components/MountOnOpen';
import { cn } from '@/lib/utils';

interface ReplyComposeModalProps {
  /** The event or Ankh record being replied to, a URL for commenting on web content, or a NIP-73 identifier (e.g. `bitcoin:tx:...`, `isbn:...`). When `null`, the modal acts as a "New post" composer. */
  event?: NostrEvent | AnkhRecord | ExternalReplyRoot | null;
  /** The event being quoted (for quote posts). */
  quotedEvent?: NostrEvent | AnkhRecord | null;
  /** An Ankh post of the user's own to change. */
  edit?: AnkhRecord;
  /** Writes only for Nostr, where what's written on Ankh wouldn't show. */
  onlyNostr?: boolean;
  /** Someone on Ankh, by their DID, to start the text with. */
  mention?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a post is successfully published. */
  onSuccess?: () => void;
  /** Pre-filled content for the compose box. */
  initialContent?: string;
  /** Files to upload as attachments as soon as the composer opens. */
  initialFiles?: File[];
  /** Open directly in poll mode. */
  initialMode?: 'post' | 'poll';
  /** Override the modal title. */
  title?: string;
  /** Override the compose box placeholder text. */
  placeholder?: string;
}

/** Mounted on first open: every feed card owns one or more of these. */
export function ReplyComposeModal(props: ReplyComposeModalProps) {
  return (
    <MountOnOpen open={props.open}>
      <ReplyComposeModalImpl {...props} />
    </MountOnOpen>
  );
}

function ReplyComposeModalImpl({ event, quotedEvent, edit, mention, onlyNostr, open, onOpenChange, onSuccess, initialContent, initialFiles, initialMode, title: titleOverride, placeholder: placeholderOverride }: ReplyComposeModalProps) {
  const intl = useIntl();
  const isUrl = event instanceof URL;
  const isExternalId = typeof event === 'string';
  const isExternal = isUrl || isExternalId;
  const isReply = !!event;
  const isQuote = !!quotedEvent;
  const [previewMode, setPreviewMode] = useState(false);
  const [hasPreviewableContent, setHasPreviewableContent] = useState(false);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | undefined>(undefined);

  const isProfileRoot = !isExternal && event instanceof Object && 'kind' in event && event.kind === 0;
  const title = titleOverride ?? (
    initialMode === 'poll'
      ? intl.formatMessage({ id: 'replyCompose.title.poll', defaultMessage: 'New poll' })
      : isExternal
        ? intl.formatMessage({ id: 'replyCompose.title.comment', defaultMessage: 'New comment' })
        : isProfileRoot
          ? intl.formatMessage({ id: 'replyCompose.title.profileComment', defaultMessage: 'Comment on profile' })
          : isReply
            ? intl.formatMessage({ id: 'replyCompose.title.reply', defaultMessage: 'Reply to post' })
            : isQuote
              ? intl.formatMessage({ id: 'replyCompose.title.quote', defaultMessage: 'Quote post' })
              : edit
                ? intl.formatMessage({ id: 'ankh.compose.title.edit', defaultMessage: 'Edit post' })
                : intl.formatMessage({ id: 'replyCompose.title.post', defaultMessage: 'New post' })
  );
  const placeholder = placeholderOverride ?? (
    isExternal
      ? intl.formatMessage({ id: 'replyCompose.placeholder.comment', defaultMessage: 'Write a comment...' })
      : isQuote && !isReply
        ? intl.formatMessage({ id: 'replyCompose.placeholder.quote', defaultMessage: 'Add a comment...' })
        : intl.formatMessage({ id: 'replyCompose.placeholder.post', defaultMessage: "What's on your mind?" })
  );

  const dialogContentRef = useCallback((node: HTMLElement | null) => {
    setPortalContainer(node ?? undefined);
  }, []);

  // Always prevent closing the compose modal by clicking the backdrop overlay.
  // Users must explicitly close via the X button or Escape key.  This prevents
  // accidental content loss from stray taps on mobile or misclicks.
  const handleInteractOutside = useCallback((e: Event) => {
    e.preventDefault();
  }, []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ComposeDialogContent
        ref={dialogContentRef}
        onOpenAutoFocus={(e) => {
          // Prevent Radix from focusing its own first-focusable (the X button).
          e.preventDefault();
          // Immediately focus the textarea — this MUST happen synchronously
          // inside this handler so iOS treats it as part of the original user
          // gesture and raises the virtual keyboard.
          const textarea = (e.currentTarget as HTMLElement).querySelector('textarea');
          if (textarea) {
            textarea.focus();
          }
        }}
        onInteractOutside={handleInteractOutside}
      >
        <PortalContainerProvider value={portalContainer}>
          {/* Header */}
          <div className="flex items-center justify-between px-4 h-12 shrink-0">
            <DialogTitle className="text-base font-semibold">
              {title}
            </DialogTitle>

            <div className="flex items-center gap-2">
              {/* Preview toggle */}
              {hasPreviewableContent && (
                <div className="inline-flex items-center gap-0.5 p-1 bg-muted/50 rounded-lg">
                  <button
                    onClick={() => setPreviewMode(false)}
                    className={cn(
                      "px-3.5 py-1.5 text-xs font-medium rounded-md transition-all motion-safe:active:scale-95",
                      !previewMode 
                        ? "bg-background text-foreground shadow-sm" 
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <FormattedMessage id="replyCompose.edit" defaultMessage="Edit" />
                  </button>
                  <button
                    onClick={() => setPreviewMode(true)}
                    className={cn(
                      "px-3.5 py-1.5 text-xs font-medium rounded-md transition-all motion-safe:active:scale-95",
                      previewMode 
                        ? "bg-background text-foreground shadow-sm" 
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <FormattedMessage id="replyCompose.preview" defaultMessage="Preview" />
                  </button>
                </div>
              )}

              <button
                onClick={() => onOpenChange(false)}
                aria-label={intl.formatMessage({ id: 'replyCompose.close', defaultMessage: 'Close' })}
                className="p-1.5 -mr-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-all motion-safe:active:scale-90"
              >
                <X className="size-5" />
              </button>
            </div>
          </div>

          {/* Embedded original post (reply only, not for quotes), in full and
              scrollable. On phones it's capped at 20% of the *visible*
              viewport (shrinks with the keyboard) so it never squeezes out
              the composer; wider screens give it 40%. */}
          {event && !isQuote && (
            <div className="overflow-y-auto max-h-[calc(var(--visual-viewport-height,100dvh)*0.2)] sm:max-h-[40dvh] shrink-0">
              {isUrl ? (
                <div className="mx-4 mb-2">
                  <LinkEmbed url={event.href} showActions={false} hideImage />
                </div>
              ) : isRecord(event) ? (
                <AnkhQuote uri={uriOf(event)} full className="mx-4 mb-2 p-1" />
              ) : isExternalId ? (
                /* NIP-73 identifier root — no rich preview; the page context already shows it. */
                null
              ) : (
                <EmbeddedPost event={event} className="mx-4 mb-2 p-1" disableHoverCards fullContent />
              )}
            </div>
          )}

          {/* Bluesky disclaimer */}
          {isUrl && /bsky\.(app|social)/.test(event.href) && (
            <div className="mx-4 mb-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 flex items-start gap-2 shrink-0">
              <span className="text-sm leading-relaxed shrink-0" aria-hidden>&#x26A0;&#xFE0F;</span>
              <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
                <FormattedMessage
                  id="replyCompose.blueskyDisclaimer"
                  defaultMessage="People on Bluesky can't see you because they're not actually decentralized."
                />
              </p>
            </div>
          )}

          {/* Compose area — takes remaining space; ComposeBox handles its own scroll */}
          <div className="min-h-0 flex-1 flex flex-col overflow-hidden">
            <ComposeBox
              replyTo={isQuote ? undefined : (event ?? undefined)}
              quotedEvent={quotedEvent ?? undefined}
              edit={edit}
              mention={mention}
              onlyNostr={onlyNostr}
              onSuccess={() => { onOpenChange(false); onSuccess?.(); }}
              placeholder={placeholder}
              forceExpanded
              hideAvatar
              previewMode={previewMode}
              onHasPreviewableContentChange={setHasPreviewableContent}
              initialContent={initialContent}
              initialFiles={initialFiles}
              initialMode={initialMode}
            />
          </div>
        </PortalContainerProvider>
      </ComposeDialogContent>
    </Dialog>
  );
}
