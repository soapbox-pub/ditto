import { profileName } from '@/lib/getDisplayName';
import { useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';
import { Palette, Copy, Pencil } from 'lucide-react';
import type { NostrEvent } from '@nostrify/nostrify';

import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuthor } from '@/hooks/useAuthor';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { parseThemeDefinition } from '@/lib/themeEvent';
import { hslStringToHex } from '@/lib/colorUtils';
import { timeAgo } from '@/lib/timeAgo';
import { EmojifiedText } from '@/components/CustomEmoji';

interface ThemeUpdateCardProps {
  event: NostrEvent;
}

/**
 * Renders a kind 36767 (Theme Definition) event as a visually appealing
 * card in feeds, showing the theme's colors, title, and description.
 */
export function ThemeUpdateCard({ event }: ThemeUpdateCardProps) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const isOwn = user?.pubkey === event.pubkey;
  const author = useAuthor(event.pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const authorEvent = author.data?.event;
  const displayName = profileName(metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const profileUrl = useProfileUrl(event.pubkey, metadata);

  const theme = useMemo(() => parseThemeDefinition(event), [event]);

  if (!theme) return null;

  const { colors, title, description } = theme;

  // Convert core colors to hex for inline styles
  const hexColors = {
    background: safeHex(colors.background),
    foreground: safeHex(colors.text),
    primary: safeHex(colors.primary),
  };

  const swatchColors = [
    { label: intl.formatMessage({ id: 'themeUpdateCard.swatch.primary', defaultMessage: 'Primary' }), hex: hexColors.primary },
    { label: intl.formatMessage({ id: 'themeUpdateCard.swatch.text', defaultMessage: 'Text' }), hex: hexColors.foreground },
    { label: intl.formatMessage({ id: 'themeUpdateCard.swatch.background', defaultMessage: 'Background' }), hex: hexColors.background },
  ];

  const relativeTime = timeAgo(event.created_at, intl);

  return (
    <div className="px-4 py-3 border-b border-border-subtle hover:bg-secondary/30 transition-colors">
      {/* Header */}
      <div className="flex items-center gap-3 mb-3">
        <Link to={profileUrl}>
          <Avatar shape={avatarShape} className="size-10">
            <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
            <AvatarFallback className="bg-primary/20 text-primary text-sm">
              <AvatarInitial name={displayName} id={event.pubkey} />
            </AvatarFallback>
          </Avatar>
        </Link>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Link to={profileUrl} className="font-semibold text-sm hover:underline truncate">
              {authorEvent ? (
                <EmojifiedText tags={authorEvent.tags}>{displayName}</EmojifiedText>
              ) : displayName}
            </Link>
            <span className="text-muted-foreground text-sm">
              <FormattedMessage id="themeUpdateCard.sharedTheme" defaultMessage="shared a theme" />
            </span>
          </div>
          <span className="text-xs text-muted-foreground">{relativeTime}</span>
        </div>
        <Palette className="size-4 text-accent shrink-0" />
      </div>

      {/* Theme swatch card */}
      <div
        className="rounded-xl overflow-hidden border border-border-subtle"
        style={{
          background: `linear-gradient(135deg, ${hexColors.background}ee, ${hexColors.primary}15)`,
        }}
      >
        {/* Color swatch strip */}
        <div className="flex h-16">
          {swatchColors.map(({ label, hex }) => (
            <Tooltip key={label}>
              <TooltipTrigger asChild>
                <div
                  className="flex-1 transition-all hover:flex-[1.3] cursor-default"
                  style={{ backgroundColor: hex }}
                />
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs">
                <p className="font-medium">{label}</p>
                <p className="font-mono text-muted-foreground">{hex}</p>
              </TooltipContent>
            </Tooltip>
          ))}
        </div>

        {/* Preview bar with title */}
        <div className="px-3 py-2.5 flex items-center justify-between" style={{ backgroundColor: hexColors.background }}>
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="size-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
              style={{ backgroundColor: hexColors.primary, color: hexColors.background }}
            >
              <AvatarInitial name={displayName} />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-semibold block truncate" style={{ color: hexColors.foreground }}>
                {title}
              </span>
              {description && (
                <span className="text-[10px] block truncate" style={{ color: `${hexColors.foreground}99` }}>
                  {description}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 mt-2.5">
        <Link to={profileUrl}>
          <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground can-hover:text-foreground">
            <FormattedMessage id="themeUpdateCard.viewProfile" defaultMessage="View Profile" />
          </Button>
        </Link>
        {isOwn ? (
          <Link to="/themes">
            <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground can-hover:text-accent">
              <Pencil className="size-3.5 mr-1" />
              <FormattedMessage id="themeUpdateCard.editTheme" defaultMessage="Edit Theme" />
            </Button>
          </Link>
        ) : (
          <Link to="/themes">
            <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground can-hover:text-primary">
              <Copy className="size-3.5 mr-1" />
              <FormattedMessage id="themeUpdateCard.copyTheme" defaultMessage="Copy Theme" />
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}

/** Safely convert HSL string to hex, with fallback. */
function safeHex(hsl: string): string {
  try {
    return hslStringToHex(hsl);
  } catch {
    return '#888888';
  }
}
