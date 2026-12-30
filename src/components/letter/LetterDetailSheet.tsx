/**
 * LetterDetailSheet — Minimal modal showing just the letter card.
 * Tap backdrop to dismiss.
 */

import { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { InkPenIcon } from '@/components/icons/InkPenIcon';
import type { NostrEvent } from '@nostrify/nostrify';
import { useDecryptLetter } from '@/hooks/useLetters';
import { FONT_OPTIONS, LINE_HEIGHT_RATIO, COLOR_MOMENT_KIND, THEME_KIND, resolveStationery, colorMomentToStationery, themeToStationery, type Letter } from '@/lib/letterTypes';
import { hexLuminance, backgroundTextColor } from '@/lib/colorUtils';
import { ColorPaletteDisplay, type PaletteLayout } from './ColorPaletteDisplay';
import { ensureLetterFonts } from '@/lib/letterUtils';
import { sanitizeCssString } from '@/lib/fontLoader';
import { StationeryBackground } from './StationeryBackground';
import { useStationeryColors } from '@/hooks/useStationeryColors';
import { LetterStickers } from './LetterStickers';
import { useTheme } from '@/hooks/useTheme';
import { toast } from '@/hooks/useToast';
import { paletteToTheme, getColors } from '@/lib/colorMomentUtils';
import { parseThemeDefinition } from '@/lib/themeEvent';
import type { ThemeConfig } from '@/themes';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import * as nip19 from '@/lib/nip19';
import { useCurrentUser } from '@/hooks/useCurrentUser';

// ---------------------------------------------------------------------------
// Attached gift — color moment or theme that can be applied on the spot
// ---------------------------------------------------------------------------

/** Renders an attached gift — present box overlapping a themed bubble. */
function LetterAttachment({ event }: { event: NostrEvent }) {
  const intl = useIntl();
  const { applyCustomTheme, theme, customTheme, setTheme } = useTheme();
  const [applied, setApplied] = useState(false);
  const prevRef = useRef<{ mode: typeof theme; config?: ThemeConfig } | undefined>(undefined);

  const attachment = useMemo(() => {
    if (event.kind === COLOR_MOMENT_KIND) {
      const colors = getColors(event.tags);
      if (colors.length < 2) return null;
      const core = paletteToTheme(colors);
      const stationery = colorMomentToStationery(event);
      const resolved = resolveStationery(stationery);
      return { type: 'color-moment' as const, label: intl.formatMessage({ id: 'letterDetail.colorMoment', defaultMessage: 'Color Moment' }), colors, core, resolved };
    }
    if (event.kind === THEME_KIND) {
      const parsed = parseThemeDefinition(event);
      if (!parsed) return null;
      const stationery = themeToStationery(event);
      const resolved = resolveStationery(stationery);
      return {
        type: 'theme' as const,
        label: parsed.title ?? intl.formatMessage({ id: 'letterDetail.theme', defaultMessage: 'Theme' }),
        colors: [] as string[],
        core: parsed.colors,
        resolved,
        themeConfig: { colors: parsed.colors, font: parsed.font, titleFont: parsed.titleFont, background: parsed.background, title: parsed.title } as ThemeConfig,
      };
    }
    return null;
  }, [event, intl]);

  const handleApply = useCallback(() => {
    if (!attachment) return;
    prevRef.current = { mode: theme, config: customTheme };
    if (attachment.type === 'color-moment') {
      applyCustomTheme(attachment.core);
    } else {
      applyCustomTheme(attachment.themeConfig!);
    }
    setApplied(true);
    toast({
      title: intl.formatMessage({ id: 'letterDetail.toast.themeApplied', defaultMessage: 'Theme applied' }),
      description: intl.formatMessage({ id: 'letterDetail.toast.themeAppliedDescription', defaultMessage: '"{name}" is now your active theme.' }, { name: attachment.label }),
      action: (
        <button
          className="text-sm font-medium underline underline-offset-2"
          onClick={() => {
            const prev = prevRef.current;
            if (!prev) return;
            if (prev.mode === 'custom' && prev.config) applyCustomTheme(prev.config);
            else setTheme(prev.mode);
            setApplied(false);
          }}
        >
          <FormattedMessage id="themePreview.undo" defaultMessage="Undo" />
        </button>
      ),
    });
  }, [attachment, theme, customTheme, applyCustomTheme, setTheme, intl]);

  if (!attachment) return null;

  const { resolved } = attachment;
  const bg = resolved.color;
  const primary = `hsl(${attachment.core.primary})`;
  // Use a visible border when the bg is very light to avoid white-on-white
  const needsBorder = hexLuminance(bg) > 0.85;
  const ribbonColor = attachment.type === 'color-moment'
    ? (attachment.colors[Math.floor(attachment.colors.length / 2)] ?? primary)
    : primary;
  // Derive readable text color from the scrimmed background
  const textColor = backgroundTextColor(bg);

  return (
    <div className="relative max-w-[220px] mx-auto mb-12 pointer-events-none">
      {/* Present box — overlaps the bubble top */}
      <div className="flex justify-center relative z-10 mb-[-20px]">
        <svg width="56" height="60" viewBox="0 0 56 60" fill="none" className="drop-shadow-sm">
          {/* Box body */}
          <rect x="4" y="26" width="48" height="32" rx="3" fill={bg} stroke={needsBorder ? '#0001' : 'none'} strokeWidth="1" />
          <rect x="4" y="26" width="48" height="8" rx="3" fill="white" opacity="0.07" />
          {/* Ribbon vertical */}
          <rect x="24" y="26" width="8" height="32" fill={ribbonColor} opacity="0.8" />
          {/* Ribbon horizontal */}
          <rect x="4" y="38" width="48" height="6" fill={ribbonColor} opacity="0.8" />
          {/* Lid */}
          <rect x="2" y="18" width="52" height="10" rx="2.5" fill={bg} stroke={needsBorder ? '#0001' : ribbonColor} strokeWidth={needsBorder ? 1 : 0.5} strokeOpacity={needsBorder ? 1 : 0.2} />
          <rect x="2" y="18" width="52" height="4" rx="2.5" fill="white" opacity="0.1" />
          {/* Lid ribbon */}
          <rect x="24" y="18" width="8" height="10" fill={ribbonColor} opacity="0.8" />
          {/* Bow — left loop */}
          <ellipse cx="20" cy="14" rx="8" ry="6" fill={ribbonColor} />
          <ellipse cx="19.5" cy="12.5" rx="4.5" ry="3" fill="white" opacity="0.2" />
          {/* Bow — right loop */}
          <ellipse cx="36" cy="14" rx="8" ry="6" fill={ribbonColor} />
          <ellipse cx="36.5" cy="12.5" rx="4.5" ry="3" fill="white" opacity="0.2" />
          {/* Bow — knot */}
          <ellipse cx="28" cy="16" rx="5" ry="4" fill={ribbonColor} />
          <ellipse cx="28" cy="15" rx="2.5" ry="2" fill="white" opacity="0.15" />
        </svg>
      </div>

      {/* Themed bubble — clickable */}
      <div
        onClick={(e) => { e.stopPropagation(); handleApply(); }}
        role="button"
        tabIndex={0}
        title={applied
          ? intl.formatMessage({ id: 'letterDetail.themeAppliedTitle', defaultMessage: 'Theme applied!' })
          : intl.formatMessage({ id: 'letterDetail.tapToUseNamed', defaultMessage: 'Tap to use "{name}" as your theme' }, { name: attachment.label })}
        className="relative rounded-2xl overflow-hidden pointer-events-auto cursor-pointer transition-transform duration-200 active:scale-95 hover:scale-[1.02]"
        style={{
          background: bg,
          border: needsBorder ? '1px solid hsl(var(--border))' : `1px solid ${ribbonColor}22`,
        }}
      >
        {/* Background: actual color moment pattern or theme image */}
        {attachment.type === 'color-moment' && attachment.colors.length > 0 && (
          <ColorPaletteDisplay
            colors={attachment.colors}
            layout={(resolved.layout as PaletteLayout) || 'horizontal'}
            className="absolute inset-0"
          />
        )}
        {attachment.type === 'theme' && resolved.imageUrl && (
          <div className="absolute inset-0">
            <img
              src={resolved.imageUrl}
              alt=""
              className="w-full h-full object-cover"
              decoding="async"
            />
          </div>
        )}
        {/* Scrim for text readability */}
        <div className="absolute inset-0" style={{ background: `${bg}bb` }} />

        {/* Content */}
        <div className="relative px-4 pt-7 pb-3.5 text-center">
          <p className="text-xs font-semibold truncate" style={{ color: textColor }}>
            {attachment.label}
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: textColor, opacity: 0.6 }}>
            {applied ? (
              <FormattedMessage id="letterDetail.appliedAsTheme" defaultMessage="Applied as your theme" />
            ) : (
              <FormattedMessage id="letterDetail.tapToUse" defaultMessage="Tap to use as theme" />
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

interface LetterDetailSheetProps {
  letter: Letter | null;
  onClose: () => void;
  /** Called when the user wants to reply — receives the sender's npub. */
  onReply?: (senderNpub: string) => void;
}

export function LetterDetailSheet({ letter, onClose, onReply }: LetterDetailSheetProps) {
  const letterRef = useRef<HTMLDivElement>(null);
  const [lineHeightPx, setLineHeightPx] = useState(0);
  const { user } = useCurrentUser();

  const { data: decrypted, isLoading: isDecrypting } = useDecryptLetter(letter ?? undefined);
  const content = decrypted?.content;

  const effectiveStationery = decrypted?.stationery;
  const effectiveFrame = effectiveStationery?.frame;
  const effectiveFrameTint = effectiveStationery?.frameTint;

  const { text: textColor, faint: faintColor, line: lineColor } = useStationeryColors(effectiveStationery);
  // Sanitize event-sourced font family before CSS interpolation (M-6).
  const rawFont = effectiveStationery?.fontFamily
    ? sanitizeCssString(effectiveStationery.fontFamily)
    : undefined;
  const letterFontFamily = rawFont
    ? (rawFont.includes(',') ? rawFont : `${rawFont}, ${FONT_OPTIONS[0].family}`)
    : FONT_OPTIONS[0].family;

  // Lazy-load the letter's font when decrypted content is available
  useLayoutEffect(() => { ensureLetterFonts(letterFontFamily); }, [letterFontFamily]);

  // ResizeObserver for ruled line height — re-attaches when the dialog opens (letter changes)
  useEffect(() => {
    if (!letter) return;
    // Small delay to let the Dialog portal mount and layout
    const timer = setTimeout(() => {
      const el = letterRef.current;
      if (!el) return;
      const w = el.getBoundingClientRect().width;
      if (w > 0) setLineHeightPx(Math.round(w * LINE_HEIGHT_RATIO));
    }, 50);

    const el = letterRef.current;
    if (!el) return () => clearTimeout(timer);

    let raf: number;
    const ro = new ResizeObserver(([entry]) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const w = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
        if (w > 0) setLineHeightPx(Math.round(w * LINE_HEIGHT_RATIO));
      });
    });
    ro.observe(el);
    return () => { clearTimeout(timer); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [letter]);

  return (
    <Dialog open={!!letter} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="p-0 gap-0 border-none bg-transparent shadow-none max-w-[calc(100vw-2rem)] sm:max-w-lg overflow-visible [&>button]:hidden"
      >
        <DialogTitle className="sr-only"><FormattedMessage id="letterDetail.title" defaultMessage="Letter" /></DialogTitle>

        {/* Outer click-to-close layer — zero height so dialog centers on the card only */}
        <div className="relative" onClick={onClose}>

          {/* Attached gift — absolutely above the card */}
          {effectiveStationery?.event && (
            <div className="absolute bottom-full left-0 right-0 pointer-events-none">
              <LetterAttachment event={effectiveStationery.event} />
            </div>
          )}

          <div
            ref={letterRef}
            className="relative"
            onClick={(e) => e.stopPropagation()}
            style={{
              containerType: 'inline-size',
              ...(effectiveFrame && effectiveFrame !== 'none' ? { padding: '28px 28px 44px' } : {}),
            }}
          >
            <StationeryBackground
              stationery={effectiveStationery}
              frame={effectiveFrame}
              frameTint={effectiveFrameTint}
              className="rounded-3xl shadow-inner shadow-black/5"
            >
              <div
                className="relative z-10 flex flex-col"
                style={{ aspectRatio: '5 / 4', padding: '5cqw' }}
              >
                {isDecrypting ? (
                  <div className="flex-1 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2.5" style={{ color: faintColor }}>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span className="text-xs"><FormattedMessage id="letterDetail.unsealing" defaultMessage="unsealing..." /></span>
                    </div>
                  </div>
                ) : content ? (
                  <>
                    <p
                      dir="auto"
                      className="whitespace-pre-wrap font-semibold tracking-wide overflow-hidden flex-1 min-h-0"
                      style={{
                        fontSize: '4.8cqw',
                        lineHeight: lineHeightPx > 0 ? `${lineHeightPx}px` : '8.4cqw',
                        letterSpacing: '0.06em',
                        paddingTop: '0.5cqw',
                        fontFamily: letterFontFamily,
                        color: textColor,
                        ...(lineHeightPx > 0 ? {
                          backgroundImage: `linear-gradient(to bottom, transparent ${lineHeightPx - 3}px, ${lineColor} ${lineHeightPx - 3}px)`,
                          backgroundSize: `100% ${lineHeightPx}px`,
                          backgroundRepeat: 'repeat-y',
                          maxHeight: `${lineHeightPx * 5}px`,
                        } : {}),
                        backgroundPosition: '0 0',
                      }}
                    >
                      {content.body}
                    </p>
                    {(content.closing || content.signature) && (
                      <div className="flex flex-col items-end" style={{ paddingTop: '6cqw', gap: '3cqw', paddingRight: '4cqw', fontFamily: letterFontFamily }}>
                        {content.closing && (
                          <p dir="auto" style={{ fontSize: '4.8cqw', color: textColor }}>{content.closing}</p>
                        )}
                        {content.signature && (
                          <p dir="auto" className="font-semibold" style={{ fontSize: '5cqw', color: textColor }}>{content.signature}</p>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2" style={{ color: faintColor }}>
                      <Lock className="w-5 h-5" />
                      <p className="text-xs italic"><FormattedMessage id="letterDetail.unsealFailed" defaultMessage="couldn't unseal this one" /></p>
                    </div>
                  </div>
                )}
              </div>
            </StationeryBackground>

            {content?.stickers && content.stickers.length > 0 && (
              <div className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none" style={{ zIndex: 20 }}>
                <div className="relative w-full h-full">
                  <LetterStickers stickers={content.stickers} />
                </div>
              </div>
            )}
          </div>

          {/* Reply button — absolutely below the card */}
          {onReply && letter && user?.pubkey !== letter.sender && (
            <div className="absolute top-full left-0 right-0 flex justify-center pt-12 pointer-events-none">
              <Button
                variant="default"
                size="lg"
                className="gap-3 rounded-full px-12 text-lg h-14 bg-primary text-primary-foreground can-hover:bg-primary/90 pointer-events-auto"
                style={{ filter: 'drop-shadow(0 2px 8px hsl(var(--primary) / 0.25))' }}
                onClick={(e) => {
                  e.stopPropagation();
                  const senderNpub = nip19.npubEncode(letter.sender);
                  onClose();
                  setTimeout(() => onReply(senderNpub), 150);
                }}
              >
                <InkPenIcon className="w-5 h-5" strokeWidth={2} />
                <FormattedMessage id="letterDetail.reply" defaultMessage="Reply" />
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
