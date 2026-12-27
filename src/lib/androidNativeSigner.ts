import type { NostrEvent, NostrSigner } from '@nostrify/types';
import { toast } from '@/hooks/useToast';
import { SignerAccountMismatchError, SignerAppMissingError, SignerRejectedError } from '@/lib/signerAccount';
import { getEventHash, verifyEvent } from 'nostr-tools/pure';
import { NostrSignerPlugin } from 'capacitor-plugin-nostr-signer';

import type { BtcSigner } from '@/lib/bitcoin-signers';

// Background decrypts fail quietly, so say why once per run of the app.
let toldAppMissing = false;

function signerAppMissing(): SignerAppMissingError {
  const error = new SignerAppMissingError();
  if (!toldAppMissing) {
    toldAppMissing = true;
    toast({ description: error.message, variant: 'destructive', duration: 15_000 });
  }
  return error;
}

// Modeled on noStrudel's AndroidNativeSigner, adapted to the @nostrify/types
// NostrSigner shape used by the rest of the ditto signer pipeline.
//
// The plugin speaks lowercase hex pubkeys at the boundary, matching the rest
// of the app. Each crypto call also wants a request id (echoed back so multiple
// in-flight requests can be matched up); we generate a fresh UUID per call.
export class AndroidNativeSigner implements BtcSigner {
  readonly packageName: string;

  // Cached on first getPublicKey() call so we don't re-prompt Amber every
  // time the app boots. If the login was persisted with a known pubkey it
  // can be seeded via the constructor.
  private pubkey: string | null;
  private connected = false;

  readonly nip04: NonNullable<NostrSigner['nip04']>;
  readonly nip44: NonNullable<NostrSigner['nip44']>;

  constructor(packageName: string, pubkey?: string) {
    this.packageName = packageName;
    this.pubkey = pubkey ?? null;

    this.nip04 = {
      encrypt: this.nip04Encrypt.bind(this),
      decrypt: this.nip04Decrypt.bind(this),
    };
    this.nip44 = {
      encrypt: this.nip44Encrypt.bind(this),
      decrypt: this.nip44Decrypt.bind(this),
    };
  }

  static async getSignerApps() {
    const { apps } = await NostrSignerPlugin.getInstalledSignerApps();
    return apps;
  }

  // Bind the plugin to this signer's package and learn the user's pubkey if
  // we don't already have it. Safe to call repeatedly — only the first
  // successful call touches the plugin.
  private async setup(): Promise<string> {
    if (this.connected && this.pubkey) return this.pubkey;

    // Asking an app that isn't there fails to launch it. MainActivity turns
    // that into a cancellation; this is what lets us tell the user why.
    const { installed } = await NostrSignerPlugin.isExternalSignerInstalled(this.packageName);
    if (!installed) throw signerAppMissing();

    await NostrSignerPlugin.setPackageName(this.packageName);

    if (!this.pubkey) {
      const result = await NostrSignerPlugin.getPublicKey();
      this.pubkey = result.pubkey;
    }

    this.connected = true;
    return this.pubkey;
  }

  async getPublicKey(): Promise<string> {
    return await this.setup();
  }

  async signEvent(template: Omit<NostrEvent, 'id' | 'pubkey' | 'sig'>): Promise<NostrEvent> {
    const pubkey = await this.getPublicKey();

    // The plugin requires a fully-formed event payload including a precomputed
    // id and a placeholder sig field.
    const withPubkey = { ...template, pubkey } as Omit<NostrEvent, 'id' | 'sig'>;
    const id = getEventHash(withPubkey);
    const eventJson = JSON.stringify({ ...withPubkey, id, sig: '' });

    const result = await NostrSignerPlugin.signEvent(
      this.packageName,
      eventJson,
      id,
      pubkey,
    ).catch((error: unknown) => {
      // REJECTED: refused by a rule saved in the signer. CANCELLED: its prompt was closed.
      const code = (error as { code?: unknown } | null)?.code;
      if (code === 'REJECTED' || code === 'CANCELLED') throw new SignerRejectedError(code === 'REJECTED');
      throw error;
    });

    // Amber's Reject button closes the prompt as a success that carries no event.
    if (!result.event) throw new SignerRejectedError(false);

    const signed = JSON.parse(result.event) as NostrEvent;
    if (!verifyEvent(signed)) {
      throw new Error('Android signer returned an invalid signature');
    }
    // The signer app signs as its selected account, which may not be ours.
    if (signed.pubkey !== pubkey) {
      throw new SignerAccountMismatchError(signed.pubkey, pubkey);
    }
    return signed;
  }

  // Bitcoin PSBT signing — hands the unsigned PSBT to the native signer app
  // (Amber, etc.) which signs the user's Taproot inputs and returns the
  // hex-encoded signed PSBT. Like the other crypto calls, this needs a fresh
  // request id so concurrent requests can be matched up.
  async signPsbt(psbtHex: string): Promise<string> {
    const pubkey = await this.getPublicKey();
    const { result } = await NostrSignerPlugin.signPsbt(
      this.packageName,
      psbtHex,
      crypto.randomUUID(),
      pubkey,
    );
    return result;
  }

  private async nip04Encrypt(pubkey: string, plaintext: string): Promise<string> {
    const myPubkey = await this.getPublicKey();
    const { result } = await NostrSignerPlugin.nip04Encrypt(
      this.packageName,
      plaintext,
      crypto.randomUUID(),
      pubkey,
      myPubkey,
    );
    return result;
  }

  private async nip04Decrypt(pubkey: string, ciphertext: string): Promise<string> {
    const myPubkey = await this.getPublicKey();
    const { result } = await NostrSignerPlugin.nip04Decrypt(
      this.packageName,
      ciphertext,
      crypto.randomUUID(),
      pubkey,
      myPubkey,
    );
    return result;
  }

  private async nip44Encrypt(pubkey: string, plaintext: string): Promise<string> {
    const myPubkey = await this.getPublicKey();
    const { result } = await NostrSignerPlugin.nip44Encrypt(
      this.packageName,
      plaintext,
      crypto.randomUUID(),
      pubkey,
      myPubkey,
    );
    return result;
  }

  private async nip44Decrypt(pubkey: string, ciphertext: string): Promise<string> {
    const myPubkey = await this.getPublicKey();
    const { result } = await NostrSignerPlugin.nip44Decrypt(
      this.packageName,
      ciphertext,
      crypto.randomUUID(),
      pubkey,
      myPubkey,
    );
    return result;
  }
}
