import { lazy, Suspense, useState, useCallback, useMemo } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';

import { CustomEmojiImg } from '@/components/CustomEmoji';
import type { EmojiSelection } from '@/components/EmojiPicker';

// The emoji picker (data + UI) is ~500 kB raw; lazy-load it so it only
// downloads when someone actually expands the full picker.
const EmojiPicker = lazy(() => import('@/components/EmojiPicker').then(m => ({ default: m.EmojiPicker })));
import { isCustomEmoji } from '@/lib/customEmoji';
import { useEmojiUsage } from '@/hooks/useEmojiUsage';
import { useCustomEmojis } from '@/hooks/useCustomEmojis';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { useQuickReactions } from '@/hooks/useQuickReactions';
import { cn } from '@/lib/utils';
import { impactMedium } from '@/lib/haptics';
import type { QuickReaction } from '@/contexts/AppContext';

interface QuickReactMenuProps {
  /** Called after an emoji is selected so the parent can close the popover. */
  onClose?: () => void;
  /** Called when the full picker is opened/closed so the parent can lock the popover open. */
  onExpandChange?: (expanded: boolean) => void;
  /**
   * Called when an emoji is selected, to publish the reaction. The second
   * argument is an emoji tag `['emoji', shortcode, url]` for custom emojis.
   */
  onReact: (emoji: string, emojiTag?: [string, string, string]) => void;
  /** Optional extra class names. */
  className?: string;
}

export function QuickReactMenu({
  onClose,
  onExpandChange,
  onReact,
  className,
}: QuickReactMenuProps) {
  const intl = useIntl();
  const { trackEmojiUsage } = useEmojiUsage();
  const quickEmojis = useQuickReactions();
  const { feedSettings } = useFeedSettings();
  const { emojis: allCustomEmojis } = useCustomEmojis();
  const customEmojisEnabled = feedSettings.showCustomEmojis !== false;
  const customEmojis = useMemo(() => customEmojisEnabled ? allCustomEmojis : [], [customEmojisEnabled, allCustomEmojis]);

  const [showFullPicker, setShowFullPicker] = useState(false);
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);

  const publishReaction = useCallback((emoji: string, emojiTag?: [string, string, string]) => {
    impactMedium();
    // Close the entire popover
    onClose?.();
    setSelectedEmoji(emoji);
    onReact(emoji, emojiTag);
  }, [onReact, onClose]);

  /**
   * Handle selection from the quick buttons (native or custom emoji). Picks
   * from the full picker are tracked by EmojiPicker itself, so only the quick
   * row records usage here.
   */
  const handleQuickSelect = useCallback(({ emoji, url }: QuickReaction) => {
    if (isCustomEmoji(emoji) && url) {
      trackEmojiUsage(emoji, url);
      publishReaction(emoji, ['emoji', emoji.slice(1, -1), url]);
      return;
    }
    trackEmojiUsage(emoji);
    publishReaction(emoji);
  }, [publishReaction, trackEmojiUsage]);

  /** Handle selection from the full EmojiPicker (native or custom). */
  const handlePickerSelect = useCallback((selection: EmojiSelection) => {
    if (selection.type === 'native') {
      publishReaction(selection.emoji);
    } else {
      // Custom NIP-30 emoji — content is :shortcode:, with emoji tag
      publishReaction(
        `:${selection.shortcode}:`,
        ['emoji', selection.shortcode, selection.url],
      );
    }
  }, [publishReaction]);

  if (showFullPicker) {
    return (
      <div
        className={cn('rounded-xl shadow-xl overflow-hidden bg-popover border border-border', className)}
        onClick={(e) => e.stopPropagation()}
      >
        <Suspense fallback={<div className="w-[352px] max-w-[90vw] h-[400px] flex items-center justify-center text-sm text-muted-foreground"><FormattedMessage id="quickReact.loading" defaultMessage="Loading…" /></div>}>
          <EmojiPicker customEmojis={customEmojis} onSelect={handlePickerSelect} />
        </Suspense>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 p-1.5 rounded-full bg-popover border border-border shadow-lg',
        className,
      )}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Quick emoji buttons */}
      {quickEmojis.map((reaction) => {
        const { emoji } = reaction;
        const isCustom = isCustomEmoji(emoji);
        const shortcode = isCustom ? emoji.slice(1, -1) : undefined;
        const customUrl = isCustom ? reaction.url : undefined;

        return (
          <button
            key={emoji}
            onClick={() => handleQuickSelect(reaction)}
            className={cn(
              'flex items-center justify-center size-9 rounded-full text-xl transition-all focus:outline-none hover:bg-secondary hover:scale-110 active:scale-95',
              selectedEmoji === emoji && 'bg-secondary scale-110',
            )}
            title={intl.formatMessage({ id: 'quickReact.reactWith', defaultMessage: 'React with {emoji}' }, { emoji: isCustom ? shortcode : emoji })}
          >
            {customUrl ? (
              <CustomEmojiImg
                name={shortcode ?? emoji}
                url={customUrl}
                className="size-6 object-contain"
              />
            ) : (
              emoji
            )}
          </button>
        );
      })}

      {/* More button to show full picker */}
      <button
        onClick={() => {
          setShowFullPicker(true);
          onExpandChange?.(true);
        }}
        className="flex items-center justify-center size-9 rounded-full text-muted-foreground transition-all focus:outline-none hover:bg-secondary hover:text-foreground hover:scale-110 active:scale-95"
        title={intl.formatMessage({ id: 'quickReact.moreReactions', defaultMessage: 'More reactions' })}
      >
        <MoreHorizontal className="size-5" />
      </button>
    </div>
  );
}
