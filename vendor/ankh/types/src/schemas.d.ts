export type Schema = {
    $ref?: string;
    title?: string;
    description?: string;
    /** The section that defines it, as `02 §2.1` or `kinds/media.md#custom-emoji`. */
    at?: string;
    type?: string | string[];
    const?: string | number | boolean;
    enum?: (string | number)[];
    properties?: Record<string, Schema>;
    patternProperties?: Record<string, Schema>;
    additionalProperties?: Schema | boolean;
    items?: Schema;
    oneOf?: Schema[];
    anyOf?: Schema[];
    required?: string[];
    [keyword: string]: unknown;
};
/** What each type holds, and the section that defines it. */
export declare const TYPE_WORDS: Record<string, [string, string]>;
/** The methods of signers (14 §3). */
export declare const SIGNER_METHODS: string[];
/** Every schema, by name. Their `$ref`s are to `#/$defs/<name>`. */
export declare const SCHEMAS: Readonly<Record<string, Schema>>;
