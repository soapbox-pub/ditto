import { FOLLOW_KIND } from '@ankh-protocol/ankh/kinds';
import { useQuery } from '@tanstack/react-query';
import { Copy, FileJson, Flag, Link2, MapPin, Share2, VolumeX } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl, type IntlShape } from 'react-intl';

import { MenuAdvanced, MenuCloseButton, MenuDivider, MenuItem, QuickAction, QuickActions } from '@/components/ActionMenu';
import { ARC_OVERHANG_PX } from '@/components/ArcBackground';
import { BlockedProfileNotice } from '@/components/BlockedProfileNotice';
import { ProfileLink, ProfileLinks } from '@/components/ExternalIdentityLinks';
import { NoTabsEmptyState } from '@/components/NoTabsEmptyState';
import { PeopleDialogView } from '@/components/PeopleDialog';
import { PersonRow } from '@/components/PersonRow';
import {
  FollowsYou, ProfileBanner, ProfileEditButton, ProfileInfoSkeleton, ProfileMenuHeaderView, ProfileMenuView, ProfileMoreButton, ProfileName, ProfileStat, ProfileStats, ProfileTopRow,
} from '@/components/ProfileHeader';
import { ProfileTabBar, type ProfileTabItem } from '@/components/ProfileTabBar';
import { OwnProfileTheme, VisitedProfileTheme } from '@/components/ProfileTheme';
import { PullToRefresh } from '@/components/PullToRefresh';
import { StatusBubble } from '@/components/UserStatus';
import { Skeleton } from '@/components/ui/skeleton';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { usePageRefresh } from '@/hooks/usePageRefresh';
import { usePaintedProfileTheme } from '@/hooks/usePaintedProfileTheme';
import { useProfileHeader } from '@/hooks/useProfileHeader';
import { useProfileTab } from '@/hooks/useProfileTab';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { useShareOrigin } from '@/hooks/useShareOrigin';
import { toast } from '@/hooks/useToast';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { canShare, shareOrCopy } from '@/lib/share';
import { cn } from '@/lib/utils';

import { AnkhJsonDialog } from '../components/AnkhJsonDialog';
import { AnkhReportDialog } from '../components/AnkhReportDialog';
import { AnkhFeedList } from '../components/AnkhFeedList';
import { AnkhLabels } from '../components/AnkhLabels';
import { AnkhAvatar, AnkhFollowButton, AnkhPersonRow, useAnkhName } from '../components/AnkhPerson';
import { AnkhPicture, DRAWN } from '../components/AnkhPicture';
import { AnkhPictureLightbox } from '../components/AnkhPictureLightbox';
import { AnkhStatus } from '../components/AnkhStatus';
import { AnkhText } from '../components/AnkhText';
import { engine } from '../engine';
import { useAnkhRelays, useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhFeed } from '../hooks/useAnkhFeed';
import { followsKey, useAnkhFollows } from '../hooks/useAnkhFollows';
import { useMutingPerson } from '../hooks/useMuting';
import { profileKey, profileTabsKey, profileThemeKey, statusKey, useAnkhProfileFromHomes, useAnkhProfileTabs, useAnkhStatus } from '../hooks/useAnkhRecords';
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

