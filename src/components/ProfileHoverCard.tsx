import { profileName } from '@/lib/getDisplayName';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { Link } from 'react-router-dom';
import * as nip19 from '@/lib/nip19';
import { FormattedMessage, useIntl } from 'react-intl';
import { useQueryClient } from '@tanstack/react-query';
import { AnchoredPopover } from '@/components/AnchoredPopover';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { FallbackImage } from '@/components/FallbackImage';
import { getAvatarShape } from '@/lib/avatarShape';
import { ExternalFavicon } from '@/components/ExternalFavicon';
import { EmojifiedText } from '@/components/CustomEmoji';
import { BioContent } from '@/components/BioContent';
import { useAuthor } from '@/hooks/useAuthor';
import { NostrStatus, StatusLine } from '@/components/UserStatus';
import { useUserStatus } from '@/hooks/useUserStatus';
import { formatNip05Display, getNip05Domain } from '@/lib/nip05';
import { useNip05Verify } from '@/hooks/useNip05Verify';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { FollowButton } from '@/components/FollowButton';
import { BadgeThumbnail } from '@/components/BadgeThumbnail';
import { StreakBadge } from '@/components/StreakBadge';
import { useVerifiedProfileBadges } from '@/hooks/useVerifiedProfileBadges';
import { useBadgeDefinitions } from '@/hooks/useBadgeDefinitions';

interface ProfileHoverCardProps {
  pubkey: string;
  children: React.ReactNode;
  /** If true, the trigger element won't be wrapped in anything extra */
  asChild?: boolean;
}

/**
 * Inner content component — mounts only when the hover card is open.
 * Triggers a background refetch of the author's profile on mount.
 */
function ProfileHoverCardBody({ pubkey }: { pubkey: string }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileUrl = useProfileUrl(pubkey, metadata);
  const nip05 = metadata?.nip05;
  const nip05Domain = getNip05Domain(nip05);
  const { data: nip05Verified } = useNip05Verify(nip05, pubkey);
  const nip05Display = nip05Verified && nip05 ? formatNip05Display(nip05) : undefined;
  const { status: userStatus, url: statusUrl, tags: statusTags } = useUserStatus(pubkey);
  const { refs: badgeRefs } = useVerifiedProfileBadges(pubkey);
  const firstFive = badgeRefs.slice(0, 5);
  const { badgeMap } = useBadgeDefinitions(firstFive);

  useEffect(() => {
    queryClient.refetchQueries({ queryKey: ['author', pubkey] });
  }, [pubkey, queryClient]);

  return (
    <ProfileHoverCardView
      profileUrl={profileUrl}
      banner={(
        <FallbackImage
          src={metadata?.banner}
          imeta={author.data?.imeta?.banner}
          className="w-full h-full object-cover"
          loading="lazy"
          decoding="async"
        />
      )}
      followButton={<FollowButton pubkey={pubkey} size="sm" />}
      avatar={(
        <Avatar shape={avatarShape} outlined className="size-16">
          <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-lg">
            <AvatarInitial name={displayName} id={pubkey} />
          </AvatarFallback>
        </Avatar>
      )}
      name={author.data?.event ? (
        <EmojifiedText tags={author.data.event.tags}>{displayName}</EmojifiedText>
      ) : displayName}
      handle={nip05Display && (
        <>
          <span className="truncate">@{nip05Display}</span>
          {nip05Domain && (
            <ExternalFavicon url={`https://${nip05Domain}`} size={14} className="shrink-0" />
          )}
        </>
      )}
      bio={metadata?.about && <BioContent tags={author.data?.event?.tags}>{metadata.about}</BioContent>}
      status={userStatus && <NostrStatus status={userStatus} url={statusUrl} tags={statusTags} />}
      footer={badgeRefs.length > 0 && (
        <div className="flex items-center gap-1.5 mt-2">
          {firstFive.map((ref) => {
            const badge = badgeMap.get(ref.aTag);
            if (!badge) return null;
            return (
              <Link
                key={ref.aTag}
                to={`/${nip19.naddrEncode({ kind: 30009, pubkey: ref.pubkey, identifier: ref.identifier })}`}
                onClick={(e) => e.stopPropagation()}
              >
                <BadgeThumbnail badge={badge} size={28} />
              </Link>
            );
          })}
          {badgeRefs.length > 5 && (
            <span className="text-[10px] text-muted-foreground font-medium">+{badgeRefs.length - 5}</span>
          )}
        </div>
      )}
    >
      {metadata?.bot && (
        <span
          className="text-xs text-primary mt-1 inline-block"
          title={intl.formatMessage({ id: 'profileHoverCard.botAccount', defaultMessage: 'Bot account' })}
        >
          <FormattedMessage id="profileHoverCard.bot" defaultMessage="Bot" />
        </span>
      )}

      <StreakBadge pubkey={pubkey} tooltip={false} className="flex mt-1" />
    </ProfileHoverCardView>
  );
}

