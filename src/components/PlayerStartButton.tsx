import { Loader2, Play } from 'lucide-react';
import { useIntl } from 'react-intl';

import type { DeferredMedia } from '@/hooks/usePlayerStart';
import { formatTime } from '@/lib/formatTime';

/** The big button over a video or a sound that hasn't been played yet. */
export function PlayerStartButton({ onClick, deferred }: { onClick: (e: React.MouseEvent) => void; deferred?: DeferredMedia }) {
  const intl = useIntl();
  return (
    <button
      type="button"
      className="group/start absolute inset-0 flex size-full items-center justify-center bg-black/30 cursor-pointer focus-visible:outline-none"
      onClick={onClick}
      aria-label={intl.formatMessage({ id: 'video.play', defaultMessage: 'Play' })}
      aria-busy={deferred?.isLoading || undefined}
    >
      <span className="size-16 rounded-full bg-black/60 flex items-center justify-center backdrop-blur-sm group-focus-visible/start:ring-2 group-focus-visible/start:ring-white">
        {deferred?.isLoading
          ? <Loader2 className="size-8 text-white animate-spin" />
          : <Play className="size-8 text-white ml-1" fill="white" />}
      </span>
      {deferred && (
        <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white">{formatTime(deferred.duration)}</span>
      )}
    </button>
  );
}
