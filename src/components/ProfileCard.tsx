import { profileName } from '@/lib/getDisplayName';
import React, { useEffect, useMemo, useState } from 'react';
import type { NostrMetadata } from '@nostrify/nostrify';
import { FormattedMessage, useIntl } from 'react-intl';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { type AvatarShape, isValidAvatarShape, isEmoji, getAvatarMaskUrlAsync, shapedAvatarBorderStyle } from '@/lib/avatarShape';
import { CheckCircle2, Pencil, Plus, ImagePlus, SmilePlus, X as XIcon } from 'lucide-react';
import { AvatarShapePicker } from '@/components/AvatarShapePicker';
import { BioContent } from '@/components/BioContent';
import { FallbackImage } from '@/components/FallbackImage';
import { cn } from '@/lib/utils';
import { getNip05Domain, formatNip05Display } from '@/lib/nip05';
import { useNip05Verify } from '@/hooks/useNip05Verify';
import { ExternalFavicon } from '@/components/ExternalFavicon';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { useVerifiedProfileBadges } from '@/hooks/useVerifiedProfileBadges';
import { useBadgeDefinitions } from '@/hooks/useBadgeDefinitions';
import { BadgeShowcaseGrid } from '@/components/BadgeShowcaseGrid';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { sanitizeCssUrl } from '@/lib/sanitizeUrl';
import type { ProfileImeta } from '@/lib/profileImeta';
import type { ProfileImageField } from '@/hooks/useProfileImagePicker';

/** Shared classes for all editable fields — static muted bg when idle, border on hover/focus */
const editableBase = [
  'rounded-lg px-2',
  'border-2 border-transparent',
  'bg-muted/40',
  'hover:bg-muted/60 hover:border-border',
  'focus:bg-transparent focus:border-primary',
  'transition-colors duration-150',
  'placeholder:text-muted-foreground/40',
  'outline-none',
].join(' ');

function EditableInput({
  value,
  placeholder,
  maxLength,
  onChange,
  className,
}: {
  value: string;
  placeholder: string;
  maxLength?: number;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
      className={cn(editableBase, 'w-full min-w-0 py-0.5', className)}
    />
  );
}

function EditableTextarea({
  value,
  placeholder,
  maxLength,
  onChange,
  className,
}: {
  value: string;
  placeholder: string;
  maxLength?: number;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <textarea
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      maxLength={maxLength}
      onChange={(e) => {
        onChange(e.target.value);
        e.target.style.height = 'auto';
        e.target.style.height = e.target.scrollHeight + 'px';
      }}
      onFocus={(e) => {
        e.target.style.height = 'auto';
        e.target.style.height = e.target.scrollHeight + 'px';
      }}
      rows={1}
      className={cn(editableBase, 'w-full min-w-0 py-1 resize-none overflow-hidden text-base md:text-sm text-muted-foreground leading-relaxed', className)}
    />
  );
}

export interface ProfileCardProps {
  pubkey?: string;
  metadata: Partial<NostrMetadata>;
  /** The kind 0's imeta for `picture` and `banner`. Entries for edited URLs are ignored. */
  imeta?: ProfileImeta;
  /** Makes the card one to edit. Gets what the user changed, where an empty `picture` or `shape` is one they removed. */
  onChange?: (patch: Partial<NostrMetadata>) => void;
  /** Called to have a picture chosen (see `useProfileImagePicker`). */
  onPickImage?: (field: ProfileImageField) => void;
  /** The most characters that the name and the bio may have. */
  limits?: { name: number; about: number };
  /** Show NIP-05 row (default true) */
  showNip05?: boolean;
  /** Hold the banner behind the surrounding post's MediaGate (profile-update posts). */
  gated?: boolean;
}

