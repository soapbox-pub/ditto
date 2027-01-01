import { useState } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface SecretFieldProps {
  value: string;
  /** What it is, and what its buttons do with it, for screen readers. */
  labels: { field: string; show: string; hide: string; copy?: string };
  isShown: boolean;
  onShownChange: (isShown: boolean) => void;
  /** Gives it a button to copy it. Says whether it was copied. */
  onCopy?: () => Promise<boolean>;
  /** When someone selected it and copied that. */
  onCopiedByHand?: () => void;
}

const BUTTON = 'h-auto w-10 shrink-0 rounded-none can-hover:bg-transparent focus-visible:ring-inset focus-visible:ring-offset-0';

/** The key or secret of an account, on either protocol, for its owner to keep. It's covered until they want to see it. */
export function SecretField({ value, labels, isShown, onShownChange, onCopy, onCopiedByHand }: SecretFieldProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!(await onCopy!())) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex overflow-hidden rounded-md border border-input bg-background ring-offset-background has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring has-[input:focus-visible]:ring-offset-2">
      <Input
        type={isShown ? 'text' : 'password'}
        value={value}
        readOnly
        autoComplete="off"
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.currentTarget.select()}
        onCopy={onCopiedByHand}
        aria-label={labels.field}
        className="min-w-0 flex-1 rounded-none border-0 font-mono text-base focus-visible:ring-0 focus-visible:ring-offset-0 md:text-sm"
      />
      {onCopy && (
        <Button type="button" variant="ghost" size="icon" className={BUTTON} onClick={() => void copy()} aria-label={labels.copy}>
          {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4 text-muted-foreground" />}
        </Button>
      )}
      <Button type="button" variant="ghost" size="icon" className={BUTTON} onClick={() => onShownChange(!isShown)} aria-label={isShown ? labels.hide : labels.show}>
        {isShown ? <EyeOff className="size-4 text-muted-foreground" /> : <Eye className="size-4 text-muted-foreground" />}
      </Button>
    </div>
  );
}
