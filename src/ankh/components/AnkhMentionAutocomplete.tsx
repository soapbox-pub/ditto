import type { AnkhRecord } from '@ankh-protocol/ankh/record';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import * as nip19 from '@/lib/nip19';
import { useMemo, useState } from 'react';

import { NostrMentionRow } from '@/components/MentionAutocomplete';
import { MentionDropdown, MentionRow, type MentionAutocompleteProps } from '@/components/MentionDropdown';
import { useSearchProfiles, type SearchProfile } from '@/hooks/useSearchProfiles';
import { profileName } from '@/lib/getDisplayName';

import { useMyAnkhFollows } from '../hooks/useAnkhFollows';
import { useAnkhPeopleSearch, useOncePerPerson } from '../hooks/useAnkhPeopleSearch';
import { profileKey } from '../hooks/useAnkhRecords';
import { asProfile } from '../lib/bodies';
import { shortIdentity } from '../lib/paths';
import { nostrPersonUri } from '../lib/subject';
import { AnkhAvatar, useAnkhName } from './AnkhPerson';

/** The most people of Ankh's to offer before Nostr's. */
const MOST_ON_ANKH = 5;

const pubkeyOf = (profile: SearchProfile) => profile.pubkey;

type Person = { on: 'ankh'; identity: string } | { on: 'nostr'; profile: SearchProfile };

/** The search that found someone kept their profile. */
function nameOf(client: QueryClient, identity: string): string {
  const record = client.getQueryData<AnkhRecord | null>(profileKey(identity));
  return (record && asProfile(record)?.name?.trim()) || shortIdentity(identity);
}

function AnkhMentionRow({ identity, ...row }: { identity: string; isSelected: boolean; isFollowed: boolean; onSelect: () => void }) {
  return <MentionRow {...row} avatar={<AnkhAvatar identity={identity} className="size-8" />} name={<bdi>{useAnkhName(identity)}</bdi>} identifier={shortIdentity(identity)} isKey />;
}

interface AnkhMentionAutocompleteProps extends MentionAutocompleteProps {
  /** Remembers who a name is, and gives the text that stands for them. */
  pick: (name: string, uri: string) => string;
}

/** Offers people on Ankh for an `@query`, and on Nostr, whom a record can name too. */
export function AnkhMentionAutocomplete({ pick, ...props }: AnkhMentionAutocompleteProps) {
  const [query, setQuery] = useState('');
  const found = useAnkhPeopleSearch(query);
  const { data: profiles, followedPubkeys } = useSearchProfiles(query);
  // Whoever is on both hears of it on Ankh, where it's written.
  const [onAnkh, onNostr] = useOncePerPerson(found, profiles, { pubkeyOf, first: 'ankh', most: MOST_ON_ANKH });
  const { identities: followed } = useMyAnkhFollows();
  const client = useQueryClient();
  const people = useMemo((): Person[] => (query ? [
    ...onAnkh.map((identity) => ({ on: 'ankh' as const, identity })),
    ...onNostr.map((profile) => ({ on: 'nostr' as const, profile })),
  ] : []), [query, onAnkh, onNostr]);

  return (
    <MentionDropdown
      {...props}
      people={people}
      onQuery={setQuery}
      keyOf={(p) => (p.on === 'ankh' ? p.identity : p.profile.pubkey)}
      onPick={(p) => (p.on === 'ankh'
        ? pick(nameOf(client, p.identity), p.identity)
        : pick(profileName(p.profile.metadata) || nip19.npubEncode(p.profile.pubkey).slice(0, 12), nostrPersonUri(p.profile.pubkey)))}
      renderPerson={(p, isSelected, onSelect) => (p.on === 'ankh'
        ? <AnkhMentionRow identity={p.identity} isSelected={isSelected} isFollowed={followed.includes(p.identity)} onSelect={onSelect} />
        : <NostrMentionRow profile={p.profile} isSelected={isSelected} isFollowed={followedPubkeys.has(p.profile.pubkey)} onSelect={onSelect} />)}
    />
  );
}
