import { HardDrive, Lock, LockKeyholeOpen, ShieldAlert } from 'lucide-react';
import { FormattedMessage } from 'react-intl';

import { FileNotice, type FileNoticeProps } from '@/components/FileNotice';
import { Button } from '@/components/ui/button';
import { formatBytes } from '@/lib/formatBytes';

interface EncryptedFileNoticeProps extends Pick<FileNoticeProps, 'fill' | 'className'> {
  /** Decryption in flight. */
  loading?: boolean;
  /** Encrypted with an algorithm this client doesn't implement. */
  unsupported?: boolean;
  /** Past the size cap — offers `onDecryptAnyway` when one is given. */
  tooLarge?: boolean;
  /** File size in bytes, shown alongside the too-large message. */
  byteSize?: number;
  /** Decrypt despite the size cap. Omit to render the message without a button. */
  onDecryptAnyway?: () => void;
}

/**
 * Stand-in for an encrypted attachment that isn't showing its contents — while
 * it decrypts, because it can't be decrypted, or because it's large enough that
 * we want the user to opt in before pulling it into memory.
 *
 * A failed decryption must never fall back to rendering the source URL: that
 * URL serves ciphertext, so the user would get a broken image at best.
 */
export function EncryptedFileNotice({
  loading,
  unsupported,
  tooLarge,
  byteSize,
  onDecryptAnyway,
  fill,
  className,
}: EncryptedFileNoticeProps) {
  const Icon = loading ? Lock : tooLarge ? HardDrive : unsupported ? ShieldAlert : LockKeyholeOpen;

  return (
    <FileNotice
      icon={Icon}
      pending={loading}
      fill={fill}
      className={className}
      text={loading
        ? <FormattedMessage id="encryptedFile.decrypting" defaultMessage="Decrypting…" />
        : tooLarge
          ? (
            byteSize === undefined
              ? <FormattedMessage id="encryptedFile.tooLarge" defaultMessage="This encrypted file is large. Decrypting it may use a lot of memory." />
              : <FormattedMessage
                  id="encryptedFile.tooLargeWithSize"
                  defaultMessage="This encrypted file is {size}. Decrypting it may use a lot of memory."
                  values={{ size: formatBytes(byteSize) }}
                />
          )
          : unsupported
            ? <FormattedMessage id="encryptedFile.unsupported" defaultMessage="This file uses an encryption method Ditto doesn't support." />
            : <FormattedMessage id="encryptedFile.failed" defaultMessage="This encrypted file couldn't be decrypted." />}
    >
      {tooLarge && onDecryptAnyway && (
        <Button
          variant="outline"
          size="sm"
          className="rounded-full"
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); onDecryptAnyway(); }}
        >
          <FormattedMessage id="encryptedFile.decryptAnyway" defaultMessage="Decrypt anyway" />
        </Button>
      )}
    </FileNotice>
  );
}
