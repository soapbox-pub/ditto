/**
 * Cryptocurrency wallet profile fields.
 *
 * Profile fields (the kind 0 `fields` array) labeled with a `$TICKER` carry a
 * wallet address — `["$BTC", "bc1…"]`, `["$XMR", "4…"]`. This module is the
 * single registry of the chains Ditto recognizes there: how to validate an
 * address, the payment URI a wallet app understands (for QR codes and
 * "open in wallet"), the block explorer to link to, and whether Ditto's own
 * wallet can pay it directly.
 *
 * Validation is a cheap shape check (alphabet, prefix, length), not a full
 * checksum, except for Bitcoin, which `validateBitcoinAddress` checksums. It
 * gates the explorer link and the in-app Send action, and drives a warning on
 * an address that doesn't look right, so nobody sends funds to a typo.
 */
import { validateBitcoinAddress } from '@/lib/bitcoinAddress';
import { isMoneroAddress } from '@/lib/monero/units';
import { isSilentPaymentAddress, validateSilentPaymentAddress } from '@/lib/silentPaymentsCore';

/** Chains with a dedicated icon and validator. */
export type WalletChainId =
  | 'btc'
  | 'xmr'
  | 'eth'
  | 'sol'
  | 'ltc'
  | 'doge'
  | 'ada'
  | 'dot'
  | 'xrp'
  | 'matic'
  | 'xno'
  | 'zec';

export interface WalletChain {
  /** Registry id, or `'generic'` for an unrecognized `$TICKER`. */
  id: WalletChainId | 'generic';
  /** Ticker stored in the field label, without the `$`. */
  ticker: string;
  /** Display name (a proper noun, so not translated). */
  name: string;
  /** Other labels that mean this chain (uppercase), e.g. `MONERO`, `POL`. */
  aliases: string[];
  /** Brand color behind the icon. */
  color: string;
  /** Shape check for an address on this chain. */
  validate: (address: string) => boolean;
  /**
   * The payment URI a wallet app understands, used for the QR code and the
   * "open in wallet app" button. `undefined` when the chain has no common
   * scheme; the QR code then carries the bare address.
   */
  uri?: (address: string) => string;
  /** Block explorer page for the address, when the chain has a public one. */
  explorer?: (address: string) => string | undefined;
  /** Ditto's own wallet can pay this chain (routes through `resolveSchemeUri`). */
  inApp?: boolean;
}

// Base58 (Bitcoin alphabet): no 0, O, I or l.
const B58 = '1-9A-HJ-NP-Za-km-z';
// Bech32 data charset.
const B32 = '02-9ac-hj-np-z';

const re = (pattern: string) => new RegExp(`^(?:${pattern})$`);

const ETH_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const ENS_NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.eth$/i;

function isBitcoin(address: string): boolean {
  if (isSilentPaymentAddress(address)) return validateSilentPaymentAddress(address);
  return validateBitcoinAddress(address);
}

const enc = encodeURIComponent;

/**
 * Recognized chains, in the order the profile editor offers them. Bitcoin and
 * Monero lead because Ditto has a wallet for each.
 */
