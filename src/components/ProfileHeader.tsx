// What the top of somebody's page is made of, on either protocol.

import { Loader2, MoreHorizontal } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatNumber } from '@/lib/formatNumber';
import { cn } from '@/lib/utils';

interface BannerProps {
  /** The picture, if there's one. */
  children?: ReactNode;
  /** What lies over it, such as buttons. */
  over?: ReactNode;
  className?: string;
}

/** What's there instead of a picture. */
export function BannerGradient() {
  return <div className="absolute inset-0 bg-gradient-to-br from-accent/10 via-transparent to-primary/5" />;
}

/** A banner that ends in a planet's horizon. Its height is up to whoever shows it. */
export function HorizonBanner({ children = <BannerGradient />, over, className }: BannerProps) {
  return (
    <div className={cn('planet-horizon-banner relative', className)}>
      <div className="planet-horizon bg-secondary">{children}</div>
      <svg className="planet-horizon-rim pointer-events-none" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0Q50 2 100 0" fill="none" className="stroke-primary/45" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      {over}
    </div>
  );
}

/** The one on their page. Pulling the page down to refresh it stretches and blurs this, and scrolling lets it drift (see `useProfileHeader`). */
export function ProfileBanner({ children = <BannerGradient />, over }: Omit<BannerProps, 'className'>) {
  return (
    <HorizonBanner
      className="profile-banner ptr-follow"
      over={(
        <>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 top-mobile-bar flex items-center justify-center sidebar:hidden" aria-hidden="true">
            <div
              className="ptr-follow flex items-center justify-center size-9 rounded-full bg-background/70 backdrop-blur-sm shadow-sm"
              style={{
                opacity: 'var(--ptr-progress)',
                transform: 'scale(calc(0.5 + var(--ptr-progress) * 0.5)) rotate(calc(var(--ptr-progress) * 270deg))',
              }}
            >
              <Loader2 className="size-4 text-primary group-data-[ptr=refreshing]/ptr:animate-spin" />
            </div>
          </div>
          {over}
        </>
      )}
    >
      <div className="profile-banner-scroll absolute inset-0">
        <div className="profile-banner-pull ptr-follow absolute inset-0">{children}</div>
      </div>
    </HorizonBanner>
  );
}

interface ProfileTopRowProps {
  avatar: ReactNode;
  /** To look at their picture, if they have one. */
  onOpenAvatar?: () => void;
  /** What's on top of the avatar. */
  hat?: ReactNode;
  /** In a `<StatusBubble>`. */
  status?: ReactNode;
  /** What can be done with them: a row of buttons. */
  children: ReactNode;
}

/** The avatar, over the edge of the banner, and the buttons across from it. The banner is still clicked between them. */
export function ProfileTopRow({ avatar, onOpenAvatar, hat, status, children }: ProfileTopRowProps) {
  const intl = useIntl();
  return (
    <div className="pointer-events-none relative flex justify-between items-start -mt-12 md:-mt-16 mb-3 *:pointer-events-auto">
      <div className="relative">
        {/* Shrinks towards its bottom-left corner as the page scrolls */}
        <div className="profile-avatar-shrink relative">
          <button
            type="button"
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-full"
            onClick={onOpenAvatar}
            disabled={!onOpenAvatar}
            aria-label={intl.formatMessage({ id: 'profile.viewAvatar', defaultMessage: 'View avatar' })}
          >
            {avatar}
          </button>
          {hat}
        </div>
        {status}
      </div>
      <div className="flex items-center gap-2 mt-14 md:mt-20">{children}</div>
    </div>
  );
}

export function ProfileMoreButton({ onClick }: { onClick: () => void }) {
  const intl = useIntl();
  const label = intl.formatMessage({ id: 'profile.moreOptions', defaultMessage: 'More options' });
  return <Button variant="outline" size="icon" className="rounded-full size-10" onClick={onClick} title={label} aria-label={label}><MoreHorizontal className="size-5" /></Button>;
}

/** To where one's own profile is edited. */
export function ProfileEditButton({ to }: { to: string }) {
  return (
    <Button asChild variant="outline" className="rounded-full font-bold">
      <Link to={to}><FormattedMessage id="profile.editProfile" defaultMessage="Edit profile" /></Link>
    </Button>
  );
}

