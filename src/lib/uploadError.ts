import { defineMessages, type IntlShape } from 'react-intl';

import { SignerAccountMismatchError, SignerAppMissingError, SignerRejectedError } from '@/lib/signerAccount';

/** The signer didn't sign the Blossom upload token, so no server can take the file. */
export class UploadSignerError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'UploadSignerError';
  }
}

/** A Blossom server didn't take the file. */
export class UploadServerError extends Error {
  /** Hostname of the server. */
  readonly server: string;

  constructor(server: string, cause: unknown) {
    // The uploader races its servers, so even a lone failure comes in an AggregateError.
    const inner: unknown = cause instanceof AggregateError ? cause.errors[0] : cause;
    super(inner instanceof Error ? inner.message : String(inner), { cause: inner });
    this.name = 'UploadServerError';
    this.server = server;
  }
}

/** An image that had to be converted or resized before uploading can't be decoded. */
export class ImageDecodeError extends Error {
  constructor(cause: unknown) {
    super('The browser could not decode the image', { cause });
    this.name = 'ImageDecodeError';
  }
}

const messages = defineMessages({
  signerCancelled: {
    id: 'uploadError.signerCancelled',
    defaultMessage: 'The signing request was cancelled, so nothing was uploaded.',
  },
  signerDeclined: {
    id: 'uploadError.signerDeclined',
    defaultMessage: 'You declined the request in your signer, so nothing was uploaded. Accept it to upload files.',
  },
  signerBlocks: {
    id: 'uploadError.signerBlocks',
    defaultMessage: "Your signer is set to refuse uploads from Ditto, so it didn't ask you. Allow file uploads (kind 24242) for Ditto in your signer's settings, then try again.",
  },
  signerTimeout: {
    id: 'uploadError.signerTimeout',
    defaultMessage: "Your signer didn't answer. Open it, approve the file upload, then try again.",
  },
  signerRefused: {
    id: 'uploadError.signerRefused',
    defaultMessage: "Your signer didn't approve the upload. Allow file uploads (kind 24242) for Ditto in your signer, then try again. It said: {reason}",
  },
  serverTimeout: {
    id: 'uploadError.serverTimeout',
    defaultMessage: '{server} took too long. Your connection may be slow, so try again or pick a smaller file.',
  },
  serverUnreachable: {
    id: 'uploadError.serverUnreachable',
    defaultMessage: "Couldn't reach {server}. Check your connection and try again.",
  },
  serverRefused: {
    id: 'uploadError.serverRefused',
    defaultMessage: '{server} refused the file: {reason}',
  },
  imageUnreadable: {
    id: 'uploadError.imageUnreadable',
    defaultMessage: "This browser can't open that image format. Save it as a JPEG or PNG and try again.",
  },
});

/** How long an upload error stays up: it explains what to do, which takes longer than 5s to read. */
export const UPLOAD_ERROR_TOAST_MS = 15_000;

/** Longest reason from a server or signer shown in a toast. */
const MAX_REASON_CHARS = 200;

/** Say why an upload failed, or `undefined` when there's nothing better than the caller's own words. */
export function describeUploadError(intl: IntlShape, error: unknown): string | undefined {
  if (error instanceof ImageDecodeError) return intl.formatMessage(messages.imageUnreadable);

  if (error instanceof UploadSignerError) {
    const { cause } = error;
    // Already written for the user, in their language.
    if (cause instanceof SignerAccountMismatchError || cause instanceof SignerAppMissingError) return cause.message;
    if (cause instanceof SignerRejectedError) {
      return intl.formatMessage(cause.remembered ? messages.signerBlocks : messages.signerDeclined);
    }
    if (error.message === 'Signing cancelled by user') return intl.formatMessage(messages.signerCancelled);
    if (/timed out/i.test(error.message)) return intl.formatMessage(messages.signerTimeout);
    return intl.formatMessage(messages.signerRefused, { reason: error.message.slice(0, MAX_REASON_CHARS) });
  }

  if (error instanceof UploadServerError) {
    const { server, cause } = error;
    const name = cause instanceof Error || cause instanceof DOMException ? cause.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') return intl.formatMessage(messages.serverTimeout, { server });
    // What `fetch` throws when it gets no answer at all.
    if (name === 'TypeError') return intl.formatMessage(messages.serverUnreachable, { server });
    const reason = error.message.replace(/^Blossom request failed /, '').slice(0, MAX_REASON_CHARS);
    return intl.formatMessage(messages.serverRefused, { server, reason });
  }

  return undefined;
}