export const WALLET_CHAINS: readonly WalletChain[] = [
  {
    id: 'btc',
    ticker: 'BTC',
    name: 'Bitcoin',
    aliases: ['BITCOIN', 'XBT'],
    color: '#F7931A',
    validate: isBitcoin,
    uri: (a) => (isSilentPaymentAddress(a) ? `bitcoin:?sp=${a}` : `bitcoin:${a}`),
    // Silent payment codes aren't on-chain addresses; there's nothing to look up.
    explorer: (a) => (validateBitcoinAddress(a) ? `https://mempool.space/address/${enc(a)}` : undefined),
    inApp: true,
  },
  {
    id: 'xmr',
    ticker: 'XMR',
    name: 'Monero',
    aliases: ['MONERO'],
    color: '#F26822',
    validate: isMoneroAddress,
    uri: (a) => `monero:${a}`,
    // No explorer: Monero addresses and balances aren't public, by design.
    inApp: true,
  },
  {
    id: 'eth',
    ticker: 'ETH',
    name: 'Ethereum',
    aliases: ['ETHEREUM', 'ETHER'],
    color: '#627EEA',
    validate: (a) => ETH_ADDRESS.test(a) || ENS_NAME.test(a),
    uri: (a) => `ethereum:${a}`,
    explorer: (a) => `https://etherscan.io/address/${enc(a)}`,
  },
  {
    id: 'sol',
    ticker: 'SOL',
    name: 'Solana',
    aliases: ['SOLANA'],
    color: '#14151A',
    validate: (a) => re(`[${B58}]{32,44}`).test(a),
    uri: (a) => `solana:${a}`,
    explorer: (a) => `https://solscan.io/account/${enc(a)}`,
  },
  {
    id: 'ltc',
    ticker: 'LTC',
    name: 'Litecoin',
    aliases: ['LITECOIN'],
    color: '#345D9D',
    validate: (a) => re(`ltc1[${B32}]{39,59}|[LM3][${B58}]{26,33}`).test(a),
    uri: (a) => `litecoin:${a}`,
    explorer: (a) => `https://litecoinspace.org/address/${enc(a)}`,
  },
  {
    id: 'doge',
    ticker: 'DOGE',
    name: 'Dogecoin',
    aliases: ['DOGECOIN'],
    color: '#BA9F33',
    validate: (a) => re(`[DA9][${B58}]{33}`).test(a),
    uri: (a) => `dogecoin:${a}`,
    explorer: (a) => `https://blockchair.com/dogecoin/address/${enc(a)}`,
  },
  {
    id: 'ada',
    ticker: 'ADA',
    name: 'Cardano',
    aliases: ['CARDANO'],
    color: '#0033AD',
    validate: (a) => re(`addr1[${B32}]{50,}|(?:Ae2|DdzFF)[${B58}]{40,}`).test(a),
    uri: (a) => `web+cardano:${a}`,
    explorer: (a) => `https://cardanoscan.io/address/${enc(a)}`,
  },
  {
    id: 'dot',
    ticker: 'DOT',
    name: 'Polkadot',
    aliases: ['POLKADOT'],
    color: '#E6007A',
    validate: (a) => re(`1[${B58}]{46,47}`).test(a),
    explorer: (a) => `https://polkadot.subscan.io/account/${enc(a)}`,
  },
  {
    id: 'xrp',
    ticker: 'XRP',
    name: 'XRP',
    aliases: ['RIPPLE'],
    color: '#23292F',
    validate: (a) => re(`r[${B58}]{24,34}`).test(a),
    explorer: (a) => `https://xrpscan.com/account/${enc(a)}`,
  },
  {
    id: 'matic',
    ticker: 'MATIC',
    name: 'Polygon',
    aliases: ['POLYGON', 'POL'],
    color: '#8247E5',
    validate: (a) => ETH_ADDRESS.test(a),
    // EIP-681 with Polygon's chain id, so a wallet doesn't pay on mainnet.
    uri: (a) => `ethereum:${a}@137`,
    explorer: (a) => `https://polygonscan.com/address/${enc(a)}`,
  },
  {
    id: 'xno',
    ticker: 'XNO',
    name: 'Nano',
    aliases: ['NANO'],
    color: '#209CE9',
    validate: (a) => /^(nano|xrb)_[13][13-9a-km-uw-z]{59}$/.test(a),
    uri: (a) => `nano:${a}`,
    explorer: (a) => `https://blocklattice.io/account/${enc(a)}`,
  },
  {
    id: 'zec',
    ticker: 'ZEC',
    name: 'Zcash',
    aliases: ['ZCASH'],
    color: '#F4B728',
    validate: (a) => re(`t[13][${B58}]{33}|zs1[${B32}]{75}|u1[${B32}]{100,}`).test(a),
    uri: (a) => `zcash:${a}`,
    // Only transparent addresses are public; shielded ones have nothing to show.
    explorer: (a) => (/^t[13]/.test(a) ? `https://blockchair.com/zcash/address/${enc(a)}` : undefined),
  },
];

/** Look up a chain by ticker or alias (case-insensitive, `$` optional). */
export function findWalletChain(label: string): WalletChain | undefined {
  const key = label.trim().replace(/^\$/, '').toUpperCase();
  if (!key) return undefined;
  return WALLET_CHAINS.find((c) => c.ticker === key || c.aliases.includes(key));
}

