#!/usr/bin/env node

/**
 * Runs a `zsp` command with a certificate signer attached, so `zsp publish` can
 * create and renew the NIP-C1 ownership proof (kind 30509) on its own.
 *
 * The proof is what claims the app on Zapstore: the APK signing key vouches for
 * the Nostr key that publishes the listing. zsp only takes that signature from
 * its interactive wizard or from hotbox, a vault it talks to over a Unix
 * socket. CI has neither, so this answers hotbox's one proof request using the
 * keystore CI already signs the APK with. zsp decides when a proof is needed
 * (none active, or under 30 days left) and checks everything returned here.
 *
 * Protocol: internal/hotbox/hotbox.go in https://github.com/zapstore/zsp
 *
 * Usage:
 *   PROOF_PEM=signing.pem PROOF_PUBKEY=<hex> \
 *     node scripts/zapstore-proof-signer.mjs zsp publish -q zapstore.yaml
 *
 * PROOF_PEM holds the APK signing key and certificate. PROOF_PUBKEY is the
 * Nostr key that publishes the listing.
 */

import { spawn } from 'node:child_process';
import { X509Certificate, createPrivateKey, randomBytes, sign } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const PROTO_VERSION = 1;
const OP_PROOF = 3;
const STATUS_OK = 0;
const STATUS_PIN = 1;
const STATUS_BAD = 3;
const HEADER_LENGTH = 6;
const PIN_LENGTH = 32;
/** PIN length prefix, PIN, created_at, expiry. */
const PROOF_BODY_LENGTH = 2 + PIN_LENGTH + 8 + 8;

function fail(message) {
  console.error(`zapstore-proof-signer: ${message}`);
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
const { PROOF_PEM, PROOF_PUBKEY, ...parentEnv } = process.env;
if (!command) fail('no command given');
if (!PROOF_PEM) fail('PROOF_PEM is required');
if (!/^[0-9a-f]{64}$/.test(PROOF_PUBKEY ?? '')) fail('PROOF_PUBKEY must be a hex public key');

const pem = fs.readFileSync(PROOF_PEM);
const key = createPrivateKey(pem);
const certificate = new X509Certificate(pem);
if (!certificate.checkPrivateKey(key)) fail('the certificate in PROOF_PEM does not match its key');
const certificateHash = Buffer.from(certificate.fingerprint256.replaceAll(':', ''), 'hex');

const pin = randomBytes(PIN_LENGTH / 2).toString('hex');

function frame(status, body = Buffer.alloc(0)) {
  const header = Buffer.alloc(HEADER_LENGTH);
  header[0] = PROTO_VERSION;
  header[1] = status;
  header.writeUInt32BE(body.length, 2);
  return Buffer.concat([header, body]);
}

function respond(op, body) {
  if (op !== OP_PROOF || body.length !== PROOF_BODY_LENGTH || body.readUInt16BE(0) !== PIN_LENGTH) {
    return frame(STATUS_BAD);
  }
  if (body.toString('utf8', 2, 2 + PIN_LENGTH) !== pin) return frame(STATUS_PIN);

  const createdAt = body.readBigUInt64BE(2 + PIN_LENGTH);
  const expiry = body.readBigUInt64BE(2 + PIN_LENGTH + 8);
  const message = `Verifying at ${createdAt} until ${expiry} that I control the following Nostr public key: ${PROOF_PUBKEY}`;
  const signature = sign('sha256', Buffer.from(message), key);

  const length = Buffer.alloc(4);
  length.writeUInt32BE(signature.length);
  console.error(`zapstore-proof-signer: signed an ownership proof for certificate ${certificateHash.toString('hex')}`);
  return frame(STATUS_OK, Buffer.concat([Buffer.from(PROOF_PUBKEY, 'hex'), certificateHash, length, signature]));
}

const server = net.createServer((socket) => {
  let received = Buffer.alloc(0);
  socket.on('error', () => socket.destroy());
  socket.on('data', (chunk) => {
    received = Buffer.concat([received, chunk]);
    if (received.length < HEADER_LENGTH) return;
    const length = received.readUInt32BE(2);
    if (received[0] !== PROTO_VERSION || length > PROOF_BODY_LENGTH) {
      socket.end(frame(STATUS_BAD));
      return;
    }
    if (received.length < HEADER_LENGTH + length) return;
    socket.end(respond(received[1], received.subarray(HEADER_LENGTH, HEADER_LENGTH + length)));
  });
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zapstore-proof-'));
const socketPath = path.join(dir, 'signer.sock');
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));

server.listen(socketPath, () => {
  const child = spawn(command, args, {
    stdio: 'inherit',
    env: { ...parentEnv, HOTBOX_SOCKET: socketPath, HOTBOX_PIN: pin },
  });
  child.on('error', (error) => fail(error.message));
  child.on('exit', (code) => process.exit(code ?? 1));
});