/** Who follows someone, or whom they follow. */
function PeopleDialog({ identity, which, onClose }: { identity: string; which: 'followers' | 'following'; onClose: () => void }) {
  const name = useAnkhName(identity);
  const { where, relays } = useFollowers(identity);
  const { identities: following, pubkeys } = useAnkhFollows(identity);
  const { data: followers = [], isLoading } = useQuery({
    queryKey: ['ankh', 'followers', identity, 'list'],
    queryFn: async () => [...new Set((await engine.query({ where, limit: MOST_FOLLOWERS }, await withHomes(identity, relays))).records.map((e) => e.author))],
    enabled: which === 'followers',
  });
  const people = which === 'followers' ? followers : following;
  const onNostr = which === 'following' ? pubkeys : [];
  return (
    <PeopleDialogView
      open
      onOpenChange={onClose}
      title={which === 'followers'
        ? <FormattedMessage id="profile.followers.title" defaultMessage="{name}'s followers" values={{ name }} />
        : <FormattedMessage id="ankh.person.followingTitle" defaultMessage="Following" />}
      isLoading={isLoading && which === 'followers'}
      empty={people.length + onNostr.length === 0 && (which === 'followers'
        ? <FormattedMessage id="profile.followers.empty" defaultMessage="No followers found." />
        : <FormattedMessage id="ankh.person.nobody" defaultMessage="Nobody yet." />)}
    >
      {people.map((p) => <AnkhPersonRow key={p} identity={p} onClick={onClose} compact />)}
      {onNostr.map((pubkey) => <PersonRow key={pubkey} pubkey={pubkey} onClick={onClose} compact />)}
    </PeopleDialogView>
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
  return <AnkhFeedList feed={waits ? { ...feed, isLoading: true } as typeof feed : feed} empty={<FormattedMessage id="ankh.person.empty" defaultMessage="Nothing here yet." />} isRefreshedByPage />;
}

export function AnkhPersonPage({ identity }: { identity: string }) {
  const intl = useIntl();
  const { config } = useAppContext();
  const origin = useShareOrigin();
  const { me } = useAnkhUser();
  const { user } = useCurrentUser();
  const name = useAnkhName(identity);
  const { profile, record, blocked, isLoading } = useAnkhProfileFromHomes(identity);
  const { identities, pubkeys } = useAnkhFollows(identity);
  const { count: followers } = useFollowers(identity);
  const followsReader = identity !== me && ((!!me && identities.includes(me)) || (!!user && pubkeys.includes(user.pubkey)));
  const { isMuted, toggle: toggleMute } = useMutingPerson(identity);
  const { setLooks, setTabs, attachToTheme, attempt } = useAnkhActions();
  const { theme, isFetched } = useAnkhTheme(identity);
  const { feedSettings } = useFeedSettings();
  const isPainted = !blocked && (identity === me || feedSettings.showCustomProfileThemes !== false);
  usePaintedProfileTheme(useThemeFiles(theme, identity), { enabled: isPainted, settled: isFetched });
  const [isChanging, setChanging] = useState(false);
  const change = async (act: () => Promise<void>) => {
    setChanging(true);
    const ok = await attempt(act);
    setChanging(false);
    return ok;
  };
  const [people, setPeople] = useState<'followers' | 'following'>();
  const [open, setOpen] = useState<'menu' | 'json' | 'report'>();
  const [isAdvanced, setAdvanced] = useState(false);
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
  const header = useProfileHeader(usePageRefresh([
    profileKey(identity), profileThemeKey(identity), profileTabsKey(identity), statusKey(identity), followsKey(identity), ['ankh', 'followers', identity], ['ankh', 'feed'],
  ]));
  useLayoutOptions({ showFAB: !blocked, hasSubHeader: !blocked, topBarPerson: blocked ? undefined : identity, topBarTitleVisible: header.isNameAway });

  const link = origin + personPath(identity);
  const linkCopied = () => toast({ title: intl.formatMessage({ id: 'note.moreMenu.linkCopied', defaultMessage: 'Link copied to clipboard' }) });
  const copy = async () => {
    await navigator.clipboard.writeText(identity).catch(() => {});
    toast({ title: intl.formatMessage({ id: 'ankh.menu.addressCopied', defaultMessage: 'Ankh address copied to clipboard' }) });
  };

  if (blocked) return <main className="flex-1 min-w-0"><BlockedProfileNotice /></main>;

  return (
    <main ref={header.pageRef} className={cn('flex-1 min-w-0 min-h-dvh relative', header.pageClass)}>
      <PullToRefresh onRefresh={header.onPull} indicator="none">
        <ProfileBanner
          over={identity === me ? (
            <OwnProfileTheme
              published={theme}
              onPublish={(chosen) => change(() => setLooks({ theme: chosen }))}
              onRemove={() => change(() => setLooks({ theme: null }))}
              isPending={isChanging}
              copiesFiles
              upload={attachToTheme}
            />
          ) : theme && <VisitedProfileTheme name={name} theme={theme} />}
        >
          {isLoading ? <Skeleton className="size-full rounded-none" /> : profile.banner && (
            <button
              type="button"
              disabled={!canOpen('banner')}
              onClick={() => setPicture('banner')}
              aria-label={intl.formatMessage({ id: 'profile.viewBanner', defaultMessage: 'View banner' })}
              className="block size-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <AnkhPicture picture={profile.banner} className="size-full" />
            </button>
          )}
        </ProfileBanner>
        <div className="@container px-4 pb-4">
          {isLoading ? <ProfileInfoSkeleton /> : (
            <>
              <ProfileTopRow
                avatar={<AnkhAvatar identity={identity} outlined className="size-24 text-2xl md:size-32 md:text-3xl" />}
                onOpenAvatar={canOpen('avatar') ? () => setPicture('avatar') : undefined}
                status={status && feedSettings.showUserStatuses !== false && <StatusBubble><AnkhStatus status={status} /></StatusBubble>}
              >
                <ProfileMoreButton onClick={() => setOpen('menu')} />
                {identity === me ? <ProfileEditButton to="/settings/ankh" /> : <AnkhFollowButton identity={identity} onPage />}
              </ProfileTopRow>
              <ProfileName nameRef={header.nameRef} isThemed={isPainted && !!theme} note={followsReader && <FollowsYou />}><bdi>{name}</bdi></ProfileName>
              <button type="button" onClick={() => void copy()} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
                {shortIdentity(identity)}<Copy className="size-3" />
              </button>
              <div className="mt-1 flex gap-2 empty:hidden">
                <AnkhLabels of={profile.labels} />
              </div>
              <ProfileLinks className="mt-1">
                {profile.location && <li className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-3.5 shrink-0" aria-hidden /><bdi className="truncate">{profile.location}</bdi></li>}
                {profile.links?.map(({ url, title }) => sanitizeUrl(url) && (
                  <ProfileLink key={url} url={sanitizeUrl(url)!} label={title ?? url.replace(/^https:\/\//, '').replace(/\/$/, '')} title={url} fallback={<Link2 className="size-3.5" aria-hidden />} />
                ))}
              </ProfileLinks>
              <ProfileStats>
                <ProfileStat count={followers} onClick={() => setPeople('followers')}>
                  <FormattedMessage id="profile.stats.followers" defaultMessage="{count, plural, one {follower} other {followers}}" values={{ count: followers }} />
                </ProfileStat>
                <ProfileStat count={identities.length + pubkeys.length} onClick={() => setPeople('following')}>
                  <FormattedMessage id="profile.stats.following" defaultMessage="following" />
                </ProfileStat>
              </ProfileStats>
              {record && <AnkhText body={record.body} className="mt-3 text-sm" />}
            </>
          )}
        </div>

        <div ref={header.tabsRef} aria-hidden="true" />
        <ProfileTabBar
          className={cn(isLoading && 'invisible')}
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
        <div className={cn('min-h-dvh', isLoading && 'invisible')}>
          {tabsAreIn && (tabs.length === 0 && !shown ? <NoTabsEmptyState /> : shown && <TabFeed key={shown.id} identity={identity} tab={bodyOf(shown)} />)}
        </div>
      </PullToRefresh>

      {people && <PeopleDialog identity={identity} which={people} onClose={() => setPeople(undefined)} />}
      <ProfileMenuView
        open={open === 'menu'}
        onOpenChange={() => setOpen(undefined)}
        header={(
          <ProfileMenuHeaderView
            banner={profile.banner && <AnkhPicture picture={profile.banner} className="size-full" />}
            avatar={<AnkhAvatar identity={identity} className="size-16 border-4 border-background text-lg" />}
            name={<bdi>{name}</bdi>}
            address={<span className="truncate text-sm text-muted-foreground">{shortIdentity(identity)}</span>}
          />
        )}
      >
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
        {toggleMute && me !== identity && (
          <>
            <MenuDivider />
            <div className="py-1">
              <MenuItem
                icon={<VolumeX className="size-5" />}
                label={isMuted ? intl.formatMessage({ id: 'profile.menu.unmute', defaultMessage: 'Unmute @{name}' }, { name }) : intl.formatMessage({ id: 'profile.menu.mute', defaultMessage: 'Mute @{name}' }, { name })}
                onClick={() => {
                  setOpen(undefined);
                  void attempt(toggleMute);
                }}
              />
              {me && <MenuItem icon={<Flag className="size-5" />} label={intl.formatMessage({ id: 'profile.menu.report', defaultMessage: 'Report @{name}' }, { name })} onClick={() => setOpen('report')} destructive />}
            </div>
          </>
        )}
        <MenuDivider />
        <MenuAdvanced label={<FormattedMessage id="profile.menu.advanced" defaultMessage="Advanced" />} open={isAdvanced} onOpenChange={setAdvanced}>
          <MenuItem
            icon={<Copy className="size-5" />}
            label={intl.formatMessage({ id: 'ankh.menu.copyAddress', defaultMessage: 'Copy Ankh address' })}
            onClick={() => {
              setOpen(undefined);
              void copy();
            }}
          />
          {record && <MenuItem icon={<FileJson className="size-5" />} label={intl.formatMessage({ id: 'ankh.menu.json', defaultMessage: 'View Record JSON' })} onClick={() => setOpen('json')} />}
        </MenuAdvanced>
        <MenuDivider />
        <MenuCloseButton onClick={() => setOpen(undefined)}><FormattedMessage id="note.moreMenu.close" defaultMessage="Close" /></MenuCloseButton>
      </ProfileMenuView>
      {record && <AnkhJsonDialog record={record} open={open === 'json'} onOpenChange={() => setOpen(undefined)} />}
      {picture && opened && <AnkhPictureLightbox picture={opened} filename={picture} onClose={() => setPicture(undefined)} />}
      {open === 'report' && <AnkhReportDialog subject={identity} isPerson open onOpenChange={() => setOpen(undefined)} />}
    </main>
  );
}
