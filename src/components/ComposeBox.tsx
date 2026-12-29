import { useRef } from 'react';
import type { AnkhRecord } from '@ankh/ref/record';
import type { NostrEvent } from '@nostrify/nostrify';

import { AnkhComposeBox } from '@/ankh/components/AnkhComposeBox';
import { useAnkhUser, useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { isRecord } from '@/ankh/lib/subject';
import type { ComposeCarry, ComposeLayoutProps } from '@/components/ComposeView';
import { NostrComposeBox, type ExternalReplyRoot } from '@/components/NostrComposeBox';

export type { ExternalReplyRoot };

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
 * The composer. It writes for the account that's in front, except that only
 * Ankh can answer, quote or change what's on Ankh.
 */
export function ComposeBox({ replyTo, quotedEvent, edit, mention, onlyNostr, ...props }: ComposeBoxProps) {
  const front = useFrontProtocol();
  const { me } = useAnkhUser();
  const carry = useRef<ComposeCarry>({});
  const onlyAnkh = isRecord(replyTo) || isRecord(quotedEvent) || !!edit || !!mention;
  if (onlyAnkh && !me) return null;
  if (onlyAnkh || (front === 'ankh' && !onlyNostr)) return <AnkhComposeBox {...props} carry={carry} replyTo={replyTo} quoted={quotedEvent} edit={edit} mention={mention} />;
  // `onlyAnkh` left nothing else that these could be.
  if (isRecord(replyTo) || isRecord(quotedEvent)) return null;
  return <NostrComposeBox {...props} canSwitch={!onlyNostr} carry={carry} replyTo={replyTo} quotedEvent={quotedEvent} />;
}
