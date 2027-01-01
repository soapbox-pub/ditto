import { checkDefinition, COMMENT_KIND } from '@ankh-protocol/ankh/kinds';
import { checkQuery, hopeless, type Filter } from '@ankh-protocol/ankh/query';
import { describe, expect, it } from 'vitest';

import { HIGHLIGHT_KIND, knownKinds, POLL_KIND } from '../kinds/definitions';
import { feedFilter } from './feedFilters';

/** Why a relay would refuse a query that could find nothing (spec 08 §2.1). */
const refusal = (where: Filter) => hopeless({ where }, (kind) => {
  const definition = knownKinds(kind);
  return definition && { index: checkDefinition(definition), readers: definition.readers !== undefined };
});

describe('feedFilter', () => {
  it('asks for what every relay takes', () => {
    for (const choice of [{}, { withComments: true }, { topic: 'cats', withComments: true }, { text: 'cats' }, { media: 'image' as const, text: 'cats' }, { nostrKinds: [9802, 2003, 1068, 20] }, { besideNostr: true }, { text: 'cats', besideNostr: true }]) {
      const where = feedFilter(choice)!;
      expect(() => checkQuery({ where })).not.toThrow();
      expect(refusal(where)).toBeUndefined();
    }
    expect(feedFilter({ withComments: true })).toMatchObject({ kind: { $in: expect.arrayContaining([COMMENT_KIND]) } });
  });

  it('has the relay look up more follows than a query can name', () => {
    const me = 'did:key:me';
    const many = Array.from({ length: 1500 }, (_, i) => 'did:key:' + i);
    expect(feedFilter({ authors: many.slice(0, 9), follower: me })).toMatchObject({ author: { $in: many.slice(0, 9) } });
    for (const choice of [{ authors: [me, ...many] }, { authors: many, text: 'cats' }, { authors: [me, ...many], nostrKinds: [9802, 2003] }]) {
      const where = feedFilter({ ...choice, follower: me })!;
      expect(() => checkQuery({ where })).not.toThrow();
      expect(refusal(where)).toBeUndefined();
      expect(JSON.stringify(where)).toContain('$from');
      expect(JSON.stringify(where)).not.toContain(many[0] + '"');
    }
  });

  it('has the same sort of thing for a page of Nostr kinds', () => {
    expect(feedFilter({ nostrKinds: [9802] })).toEqual({ kind: HIGHLIGHT_KIND });
    expect(feedFilter({ nostrKinds: [1068] })).toEqual({ kind: POLL_KIND });
    expect(feedFilter({ nostrKinds: [31124] })).toBeUndefined();
  });
});
