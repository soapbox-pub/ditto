import { useState } from 'react';
import { Plus, Construction } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { FormattedMessage } from 'react-intl';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCurrentUserProfile } from '@/hooks/useCurrentUser';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { ComposeDialog } from '@/components/ComposeDialog';
import { FabButton } from '@/components/FabButton';

interface FloatingComposeButtonProps {
  /** The Nostr event kind this FAB creates. kind=1 opens compose; others show "Coming soon". */
  kind?: number;
  /** If set, the FAB navigates to this URL instead of opening a dialog. */
  href?: string;
  /** If set, overrides the default FAB click behavior. */
  onFabClick?: () => void;
  /** If set, overrides the default Plus icon. */
  icon?: React.ReactNode;
}

export function FloatingComposeButton({ kind = 1, href, onFabClick, icon }: FloatingComposeButtonProps) {
  const { user, isLoading } = useCurrentUserProfile();
  const front = useFrontProtocol();
  const navigate = useNavigate();
  const [composeOpen, setComposeOpen] = useState(false);
  const [comingSoonOpen, setComingSoonOpen] = useState(false);

  // Hide until user metadata is resolved so the shape mask is immediately
  // correct — avoids a brief flash of the default circle fallback.
  // An Ankh account can write a post, but none of Nostr's other kinds.
  const forAnkh = front === 'ankh' && kind === 1 && !href && !onFabClick;
  if (!forAnkh && (!user || isLoading)) {
    return null;
  }

  const handleClick = () => {
    if (onFabClick) {
      onFabClick();
    } else if (href) {
      navigate(href);
    } else if (kind === 1) {
      setComposeOpen(true);
    } else {
      setComingSoonOpen(true);
    }
  };

  return (
    <>
      <FabButton
        onClick={handleClick}
        icon={icon ?? <Plus strokeWidth={4} size={16} />}
      />

      {/* A new post */}
      {kind === 1 && <ComposeDialog open={composeOpen} onOpenChange={setComposeOpen} />}

      {/* Other kinds: Coming soon dialog */}
      {kind !== 1 && (
        <Dialog open={comingSoonOpen} onOpenChange={setComingSoonOpen}>
          <DialogContent className="max-w-[360px] rounded-2xl text-center">
            <div className="flex flex-col items-center gap-4 py-4">
              <div className="size-16 rounded-full bg-muted flex items-center justify-center">
                <Construction className="size-8 text-muted-foreground" />
              </div>
              <DialogTitle className="text-lg font-semibold">
                <FormattedMessage id="floatingCompose.comingSoon" defaultMessage="Coming soon" />
              </DialogTitle>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-[260px]">
                <FormattedMessage
                  id="floatingCompose.comingSoonDescription"
                  defaultMessage="Creating this type of content isn't available yet. Stay tuned!"
                />
              </p>
              <Button
                variant="outline"
                className="rounded-full mt-2"
                onClick={() => setComingSoonOpen(false)}
              >
                <FormattedMessage id="floatingCompose.gotIt" defaultMessage="Got it" />
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
