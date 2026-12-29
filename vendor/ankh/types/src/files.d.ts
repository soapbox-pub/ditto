/** 06 §3: the bytes of a chunk before it's encrypted, and what encrypting adds to each. */
export declare const FILE_CHUNK = 65536;
/** 06 §3: a new file's secret. Never use one for two files. */
export declare function createFileSecret(): string;
/** 06 §3: the bytes a file of `size` bytes is padded to: Padmé, of at least 1,024. */
export declare function paddedFileSize(size: number): number;
/** 06 §3: the bytes to fetch of a file whose `size`, before it was encrypted, is this. */
export declare function encryptedFileSize(size: number): number;
/** 06 §3: a file, encrypted. Its record names the CID of what this returns, and the size of what it's given. */
export declare function encryptFile(secret: string, file: Uint8Array): Uint8Array;
/** 06 §3: a file, decrypted, given its record's `secret` and `size`. Throws `unsupported:` for a secret of a type this version doesn't have. */
export declare function decryptFile(secret: string, size: number, encrypted: Uint8Array): Uint8Array;
/** 06 §3: which bytes of an encrypted file to fetch to read those of the file from `start` up to, not including, `end`. */
export declare function encryptedRange(size: number, start: number, end: number): {
    start: number;
    end: number;
};
/** 06 §3: the bytes of a file from `start` up to `end`, given the bytes `encryptedRange` says to fetch for them. */
export declare function decryptRange(secret: string, size: number, start: number, end: number, encrypted: Uint8Array): Uint8Array;
