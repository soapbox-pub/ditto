import { useState, useEffect, useCallback } from 'react';
import { useIntl } from 'react-intl';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useAuthor } from '@/hooks/useAuthor';
import { useAppContext } from '@/hooks/useAppContext';
import { useToast } from '@/hooks/useToast';
import { useNWC } from '@/hooks/useNWCContext';
import { NWCPaymentPendingError, type NWCConnection } from '@/hooks/useNWC';
import { nip57 } from 'nostr-tools';
import type { Event } from 'nostr-tools';
import type { WebLNProvider } from '@webbtc/webln-types';
import { useQueryClient } from '@tanstack/react-query';
import { notificationSuccess } from '@/lib/haptics';
import { assertInvoiceAmount, decodeBolt11, invoiceCommitsTo } from '@/lib/bolt11';
import { resolveLnurlPay, type LnurlPayParams } from '@/lib/lnurlPay';

/**
 * Hook for sending zaps to an event author.
 * Stats (zap count, total sats) come from NIP-85 via useEventStats — this hook
 * only handles the payment flow.
 */
export function useZaps(
  target: Event,
  webln: WebLNProvider | null,
  _nwcConnection: NWCConnection | null,
  onZapSuccess?: (result: { amountSats: number }) => void,
  /**
   * Optional Lightning address (lud16) or LNURL (lud06) that takes precedence
   * over the recipient's kind-0 metadata. Used to honor a NIP-A3 `lightning`
   * payment target, which the user prefers over the profile's `lud16`.
   */
  lnAddressOverride?: string,
) {
  const intl = useIntl();
  const { toast } = useToast();
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const queryClient = useQueryClient();
  const author = useAuthor(target?.pubkey);
  const { sendPayment, getActiveConnection } = useNWC();
  const [isZapping, setIsZapping] = useState(false);
  const [invoice, setInvoice] = useState<string | null>(null);
  /**
   * LNURL callback of the provider whose invoice for the current zap isn't
   * bound to the zap request as NIP-57 specifies, so the UI can say so.
   */
  const [nonstandardInvoiceFrom, setNonstandardInvoiceFrom] = useState<string | null>(null);
  /**
   * The connected NWC wallet was sent the current invoice but never answered,
   * so the invoice on screen may already be on its way through that wallet.
   */
  const [walletNoReply, setWalletNoReply] = useState(false);

  // Cleanup state when component unmounts
  useEffect(() => {
    return () => {
      setIsZapping(false);
      setInvoice(null);
      setNonstandardInvoiceFrom(null);
      setWalletNoReply(false);
    };
  }, []);

  /** Pay an already-validated invoice through WebLN, showing it on failure. */
  const payWithWebLN = async (payInvoice: string, paidSats: number) => {
    if (!webln) return;

    setIsZapping(true);
    try {
      // For native WebLN, we may need to enable it first
      let webLnProvider = webln;
      if (webln.enable && typeof webln.enable === 'function') {
        const enabledProvider: unknown = await webln.enable();
        // Some implementations return the provider, others return void or a
        // status object like Alby's `{ enabled, remember }`. Only switch to the
        // returned value if it can actually send payments.
        if (
          enabledProvider &&
          typeof (enabledProvider as Partial<WebLNProvider>).sendPayment === 'function'
        ) {
          webLnProvider = enabledProvider as WebLNProvider;
        }
      }

      await webLnProvider.sendPayment(payInvoice);

      // Clear states immediately on success
      setIsZapping(false);
      setInvoice(null);
      notificationSuccess();

      // Invalidate zap queries to refresh counts
      queryClient.invalidateQueries({ queryKey: ['zaps'] });

      if (onZapSuccess) {
        onZapSuccess({ amountSats: paidSats });
      } else {
        toast({
          title: intl.formatMessage({ id: 'zaps.toast.successTitle', defaultMessage: 'Zap successful!' }),
          description: intl.formatMessage(
            { id: 'zaps.toast.successWebln', defaultMessage: 'You sent {sats} sats to the author.' },
            { sats: intl.formatNumber(paidSats) },
          ),
        });
      }
    } catch (weblnError) {
      console.error('WebLN payment failed:', weblnError);

      const errorMessage = weblnError instanceof Error
        ? weblnError.message
        : intl.formatMessage({ id: 'zaps.toast.unknownWeblnError', defaultMessage: 'Unknown WebLN error' });
      toast({
        title: intl.formatMessage({ id: 'zaps.toast.weblnFailed', defaultMessage: 'WebLN payment failed' }),
        description: errorMessage,
        variant: 'destructive',
      });

      setInvoice(payInvoice);
      setIsZapping(false);
    }
  };

  /**
   * Pay the invoice currently on screen through WebLN. This pays that exact
   * invoice rather than starting a new zap, which would request a fresh
   * invoice and send it to the NWC wallet again.
   */
  const payInvoiceWithWebLN = async () => {
    if (!invoice) return;
    const paidSats = Math.round((decodeBolt11(invoice).amountMsat ?? 0) / 1000);
    await payWithWebLN(invoice, paidSats);
  };

  const zap = async (amount: number, comment: string) => {
    if (amount <= 0) {
      return;
    }

    setIsZapping(true);
    setInvoice(null); // Clear any previous invoice at the start
    setNonstandardInvoiceFrom(null);
    setWalletNoReply(false);

    if (!user) {
      toast({
        title: intl.formatMessage({ id: 'articleEditor.loginRequired', defaultMessage: 'Login required' }),
        description: intl.formatMessage({ id: 'zaps.toast.loginRequired', defaultMessage: 'You must be logged in to send a zap.' }),
        variant: 'destructive',
      });
      setIsZapping(false);
      return;
    }

    if (!target) {
      toast({
        title: intl.formatMessage({ id: 'postDetail.eventNotFound', defaultMessage: 'Event not found' }),
        description: intl.formatMessage({ id: 'zaps.toast.eventNotFound', defaultMessage: 'Could not find the event to zap.' }),
        variant: 'destructive',
      });
      setIsZapping(false);
      return;
    }

    try {
      if (!author.data || !author.data?.metadata || !author.data?.event ) {
        toast({
          title: intl.formatMessage({ id: 'zaps.toast.authorNotFoundTitle', defaultMessage: 'Author not found' }),
          description: intl.formatMessage({ id: 'zaps.toast.authorNotFound', defaultMessage: 'Could not find the author of this item.' }),
          variant: 'destructive',
        });
        setIsZapping(false);
        return;
      }

      const { lud06, lud16 } = author.data.metadata;
      // A NIP-A3 lightning payment target takes precedence over the kind-0
      // lud16/lud06. When present, resolve the zap endpoint from a synthetic
      // metadata event carrying the override instead of the profile's own.
      const overrideTrimmed = lnAddressOverride?.trim();
      if (!lud06 && !lud16 && !overrideTrimmed) {
        toast({
          title: intl.formatMessage({ id: 'zaps.toast.noLightningAddressTitle', defaultMessage: 'Lightning address not found' }),
          description: intl.formatMessage({ id: 'zaps.toast.noLightningAddress', defaultMessage: 'The author does not have a lightning address configured.' }),
          variant: 'destructive',
        });
        setIsZapping(false);
        return;
      }

      // Resolve the recipient's LNURL-pay endpoint. A NIP-A3 lightning payment
      // target takes precedence over the profile's own lud16/lud06.
      const lnurlSource = overrideTrimmed
        ? /^lnurl1/i.test(overrideTrimmed)
          ? { lud06: overrideTrimmed }
          : { lud16: overrideTrimmed }
        : { lud06, lud16 };

      let lnurlParams: LnurlPayParams;
      try {
        lnurlParams = await resolveLnurlPay(lnurlSource);
      } catch (endpointError) {
        toast({
          title: intl.formatMessage({ id: 'zaps.toast.endpointNotFoundTitle', defaultMessage: 'Zap endpoint not found' }),
          description: endpointError instanceof Error
            ? endpointError.message
            : intl.formatMessage({ id: 'zaps.toast.endpointNotFound', defaultMessage: 'Could not find a zap endpoint for the author.' }),
          variant: 'destructive',
        });
        setIsZapping(false);
        return;
      }

      if (!lnurlParams.allowsNostr || !lnurlParams.nostrPubkey) {
        toast({
          title: intl.formatMessage({ id: 'zaps.toast.notSupportedTitle', defaultMessage: 'Zaps not supported' }),
          description: intl.formatMessage({ id: 'zaps.toast.notSupported', defaultMessage: "This author's lightning address does not support zaps." }),
          variant: 'destructive',
        });
        setIsZapping(false);
        return;
      }

      // Create zap request - use appropriate event format based on kind
      // For addressable events (30000-39999), pass the object to get 'a' tag
      // For all other events, pass the ID string to get 'e' tag
      const event = (target.kind >= 30000 && target.kind < 40000)
        ? target
        : target.id;

      const zapAmount = amount * 1000; // convert to millisats

      // The endpoint advertises what it will accept; asking for anything
      // outside that range can only produce an invoice we'd have to reject.
      if (zapAmount < lnurlParams.minSendable || zapAmount > lnurlParams.maxSendable) {
        toast({
          title: intl.formatMessage({ id: 'zaps.toast.amountOutOfRangeTitle', defaultMessage: 'Amount out of range' }),
          description: intl.formatMessage(
            { id: 'zaps.toast.amountOutOfRange', defaultMessage: 'This lightning address accepts between {min} and {max} sats.' },
            {
              min: intl.formatNumber(Math.ceil(lnurlParams.minSendable / 1000)),
              max: intl.formatNumber(Math.floor(lnurlParams.maxSendable / 1000)),
            },
          ),
          variant: 'destructive',
        });
        setIsZapping(false);
        return;
      }

      const zapRequest = nip57.makeZapRequest({
        profile: target.pubkey,
        event: event,
        amount: zapAmount,
        relays: config.relayMetadata.relays.map(r => r.url),
        comment
      });

      // Sign the zap request (but don't publish to relays - only send to LNURL endpoint)
      if (!user.signer) {
        throw new Error('No signer available');
      }
      const signedZapRequest = await user.signer.signEvent(zapRequest);
      const zapRequestJson = JSON.stringify(signedZapRequest);

      try {
        const zapUrl = new URL(lnurlParams.callback);
        zapUrl.searchParams.set('amount', String(zapAmount));
        zapUrl.searchParams.set('nostr', zapRequestJson);

        // NIP-57 servers hash the `nostr` parameter into the invoice, and
        // some percent-decode it, reading the "+" that URLSearchParams emits
        // for a space as a literal plus. Send spaces as "%20" so the server
        // hashes exactly the JSON we signed. A bare "+" is always a space
        // here since URLSearchParams encodes literal pluses as "%2B".
        zapUrl.search = zapUrl.searchParams.toString().replace(/\+/g, '%20');

        const res = await fetch(zapUrl);
        const responseText = await res.text();
        let responseData: { pr?: string; reason?: string } = {};

        try {
          responseData = responseText ? JSON.parse(responseText) : {};
        } catch (parseError) {
          // Some LNURL providers return plain text/html for server errors.
          console.warn('Failed to parse zap callback response as JSON', parseError);
        }

        if (!res.ok) {
          const fallbackReason = responseText.trim()
            || intl.formatMessage({ id: 'zaps.error.unknown', defaultMessage: 'Unknown error' });
          throw new Error(`HTTP ${res.status}: ${responseData.reason || fallbackReason}`);
        }

        const newInvoice = responseData.pr;
        if (!newInvoice || typeof newInvoice !== 'string') {
          throw new Error(intl.formatMessage({ id: 'zaps.error.noInvoice', defaultMessage: 'Lightning service did not return a valid invoice' }));
        }

        // The endpoint that produced this invoice is chosen by the recipient,
        // so the invoice is not trusted: decode it and require that it charges
        // exactly what the user approved. Without this, the recipient — not the
        // sender — decides how much the sender pays. Throwing here aborts
        // before any wallet is touched, on every payment path.
        const decodedInvoice = assertInvoiceAmount(newInvoice, zapAmount);

        // LUD-06 binds the invoice to the endpoint's `metadata`; NIP-57 binds
        // it to the zap request instead. Some widely used endpoints do
        // neither, so a mismatch is flagged to the user rather than fatal.
        // The amount check above is what bounds the spend.
        if (!invoiceCommitsTo(decodedInvoice, [zapRequestJson, lnurlParams.metadata])) {
          setNonstandardInvoiceFrom(lnurlParams.callback);
        }

        // Report what the invoice actually charges rather than what was asked
        // for, so a success screen can never understate a spend.
        const paidSats = Math.round(decodedInvoice.amountMsat / 1000);

        // Get the current active NWC connection dynamically
        const currentNWCConnection = getActiveConnection();

        // Try NWC first if available and properly connected
        if (currentNWCConnection && currentNWCConnection.connectionString && currentNWCConnection.isConnected) {
          try {
            await sendPayment(currentNWCConnection, newInvoice, zapAmount);

            // Clear states immediately on success
            setIsZapping(false);
            setInvoice(null);
            notificationSuccess();

            // Invalidate zap queries to refresh counts
            queryClient.invalidateQueries({ queryKey: ['zaps'] });

            if (onZapSuccess) {
              // Consumer (e.g. ZapDialog) owns the success UI — skip the
              // toast so we don't double up with their celebration screen.
              onZapSuccess({ amountSats: paidSats });
            } else {
              toast({
                title: intl.formatMessage({ id: 'zaps.toast.successTitle', defaultMessage: 'Zap successful!' }),
                description: intl.formatMessage(
                  { id: 'zaps.toast.successNwc', defaultMessage: 'You sent {sats} sats via NWC to the author.' },
                  { sats: intl.formatNumber(paidSats) },
                ),
              });
            }
            return;
          } catch (nwcError) {
            console.error('NWC payment failed:', nwcError);

            if (nwcError instanceof NWCPaymentPendingError) {
              // Show the invoice rather than ending on a toast: when the
              // wallet is offline for good (a node that went down, a deleted
              // connection), this was a dead end on every zap. Paying the
              // same invoice elsewhere can't charge twice — an invoice settles
              // once — and the notice asks the user to check their wallet.
              setWalletNoReply(true);
              setInvoice(newInvoice);
              setIsZapping(false);
              return;
            }

            // The wallet has now seen this invoice, so don't hand the same
            // invoice to WebLN behind the user's back: WebLN is often the same
            // wallet (e.g. an extension connected over NWC), which rejects it
            // as a duplicate. Show the invoice and let the user choose.
            const errorMessage = nwcError instanceof Error
              ? nwcError.message
              : intl.formatMessage({ id: 'zaps.toast.unknownNwcError', defaultMessage: 'Unknown NWC error' });
            toast({
              title: intl.formatMessage({ id: 'zaps.toast.nwcFailed', defaultMessage: 'NWC payment failed' }),
              description: errorMessage,
              variant: 'destructive',
            });
            setInvoice(newInvoice);
            setIsZapping(false);
            return;
          }
        }

        if (webln) { // Try WebLN next
          await payWithWebLN(newInvoice, paidSats);
        } else { // Default - show QR code and manual Lightning URI
          setInvoice(newInvoice);
          setIsZapping(false);
        }
      } catch (err) {
        console.error('Zap error:', err);
        toast({
          title: intl.formatMessage({ id: 'onchainZap.error.zapFailed', defaultMessage: 'Zap failed' }),
          description: (err as Error).message,
          variant: 'destructive',
        });
        setIsZapping(false);
      }
    } catch (err) {
      console.error('Zap error:', err);
      toast({
        title: intl.formatMessage({ id: 'onchainZap.error.zapFailed', defaultMessage: 'Zap failed' }),
        description: (err as Error).message,
        variant: 'destructive',
      });
      setIsZapping(false);
    }
  };

  const resetInvoice = useCallback(() => {
    setInvoice(null);
    setNonstandardInvoiceFrom(null);
    setWalletNoReply(false);
  }, []);

  return {
    zap,
    payInvoiceWithWebLN,
    isZapping,
    invoice,
    setInvoice,
    resetInvoice,
    nonstandardInvoiceFrom,
    walletNoReply,
  };
}
