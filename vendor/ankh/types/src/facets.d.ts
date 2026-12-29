import type { Body } from './record.ts';
/** The styles of kinds/fields.md#facets. */
export declare const STYLES: readonly string[];
/** A facet, as `facetsOf` keeps it: code points `start` to `end` of `content`, how they look, and what they mark. */
export interface Facet {
    start: number;
    end: number;
    styles?: string[];
    feature?: {
        variant: 'mention';
        uri: string;
    } | {
        variant: 'link';
        uri: string;
    } | {
        variant: 'topic';
        topic: string;
    } | {
        variant: 'emoji';
        cid: string;
    };
}
/** The code points of `content` that a facet covers, `start` up to `end`. */
export declare function facetText(content: string, facet: Pick<Facet, 'start' | 'end'>): string;
/**
 * The facets of a valid body a client shows (kinds/fields.md#facets): those in order, each
 * starting where the one before ends or later, ending after it starts and
 * within `content`. Of each, the styles this client knows, and its feature if
 * it's a link, a mention in `mentions`, a topic in `topics` or an emoji in
 * `emojis`; one left with neither is plain text. A relay can't check
 * these, since a definition relates no field to another.
 */
export declare function facetsOf(body: Body): Facet[];
