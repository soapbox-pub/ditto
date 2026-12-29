import type { ErrorCode } from './http.ts';
/** The operations on files (11 §8). */
export declare const FILE_OPERATIONS: {
    readonly upload: string;
    readonly list: string;
    readonly delete: string;
};
/** The most files one request to keep them may name (11 §4). */
export declare const MAX_KEEP = 1000;
/** The least that the largest file a relay takes may be, and what it is if it doesn't say (11 §7). */
export declare const MIN_FILE_LIMIT = 16777216;
/** What a relay says of the files it takes, as `files` in its information document (11 §7). */
export interface FilesInfo {
    maxBytes?: number;
    types?: string[];
    restricted?: boolean;
    keep?: number | 'forever';
}
/** A file as its relay lists it, and answers to an upload (11 §3, §5). */
export interface KeptFile {
    cid: string;
    size: number;
    type: string;
    uploaded: string;
}
/** The body of `POST /files` (11 §4). */
export interface KeepRequest {
    files: {
        cid: string;
        size: number;
    }[];
    from?: string[];
}
/** What became of one file of a request to keep it (11 §4). */
export type KeepState = {
    cid: string;
    state: 'kept' | 'fetching' | 'missing';
} | {
    cid: string;
    state: 'refused';
    error: {
        code: ErrorCode;
    };
};
/**
 * What files of each type start with (11 §2.1): bytes in hexadecimal, ASCII in quotes, `..` for any byte, and `…` for
 * any number of them. The first type that fits is the one.
 */
export declare const FILE_TYPES: Readonly<Record<string, readonly string[]>>;
/** How many of a file's first bytes `typeOfBytes` looks at. */
export declare const TYPE_BYTES = 64;
/** The media type that a file is read as (11 §2.1), by its first `TYPE_BYTES` bytes. */
export declare function typeOfBytes(start: Uint8Array): string;
/** Where the relay with a base URL (07 §1.2) has a file (11 §1). */
export declare const fileAt: (base: string, cid: string) => string;
/** Check the CID that names a file, all that its URL has after `/files/`: `unsupported` if it's only well-formed (11 §1). */
export declare function checkFileCid(cid: unknown): asserts cid is string;
/** Where the file with this CID is, by one of the URLs that `from` has (11 §4). */
export declare function fileUrl(template: string, cid: string): string;
/** Read the body of `POST /files` (11 §4). A CID of another type is left in it, for its own answer. Throws `invalid:`. */
export declare function readKeepRequest(body: unknown, o?: {
    loopback?: boolean;
}): KeepRequest;
/** Does a relay that says this of itself take files of a type (11 §7)? */
export declare function takesType(info: FilesInfo, type: string): boolean;
/** Check a relay's `files` (11 §7). Members it doesn't know are ignored. Throws `invalid:`. */
export declare function checkFilesInfo(x: unknown): FilesInfo;
/** The media type of a kind's definition, which is a file (07 §4.1). */
export declare const DEFINITION_TYPE = "application/json";
/** A request's headers that matter to reading a file. */
export interface FileRequest {
    range?: string | undefined;
    ifRange?: string | undefined;
    ifNoneMatch?: string | undefined;
}
/** How to answer who reads a file: the bytes from `start` to before `end`, unless it's 304 or 416. */
export interface FileAnswer {
    status: 200 | 206 | 304 | 416;
    headers: Record<string, string>;
    start: number;
    end: number;
}
/** How a relay that has a file answers a `GET` for it (11 §2). For `HEAD`, leave out `range`. The headers are all but CORS's. */
export declare function fileAnswer(cid: string, file: {
    size: number;
    type: string;
}, request?: FileRequest): FileAnswer;
