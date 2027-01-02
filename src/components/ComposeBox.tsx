import { useRef } from 'react';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';

import { AnkhComposeBox } from '@/ankh/components/AnkhComposeBox';
import { useAnkhUser, useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useAnkhVersion, useNostrVersion } from '@/ankh/hooks/useNostrCopies';
import { isRecord } from '@/ankh/lib/subject';
import type { ComposeCarry, ComposeLayoutProps } from '@/components/ComposeView';
import { NostrComposeBox, type ExternalReplyRoot } from '@/components/NostrComposeBox';

export type { ExternalReplyRoot };

const isEvent = (x: ComposeBoxProps['replyTo']): x is NostrEvent => typeof x === 'object' && !(x instanceof URL) && !isRecord(x);

interface ComposeBoxProps extends Omit<ComposeLayoutProps, 'carry'> {
  onSuccess?: () => void;
  /** What's being replied to: a Nostr event, an Ankh record, a URL or a NIP-73 identifier. */
  replyTo?: NostrEvent | AnkhRecord | ExternalReplyRoot;
  /** What's being quoted. It shows embedded below the text. */
  quotedEvent?: NostrEvent | AnkhRecord;
  /** An Ankh post of the user's own to change, instead of writing a new one. */
  edit?: AnkhRecord;
  /** Writes only for Nostr, where what's written on Ankh wouldn't show. */
  onlyNostr?: boolean;
  /** Someone on Ankh, by their DID, to start the text with. */
  mention?: string;
}

/**
 * The composer. It writes for the account that's in front, and for both of
 * someone's linked accounts unless they turned that off in settings. What's only
 * on Ankh is quoted and changed there, and answered there by whoever can.
 */
export function ComposeBox({ replyTo, quotedEvent, edit, mention, onlyNostr, ...props }: ComposeBoxProps) {
  const front = useFrontProtocol();
  const { me } = useAnkhUser();
  // What's on both networks is answered and quoted on the one that's in front.
  const answered = useAnkhVersion(front === 'ankh' && isEvent(replyTo) ? replyTo : undefined);
  const passedOn = useAnkhVersion(front === 'ankh' && isEvent(quotedEvent) ? quotedEvent : undefined);
  const answeredOnNostr = useNostrVersion(front === 'nostr' && isRecord(replyTo) ? replyTo : undefined);
  const carry = useRef<ComposeCarry>({});
  const onlyAnkh = isRecord(quotedEvent) || !!edit || !!mention;
  if (onlyAnkh && !me) return null;
  const isAnswerOnAnkh = isRecord(replyTo) && !!me && !answeredOnNostr;
  if (onlyAnkh || isAnswerOnAnkh || (front === 'ankh' && !onlyNostr)) {
    return <AnkhComposeBox {...props} carry={carry} replyTo={answered ?? replyTo} quoted={passedOn ?? quotedEvent} edit={edit} mention={mention} />;
  }
  // `onlyAnkh` left nothing else that this could be.
  if (isRecord(quotedEvent)) return null;
  return <NostrComposeBox {...props} onlyNostr={onlyNostr} carry={carry} replyTo={replyTo} quotedEvent={quotedEvent} />;
}
