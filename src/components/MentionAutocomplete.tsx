import { useState } from 'react';
import * as nip19 from '@/lib/nip19';
import { useIntl } from 'react-intl';

import { EmojifiedText } from '@/components/CustomEmoji';
import { MentionDropdown, MentionRow, type MentionAutocompleteProps } from '@/components/MentionDropdown';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useNip05Verify } from '@/hooks/useNip05Verify';
import { useSearchProfiles, type SearchProfile } from '@/hooks/useSearchProfiles';
import { getAvatarShape } from '@/lib/avatarShape';
import { profileName } from '@/lib/getDisplayName';
import { parseProfileImeta } from '@/lib/profileImeta';

/** Offers Nostr profiles for an `@query`, and puts in `nostr:npub1...` for the one picked. */
export function MentionAutocomplete(props: MentionAutocompleteProps) {
  const [query, setQuery] = useState('');
  const { data: profiles, followedPubkeys } = useSearchProfiles(query);
  return (
    <MentionDropdown
      {...props}
      people={profiles ?? []}
      onQuery={setQuery}
      keyOf={(profile) => profile.pubkey}
      onPick={(profile) => 'nostr:' + nip19.npubEncode(profile.pubkey)}
      renderPerson={(profile, isSelected, onSelect) => (
        <NostrMentionRow profile={profile} isSelected={isSelected} isFollowed={followedPubkeys.has(profile.pubkey)} onSelect={onSelect} />
      )}
    />
  );
}

export function NostrMentionRow({
  profile,
  ...row
}: {
  profile: SearchProfile;
  isSelected: boolean;
  isFollowed: boolean;
  onSelect: () => void;
}) {
  const intl = useIntl();
  const { metadata, pubkey } = profile;
  const displayName = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  const nip05 = metadata.nip05;
  const { data: nip05Verified } = useNip05Verify(nip05, pubkey);
  const nip05Display = nip05Verified && nip05 ? (nip05.startsWith('_@') ? nip05.slice(2) : nip05) : undefined;

  return (
    <MentionRow
      {...row}
      avatar={(
        <Avatar shape={getAvatarShape(metadata)} className="size-8">
          <AvatarImage src={metadata.picture} imeta={parseProfileImeta(profile.event.tags, metadata)?.picture} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-xs">
            <AvatarInitial name={displayName} id={profile.pubkey} />
          </AvatarFallback>
        </Avatar>
      )}
      name={<EmojifiedText tags={profile.event.tags}>{displayName}</EmojifiedText>}
      identifier={nip05Display || nip19.npubEncode(pubkey)}
      isKey={!nip05Display}
    />
  );
}
