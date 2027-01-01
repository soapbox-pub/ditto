import { FOLLOW_KIND } from '@ankh-protocol/ankh/kinds';
import { useQuery } from '@tanstack/react-query';
import { Copy, FileJson, Flag, Link2, MapPin, MoreHorizontal, Share2, VolumeX } from 'lucide-react';
import * as nip19 from '@/lib/nip19';
import { lazy, Suspense, useMemo, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl, type IntlShape } from 'react-intl';
import { Link } from 'react-router-dom';

import { MenuCloseButton, MenuDivider, MenuItem, QuickAction, QuickActions } from '@/components/ActionMenu';
import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { ARC_OVERHANG_PX } from '@/components/ArcBackground';
import { EmojifiedText } from '@/components/CustomEmoji';
import { FollowButton } from '@/components/FollowButton';
import { NoTabsEmptyState } from '@/components/NoTabsEmptyState';
import { ProfileTabBar, type ProfileTabItem } from '@/components/ProfileTabBar';
import { OwnProfileTheme, VisitedProfileTheme } from '@/components/ProfileTheme';
import { StatusBubble } from '@/components/UserStatus';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useAuthor } from '@/hooks/useAuthor';
import { useAppContext } from '@/hooks/useAppContext';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { usePaintedProfileTheme } from '@/hooks/usePaintedProfileTheme';
import { useProfileTab } from '@/hooks/useProfileTab';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { toast } from '@/hooks/useToast';
import { getAvatarShape } from '@/lib/avatarShape';
import { profileName } from '@/lib/getDisplayName';
import { canShare, shareOrCopy } from '@/lib/share';

import { AnkhReportDialog } from '../components/AnkhReportDialog';
import { AnkhFeedList } from '../components/AnkhFeedList';
import { AnkhLabels } from '../components/AnkhLabels';
import { AnkhAvatar, AnkhFollowButton, AnkhPersonRow, useAnkhName } from '../components/AnkhPerson';
import { AnkhPicture, DRAWN } from '../components/AnkhPicture';
import { AnkhPictureLightbox } from '../components/AnkhPictureLightbox';
import { AnkhStatus } from '../components/AnkhStatus';
import { AnkhLink, AnkhText } from '../components/AnkhText';
import { engine } from '../engine';
import { useAnkhRelays, useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhFeed } from '../hooks/useAnkhFeed';
import { useAnkhFollows } from '../hooks/useAnkhFollows';
import { useAnkhMutes } from '../hooks/useAnkhMutes';
import { useAnkhProfileFromHomes, useAnkhProfileTabs, useAnkhStatus } from '../hooks/useAnkhRecords';
import { useAnkhTheme, useThemeFiles } from '../hooks/useAnkhTheme';
import type { ProfileTabBody } from '../lib/bodies';
import { withHomes } from '../lib/homes';
import { personPath, shortIdentity } from '../lib/paths';
import { CORE_TABS, coreTabOf, MOST_TABS, tabFilter, type CoreTab } from '../lib/profileTabs';

const AnkhTabDialog = lazy(() => import('../components/AnkhTabDialog'));

/** The usual tabs' names, which are stored in English. */
const CORE_LABELS = defineMessages({
  posts: { id: 'ankh.person.posts', defaultMessage: 'Posts' },
  replies: { id: 'ankh.person.replies', defaultMessage: 'Replies' },
  media: { id: 'ankh.person.media', defaultMessage: 'Media' },
  articles: { id: 'ankh.person.articles', defaultMessage: 'Articles' },
});

const MOST_FOLLOWERS = 200;

function useFollowers(identity: string) {
  const relays = useAnkhRelays();
  const where = { kind: FOLLOW_KIND, 'body.subject': identity };
  const count = useQuery({ queryKey: ['ankh', 'followers', identity, 'count'], queryFn: async () => (await engine.counts({ ...where, 'body.subject': { $in: [identity] } }, 'body.subject', await withHomes(identity, relays)))[0] ?? 0 });
  return { where, relays, count: count.data ?? 0 };
}

