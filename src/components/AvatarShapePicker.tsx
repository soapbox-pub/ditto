import { X } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { FormattedMessage } from 'react-intl';

import { Button } from '@/components/ui/button';

// The emoji picker (data + UI) is ~500 kB raw; lazy-load it so it only
// downloads when the avatar's shape is actually being picked.
const EmojiPicker = lazy(() => import('@/components/EmojiPicker').then((m) => ({ default: m.EmojiPicker })));

/** Picks the emoji that an avatar is cut out by, or none, which is `''`. For a popover: it fills its width. */
export function AvatarShapePicker({ hasShape, onShape }: { hasShape: boolean; onShape: (shape: string) => void }) {
  return (
    <>
      <Suspense fallback={<div className="h-[360px] flex items-center justify-center text-sm text-muted-foreground"><FormattedMessage id="paymentTargets.loading" defaultMessage="Loading…" /></div>}>
        <EmojiPicker height={360} onSelect={(selection) => selection.type === 'native' && onShape(selection.emoji)} />
      </Suspense>
      {hasShape && (
        <div className="p-2 border-t">
          <Button type="button" variant="ghost" size="sm" className="w-full text-destructive can-hover:text-destructive" onClick={() => onShape('')}>
            <X className="size-3.5 mr-1.5" />
            <FormattedMessage id="profileCard.removeAvatarShape" defaultMessage="Remove avatar shape" />
          </Button>
        </div>
      )}
    </>
  );
}
