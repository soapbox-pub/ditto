import { useQuery } from '@tanstack/react-query';

import { isRelayBlocked } from '@/lib/relayPolicy';
import { sanitizeUrl } from '@/lib/sanitizeUrl';

export interface RelayInfoDocument {
  name?: string;
  description?: string;
  icon?: string;
  banner?: string;
  pubkey?: string;
  contact?: string;
  software?: string;
  version?: string;
  supported_nips?: number[];
  auth_required?: boolean;
  payment_required?: boolean;
  limitation?: {
    auth_required?: boolean;
    payment_required?: boolean;
    restricted_writes?: boolean;
  };
  fees?: {
    admission?: { amount: number; unit: string }[];
    subscription?: { amount: number; unit: string; period?: number }[];
  };
}

type Fee = { amount: number; unit: string; period?: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function bool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function fees(value: unknown): Fee[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: Fee[] = [];
  for (const fee of value) {
    if (!isRecord(fee) || typeof fee.amount !== 'number' || !Number.isFinite(fee.amount)) continue;
    const period = typeof fee.period === 'number' && Number.isFinite(fee.period) ? fee.period : undefined;
    out.push({ amount: fee.amount, unit: str(fee.unit) ?? 'msats', ...(period !== undefined ? { period } : {}) });
  }
  return out;
}

/**
 * Narrow an arbitrary NIP-11 payload to the typed shape the UI relies on.
 * A relay can serve anything (`"supported_nips": "1,11"`, a numeric name),
 * and one malformed field would otherwise crash every list that shows it.
 */
export function parseRelayInfo(payload: unknown): RelayInfoDocument {
  if (!isRecord(payload)) throw new Error('Invalid NIP-11 response');

  const limitation = isRecord(payload.limitation)
    ? {
      auth_required: bool(payload.limitation.auth_required),
      payment_required: bool(payload.limitation.payment_required),
      restricted_writes: bool(payload.limitation.restricted_writes),
    }
    : undefined;

  const rawFees = isRecord(payload.fees) ? payload.fees : undefined;

  return {
    name: str(payload.name),
    description: str(payload.description),
    icon: sanitizeUrl(str(payload.icon)),
    banner: sanitizeUrl(str(payload.banner)),
    pubkey: str(payload.pubkey),
    contact: str(payload.contact),
    software: str(payload.software),
    version: str(payload.version),
    supported_nips: Array.isArray(payload.supported_nips)
      ? payload.supported_nips.filter((n): n is number => typeof n === 'number' && Number.isInteger(n))
      : undefined,
    auth_required: bool(payload.auth_required),
    payment_required: bool(payload.payment_required),
    limitation,
    fees: rawFees
      ? { admission: fees(rawFees.admission), subscription: fees(rawFees.subscription) }
      : undefined,
  };
}

/** Convert relay websocket URL to HTTP URL for NIP-11 requests. */
function relayToHttpUrl(relayUrl: string): string | null {
  try {
    const parsed = new URL(relayUrl);
    if (parsed.protocol === 'wss:') parsed.protocol = 'https:';
    if (parsed.protocol === 'ws:') parsed.protocol = 'http:';

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function useRelayInfo(relayUrl: string | undefined) {
  const httpUrl = relayUrl ? relayToHttpUrl(relayUrl) : null;
  // A blocked relay isn't contacted at all, over HTTP either.
  const blocked = !!relayUrl && isRelayBlocked(relayUrl);

  return useQuery<RelayInfoDocument>({
    queryKey: ['relay-info', relayUrl],
    queryFn: async ({ signal }) => {
      if (!httpUrl) {
        throw new Error('Invalid relay URL');
      }
      if (relayUrl && isRelayBlocked(relayUrl)) {
        throw new Error('Relay is blocked');
      }

      const response = await fetch(httpUrl, {
        headers: { Accept: 'application/nostr+json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return parseRelayInfo(await response.json());
    },
    enabled: !!httpUrl && !blocked,
    staleTime: 12 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
}
