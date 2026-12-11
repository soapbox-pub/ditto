import { describe, it, expect } from 'vitest';

import {
  extractArchiveOrgId,
  extractGathererCard,
  extractRedditPost,
  extractSpotifyEmbed,
  extractTweetId,
  extractWikidataId,
  extractWikipediaTitle,
  extractYouTubeId,
} from './linkEmbed';

describe('link embed extractors', () => {
  it('accept https links', () => {
    expect(extractRedditPost('https://www.reddit.com/r/nostr/comments/abc123/hi')).not.toBeNull();
    expect(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractWikidataId('http://www.wikidata.org/entity/Q42')).toBe('Q42');
    expect(extractWikipediaTitle('https://en.wikipedia.org/wiki/Douglas_Adams')).toBe('Douglas Adams');
    expect(extractGathererCard('https://gatherer.wizards.com/BNG/en-us/156/xenagos-god-of-revels')).not.toBeNull();
  });

  it.each([
    ['reddit', () => extractRedditPost('javascript://reddit.com/r/a/comments/abc%0Aalert(1)')],
    ['youtube', () => extractYouTubeId('javascript://youtu.be/abc')],
    ['twitter', () => extractTweetId('javascript://x.com/a/status/1')],
    ['spotify', () => extractSpotifyEmbed('javascript://open.spotify.com/track/abc')],
    ['archive.org', () => extractArchiveOrgId('javascript://archive.org/details/abc')],
    ['wikidata', () => extractWikidataId('javascript://www.wikidata.org/wiki/Q42')],
    ['wikipedia', () => extractWikipediaTitle('javascript://en.wikipedia.org/wiki/Douglas_Adams')],
    ['gatherer', () => extractGathererCard('javascript://gatherer.wizards.com/BNG/en-us/156/xenagos-god-of-revels')],
    ['gatherer (legacy)', () => extractGathererCard('javascript://gatherer.wizards.com/Pages/Card/Details.aspx?multiverseid=12345')],
  ])('reject a javascript: URL dressed up as %s', (_name, extract) => {
    expect(extract()).toBeNull();
  });
});