/** A profile as others see it, which its owner can edit right there, on either network. */
export function ProfileCard({
  pubkey,
  metadata,
  imeta,
  onChange,
  onPickImage,
  limits,
  showNip05 = true,
  gated,
}: ProfileCardProps) {
  const intl = useIntl();
  const editable = !!onChange;
  const [nip05Focused, setNip05Focused] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);

  const { user } = useCurrentUser();
  const isOwnProfile = !!pubkey && !!user && pubkey === user.pubkey;
  const { refs: badgeRefs, isLoading: badgesLoading } = useVerifiedProfileBadges(pubkey);
  const { badgeMap, isLoading: defsLoading } = useBadgeDefinitions(badgeRefs);

  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const patch = (key: keyof NostrMetadata) => (v: string) => onChange?.({ [key]: v });

  const bannerUrl = sanitizeCssUrl(metadata.banner);

  // Read shape from metadata (it's a custom property passed through the loose schema)
  const rawShape = metadata.shape;
  const shape: AvatarShape | undefined = isValidAvatarShape(rawShape) ? rawShape : undefined;
  const isEmojiShape = !!shape && isEmoji(shape);
  const hasCustomShape = isEmojiShape;

  // State for async-loaded mask URL for the hover overlay
  const [overlayMaskUrl, setOverlayMaskUrl] = useState<string>('');

  // Load mask URL asynchronously when shape changes
  useEffect(() => {
    if (!hasCustomShape || !shape) {
      setOverlayMaskUrl('');
      return;
    }

    let cancelled = false;
    getAvatarMaskUrlAsync(shape).then((url) => {
      if (!cancelled) {
        setOverlayMaskUrl(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [hasCustomShape, shape]);

  // Memoized mask style for the hover overlay on shaped avatars
  const overlayMaskStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (!overlayMaskUrl) return undefined;
    return {
      WebkitMaskImage: `url(${overlayMaskUrl})`,
      maskImage: `url(${overlayMaskUrl})`,
      WebkitMaskSize: 'contain',
      maskSize: 'contain' as string,
      WebkitMaskRepeat: 'no-repeat',
      maskRepeat: 'no-repeat' as string,
      WebkitMaskPosition: 'center',
      maskPosition: 'center' as string,
    };
  }, [overlayMaskUrl]);

  const Banner = editable ? 'button' : 'div';

  const nip05 = metadata.nip05;
  const nip05Domain = nip05 ? getNip05Domain(nip05) : undefined;
  // The check is a trust mark: draw it only once the identifier resolves to
  // this pubkey. Unverified (or still verifying) identifiers render as plain
  // text. Skipped while editing, where the value is the user's draft.
  const { data: nip05Verified } = useNip05Verify(
    showNip05 && !editable ? nip05 : undefined,
    pubkey,
  );

  return (
    <div className="bg-card border border-border-subtle rounded-xl overflow-hidden">

      {/* Banner */}
      <Banner
        className={cn('relative block w-full h-36 bg-secondary', editable && 'group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring')}
        {...(editable && { type: 'button', onClick: () => onPickImage?.('banner') })}
      >
        {/* An <img> rather than a CSS background so a dead Blossom server can
            be detected and the banner walked to a mirror. */}
        <FallbackImage src={bannerUrl} imeta={imeta?.banner} gated={gated} className="absolute inset-0 size-full object-cover" />
        {!metadata.banner && <div className="absolute inset-0 bg-gradient-to-br from-accent/10 via-transparent to-primary/5" />}
        {editable && !metadata.banner && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Plus className="size-6 text-muted-foreground" strokeWidth={4} />
          </div>
        )}
        {editable && (
          <>
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
              <span className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 text-white text-xs font-medium bg-black/50 rounded-full px-3 py-1.5 backdrop-blur-sm">
                <Pencil className="size-3.5" /> {metadata.banner
                  ? <FormattedMessage id="profileCard.changeBanner" defaultMessage="Change banner" />
                  : <FormattedMessage id="profileCard.addBanner" defaultMessage="Add banner" />}
              </span>
            </div>
            {metadata.banner && (
              <div className="absolute bottom-2 right-2 size-7 rounded-full bg-background border border-border shadow-sm flex items-center justify-center transition-opacity">
                <Pencil className="size-3.5 text-muted-foreground" />
              </div>
            )}
          </>
        )}
      </Banner>

      {/* Profile info */}
      <div className="px-4 pb-4">

        {/* Avatar */}
        <div className="flex justify-between items-start -mt-12 mb-3">
          {editable ? (
            <Popover open={emojiPickerOpen} onOpenChange={setEmojiPickerOpen}>
              <PopoverAnchor asChild>
                <div className="shrink-0">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={intl.formatMessage({ id: 'profileCard.changeAvatar', defaultMessage: 'Change avatar' })}
                        className="relative shrink-0 cursor-pointer group rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div style={hasCustomShape ? shapedAvatarBorderStyle : undefined}>
                          <Avatar shape={shape} className={cn("shadow-sm", hasCustomShape ? "size-[88px]" : "size-24 border-4 border-background")}>
                            <AvatarImage src={metadata.picture} imeta={imeta?.picture} alt={displayName} className="object-cover" />
                            <AvatarFallback className="bg-primary/20 text-primary text-2xl font-bold">
                              {metadata.picture ? <AvatarInitial name={displayName} id={pubkey} /> : <Plus className="size-8 text-muted-foreground" strokeWidth={4} />}
                            </AvatarFallback>
                          </Avatar>
                        </div>
                        <div
                          className={cn(
                            'absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex items-center justify-center',
                            !hasCustomShape && 'rounded-full',
                          )}
                          style={overlayMaskStyle}
                        >
                          <Pencil className="size-6 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                        </div>
                        {metadata.picture && (
                          <div className="absolute bottom-0 right-0 size-7 rounded-full bg-background border border-border shadow-sm flex items-center justify-center transition-opacity">
                            <Pencil className="size-3.5 text-muted-foreground" />
                          </div>
                        )}
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" sideOffset={6}>
                      <DropdownMenuItem onClick={() => onPickImage?.('picture')}>
                        <ImagePlus className="size-4 mr-2" />
                        <FormattedMessage id="profileCard.changeAvatar" defaultMessage="Change avatar" />
                      </DropdownMenuItem>
                      {/*
                       * Defer opening the popover until after the menu has
                       * fully closed. The menu restores focus to its trigger
                       * on close — if the popover is already open, its
                       * dismissable layer sees that as focus moving outside
                       * and instantly closes it. A microtask is too early;
                       * a macrotask runs after the menu's cleanup.
                       */}
                      <DropdownMenuItem onClick={() => setTimeout(() => setEmojiPickerOpen(true), 0)}>
                        <SmilePlus className="size-4 mr-2" />
                        <FormattedMessage id="profileCard.setAvatarShape" defaultMessage="Set avatar shape" />
                      </DropdownMenuItem>
                      {metadata.picture && (
                        <DropdownMenuItem onClick={() => onChange({ picture: '' })} className="text-destructive focus:text-destructive">
                          <XIcon className="size-4 mr-2" />
                          <FormattedMessage id="profileCard.removeAvatar" defaultMessage="Remove avatar" />
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </PopoverAnchor>

              {/* Shape picker — a lightweight popup anchored to the avatar,
                  not a modal dialog. Explicit width because the picker fills
                  its container (dynamicWidth + height prop). */}
              <PopoverContent
                align="start"
                sideOffset={8}
                className="w-[340px] max-w-[calc(100vw-2rem)] p-0 overflow-hidden"
                onOpenAutoFocus={(e) => e.preventDefault()}
                // Focus bouncing back from the closing dropdown menu (or the
                // picker's internal shadow-DOM focus juggling) must not
                // dismiss the popover — only Escape / click outside should.
                onFocusOutside={(e) => e.preventDefault()}
              >
                <AvatarShapePicker
                  hasShape={hasCustomShape}
                  onShape={(shape) => {
                    onChange({ shape });
                    setEmojiPickerOpen(false);
                  }}
                />
              </PopoverContent>
            </Popover>
          ) : (
            <div className="relative shrink-0" style={hasCustomShape ? shapedAvatarBorderStyle : undefined}>
              <Avatar shape={shape} className={cn("shadow-sm", hasCustomShape ? "size-[88px]" : "size-24 border-4 border-background")}>
                <AvatarImage src={metadata.picture} imeta={imeta?.picture} alt={displayName} className="object-cover" />
                <AvatarFallback className="bg-primary/20 text-primary text-2xl font-bold">
                  <AvatarInitial name={displayName} id={pubkey} />
                </AvatarFallback>
              </Avatar>
            </div>
          )}
        </div>

        {/* Name */}
        {editable ? (
          <EditableInput
            value={metadata.name ?? ''}
            placeholder={intl.formatMessage({ id: 'editProfile.name.placeholder', defaultMessage: 'Your name' })}
            maxLength={limits?.name}
            onChange={patch('name')}
            className="text-xl font-bold"
          />
        ) : (
          <h2 className="text-xl font-bold truncate">{displayName}</h2>
        )}

        {/* NIP-05 */}
        {showNip05 && (editable || nip05) && (
          <div className="flex items-center gap-1 mt-2 min-w-0 text-sm text-muted-foreground ml-2">
            {!editable && nip05Verified && (
              <CheckCircle2 className="size-3.5 text-primary shrink-0" data-testid="nip05-verified-check" />
            )}
            {editable && nip05Focused ? (
              <input
                type="text"
                value={nip05 ?? ''}
                placeholder="you@domain.com"
                autoFocus
                onChange={(e) => patch('nip05')(e.target.value)}
                onBlur={() => setNip05Focused(false)}
                size={Math.max((nip05?.length ?? 0) + 1, 4)}
                className={cn(editableBase, 'py-0.5 h-6 text-base md:text-sm text-muted-foreground border-primary bg-transparent')}
              />
            ) : (
              <span
                className={cn(
                  'inline-flex items-center gap-1 min-w-0',
                  editable && cn(editableBase, 'py-0.5 h-6 cursor-text'),
                )}
                onClick={() => editable && setNip05Focused(true)}
              >
                <span className="shrink min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
                  {nip05 ? formatNip05Display(nip05) : editable ? 'you@domain.com' : ''}
                </span>
                {nip05Domain && (
                  <ExternalFavicon url={`https://${nip05Domain}`} size={14} className="shrink-0" />
                )}
              </span>
            )}
          </div>
        )}

        {/* Bio */}
        <div className="mt-2">
          {editable ? (
            <EditableTextarea
              value={metadata.about ?? ''}
              placeholder={intl.formatMessage({ id: 'profileCard.bioPlaceholder', defaultMessage: 'Write a short bio…' })}
              maxLength={limits?.about}
              onChange={patch('about')}
            />
          ) : metadata.about ? (
            <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
              <BioContent>{metadata.about}</BioContent>
            </p>
          ) : null}
        </div>

      </div>

      {/* Badge showcase */}
      {(badgeRefs.length > 0 || badgesLoading) && (
        <div className="px-4 pb-3">
          <BadgeShowcaseGrid
            items={badgeRefs.map((ref) => ({
              aTag: ref.aTag,
              pubkey: ref.pubkey,
              identifier: ref.identifier,
              badge: badgeMap.get(ref.aTag),
            }))}
            maxVisible={8}
            thumbnailSize={44}
            showEditButton={isOwnProfile}
            isLoading={badgesLoading || defsLoading}
            gridCols="grid-cols-4 sm:grid-cols-5"
          />
        </div>
      )}
    </div>
  );
}
