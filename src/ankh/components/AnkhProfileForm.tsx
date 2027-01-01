// Who one is on Ankh: name, pictures and a few words. For signup, and to
// change it later.

import { Camera, Loader2, SmilePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { AvatarShapePicker } from '@/components/AvatarShapePicker';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/useToast';
import { isValidAvatarShape, shapedAvatarBorderStyle } from '@/lib/avatarShape';
import { cn } from '@/lib/utils';

import { useAnkhRelays, useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhProfile, useAnkhProfileTheme } from '../hooks/useAnkhRecords';
import { useNostrLinking } from '../hooks/useNostrAccount';
import { MAX_NAME, type ProfileBody } from '../lib/bodies';
import { describeAnkhError } from '../lib/errors';
import { prepareImage, type PreparedImage } from '../lib/images';
import { profileBody, type AnkhProfileDraft } from '../lib/profile';
import { nostrAccountOf, setNostrAccountOf } from '../nostrAccounts';
import { AnkhPicture } from './AnkhPicture';

function usePreview(image: PreparedImage | undefined): string | undefined {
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
  onChange: (draft: AnkhProfileDraft) => void;
  before?: ProfileBody;
}

export function AnkhProfileFields({ draft, onChange, before = {} }: AnkhProfileFieldsProps) {
  const intl = useIntl();
  const file = useRef<HTMLInputElement>(null);
  const picking = useRef<'avatar' | 'banner'>('avatar');
  const avatar = usePreview(draft.avatar);
  const banner = usePreview(draft.banner);
  const [isPickingShape, setPickingShape] = useState(false);
  const shape = isValidAvatarShape(draft.shape) ? draft.shape : undefined;
  const pick = (which: 'avatar' | 'banner') => {
    picking.current = which;
    file.current?.click();
  };
  const chosen = async (picked: File) => {
    const which = picking.current;
    try {
      onChange({ ...draft, [which]: await prepareImage(picked, which === 'avatar' ? 'avatar' : 'image') });
    } catch {
      toast({ title: intl.formatMessage({ id: 'ankh.compose.badPicture', defaultMessage: "That picture couldn't be read." }), variant: 'destructive' });
    }
  };
  const name = intl.formatMessage({ id: 'ankh.profile.name', defaultMessage: 'Name' });
  const about = intl.formatMessage({ id: 'ankh.profile.about', defaultMessage: 'A few words about you' });

  return (
    <div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) void chosen(picked);
        }}
      />
      <button type="button" onClick={() => pick('banner')} aria-label={intl.formatMessage({ id: 'ankh.profile.banner', defaultMessage: 'Choose a banner' })} className="relative block h-28 w-full overflow-hidden rounded-2xl bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {banner ? <img src={banner} alt="" className="size-full object-cover" /> : before.banner && <AnkhPicture picture={before.banner} className="size-full" />}
        <Camera className="absolute right-3 top-3 size-5 text-muted-foreground" />
      </button>
      <div className="relative ml-4 -mt-10 flex items-end gap-2">
        <button type="button" onClick={() => pick('avatar')} aria-label={intl.formatMessage({ id: 'ankh.profile.avatar', defaultMessage: 'Choose a picture of you' })} className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" style={shape ? shapedAvatarBorderStyle : undefined}>
          <Avatar shape={shape} className={cn('items-center justify-center bg-secondary', shape ? 'm-1 size-[4.5rem]' : 'size-20 border-4 border-background')}>
            {avatar ? <img src={avatar} alt="" className="size-full object-cover" /> : before.avatar ? <AnkhPicture picture={before.avatar} className="size-full" /> : <Camera className="size-6 text-muted-foreground" />}
          </Avatar>
        </button>
        <Popover open={isPickingShape} onOpenChange={setPickingShape}>
          <PopoverTrigger asChild>
            <Button type="button" variant="secondary" size="sm" className="gap-1.5 rounded-full">
              <SmilePlus className="size-4" /><FormattedMessage id="profileCard.setAvatarShape" defaultMessage="Set avatar shape" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={8} className="w-[340px] max-w-[calc(100vw-2rem)] p-0 overflow-hidden" onOpenAutoFocus={(e) => e.preventDefault()}>
            <AvatarShapePicker
              hasShape={!!shape}
              onShape={(chosen) => {
                onChange({ ...draft, shape: chosen });
                setPickingShape(false);
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      <div className="mt-4 space-y-3">
        <Input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} maxLength={MAX_NAME} placeholder={name} aria-label={name} autoComplete="nickname" className="h-12 rounded-full px-5 text-base" />
        <Textarea value={draft.content} onChange={(e) => onChange({ ...draft, content: e.target.value })} maxLength={5000} placeholder={about} aria-label={about} className="rounded-2xl px-5 py-3 text-base" />
      </div>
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
      if (said || now.avatar || now.banner) {
        const body = await profileBody(me, now, profile, relays);
        await setProfile(body, record);
        void mirrorProfile(me, body as ProfileBody).catch((e) => console.warn('The Nostr account still has the old profile:', e));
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
      <AnkhProfileFields draft={now} onChange={setDraft} before={profile} />
      <Button onClick={() => void save()} disabled={!draft || busy} className="w-full gap-2 rounded-full">
        {busy && <Loader2 className="size-4 animate-spin" />}<FormattedMessage id="common.save" defaultMessage="Save" />
      </Button>
    </div>
  );
}
