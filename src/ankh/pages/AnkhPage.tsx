// The feed of only Ankh, at /ankh, and the page of whatever an `ankh:` URI or a
// DID names, at the root.

import { useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Navigate, useLocation } from 'react-router-dom';

import { ARC_OVERHANG_PX } from '@/components/ArcBackground';
import { PageHeader } from '@/components/PageHeader';
import { SubHeaderBar } from '@/components/SubHeaderBar';
import { TabButton } from '@/components/TabButton';
import { useLayoutOptions } from '@/contexts/LayoutContext';
import { useAppContext } from '@/hooks/useAppContext';
import { useSeoMeta } from '@/hooks/useSeoMeta';
import { DISCOVER_TAB_ICON, FOLLOWS_TAB_ICON } from '@/lib/tabIcons';
import NotFound from '@/pages/NotFound';

import { AnkhFeedList } from '../components/AnkhFeedList';
import { AnkhIcon } from '../components/AnkhIcon';
import { useAnkhUser } from '../hooks/useAnkh';
import { useAnkhArrivals, useAnkhFeed } from '../hooks/useAnkhFeed';
import { useMyAnkhFollows } from '../hooks/useAnkhFollows';
import { feedFilter } from '../lib/feedFilters';
import { movedAnkhPath, readAnkhPath } from '../lib/paths';
import { AnkhPersonPage } from './AnkhPersonPage';
import { AnkhThreadPage } from './AnkhThreadPage';

function AnkhFeedPage() {
  const intl = useIntl();
  const { config } = useAppContext();
  const { me } = useAnkhUser();
  const { identities, isLoaded } = useMyAnkhFollows();
  const [chosen, setChosen] = useState<'follows' | 'everyone'>();
  const tab = me ? chosen ?? (isLoaded && identities.length > 0 ? 'follows' : 'everyone') : 'everyone';
  const where = useMemo(() => {
    if (tab === 'everyone') return feedFilter({});
    return me && isLoaded ? feedFilter({ authors: [me, ...identities], follower: me }) : undefined;
  }, [tab, me, isLoaded, identities]);
  const feed = useAnkhFeed(where, { curated: tab === 'everyone' });

  const arrivals = useAnkhArrivals(where, true);

  useSeoMeta({ title: `Ankh | ${config.appName}` });
  useLayoutOptions({ showFAB: true, hasSubHeader: !!me });

  return (
    <main className="flex-1 min-w-0 min-h-dvh">
      <PageHeader title="Ankh" icon={<AnkhIcon className="size-5" />} />
      {me && (
        <>
          <SubHeaderBar>
            <TabButton label={intl.formatMessage({ id: 'feed.tabs.follows', defaultMessage: 'Follows' })} icon={FOLLOWS_TAB_ICON} active={tab === 'follows'} onClick={() => setChosen('follows')} />
            <TabButton label={intl.formatMessage({ id: 'feed.tabs.discover', defaultMessage: 'Discover' })} icon={DISCOVER_TAB_ICON} active={tab === 'everyone'} onClick={() => setChosen('everyone')} />
          </SubHeaderBar>
          <div style={{ height: ARC_OVERHANG_PX }} />
        </>
      )}
      <AnkhFeedList key={tab} feed={feed} arrivals={arrivals} empty={<FormattedMessage id="ankh.feed.empty" defaultMessage="It's quiet here. Post something!" />} />
    </main>
  );
}

export function AnkhPage() {
  const { pathname, search, hash } = useLocation();
  const found = useMemo(() => readAnkhPath(pathname, search), [pathname, search]);
  if (/^\/ankh\/?$/.test(pathname)) return <AnkhFeedPage />;
  const moved = movedAnkhPath(pathname);
  if (moved) return <Navigate to={{ pathname: moved, search, hash }} replace />;
  if (!found) return <NotFound />;
  const { target, relays } = found;
  return target.type === 'person'
    ? <AnkhPersonPage key={target.identity} identity={target.identity} />
    : <AnkhThreadPage key={target.uri} uri={target.uri} relays={relays} />;
}
