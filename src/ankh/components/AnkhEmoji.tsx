import type { ReactNode } from 'react';

import type { EmojiBody } from '../lib/bodies';
import { useAnkhFile } from './AnkhPicture';

/** A custom emoji, or what stands for it until its picture is there. */
export function AnkhEmoji({ emoji, className = 'inline h-[1.2em] w-[1.2em] object-contain align-text-bottom', children }: { emoji: EmojiBody; className?: string; children?: ReactNode }) {
  const { url } = useAnkhFile(emoji);
  const name = `:${emoji.name}:`;
  if (!url) return <>{children ?? <span role="img" aria-label={name} title={name} className={`${className} inline-block rounded-sm bg-muted`} />}</>;
  return <img src={url} alt={name} title={name} className={className} />;
}