/** Someone on Nostr in a list, as `AnkhPersonRow` is for someone on Ankh. */
function NostrPersonRow({ pubkey, onSelect }: { pubkey: string; onSelect: () => void }) {
  const intl = useIntl();
  const { data } = useAuthor(pubkey);
  const name = profileName(data?.metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
  return (
    <Link to={`/${nip19.npubEncode(pubkey)}`} onClick={onSelect} className="flex items-center gap-3 px-4 py-3 border-b border-border-subtle hover:bg-secondary/30 transition-colors focus-visible:outline-none focus-visible:bg-secondary/60">
      <Avatar shape={getAvatarShape(data?.metadata)} className="size-11">
        <AvatarImage src={data?.metadata?.picture} imeta={data?.imeta?.picture} alt={name} />
        <AvatarFallback className="bg-primary/20 text-primary text-sm"><AvatarInitial name={name} id={pubkey} /></AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-[15px] truncate"><EmojifiedText tags={data?.event?.tags ?? []}>{name}</EmojifiedText></p>
        <p className="text-sm text-muted-foreground truncate">{data?.metadata?.about?.trim() || nip19.npubEncode(pubkey)}</p>
      </div>
      <FollowButton pubkey={pubkey} />
    </Link>
  );
}

/** Who follows someone, or whom they follow. */
function PeopleDialog({ identity, which, onClose }: { identity: string; which: 'followers' | 'following'; onClose: () => void }) {
  const { where, relays } = useFollowers(identity);
  const { identities: following, pubkeys } = useAnkhFollows(identity);
  const { data: followers = [], isLoading } = useQuery({
    queryKey: ['ankh', 'followers', identity, 'list'],
    queryFn: async () => [...new Set((await engine.query({ where, limit: MOST_FOLLOWERS }, await withHomes(identity, relays))).records.map((e) => e.author))],
    enabled: which === 'followers',
  });
  const people = which === 'followers' ? followers : following;
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-md gap-0 p-0">
        <DialogTitle className="p-4 text-base">
          {which === 'followers' ? <FormattedMessage id="ankh.person.followersTitle" defaultMessage="Followers" /> : <FormattedMessage id="ankh.person.followingTitle" defaultMessage="Following" />}
        </DialogTitle>
        <div className="max-h-[70dvh] overflow-y-auto">
          {isLoading && which === 'followers' && <Skeleton className="m-4 h-12" />}
          {people.map((p) => <AnkhPersonRow key={p} identity={p} onSelect={onClose} />)}
          {which === 'following' && pubkeys.map((pubkey) => <NostrPersonRow key={pubkey} pubkey={pubkey} onSelect={onClose} />)}
          {!isLoading && people.length + (which === 'following' ? pubkeys.length : 0) === 0 && <p className="px-4 py-12 text-center text-muted-foreground"><FormattedMessage id="ankh.person.nobody" defaultMessage="Nobody yet." /></p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const coreTab = (intl: IntlShape, name: CoreTab): ProfileTabItem<ProfileTabBody> => ({ id: name, title: CORE_TABS[name].title, label: intl.formatMessage(CORE_LABELS[name]) });

/** One that the owner made, whose name is all there is to tell it by. */
const ownTab = (tab: ProfileTabBody): ProfileTabItem<ProfileTabBody> => ({ id: `tab:${tab.title}`, title: tab.title, label: tab.title, tab });

const bodyOf = ({ id, tab }: ProfileTabItem<ProfileTabBody>): ProfileTabBody => tab ?? CORE_TABS[id as CoreTab];

/** The feed of one tab. */
function TabFeed({ identity, tab }: { identity: string; tab: ProfileTabBody }) {
  const { identities, isLoaded } = useAnkhFollows(identity);
  const where = useMemo(() => tabFilter(tab, identity, identities), [tab, identity, identities]);
  const isTheirs = tab.from === 'author' && !tab.people;
  const waits = tab.from === 'follows' && !tab.people && !isLoaded;
  const feed = useAnkhFeed(where, isTheirs ? { showMuted: true, of: identity } : { curated: tab.from === 'everyone' });
  return <AnkhFeedList feed={waits ? { ...feed, isLoading: true } as typeof feed : feed} empty={<FormattedMessage id="ankh.person.empty" defaultMessage="Nothing here yet." />} />;
}

export function AnkhPersonPage({ identity }: { identity: string }) {
  const intl = useIntl();
  const { config } = useAppContext();
  const origin = useShareOrigin();
  const { me } = useAnkhUser();
  const name = useAnkhName(identity);
  const { profile, record, isLoading } = useAnkhProfileFromHomes(identity);
  const { identities, pubkeys, isLoaded } = useAnkhFollows(identity);
  const following = identities.length + pubkeys.length;
  const { count: followers } = useFollowers(identity);
  const { mutesOf } = useAnkhMutes();
  const { mute, unmute, setLooks, setTabs, attachToTheme, attempt } = useAnkhActions();
  const { theme, isFetched } = useAnkhTheme(identity);
  const { feedSettings } = useFeedSettings();
  usePaintedProfileTheme(useThemeFiles(theme, identity), { enabled: identity === me || feedSettings.showCustomProfileThemes !== false, settled: isFetched });
  const [isChanging, setChanging] = useState(false);
  const change = async (act: () => Promise<void>) => {
    setChanging(true);
    const ok = await attempt(act);
    setChanging(false);
    return ok;
  };
  const mutes = mutesOf(identity);
  const [people, setPeople] = useState<'followers' | 'following'>();
  const [open, setOpen] = useState<'menu' | 'json' | 'report'>();
  const [picture, setPicture] = useState<'avatar' | 'banner'>();
  const opened = picture && profile[picture];
  const canOpen = (which: 'avatar' | 'banner') => DRAWN.test(profile[which]?.type ?? '');
  const status = useAnkhStatus(identity);
  const { tabs: chosenTabs, isFetched: tabsAreIn } = useAnkhProfileTabs(identity);
  const core = useMemo(() => (Object.keys(CORE_TABS) as CoreTab[]).map((name) => coreTab(intl, name)), [intl]);
  const tabs = useMemo(() => {
    if (!chosenTabs) return core;
    const all = chosenTabs.map((tab) => {
      const name = coreTabOf(tab);
      return name ? coreTab(intl, name) : ownTab(tab);
    });
    // Two of the same name couldn't be told apart.
    return all.filter((t, i) => all.findIndex((other) => other.id === t.id) === i);
  }, [chosenTabs, core, intl]);
  const { activeTab, selectTab } = useProfileTab(tabs, core, 'posts');
  const shown = [...tabs, ...core].find((t) => t.id === activeTab);

  useSeoMeta({ title: `${name} | ${config.appName}`, description: profile.content });
  useLayoutOptions({ showFAB: identity === me });

  const link = origin + personPath(identity);
  const linkCopied = () => toast({ title: intl.formatMessage({ id: 'note.moreMenu.linkCopied', defaultMessage: 'Link copied to clipboard' }) });
  const copy = async () => {
    await navigator.clipboard.writeText(identity).catch(() => {});
    toast({ title: intl.formatMessage({ id: 'ankh.person.copied', defaultMessage: 'Identity copied' }) });
  };

  return (
    <main className="flex-1 min-w-0 min-h-dvh">
      <div className="planet-horizon-banner relative h-36 md:h-48">
        <div className="planet-horizon bg-secondary">
          {profile.banner && (
            <button
              type="button"
              disabled={!canOpen('banner')}
              onClick={() => setPicture('banner')}
              aria-label={intl.formatMessage({ id: 'ankh.person.viewBanner', defaultMessage: 'View banner' })}
              className="block size-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <AnkhPicture picture={profile.banner} className="size-full" />
            </button>
          )}
        </div>
        {identity === me ? (
          <OwnProfileTheme
            published={theme}
            onPublish={(chosen) => change(() => setLooks({ theme: chosen }))}
            onRemove={() => change(() => setLooks({ theme: null }))}
            isPending={isChanging}
            copiesFiles
            upload={attachToTheme}
          />
        ) : theme && <VisitedProfileTheme name={name} theme={theme} />}
      </div>
      <div className="@container px-4 pb-4">
        {/* This row lies over the bottom of the banner, which is clicked through it. */}
        <div className="pointer-events-none relative -mt-12 mb-3 flex items-end justify-between *:pointer-events-auto md:-mt-16">
          <div className="relative">
            <button
              type="button"
              disabled={!canOpen('avatar')}
              onClick={() => setPicture('avatar')}
              aria-label={intl.formatMessage({ id: 'ankh.person.viewAvatar', defaultMessage: 'View avatar' })}
              className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <AnkhAvatar identity={identity} outlined className="size-24 text-3xl md:size-32" />
            </button>
            {status && feedSettings.showUserStatuses !== false && <StatusBubble><AnkhStatus status={status} /></StatusBubble>}
          </div>
          <div className="flex items-center gap-2 pb-1">
            <Button variant="outline" size="icon" className="rounded-full size-9" onClick={() => setOpen('menu')} aria-label={intl.formatMessage({ id: 'postActionBar.more', defaultMessage: 'More' })}><MoreHorizontal className="size-5" /></Button>
            {identity === me
              ? <Button asChild variant="outline" size="sm" className="rounded-full font-bold"><Link to="/settings/ankh"><FormattedMessage id="ankh.account.edit" defaultMessage="Edit profile" /></Link></Button>
              : <AnkhFollowButton identity={identity} />}
          </div>
        </div>

        {isLoading ? <Skeleton className="h-7 w-40" /> : <h1 className="flex items-center gap-2 text-2xl font-bold"><bdi className="truncate" style={theme ? { fontFamily: 'var(--title-font-family)' } : undefined}>{name}</bdi></h1>}
        <button type="button" onClick={() => void copy()} className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          {shortIdentity(identity)}<Copy className="size-3" />
        </button>
        <div className="mt-2 flex gap-2 empty:hidden">
          <AnkhLabels of={profile.labels} className="px-2.5" />
        </div>
        {record && <AnkhText body={record.body} className="mt-3 text-[15px]" />}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground empty:hidden">
          {profile.location && <span className="flex items-center gap-1"><MapPin className="size-3.5" /><bdi>{profile.location}</bdi></span>}
          {profile.links?.map((l) => (
            <span key={l.url} className="flex min-w-0 items-center gap-1"><Link2 className="size-3.5 shrink-0" /><AnkhLink uri={l.url} className="truncate text-primary can-hover:underline">{l.title ?? l.url.replace(/^https:\/\//, '')}</AnkhLink></span>
          ))}
        </div>
        <div className="mt-3 flex gap-4 text-sm text-muted-foreground">
          <button type="button" className="can-hover:underline" onClick={() => setPeople('following')}>
            <FormattedMessage id="ankh.person.following" defaultMessage="{count} following" values={{ count: <b key="n" className="text-foreground">{isLoaded ? intl.formatNumber(following) : '…'}</b> }} />
          </button>
          <button type="button" className="can-hover:underline" onClick={() => setPeople('followers')}>
            <FormattedMessage id="ankh.person.followers" defaultMessage="{count, plural, one {{shown} follower} other {{shown} followers}}" values={{ count: followers, shown: <b key="n" className="text-foreground">{intl.formatNumber(followers)}</b> }} />
          </button>
        </div>
      </div>

      <ProfileTabBar
        tabs={tabsAreIn ? tabs : undefined}
        core={core}
        active={activeTab}
        onSelect={selectTab}
        isOwn={identity === me}
        isCustom={chosenTabs !== null}
        most={MOST_TABS}
        onSave={(items) => attempt(() => setTabs(items.map(bodyOf)))}
        editor={({ tab, taken, onSave, onClose }) => (
          <Suspense><AnkhTabDialog key={tab?.title} tab={tab} taken={taken} onSave={(made) => onSave(ownTab(made))} onClose={onClose} /></Suspense>
        )}
      />
      <div style={{ height: ARC_OVERHANG_PX }} />
      {/* At least a screen tall, so that the bar stays where it is when a shorter tab is opened. */}
      <div className="min-h-dvh">
        {tabsAreIn && (tabs.length === 0 && !shown ? <NoTabsEmptyState /> : shown && <TabFeed key={shown.id} identity={identity} tab={bodyOf(shown)} />)}
      </div>

      {people && <PeopleDialog identity={identity} which={people} onClose={() => setPeople(undefined)} />}
      <AdaptiveDialog open={open === 'menu'} onOpenChange={() => setOpen(undefined)}>
        <AdaptiveDialogContent className="max-w-md max-h-[85dvh] p-0 pt-4 rounded-2xl [&>button]:hidden" overlayScrollbar aria-describedby={undefined}>
          <AdaptiveDialogTitle className="sr-only"><FormattedMessage id="ankh.person.options" defaultMessage="Profile options" /></AdaptiveDialogTitle>
          <div className="flex items-center gap-3 px-5 pb-5">
            <AnkhAvatar identity={identity} className="size-12" />
            <div className="min-w-0">
              <p className="font-bold truncate"><bdi>{name}</bdi></p>
              <p className="text-sm text-muted-foreground truncate">{shortIdentity(identity)}</p>
            </div>
          </div>
          <QuickActions>
            <QuickAction
              icon={<Link2 className="size-5" />}
              label={intl.formatMessage({ id: 'note.moreMenu.copyLink', defaultMessage: 'Copy link' })}
              onClick={() => {
                setOpen(undefined);
                void navigator.clipboard.writeText(link);
                linkCopied();
              }}
            />
            {canShare() && (
              <QuickAction
                icon={<Share2 className="size-5" />}
                label={intl.formatMessage({ id: 'note.moreMenu.share', defaultMessage: 'Share' })}
                onClick={() => {
                  setOpen(undefined);
                  shareOrCopy(link).then((how) => how === 'copied' && linkCopied()).catch(() => {});
                }}
              />
            )}
          </QuickActions>
          {record && (
            <>
              <MenuDivider />
              <div className="py-1"><MenuItem icon={<FileJson className="size-5" />} label={intl.formatMessage({ id: 'ankh.menu.json', defaultMessage: 'View Record JSON' })} onClick={() => setOpen('json')} /></div>
            </>
          )}
          {me && me !== identity && (
            <>
              <MenuDivider />
              <div className="py-1">
                <MenuItem
                  icon={<VolumeX className="size-5" />}
                  label={mutes.length > 0 ? intl.formatMessage({ id: 'profile.menu.unmute', defaultMessage: 'Unmute @{name}' }, { name }) : intl.formatMessage({ id: 'profile.menu.mute', defaultMessage: 'Mute @{name}' }, { name })}
                  onClick={() => {
                    setOpen(undefined);
                    void attempt(() => (mutes.length > 0 ? unmute(mutes) : mute(identity)));
                  }}
                />
                <MenuItem icon={<Flag className="size-5" />} label={intl.formatMessage({ id: 'profile.menu.report', defaultMessage: 'Report @{name}' }, { name })} onClick={() => setOpen('report')} destructive />
              </div>
            </>
          )}
          <MenuDivider />
          <MenuCloseButton onClick={() => setOpen(undefined)}><FormattedMessage id="note.moreMenu.close" defaultMessage="Close" /></MenuCloseButton>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
      <Dialog open={open === 'json'} onOpenChange={() => setOpen(undefined)}>
        <DialogContent className="max-w-2xl">
          <DialogTitle><FormattedMessage id="ankh.menu.record" defaultMessage="Ankh record" /></DialogTitle>
          <pre className="inset-well max-h-[60dvh] overflow-auto p-3 text-xs whitespace-pre-wrap break-all">{JSON.stringify(record, null, 2)}</pre>
        </DialogContent>
      </Dialog>
      {picture && opened && <AnkhPictureLightbox picture={opened} filename={picture} onClose={() => setPicture(undefined)} />}
      {open === 'report' && <AnkhReportDialog subject={identity} isPerson open onOpenChange={() => setOpen(undefined)} />}
    </main>
  );
}
