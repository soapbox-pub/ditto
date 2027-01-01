import type { ReactNode } from 'react';

import { useMediaGate } from '@/components/MediaGate';

import type { EmojiBody } from '../lib/bodies';
import { useAnkhFile } from './AnkhPicture';

/** A custom emoji, or what stands for it until its picture is there, or while it's held back with a stranger's other media. */
export function AnkhEmoji({ emoji, className = 'inline h-[1.2em] w-[1.2em] object-contain align-text-bottom', children }: { emoji: EmojiBody; className?: string; children?: ReactNode }) {
  const { active: isHeld } = useMediaGate();
  const { url } = useAnkhFile(emoji, !isHeld);
  const name = `:${emoji.name}:`;
  if (!url || isHeld) return <>{children ?? <span role="img" aria-label={name} title={name} className={`${className} inline-block rounded-sm bg-muted`} />}</>;
  return <img src={url} alt={name} title={name} className={className} />;
}
