import { lazy, Suspense } from 'react';

// It pulls in the emoji picker (~620K), so it loads when it's first opened.
const ReplyComposeModal = lazy(() => import('@/components/ReplyComposeModal').then((m) => ({ default: m.ReplyComposeModal })));

/** Writing a new post, on the network whose account is in front. */
export function ComposeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <ReplyComposeModal open onOpenChange={onOpenChange} />
    </Suspense>
  );
}