interface ProfileHoverCardViewProps {
  profileUrl: string;
  /** Fills the strip at the top. */
  banner?: React.ReactNode;
  followButton: React.ReactNode;
  /** Outlined, and 64 pixels wide. */
  avatar: React.ReactNode;
  name: React.ReactNode;
  /** What tells them from others of that name. */
  handle?: React.ReactNode;
  bio?: React.ReactNode;
  status?: React.ReactNode;
  /** Below everything else. */
  footer?: React.ReactNode;
  /** What else there is to say of them before their bio. */
  children?: React.ReactNode;
}

/** What a hover card shows of someone, on either protocol. */
export function ProfileHoverCardView({ profileUrl, banner, followButton, avatar, name, handle, bio, status, footer, children }: ProfileHoverCardViewProps) {
  return (
    <>
      <div className="h-16 bg-secondary relative">
        {banner}
        <div className="absolute top-2 right-2">{followButton}</div>
      </div>

      <div className="px-4 pb-4">
        {/* Avatar overlapping the banner */}
        <div className="relative w-fit -mt-8 mb-2">
          <Link to={profileUrl} onClick={(e) => e.stopPropagation()}>{avatar}</Link>
        </div>

        <Link
          to={profileUrl}
          className="font-bold text-[15px] hover:underline block truncate"
          onClick={(e) => e.stopPropagation()}
        >
          {name}
        </Link>
        {handle && <div className="flex items-center gap-1 text-sm text-muted-foreground mt-0.5">{handle}</div>}
        {children}
        {bio && <p dir="auto" className="text-sm text-muted-foreground mt-2 whitespace-pre-wrap break-words line-clamp-3">{bio}</p>}
        {status && <StatusLine>{status}</StatusLine>}
        {footer}
      </div>
    </>
  );
}

/** Hover intent before the card opens, and grace period before it closes. */
const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 150;

/**
 * Wraps any element with a hover card that shows a profile preview.
 * Shows avatar, display name, NIP-05, and bio on hover.
 *
 * Not a Radix HoverCard: a feed card carries two or more of these (avatar,
 * name, mentions), and a HoverCard root around each trigger mounts a popper,
 * an anchor that re-renders to register itself, and presence tracking, for
 * cards that are almost never hovered. Here the trigger stays a bare element
 * and the card is an {@link AnchoredPopover} built on first hover. The hover
 * semantics are HoverCard's: open after a delay on pointer enter (not touch)
 * or keyboard focus, stay open while the pointer is over the card, close
 * after a grace period, and never move focus.
 */
export function ProfileHoverCard({ pubkey, children, asChild }: ProfileHoverCardProps) {
  return <HoverCardTrigger card={<ProfileHoverCardBody pubkey={pubkey} />} asChild={asChild}>{children}</HoverCardTrigger>;
}

/** The same for any protocol's people: `card` mounts when it opens. */
export function HoverCardTrigger({ card, children, asChild }: Omit<ProfileHoverCardProps, 'pubkey'> & { card: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const schedule = useCallback((next: boolean) => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setOpen(next), next ? OPEN_DELAY_MS : CLOSE_DELAY_MS);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const onPointerEnter = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') schedule(true);
  };
  const onPointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') schedule(false);
  };

  return (
    <>
      <Slot
        ref={anchorRef}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        // Keyboard focus only: a tap focuses a link too, and on touch the
        // card would pop up over the page the tap is navigating to.
        onFocus={(e: React.FocusEvent<HTMLElement>) => {
          if (e.currentTarget.matches(':focus-visible')) schedule(true);
        }}
        onBlur={() => schedule(false)}
      >
        {asChild ? children : <a>{children}</a>}
      </Slot>
      <AnchoredPopover
        open={open}
        onOpenChange={(next) => {
          clearTimeout(timerRef.current);
          setOpen(next);
        }}
        anchorRef={anchorRef}
        side="bottom"
        align="start"
        sideOffset={8}
        className="w-72 p-0 rounded-2xl overflow-hidden border border-border-subtle shadow-xl"
        onClick={(e) => e.stopPropagation()}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {card}
      </AnchoredPopover>
    </>
  );
}
