import { useRef } from 'react';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';

import { AnkhComposeBox } from '@/ankh/components/AnkhComposeBox';
import { useAnkhUser, useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useCopiedTo } from '@/ankh/hooks/useNostrAccount';
import { useCopiedRecord } from '@/ankh/hooks/useNostrCopies';
import { isRecord } from '@/ankh/lib/subject';
import { useCurrentUser } from '@/hooks/useCurrentUser';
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
 * someone's linked accounts unless they turned that off in settings. Only Ankh
 * can quote or change what's on Ankh.
 */
export function ComposeBox({ replyTo, quotedEvent, edit, mention, onlyNostr, ...props }: ComposeBoxProps) {
  const front = useFrontProtocol();
  const { me } = useAnkhUser();
  const { user } = useCurrentUser();
  // Ankh's composer is the one that posts to both, so it also writes for the Nostr account it copies to.
  const copiedTo = useCopiedTo();
  const toAnkh = front === 'ankh' || (!!user && user.pubkey === copiedTo);
  // On Ankh, a copy's original is what's answered or quoted.
  const answered = useCopiedRecord(isEvent(replyTo) ? replyTo : undefined);
  const passedOn = useCopiedRecord(isEvent(quotedEvent) ? quotedEvent : undefined);
  const carry = useRef<ComposeCarry>({});
  const onlyAnkh = isRecord(quotedEvent) || !!edit || !!mention;
  if (onlyAnkh && !me) return null;
  if (onlyAnkh || (toAnkh && !onlyNostr)) return <AnkhComposeBox {...props} carry={carry} replyTo={answered ?? replyTo} quoted={passedOn ?? quotedEvent} edit={edit} mention={mention} />;
  // `onlyAnkh` left nothing else that this could be.
  if (isRecord(quotedEvent)) return null;
  return <NostrComposeBox {...props} carry={carry} replyTo={replyTo} quotedEvent={quotedEvent} />;
}
