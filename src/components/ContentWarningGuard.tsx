import { useState, type ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import type { NostrEvent } from '@nostrify/nostrify';
import { COVER_DETAIL, RevealCover } from '@/components/RevealCover';
import { useAuthor } from '@/hooks/useAuthor';
import { useContentWarningState, type ContentWarningState } from '@/hooks/useFollowReports';
import { profileName } from '@/lib/getDisplayName';
import { REPORT_TYPE_LABELS } from '@/lib/reportTypeLabels';
import { isBlockedEvent } from '@/lib/blockedTerms';

interface ContentWarningGuardProps {
  /** The Nostr event to check for content-warning tags. */
  event: NostrEvent;
  /** Content that should only render when the warning is dismissed. */
  children: React.ReactNode;
  /** Optional class name for the warning overlay container. */
  className?: string;
}

/**
 * Guards children behind a content-warning overlay based on the user's
 * contentWarningPolicy setting.
 *
 * - "blur": Shows a warning overlay. Children are **not mounted** (and therefore
 *   media is never fetched) until the user explicitly reveals.
 * - "hide": Returns null — the entire post should be hidden by the parent.
 * - "show": Renders children immediately with no overlay.
 *
 * If the event has no content-warning tag, children render normally regardless
 * of the policy setting — unless the user opted in to blurring posts that
 * people they follow reported, and one did (see `useContentWarningState`).
 */
export function ContentWarningGuard({ event, children, className }: ContentWarningGuardProps) {
  const [revealed, setRevealed] = useState(false);
  const author = useAuthor(event.pubkey);
  const warning = useContentWarningState(event);

  // Author is blocked (see isBlockedProfile), or the event has a blocked hashtag
  // (see blockedTerms.ts) — never reveal.
  if (author.data?.blocked || isBlockedEvent(event)) {
    return null;
  }

  // No content warning and no report by a follow — render normally
  if (!warning) {
    return <>{children}</>;
  }

  const { reason, policy } = warning;

  // Policy: always show — ignore the warning
  if (policy === 'show') {
    return <>{children}</>;
  }

  // Policy: hide — parent should filter this out, but as a fallback return null
  if (policy === 'hide') {
    return null;
  }

  // Policy: blur (default) — show overlay until revealed
  if (revealed) {
    return <>{children}</>;
  }

  return (
    <ContentWarningCover
      title={reason === undefined && <FormattedMessage id="contentWarningGuard.reportedTitle" defaultMessage="Reported Post" />}
      onReveal={() => setRevealed(true)}
      className={className}
    >
      <ContentWarningDetails
        warning={warning}
        className={COVER_DETAIL}
        flagged={<FormattedMessage id="contentWarningGuard.flagged" defaultMessage="The author flagged this post as sensitive." />}
      />
    </ContentWarningCover>
  );
}

interface ContentWarningCoverProps {
  /** Instead of "Content Warning". */
  title?: ReactNode;
  /** Why it's covered, in lines set as `COVER_DETAIL`. */
  children: ReactNode;
  onReveal: () => void;
  className?: string;
}

/** What covers a whole post, of either protocol, until the viewer wants to see it. */
export function ContentWarningCover({ title, children, onReveal, className }: ContentWarningCoverProps) {
  return (
    <RevealCover
      icon={ShieldAlert}
      title={title || <FormattedMessage id="contentWarningGuard.title" defaultMessage="Content Warning" />}
      details={children}
      label={<FormattedMessage id="contentWarningGuard.showContent" defaultMessage="Show Content" />}
      onReveal={onReveal}
      className={className}
    >
      <div className="px-4 pt-4 pb-2 space-y-2.5">
        <div className="h-3.5 w-full rounded bg-muted/60" />
        <div className="h-3.5 w-4/5 rounded bg-muted/60" />
        <div className="h-3.5 w-3/5 rounded bg-muted/60" />
      </div>
      <div className="mx-4 mb-4 mt-1 h-32 rounded-lg bg-muted/60" />
    </RevealCover>
  );
}

interface ContentWarningDetailsProps {
  warning: ContentWarningState;
  /** Class for each line. */
  className?: string;
  /** Shown when the author flagged the post without giving a reason. */
  flagged: ReactNode;
}

/**
 * Why a post is covered, one line each: the author's reason (or `flagged`
 * when they gave none) or else the report type, then who reported it.
 */
export function ContentWarningDetails({ warning, className, flagged }: ContentWarningDetailsProps) {
  const intl = useIntl();
  const { reason, report } = warning;
  const reporter = useAuthor(report?.reporters[0]);

  return (
    <>
      {reason ? (
        <p className={className}>
          <FormattedMessage id="contentWarningGuard.reason" defaultMessage="“{reason}”" values={{ reason }} />
        </p>
      ) : reason === '' ? (
        <p className={className}>{flagged}</p>
      ) : report?.type ? (
        <p className={className}>
          <FormattedMessage id="contentWarningGuard.reason" defaultMessage="“{reason}”" values={{ reason: intl.formatMessage(REPORT_TYPE_LABELS[report.type]) }} />
        </p>
      ) : null}
      {report && (
        <p className={className}>
          <FormattedMessage
            id="contentWarningGuard.reportedBy"
            defaultMessage="Reported by {name}{others, plural, =0 {} one { and # other person you follow} other { and # others you follow}}"
            values={{
              name: profileName(reporter.data?.metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' }),
              others: report.reporters.length - 1,
            }}
          />
        </p>
      )}
    </>
  );
}
