// Who one is on Ankh: name, pictures and a few words. For signup, and to
// change it later.

import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { UploadStatus } from '@/components/AttachmentProgress';
import { ProfileCard } from '@/components/ProfileCard';
import { Button } from '@/components/ui/button';
import { useProfileImagePicker } from '@/hooks/useProfileImagePicker';
import { toast } from '@/hooks/useToast';

import { useAnkhRelays, useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhProfile, useAnkhProfileTheme } from '../hooks/useAnkhRecords';
import { useNostrLinking } from '../hooks/useNostrAccount';
import { MAX_NAME, type ProfileBody } from '../lib/bodies';
import { describeAnkhError } from '../lib/errors';
import { prepareImage, type PreparedImage } from '../lib/images';
import { profileBody, type AnkhProfileDraft } from '../lib/profile';
import { nostrAccountOf, setNostrAccountOf } from '../nostrAccounts';
import { usePictureUrl } from './AnkhPicture';

const LIMITS = { name: MAX_NAME, about: 5000 };

function usePreview(image: PreparedImage | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!image) return setUrl(undefined);
    const made = URL.createObjectURL(new Blob([image.bytes as Uint8Array<ArrayBuffer>], { type: image.type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [image]);
  return url;
}

interface AnkhProfileFieldsProps {
  draft: AnkhProfileDraft;
  onChange: (patch: Partial<AnkhProfileDraft>) => void;
  before?: ProfileBody;
}

/** The card that a Nostr profile is edited on, for an Ankh one. */
export function AnkhProfileFields({ draft, onChange, before = {} }: AnkhProfileFieldsProps) {
  const intl = useIntl();
  const avatar = { now: usePreview(draft.avatar), before: usePictureUrl(draft.avatar === null ? undefined : before.avatar) };
  const banner = { now: usePreview(draft.banner), before: usePictureUrl(before.banner) };
  const { pick, picker, isPreparing } = useProfileImagePicker(async (file, field) => {
    try {
      onChange(field === 'picture' ? { avatar: await prepareImage(file, 'avatar') } : { banner: await prepareImage(file, 'image') });
    } catch {
      toast({ title: intl.formatMessage({ id: 'ankh.compose.badPicture', defaultMessage: "That picture couldn't be read." }), variant: 'destructive' });
    }
  });

  return (
    <div className="space-y-4">
      {picker}
      <ProfileCard
        metadata={{ name: draft.name, about: draft.content, shape: draft.shape, picture: avatar.now ?? avatar.before, banner: banner.now ?? banner.before }}
        onChange={({ name, about, shape, picture }) => onChange({
          ...(name !== undefined ? { name } : {}),
          ...(about !== undefined ? { content: about } : {}),
          ...(typeof shape === 'string' ? { shape } : {}),
          ...(picture === '' ? { avatar: null } : {}),
        })}
        onPickImage={pick}
        limits={LIMITS}
        showNip05={false}
      />
      {isPreparing && <UploadStatus preparing />}
    </div>
  );
}

/** Changes the profile of the account in use. */
export function AnkhProfileForm({ onDone }: { onDone?: () => void }) {
  const intl = useIntl();
  const { me } = useAnkhUser();
  const relays = useAnkhRelays();
  const { profile, record, isLoading } = useAnkhProfile(me);
  const { theme, isFetched } = useAnkhProfileTheme(me);
  const { setProfile, setLooks } = useAnkhActions();
  const { mirrorProfile } = useNostrLinking();
  const [draft, setDraft] = useState<AnkhProfileDraft>();
  const [busy, setBusy] = useState(false);
  // It's filled in once it's here, and then it's the user's.
  useEffect(() => setDraft(undefined), [me]);
  if (!me || isLoading || !isFetched) return <Loader2 className="mx-auto my-8 size-5 animate-spin text-muted-foreground" />;
  const now = draft ?? { name: profile.name ?? '', content: profile.content ?? '', shape: theme?.shape ?? '' };

  const save = async () => {
    setBusy(true);
    try {
      // From now on it's no longer what the Nostr one says.
      const mine = nostrAccountOf(me);
      if (mine?.profileOf !== undefined) setNostrAccountOf(me, { ...mine, profileOf: undefined });
      const said = now.name.trim() !== (profile.name ?? '') || now.content.trim() !== (profile.content ?? '');
      if (said || now.avatar !== undefined || now.banner) {
        const body = await profileBody(me, now, profile, relays);
        await setProfile(body, record);
        void mirrorProfile(me, body as ProfileBody, profile).catch((e) => console.warn('The Nostr account still has the old profile:', e));
      }
      if (now.shape !== (theme?.shape ?? '')) await setLooks({ shape: now.shape || null });
      setDraft(undefined);
      toast({ title: intl.formatMessage({ id: 'ankh.profile.saved', defaultMessage: 'Profile saved' }) });
      onDone?.();
    } catch (e) {
      toast({ title: describeAnkhError(intl, e), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <AnkhProfileFields draft={now} onChange={(patch) => setDraft((draft) => ({ ...(draft ?? now), ...patch }))} before={profile} />
      <Button onClick={() => void save()} disabled={!draft || busy} className="w-full gap-2 rounded-full">
        {busy && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="common.save" defaultMessage="Save" />
      </Button>
    </div>
  );
}
