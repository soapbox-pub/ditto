import { type AnkhSigner, type SignerFailure, type SignerRequest } from './signer.ts';
/** Asks a signer something: `window.ankh.signer`, or the same over another transport. Rejects with a `SignerError`. */
export type CallSigner = (request: SignerRequest) => Promise<unknown>;
/** 14 §5.2: an error with the members of a response's. */
export declare class SignerError extends Error {
    readonly code: string;
    readonly key?: string;
    constructor({ code, message, key }: SignerFailure);
}
/** 14 §5.2: what a page of `origin` has as `window.ankh`. */
export declare function browserProvider(signer: AnkhSigner, origin: string): {
    readonly signer: CallSigner;
};
/** 14 §5.3: a signer on a Unix socket. */
export declare class SocketSigner {
    private readonly signer;
    private readonly name;
    /** The OS user of each client, by its secret's digest. */
    private readonly users;
    constructor(signer: AnkhSigner, name: string);
    /** Greets a connection by `user`, whom the caller has from the socket's peer credentials. Gives what takes its bytes. */
    accept(user: string, write: (line: string) => void, close: () => void): (chunk: Uint8Array) => void;
}
/** 14 §5.3: a client's side of a Unix socket. `data` takes what comes from it, and `closed` is for when it ends. */
export declare function socketClient(write: (line: string) => void, secret?: string): {
    signer: CallSigner;
    data: (chunk: Uint8Array) => void;
    closed: () => void;
    readonly secret: string | undefined;
};