interface ProfileNameProps {
  /** From `useProfileHeader`. */
  nameRef: Ref<HTMLHeadingElement>;
  /** Whether the page is painted in a theme of theirs, which may have a font for it. */
  isThemed: boolean;
  /** What they are to the reader, in a few words. */
  note?: ReactNode;
  children: ReactNode;
}

export function ProfileName({ nameRef, isThemed, note, children }: ProfileNameProps) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <h1 ref={nameRef} className="text-xl font-bold truncate" style={isThemed ? { fontFamily: 'var(--title-font-family)' } : undefined}>{children}</h1>
      {note}
    </div>
  );
}

/** Beside the name of someone who follows the reader. */
export function FollowsYou() {
  return (
    <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
      <FormattedMessage id="profile.followsYou" defaultMessage="Follows you" />
    </span>
  );
}

/** The row of `<ProfileStat>`s. */
export function ProfileStats({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 empty:hidden">{children}</div>;
}

interface ProfileStatProps {
  count: number;
  /** What's counted. */
  children: ReactNode;
  title?: string;
  /** Where the list of them is, or what shows it. */
  to?: string;
  onClick?: () => void;
}

/** How many followers they have, and such. It's left out while there are none. */
export function ProfileStat({ count, children, title, to, onClick }: ProfileStatProps) {
  if (count === 0) return null;
  const className = 'flex items-center gap-1 hover:opacity-80 transition-opacity';
  const content = (
    <>
      <span className="text-sm font-bold tabular-nums text-primary">{formatNumber(count)}</span>
      <span className="text-sm text-muted-foreground">{children}</span>
    </>
  );
  return to
    ? <Link to={to} className={className} title={title}>{content}</Link>
    : <button type="button" className={className} onClick={onClick} title={title}>{content}</button>;
}

/** What's below the banner, until it's known who they are. */
export function ProfileInfoSkeleton() {
  return (
    <>
      <div className="relative flex justify-between items-start -mt-12 md:-mt-16 mb-3">
        <Skeleton className="size-24 md:size-32 rounded-full border-4 border-background" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-full mt-2" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    </>
  );
}

/** The whole top of the page, until it's known whose it is. */
export function ProfileHeaderSkeleton() {
  return (
    <>
      <HorizonBanner className="profile-banner"><Skeleton className="size-full rounded-none" /></HorizonBanner>
      <div className="px-4 pb-4"><ProfileInfoSkeleton /></div>
    </>
  );
}

interface ProfileMenuViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A `<ProfileMenuHeaderView>`. */
  header: ReactNode;
  children: ReactNode;
}

/** The menu on somebody's page: who it's about, and what can be done with them. */
export function ProfileMenuView({ open, onOpenChange, header, children }: ProfileMenuViewProps) {
  return (
    <AdaptiveDialog open={open} onOpenChange={onOpenChange}>
      <AdaptiveDialogContent className="max-w-md max-h-[85dvh] p-0 rounded-2xl [&>button]:hidden" overlayScrollbar aria-describedby={undefined}>
        <AdaptiveDialogTitle className="sr-only">
          <FormattedMessage id="profile.menu.title" defaultMessage="Profile options" />
        </AdaptiveDialogTitle>
        {/* Its banner is flush with the sheet's top and sides, like the post menu's post preview. */}
        <div className="pb-4">{header}</div>
        {children}
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

interface ProfileMenuHeaderViewProps {
  banner?: ReactNode;
  /** As wide as the class that it's given. */
  avatar: ReactNode;
  name: ReactNode;
  /** What they're called by programs, such as a NIP-05 address. */
  address?: ReactNode;
}

/** Whom the menu on somebody's page is about, laid out as the top of the page is. */
export function ProfileMenuHeaderView({ banner, avatar, name, address }: ProfileMenuHeaderViewProps) {
  return (
    <div>
      <HorizonBanner className="h-24">{banner}</HorizonBanner>
      <div className="relative -mt-10 px-4">
        {avatar}
        <div className="mt-2 flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-lg font-bold">{name}</span>
          {address}
        </div>
      </div>
    </div>
  );
}
