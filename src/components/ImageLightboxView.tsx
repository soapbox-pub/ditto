import { Download, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useIntl } from 'react-intl';

import { useBackDismiss } from '@/hooks/useBackDismiss';
import { cn } from '@/lib/utils';

interface ImageLightboxViewProps {
  /** Where to show the picture from, once that's known. */
  src: string | undefined;
  alt?: string;
  /** Whether it can't be shown at all. */
  failed: boolean;
  onError?: () => void;
  onDownload: () => void;
  downloadLabel: string;
  onClose: () => void;
}

/** One picture over the whole screen, such as a profile's avatar or banner. */
export function ImageLightboxView({ src, alt = '', failed, onError, onDownload, downloadLabel, onClose }: ImageLightboxViewProps) {
  const intl = useIntl();
  const [isLoaded, setIsLoaded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Vertical swipe-to-dismiss state
  const dragY = useRef<number | null>(null);
  const verticalOffset = useRef(0);
  const animatingRef = useRef(false);
  const EASING = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
  const DURATION = 280;

  // Keyboard navigation
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  // Lock body scroll
  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = original;
    };
  }, []);

  // Back gesture (iOS edge-swipe / Android) closes the viewer instead of
  // navigating the page away.
  useBackDismiss(onClose);

  // Safety: clear animating lock on unmount so stale refs can't block controls
  useEffect(() => () => { animatingRef.current = false; }, []);

  /** Backdrop fades in-place; all visible content translates together via contentRef. */
  const applyVerticalDismiss = useCallback((offsetY: number, transition: string) => {
    const el = containerRef.current;
    const content = contentRef.current;
    if (!el || !content) return;
    const progress = Math.min(Math.abs(offsetY) / (window.innerHeight * 0.4), 1);
    el.style.transition = transition ? `opacity ${transition.split(' ').slice(1).join(' ')}` : 'none';
    el.style.opacity = String(1 - progress * 0.6);
    content.style.transition = transition;
    content.style.transform = `translateY(${offsetY}px)`;
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    if (animatingRef.current || e.touches.length >= 2) return;
    dragY.current = e.touches[0].clientY;
    applyVerticalDismiss(0, 'none');
    verticalOffset.current = 0;
  };

  // Use non-passive touchmove to allow preventDefault
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: TouchEvent) => {
      if (dragY.current === null || animatingRef.current || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - dragY.current;
      // Only start tracking after a small threshold
      if (Math.abs(dy) < 4) return;
      e.preventDefault();
      verticalOffset.current = dy;
      applyVerticalDismiss(dy, 'none');
    };
    el.addEventListener('touchmove', handler, { passive: false });
    return () => el.removeEventListener('touchmove', handler);
  }, [applyVerticalDismiss]);

  const onTouchEnd = (e: React.TouchEvent) => {
    if (dragY.current === null || animatingRef.current) { dragY.current = null; return; }
    const dy = e.changedTouches[0].clientY - dragY.current;
    dragY.current = null;
    const committed = Math.abs(dy) > window.innerHeight * 0.15;
    if (committed) {
      animatingRef.current = true;
      const targetY = dy > 0 ? window.innerHeight : -window.innerHeight;
      applyVerticalDismiss(targetY, `transform ${DURATION}ms ${EASING}`);
      setTimeout(() => {
        verticalOffset.current = 0;
        onClose();
        animatingRef.current = false;
      }, DURATION);
    } else {
      applyVerticalDismiss(0, `transform ${DURATION}ms ${EASING}`);
      verticalOffset.current = 0;
    }
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG' || target.closest('button') || target.closest('[data-gallery-topbar]')) return;
    e.stopPropagation();
    e.preventDefault();
    onClose();
  };

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onDownload();
  };

  return createPortal(
    <div
      ref={containerRef}
      className="fixed inset-0 z-[100] flex items-center justify-center animate-in fade-in duration-200"
      onClick={handleBackdropClick}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Backdrop — fades in-place, never translates */}
      <div className="absolute inset-0 bg-black/90 backdrop-blur-md" />

      {/* All interactive content — translated together during swipe-to-dismiss */}
      <div ref={contentRef} className="absolute inset-0">
        <div data-gallery-topbar className="absolute left-0 right-0 z-10 flex items-center justify-end px-4 py-3 safe-area-inset-top">
          <div className="flex items-center gap-1">
            <button
              onClick={handleDownload}
              className="p-2.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              title={downloadLabel}
            >
              <Download className="size-5" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); onClose(); }}
              className="p-2.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              title={intl.formatMessage({ id: 'gallery.close', defaultMessage: 'Close (Esc)' })}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="relative z-[1] flex items-center justify-center w-full h-full px-4 py-16 sm:px-16">
          {!isLoaded && !failed && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="size-8 border-2 border-white/20 border-t-white/80 rounded-full animate-spin" />
            </div>
          )}
          {src && !failed && <img
            key={src}
            src={src}
            alt={alt}
            className={cn(
              'max-w-full max-h-full object-contain rounded-lg select-none transition-opacity duration-300',
              isLoaded ? 'opacity-100' : 'opacity-0',
            )}
            onLoad={() => setIsLoaded(true)}
            onError={onError}
            draggable={false}
            decoding="async"
          />}
        </div>
      </div>
    </div>,
    document.body,
  );
}
