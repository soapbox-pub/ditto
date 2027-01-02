// What's never shown of Ankh records, and what's covered up as the user set it:
// content warnings, and media from people they don't follow.

import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import type { ReactNode } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';

import { ContentWarningCover } from '@/components/ContentWarningGuard';
import { MediaGateScope } from '@/components/MediaGate';
import { COVER_DETAIL } from '@/components/RevealCover';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useStrangerMediaGate } from '@/hooks/useStrangerMediaGate';
import { revealMedia, useMediaRevealed } from '@/lib/revealedMedia';

import { useAnkhUser } from '../hooks/useAnkh';
import { useMyAnkhFollows } from '../hooks/useAnkhFollows';
import { useAnkhProfile } from '../hooks/useAnkhRecords';
import { useNostrLink } from '../hooks/useNostrLinks';
import { isBlockedRecord } from '../lib/blocked';
import { warningOf } from '../lib/bodies';

/** What labels say they warn of. `sensitive` says no more than that it's to be covered. */
const labels = defineMessages({
  'spoiler': { id: 'ankh.label.spoiler', defaultMessage: 'Spoiler' },
  'graphic-media': { id: 'ankh.label.graphic', defaultMessage: 'Violence or injury' },
  'nudity': { id: 'ankh.label.nudity', defaultMessage: 'Nudity' },
  'sexual': { id: 'ankh.label.sexual', defaultMessage: 'Sexual' },
  'porn': { id: 'ankh.label.porn', defaultMessage: 'Sexually explicit' },
});

/** Whether a record is never shown, for what its author's profile says or for its hashtags. */
export function useIsBlocked(record: AnkhRecord | null | undefined): boolean {
  const { blocked } = useAnkhProfile(record?.author);
  return blocked || (!!record && isBlockedRecord(record));
}

/** What a record's author warned of, and whether to cover it or leave it out, for a reader who wants either. */
export function useAnkhWarning(record: AnkhRecord | null | undefined): { label: string; policy: 'blur' | 'hide' } | undefined {
  const { config } = useAppContext();
  const { me } = useAnkhUser();
  const label = record && warningOf(record);
  const policy = config.contentWarningPolicy;
  return label && policy !== 'show' && record.author !== me ? { label, policy } : undefined;
}

/** Covers a record that its author labelled, as the user set it. */
export function AnkhWarning({ record, quoted, children }: { record: AnkhRecord; quoted?: boolean; children: ReactNode }) {
  const intl = useIntl();
  const warning = useAnkhWarning(record);
  const id = `ankh-warning:${record.id}`;
  const revealed = useMediaRevealed(id);
  if (!warning || revealed) return <>{children}</>;
  if (warning.policy === 'hide') return null;
  const label = warning.label in labels ? labels[warning.label as keyof typeof labels] : undefined;
  const reason = label && intl.formatMessage(label);
  if (quoted) {
    return (
      <p className="text-xs text-muted-foreground italic">
        {reason
          ? <FormattedMessage id="embeddedNote.contentWarningReason" defaultMessage="Content warning “{reason}”" values={{ reason }} />
          : <FormattedMessage id="embeddedNote.contentWarning" defaultMessage="Content warning" />}
      </p>
    );
  }
  return (
    <ContentWarningCover onReveal={() => revealMedia(id)}>
      <p className={COVER_DETAIL}>
        {reason
          ? <FormattedMessage id="contentWarningGuard.reason" defaultMessage="“{reason}”" values={{ reason }} />
          : <FormattedMessage id="contentWarningGuard.flagged" defaultMessage="The author flagged this post as sensitive." />}
      </p>
    </ContentWarningCover>
  );
}

/** Whether the reader follows someone on neither network, and wants no pictures from such people. */
function useIsHeld(author: string): boolean {
  const { config } = useAppContext();
  const { me } = useAnkhUser();
  const { user } = useCurrentUser();
  const isOn = config.hideMediaFromStrangers && (!!me || !!user);
  const { identities } = useMyAnkhFollows();
  const { link } = useNostrLink(isOn && user ? author : undefined);
  const isStrangerOnNostr = useStrangerMediaGate(link?.pubkey ?? '');
  if (!isOn || author === me || identities.includes(author)) return false;
  return !link || isStrangerOnNostr;
}

/** Has what shows a record's pictures, videos and sounds in it hold them back, for those who asked for that. */
export function AnkhMediaScope({ record, children }: { record: AnkhRecord; children: ReactNode }) {
  return <MediaGateScope held={useIsHeld(record.author)} id={record.id}>{children}</MediaGateScope>;
}