/**
 * Most specific formats first: Solana's bare base58 range swallows XRP and
 * legacy Litecoin/Dogecoin shapes, so it goes last.
 */
const DETECTION_ORDER: readonly WalletChainId[] = [
  'btc', 'xmr', 'eth', 'xno', 'zec', 'ada', 'ltc', 'doge', 'dot', 'xrp', 'sol',
];

/**
 * Guess the chain an address belongs to, for the profile editor: pasting a
 * Monero address into a `$BTC` field switches it to `$XMR`. An EVM address
 * reads as Ethereum (Polygon shares the format, so a `$MATIC` field keeps its
 * ticker because the address is already valid there).
 */
export function detectWalletChain(address: string): WalletChain | undefined {
  const value = address.trim();
  if (!value) return undefined;
  for (const id of DETECTION_ORDER) {
    const chain = WALLET_CHAINS.find((c) => c.id === id)!;
    if (chain.validate(value)) return chain;
  }
  return undefined;
}

/** A profile field recognized as a wallet address. */
export interface WalletFieldInfo {
  chain: WalletChain;
  /** The trimmed address. */
  address: string;
  /** The address passes the chain's shape check. */
  valid: boolean;
  /**
   * The field's own label when it says more than the chain does (an address
   * recognized from its shape under a label like "Tips"). Shown alongside
   * the chain name so the author's wording isn't lost.
   */
  customLabel?: string;
  /** QR payload: the payment URI for a valid address, else the bare address. */
  qrPayload: string;
  /** A payment URI to hand to a wallet app, for a valid address. */
  uri?: string;
  /** Block explorer link, for a valid address on a chain that has one. */
  explorerUrl?: string;
}

/** A wallet-ish value: one token, no spaces, long enough to be an address. */
const ADDRESS_LIKE = /^[A-Za-z0-9:_.@-]{20,}$/;

/** Chains whose address shape is distinctive enough to recognize unlabeled. */
const SELF_EVIDENT: readonly WalletChainId[] = ['btc', 'xmr'];

function build(chain: WalletChain, address: string, customLabel?: string): WalletFieldInfo {
  const valid = chain.validate(address);
  const uri = valid ? chain.uri?.(address) : undefined;
  const explorerUrl = valid ? chain.explorer?.(address) : undefined;
  return { chain, address, valid, customLabel, qrPayload: uri ?? address, uri, explorerUrl };
}

/**
 * Recognize a profile field as a wallet address.
 *
 *   - `$TICKER` labels are always wallets (that's what the editor writes),
 *     valid or not, so a mistyped address still gets a copy button and a
 *     warning instead of falling back to plain text.
 *   - A bare ticker or a chain name ("XMR", "Monero") counts when the value
 *     is a valid address for that chain, so a field like `Bitcoin: https://…`
 *     stays a link.
 *   - An unlabeled Bitcoin or Monero address is recognized from its shape,
 *     keeping the author's label as a caption.
 *   - Any other `$TICKER` with an address-like value becomes a generic wallet.
 */
export function parseWalletField(label: string, value: string): WalletFieldInfo | undefined {
  const address = value.trim();
  if (!address || /\s/.test(address)) return undefined;
  const trimmedLabel = label.trim();
  const isTickerLabel = trimmedLabel.startsWith('$');

  const chain = findWalletChain(trimmedLabel);
  if (chain && (isTickerLabel || chain.validate(address))) {
    return build(chain, address);
  }

  for (const id of SELF_EVIDENT) {
    const candidate = WALLET_CHAINS.find((c) => c.id === id)!;
    if (candidate.validate(address)) {
      return build(candidate, address, trimmedLabel || undefined);
    }
  }

  const ticker = trimmedLabel.slice(1).toUpperCase();
  if (isTickerLabel && /^[A-Z0-9]{2,10}$/.test(ticker) && ADDRESS_LIKE.test(address)) {
    const generic: WalletChain = {
      id: 'generic',
      ticker,
      name: ticker,
      aliases: [],
      color: '',
      validate: () => true,
    };
    return build(generic, address);
  }

  return undefined;
}
