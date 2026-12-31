import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/** A tab of a profile, as far as choosing one goes. */
export interface TabRef {
  id: string;
  /** Its name in every language, which links to it have. */
  title: string;
}

/**
 * Turns a tab's title into a lowercase, URL-friendly slug for the shareable
 * hash, e.g. 'Posts & replies' → 'posts-replies'. Unicode letters and numbers
 * are kept, so non-Latin titles still slug.
 */
const slugOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

function hashSlug(hash: string): string {
  const raw = hash.replace(/^#/, '');
  try {
    return slugOf(decodeURIComponent(raw));
  } catch {
    return slugOf(raw);
  }
}

/**
 * Which of a profile's tabs is open. It's mirrored to the URL's hash, so that
 * a tab can be shared (`/npub1…#cool-stuff`), but for the first, whose URL
 * stays clean.
 *
 * Only `select`, which users' gestures call, writes the URL. The effect only
 * reads it, which is what prevents a loop between the two.
 *
 * `core` are the tabs that can be opened even if the profile's owner left them
 * out. Neither list may change from render to render without reason.
 */
export function useProfileTab(tabs: TabRef[], core: TabRef[], fallback: string): { activeTab: string; selectTab: (tab: TabRef) => void } {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<TabRef>();
  const slug = useMemo(() => hashSlug(hash), [hash]);
  const first = tabs[0]?.id ?? fallback;

  useEffect(() => {
    const match = slug ? [...tabs, ...core].find((t) => slugOf(t.title) === slug) : undefined;
    // One that isn't saved yet, or whose title has nothing for a slug, is only known here.
    setChosen((before) => match ?? (before && slugOf(before.title) === slug ? before : undefined));
  }, [slug, tabs, core]);

  const selectTab = useCallback((tab: TabRef) => {
    setChosen(tab);
    const wanted = tab.id === first ? '' : slugOf(tab.title);
    // Against the live hash, as browsers percent-encode it.
    if (hashSlug(window.location.hash) !== wanted) {
      navigate({ hash: wanted ? `#${wanted}` : '' }, { replace: true, preventScrollReset: true });
    }
  }, [first, navigate]);

  return { activeTab: chosen?.id ?? first, selectTab };
}
