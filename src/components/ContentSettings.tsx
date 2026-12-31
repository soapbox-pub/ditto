import { profileName } from '@/lib/getDisplayName';
import { useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { CuratorsSettings } from '@/components/CuratorsSettings';
import { IntroImage } from '@/components/IntroImage';
import {
  Users, Download, Loader2, X, Pencil, Home, Globe, MapPin,
  Palette, Trash2, Plus, UserX, Hash, MessageSquareOff, ExternalLink, Lock,
} from 'lucide-react';
import { ListNotice } from '@/components/ListNotice';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Link } from 'react-router-dom';
import * as nip19 from '@/lib/nip19';
import { useListErrorMessage } from '@/hooks/useListErrorMessage';
import { useToast } from '@/hooks/useToast';
import { useSavedFeeds } from '@/hooks/useSavedFeeds';
import { useInterests } from '@/hooks/useInterests';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { useEncryptedSettings } from '@/hooks/useEncryptedSettings';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useAppContext } from '@/hooks/useAppContext';
import { useMuteList, type MuteListItem } from '@/hooks/useMuteList';
import { useAuthor } from '@/hooks/useAuthor';
import { FeedEditModal } from '@/components/FeedEditModal';
import { buildKindOptions } from '@/lib/feedFilterUtils';
import { EXTRA_KINDS, FEED_KINDS, SECTION_ORDER, SECTION_LABELS } from '@/lib/extraKinds';
import { CONTENT_KIND_ICONS, SIDEBAR_ITEMS, formatItemLabel } from '@/lib/sidebarItems';
import { getStorageKey } from '@/lib/storageKey';
import type { SavedFeed, TabFilter, ContentWarningPolicy } from '@/contexts/AppContext';
import type { ExtraKindDef, SubKindDef } from '@/lib/extraKinds';

export function ContentSettings() {

  return (
    <div>
      {/* Homepage Section */}
      <HomePageSetting />

      {/* Feed Tabs Section */}
      <div>
        <div className="relative px-3 py-3.5">
          <h2 className="text-base font-semibold"><FormattedMessage id="settings.feed.homeFeedTabs" defaultMessage={"Home Feed Tabs"} /></h2>
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
        </div>
        <div className="pb-4">
          <FeedTabsSection />
        </div>
      </div>

      {/* Notes Section */}
      <div>
        <div className="relative px-3 py-3.5">
          <h2 className="text-base font-semibold"><FormattedMessage id="settings.feed.postTypes" defaultMessage={"Post Types"} /></h2>
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
        </div>
        <div className="pb-4">
          <div className="px-3 pt-3 pb-2">
            <p className="text-xs text-muted-foreground leading-relaxed">
              <FormattedMessage id="settings.feed.postTypesDescription" defaultMessage={"Core content types that appear in your home feed."} />
            </p>
          </div>

          <NotesFeedSettings />
        </div>
      </div>

      {/* Other Stuff Section */}
      <div>
        <div className="relative px-3 py-3.5">
          <h2 className="text-base font-semibold"><FormattedMessage id="settings.feed.moreContentTypes" defaultMessage={"More Content Types"} /></h2>
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-full" />
        </div>
        <div className="pb-4">
          {/* Intro section for Other Stuff */}
          <div className="flex items-center gap-4 px-3 pt-3 pb-2">
            <IntroImage src="/feed-intro.png" size="w-28" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold"><FormattedMessage id="settings.feed.otherStuff" defaultMessage={"Other Stuff"} /></h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                <FormattedMessage id="settings.feed.otherStuffDescription" defaultMessage={"Nostr isn't just text posts. Pick what else shows up in your home feed."} />
              </p>
            </div>
          </div>

          {/* Content type rows - reuse the internals from FeedSettingsForm */}
          <FeedSettingsFormInternals />
        </div>
      </div>

    </div>
  );
}



function KindBadge({ kind }: { kind: number }) {
  return (
    <span className="text-[10px] font-mono text-muted-foreground/60 shrink-0">
      [{kind}]
    </span>
  );
}

function SubKindRow({ sub }: { sub: SubKindDef }) {
  const { feedSettings, updateFeedSettings } = useFeedSettings();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  const handleToggle = async (key: string, value: boolean) => {
    updateFeedSettings({ [key]: value });
    if (user) {
      await updateSettings.mutateAsync({ feedSettings: { ...feedSettings, [key]: value } });
    }
  };

  return (
    <div className="flex items-center justify-between py-2.5 pl-12 pr-3 transition-colors">
      <div className="min-w-0">
        <span className="text-sm"><FormattedMessage {...sub.label} /></span>
        <p className="text-xs text-muted-foreground mt-0.5">
          <KindBadge kind={sub.kind} />{' '}<FormattedMessage {...sub.description} />
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <div className="w-[52px] flex justify-center">
          <Switch
            checked={feedSettings[sub.feedKey]}
            onCheckedChange={(checked) => handleToggle(sub.feedKey, checked)}
            className="scale-90"
          />
        </div>
      </div>
    </div>
  );
}

function ContentTypeRow({ def }: { def: ExtraKindDef }) {
  const { feedSettings, updateFeedSettings } = useFeedSettings();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();
  const IconComponent = CONTENT_KIND_ICONS[def.id] ?? Palette;
  const icon = <IconComponent className="size-5" />;
  const hasSubKinds = !!def.subKinds;

  const handleToggle = async (key: string, value: boolean) => {
    updateFeedSettings({ [key]: value });
    if (user) {
      await updateSettings.mutateAsync({ feedSettings: { ...feedSettings, [key]: value } });
    }
  };

  return (
    <div className="border-b border-border last:border-b-0">
      <div className="flex items-center justify-between py-3.5 px-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-muted-foreground shrink-0">{icon}</span>
          <div className="min-w-0">
            <span className="text-sm font-medium"><FormattedMessage {...def.label} /></span>
            <p className="text-xs text-muted-foreground mt-0.5">
              {/* Parent rows with subKinds are categories, not a single
                  kind — the per-kind badges live on the sub rows. */}
              {!hasSubKinds && <><KindBadge kind={def.kind} />{' '}</>}
              <FormattedMessage {...def.description} />
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-[52px] flex justify-center">
            {!hasSubKinds && def.feedKey ? (
              <Switch
                checked={feedSettings[def.feedKey]}
                onCheckedChange={(checked) => handleToggle(def.feedKey!, checked)}
              />
            ) : !hasSubKinds && def.feedOnly && def.showKey ? (
              <Switch
                checked={feedSettings[def.showKey] !== false}
                onCheckedChange={(checked) => handleToggle(def.showKey!, checked)}
              />
            ) : null}
          </div>
        </div>
      </div>

      {hasSubKinds && def.subKinds && def.subKinds.map((sub) => (
        <SubKindRow
          key={sub.feedKey}
          sub={sub}
        />
      ))}
    </div>
  );
}

function NotesFeedSettings() {
  return (
    <>
      {FEED_KINDS.map((def) => (
        <ContentTypeRow key={def.id} def={def} />
      ))}
    </>
  );
}

function FeedSettingsFormInternals() {
  const { feedSettings } = useFeedSettings();

  return (
    <Accordion type="multiple">
      {SECTION_ORDER.map((section) => {
        const sectionKinds = EXTRA_KINDS.filter((def) => def.section === section);
        if (sectionKinds.length === 0) return null;

        // Count enabled toggles the same way the row switches read them.
        let enabled = 0;
        let total = 0;
        for (const def of sectionKinds) {
          if (def.subKinds) {
            for (const sub of def.subKinds) {
              total++;
              if (feedSettings[sub.feedKey]) enabled++;
            }
          } else if (def.feedKey) {
            total++;
            if (feedSettings[def.feedKey]) enabled++;
          } else if (def.feedOnly && def.showKey) {
            total++;
            if (feedSettings[def.showKey] !== false) enabled++;
          }
        }

        return (
          <AccordionItem key={section} value={section} className="border-b border-border last:border-b-0">
            <AccordionTrigger className="px-3 py-3.5 hover:no-underline hover:bg-muted/20 transition-colors">
              <span className="flex items-center gap-3 min-w-0">
                <span className="text-sm font-medium"><FormattedMessage {...SECTION_LABELS[section]} /></span>
                <Badge variant="secondary" className="shrink-0 font-normal">
                  <FormattedMessage id="settings.feed.enabledOf" defaultMessage={"{enabled} of {total} on"} values={{ enabled, total }} />
                </Badge>
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-0">
              <div className="border-t border-border">
                {sectionKinds.map((def) => (
                  <ContentTypeRow key={def.id} def={def} />
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}

// Feed Tabs Section Component
function FeedTabsSection() {
  const intl = useIntl();
  const { toast } = useToast();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const { feedSettings, updateFeedSettings } = useFeedSettings();
  const [communityDomain, setCommunityDomain] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [community, setCommunity] = useState<{ domain: string; userCount: number; label: string } | null>(() => {
    const stored = localStorage.getItem(getStorageKey(config.appId, 'community'));
    return stored ? JSON.parse(stored) : null;
  });

  const [showDittoFeed, setShowDittoFeed] = useState(() => {
    const stored = localStorage.getItem(getStorageKey(config.appId, 'showDittoFeed'));
    return stored !== null ? stored === 'true' : true; // Default to true
  });

  const [showGlobalFeed, setShowGlobalFeed] = useState(() => {
    const stored = localStorage.getItem(getStorageKey(config.appId, 'showGlobalFeed'));
    return stored !== null ? stored === 'true' : false; // Default to false
  });

  const [showCommunityFeed, setShowCommunityFeed] = useState(() => {
    const stored = localStorage.getItem(getStorageKey(config.appId, 'showCommunityFeed'));
    return stored !== null ? stored === 'true' : false; // Default to false
  });

  const handleToggleDittoFeed = async (checked: boolean) => {
    setShowDittoFeed(checked);
    localStorage.setItem(getStorageKey(config.appId, 'showDittoFeed'), String(checked));
  };

  const handleToggleGlobalFeed = async (checked: boolean) => {
    setShowGlobalFeed(checked);
    localStorage.setItem(getStorageKey(config.appId, 'showGlobalFeed'), String(checked));
    if (user) {
      await updateSettings.mutateAsync({ showGlobalFeed: checked });
    }
  };

  const handleToggleCommunityFeed = async (checked: boolean) => {
    setShowCommunityFeed(checked);
    localStorage.setItem(getStorageKey(config.appId, 'showCommunityFeed'), String(checked));
    if (user) {
      await updateSettings.mutateAsync({ showCommunityFeed: checked });
    }
  };

  const handleDownloadCommunity = async () => {
    if (!communityDomain.trim()) {
      toast({
        title: intl.formatMessage({ id: 'settings.feed.domainRequired', defaultMessage: "Domain required" }),
        description: intl.formatMessage({ id: 'settings.feed.domainRequiredDescription', defaultMessage: "Please enter a domain name" }),
        variant: 'destructive',
      });
      return;
    }

    // Clean up domain input
    let domain = communityDomain.trim().toLowerCase();
    // Remove protocol if present
    domain = domain.replace(/^https?:\/\//, '');
    // Remove trailing slash
    domain = domain.replace(/\/$/, '');

    setIsDownloading(true);
    try {
      // Fetch the NIP-05 JSON
      const response = await fetch(`https://${domain}/.well-known/nostr.json`);
      
      if (!response.ok) {
        throw new Error(intl.formatMessage({ id: 'settings.feed.fetchFailed', defaultMessage: 'Failed to fetch: {status}' }, { status: response.statusText }));
      }

      const data = await response.json();
      
      if (!data.names || typeof data.names !== 'object') {
        throw new Error(intl.formatMessage({ id: 'settings.feed.invalidNip05Json', defaultMessage: 'Invalid NIP-05 JSON format' }));
      }

      const userCount = Object.keys(data.names).length;

      // Extract label from domain (hostname without TLD)
      // ditto.pub -> Ditto, spinster.xyz -> Spinster, etc.
      const domainParts = domain.split('.');
      const hostname = domainParts[0]; // Get first part
      const label = hostname.charAt(0).toUpperCase() + hostname.slice(1); // Capitalize

      // Store in localStorage (single community only)
      const newCommunity = { domain, userCount, label };
      setCommunity(newCommunity);
      localStorage.setItem(getStorageKey(config.appId, 'community'), JSON.stringify(newCommunity));
      
      // Store the actual JSON data for later use
      localStorage.setItem(getStorageKey(config.appId, 'communityData'), JSON.stringify(data));

      // Auto-enable the Community feed tab
      setShowCommunityFeed(true);
      localStorage.setItem(getStorageKey(config.appId, 'showCommunityFeed'), 'true');

      // Sync to encrypted settings
      if (user) {
        await updateSettings.mutateAsync({
          communityData: { domain, label, userCount, nip05: data.names },
          showCommunityFeed: true,
        });
      }

      toast({
        title: intl.formatMessage({ id: 'settings.feed.communitySet', defaultMessage: "Community set" }),
        description: intl.formatMessage({ id: 'settings.feed.communitySetDescription', defaultMessage: "{label} with {count} users" }, { label, count: userCount }),
      });

      setCommunityDomain('');
    } catch (error) {
      console.error('Failed to download community:', error);
      toast({
        title: intl.formatMessage({ id: 'settings.feed.downloadFailed', defaultMessage: "Failed to download" }),
        description: error instanceof Error ? error.message : intl.formatMessage({ id: 'settings.feed.downloadFailedDescription', defaultMessage: "Could not fetch community data" }),
        variant: 'destructive',
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleRemoveCommunity = async () => {
    setCommunity(null);
    localStorage.removeItem(getStorageKey(config.appId, 'community'));
    localStorage.removeItem(getStorageKey(config.appId, 'communityData'));
    
    // Also disable the community feed tab
    setShowCommunityFeed(false);
    localStorage.setItem(getStorageKey(config.appId, 'showCommunityFeed'), 'false');

    if (user) {
      await updateSettings.mutateAsync({ communityData: undefined, showCommunityFeed: false });
    }
    
    toast({
      title: intl.formatMessage({ id: 'settings.feed.communityRemoved', defaultMessage: "Community removed" }),
      description: intl.formatMessage({ id: 'settings.feed.communityRemovedDescription', defaultMessage: "Community feed cleared" }),
    });
  };

  return (
    <div>
      {/* Intro section for Feed Tabs */}
      <div className="flex items-center gap-4 px-3 pt-3 pb-2">
        <IntroImage src="/community-intro.png" size="w-28" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold"><FormattedMessage id="settings.feed.feedNavigation" defaultMessage={"Feed Navigation"} /></h3>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            <FormattedMessage id="settings.feed.feedNavigationDescription" defaultMessage={"Choose which tabs appear at the top of your home feed."} />
          </p>
        </div>
      </div>

      {/* Feed Tab Toggles */}
      <div className="border-b border-border">
        <div className="flex items-center justify-between py-3.5 px-3">
          <div className="min-w-0">
            <Label className="text-sm font-medium"><FormattedMessage id="settings.feed.showReplies" defaultMessage={"Show replies in feed"} /></Label>
            <p className="text-xs text-muted-foreground mt-0.5"><FormattedMessage id="settings.feed.showRepliesDescription" defaultMessage={"Include replies from people you follow, not just top-level posts"} /></p>
          </div>
          <Switch
            checked={feedSettings.followsFeedShowReplies}
            onCheckedChange={async (checked) => {
              updateFeedSettings({ followsFeedShowReplies: checked });
              if (user) {
                await updateSettings.mutateAsync({ feedSettings: { ...feedSettings, followsFeedShowReplies: checked } });
              }
            }}
            className="shrink-0"
          />
        </div>
      </div>

      <div className="border-b border-border">
        <div className="flex items-center justify-between py-3.5 px-3">
          <div className="min-w-0">
            <Label className="text-sm font-medium"><FormattedMessage id="settings.feed.appFeed" defaultMessage={"{appName} Feed"} values={{ appName: config.appName }} /></Label>
            <p className="text-xs text-muted-foreground mt-0.5"><FormattedMessage id="settings.feed.appFeedDescription" defaultMessage={"Show trending and curated content from the {appName} relay"} values={{ appName: config.appName }} /></p>
          </div>
          <Switch
            checked={showDittoFeed}
            onCheckedChange={handleToggleDittoFeed}
            className="shrink-0"
          />
        </div>
      </div>

      <div className="border-b border-border">
        <div className="flex items-center justify-between py-3.5 px-3">
          <div className="min-w-0">
            <Label className="text-sm font-medium"><FormattedMessage id="settings.feed.globalFeed" defaultMessage={"Discover Feed"} /></Label>
            <p className="text-xs text-muted-foreground mt-0.5"><FormattedMessage id="settings.feed.globalFeedDescription" defaultMessage={"Show posts from people followed by the people you follow"} /></p>
          </div>
          <Switch
            checked={showGlobalFeed}
            onCheckedChange={handleToggleGlobalFeed}
            className="shrink-0"
          />
        </div>
      </div>

      <CuratorsSettings />

      <div className="border-b border-border">
        <div className="flex items-center justify-between py-3.5 px-3">
          <div className="min-w-0">
            <Label className="text-sm font-medium"><FormattedMessage id="settings.feed.communityFeed" defaultMessage={"Community Feed"} /></Label>
            <p className="text-xs text-muted-foreground mt-0.5">
              {community
                ? <FormattedMessage id="settings.feed.communityFeedActive" defaultMessage={"Show \"{label}\" tab for {domain} users"} values={{ label: community.label, domain: community.domain }} />
                : <FormattedMessage id="settings.feed.communityFeedInactive" defaultMessage={"Set a community below to enable this feed"} />}
            </p>
          </div>
          <Switch
            checked={showCommunityFeed}
            onCheckedChange={handleToggleCommunityFeed}
            className="shrink-0"
            disabled={!community}
          />
        </div>
      </div>

      <div className="px-3 py-4 space-y-4">

      {/* Community Management */}
      <div className="space-y-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Users className="h-4 w-4 text-muted-foreground" />
            <Label className="text-sm font-medium"><FormattedMessage id="settings.feed.community" defaultMessage={"Community"} /></Label>
          </div>
          <p className="text-xs text-muted-foreground">
            <FormattedMessage id="settings.feed.communityDescription" defaultMessage={"Set a community domain. We'll download the NIP-05 user list to show posts only from verified members."} />
          </p>
        </div>

        {!community ? (
          <div className="flex gap-2">
            <Input
              placeholder="ditto.pub"
              value={communityDomain}
              onChange={(e) => setCommunityDomain(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleDownloadCommunity();
                }
              }}
              className="h-9"
              disabled={isDownloading}
            />
            <Button
              onClick={handleDownloadCommunity}
              disabled={isDownloading || !communityDomain.trim()}
              size="sm"
              className="h-9"
            >
              {isDownloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{community.label}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {community.domain} • <FormattedMessage id="settings.feed.userCount" defaultMessage={"{count, plural, one {{count} user} other {{count} users}}"} values={{ count: community.userCount }} />
                </p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRemoveCommunity}
              className="shrink-0 h-8 w-8 p-0"
            >
              <X className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        )}
      </div>
      </div>

      {/* Saved Feeds */}
      <SavedFeedsSection />

      {/* Interests (hashtag & geotag tabs) */}
      <InterestsSection />
    </div>
  );
}

// ─── Interests Section ───────────────────────────────────────────────────────

function InterestsSection() {
  const intl = useIntl();
  const { toast } = useToast();
  const { user } = useCurrentUser();
  const { config } = useAppContext();
  const { hashtags, addInterest: addHashtag, removeInterest: removeHashtag, isLoading: isLoadingHashtags } = useInterests('t');
  const { hashtags: geotags, addInterest: addGeotag, removeInterest: removeGeotag, isLoading: isLoadingGeotags } = useInterests('g');
  const [newHashtag, setNewHashtag] = useState('');
  const [newGeotag, setNewGeotag] = useState('');

  const isLoading = isLoadingHashtags || isLoadingGeotags;

  if (!user) return null;

  const handleRemoveHashtag = async (tag: string) => {
    await removeHashtag.mutateAsync(tag);
    toast({ title: intl.formatMessage({ id: 'settings.feed.hashtagRemoved', defaultMessage: "#{tag} removed from feed tabs" }, { tag }) });
  };

  const handleRemoveGeotag = async (tag: string) => {
    await removeGeotag.mutateAsync(tag);
    toast({ title: intl.formatMessage({ id: 'settings.feed.locationRemoved', defaultMessage: "{tag} removed from feed tabs" }, { tag }) });
  };

  const handleAddHashtag = async () => {
    const tag = newHashtag.trim().toLowerCase().replace(/^#/, '');
    if (!tag) return;
    if (hashtags.includes(tag)) {
      toast({ title: intl.formatMessage({ id: 'settings.feed.hashtagAlreadyFollowed', defaultMessage: "#{tag} is already followed" }, { tag }), variant: 'destructive' });
      return;
    }
    await addHashtag.mutateAsync(tag);
    setNewHashtag('');
    toast({ title: intl.formatMessage({ id: 'settings.feed.hashtagAdded', defaultMessage: "#{tag} added to feed tabs" }, { tag }) });
  };

  const handleAddGeotag = async () => {
    const tag = newGeotag.trim().toLowerCase();
    if (!tag) return;
    if (geotags.includes(tag)) {
      toast({ title: intl.formatMessage({ id: 'settings.feed.locationAlreadyFollowed', defaultMessage: "{tag} is already followed" }, { tag }), variant: 'destructive' });
      return;
    }
    await addGeotag.mutateAsync(tag);
    setNewGeotag('');
    toast({ title: intl.formatMessage({ id: 'settings.feed.locationAdded', defaultMessage: "{tag} added to feed tabs" }, { tag }) });
  };

  return (
    <div className="px-3 py-4 space-y-4 border-t border-border">
      <div>
        <h3 className="text-sm font-semibold"><FormattedMessage id="settings.feed.interestTabs" defaultMessage={"Interest Tabs"} /></h3>
        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
          <FormattedMessage id="settings.feed.interestTabsDescription" defaultMessage={"Hashtags and locations you follow appear as tabs on the home feed."} />
        </p>
      </div>

      {/* Hashtags */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Hash className="size-4 text-muted-foreground shrink-0" />
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"><FormattedMessage id="settings.feed.hashtags" defaultMessage={"Hashtags"} /></span>
        </div>

        <div className="flex gap-2">
          <Input
            placeholder={config.appId}
            value={newHashtag}
            onChange={(e) => setNewHashtag(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAddHashtag(); }}
            className="h-9"
            disabled={addHashtag.isPending}
          />
          <Button
            onClick={handleAddHashtag}
            disabled={addHashtag.isPending || !newHashtag.trim()}
            size="sm"
            className="h-9"
          >
            {addHashtag.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
          </div>
        ) : hashtags.length === 0 ? (
          <p className="text-xs text-muted-foreground"><FormattedMessage id="settings.feed.noHashtags" defaultMessage={"No followed hashtags yet."} /></p>
        ) : (
          <div className="space-y-1.5">
            {hashtags.map((tag) => (
              <div
                key={`hashtag:${tag}`}
                className="rounded-lg border border-border-subtle bg-secondary/30"
              >
                <div className="flex items-center gap-2 py-2 px-2.5">
                  <Hash className="size-4 text-muted-foreground shrink-0" />
                  <span className="text-sm font-medium flex-1 min-w-0 truncate">{tag}</span>
                  <button
                    onClick={() => handleRemoveHashtag(tag)}
                    disabled={removeHashtag.isPending}
                    className="size-7 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-40 transition-colors"
                    aria-label={intl.formatMessage({ id: 'settings.feed.removeHashtag', defaultMessage: "Remove #{tag}" }, { tag })}
                  >
                    <X className="size-3.5" strokeWidth={4} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Geotags */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-muted-foreground shrink-0" />
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"><FormattedMessage id="settings.feed.locations" defaultMessage={"Locations"} /></span>
        </div>

        <div className="flex gap-2">
          <Input
            placeholder={intl.formatMessage({ id: 'settings.feed.geohashPlaceholder', defaultMessage: "geohash (e.g. u4pru)" })}
            value={newGeotag}
            onChange={(e) => setNewGeotag(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAddGeotag(); }}
            className="h-9"
            disabled={addGeotag.isPending}
          />
          <Button
            onClick={handleAddGeotag}
            disabled={addGeotag.isPending || !newGeotag.trim()}
            size="sm"
            className="h-9"
          >
            {addGeotag.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
          </div>
        ) : geotags.length === 0 ? (
          <p className="text-xs text-muted-foreground"><FormattedMessage id="settings.feed.noLocations" defaultMessage={"No followed locations yet."} /></p>
        ) : (
          <div className="space-y-1.5">
            {geotags.map((tag) => (
              <div
                key={`geotag:${tag}`}
                className="rounded-lg border border-border-subtle bg-secondary/30"
              >
                <div className="flex items-center gap-2 py-2 px-2.5">
                  <MapPin className="size-4 text-muted-foreground shrink-0" />
                  <span className="text-sm font-medium flex-1 min-w-0 truncate">{tag}</span>
                  <button
                    onClick={() => handleRemoveGeotag(tag)}
                    disabled={removeGeotag.isPending}
                    className="size-7 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-40 transition-colors"
                    aria-label={intl.formatMessage({ id: 'settings.feed.removeLocation', defaultMessage: "Remove {tag}" }, { tag })}
                  >
                    <X className="size-3.5" strokeWidth={4} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Saved Feeds Section ─────────────────────────────────────────────────────

function SavedFeedsSection() {
  const intl = useIntl();
  const { savedFeeds, addSavedFeed, removeSavedFeed, updateSavedFeed, isPending } = useSavedFeeds();
  const { toast } = useToast();
  const [addFeedModalOpen, setAddFeedModalOpen] = useState(false);
  const [editingFeed, setEditingFeed] = useState<SavedFeed | null>(null);

  const feedTabs = savedFeeds;

  const handleAddFeed = async (label: string, filter: TabFilter, vars: SavedFeed['vars']) => {
    await addSavedFeed(label, filter, vars);
    toast({ title: intl.formatMessage({ id: 'settings.feed.savedFeedAdded', defaultMessage: "\"{label}\" added to home feed tabs" }, { label }) });
  };

  const handleEditFeed = async (label: string, filter: TabFilter, vars: SavedFeed['vars']) => {
    if (!editingFeed) return;
    await updateSavedFeed(editingFeed.id, { label, filter, vars });
    toast({ title: intl.formatMessage({ id: 'settings.feed.savedFeedUpdated', defaultMessage: "Feed updated" }) });
    setEditingFeed(null);
  };

  const handleRemove = async (feed: SavedFeed) => {
    await removeSavedFeed(feed.id);
    toast({ title: intl.formatMessage({ id: 'settings.feed.savedFeedRemoved', defaultMessage: "\"{label}\" removed" }, { label: feed.label }) });
  };

  return (
    <div className="px-3 py-4 space-y-3 border-t border-border">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold"><FormattedMessage id="settings.feed.customTabs" defaultMessage={"Custom Tabs"} /></h3>
        <Button
          variant="outline"
          size="sm"
          className="h-7 gap-1 text-xs"
          onClick={() => setAddFeedModalOpen(true)}
        >
          <Plus className="size-3.5" />
          <FormattedMessage id="settings.feed.addTab" defaultMessage={"Add tab"} />
        </Button>
      </div>

      {feedTabs.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          <FormattedMessage id="settings.feed.noCustomTabs" defaultMessage={"No custom tabs yet. Save a search from the search page, or add one above."} />
        </p>
      ) : (
        <div className="space-y-1.5">
          {feedTabs.map((feed) => (
            <SavedFeedRow
              key={feed.id}
              feed={feed}
              onEdit={() => setEditingFeed(feed)}
              onRemove={() => handleRemove(feed)}
              isPending={isPending}
            />
          ))}
        </div>
      )}

      <FeedEditModal
        open={addFeedModalOpen}
        onOpenChange={setAddFeedModalOpen}
        onSave={handleAddFeed}
        isPending={isPending}
      />

      <FeedEditModal
        key={editingFeed?.id ?? 'edit'}
        open={editingFeed !== null}
        onOpenChange={(o) => { if (!o) setEditingFeed(null); }}
        initialLabel={editingFeed?.label}
        initialFilter={editingFeed?.filter}
        onSave={handleEditFeed}
        isPending={isPending}
      />
    </div>
  );
}

function SavedFeedRow({
  feed,
  onEdit,
  onRemove,
  isPending,
}: {
  feed: SavedFeed;
  onEdit: () => void;
  onRemove: () => void;
  isPending: boolean;
}) {
  const intl = useIntl();
  const search = typeof feed.filter.search === 'string' ? feed.filter.search : '';
  const authors = Array.isArray(feed.filter.authors) ? feed.filter.authors as string[] : [];
  const kinds = Array.isArray(feed.filter.kinds) ? feed.filter.kinds as number[] : [];

  const scopeLabel = authors.includes('$follows')
    ? intl.formatMessage({ id: 'settings.feed.follows', defaultMessage: "Follows" })
    : authors.length > 0
      ? intl.formatMessage({ id: 'settings.feed.authorCount', defaultMessage: "{count, plural, one {{count} author} other {{count} authors}}" }, { count: authors.length })
      : null;

  const kindLabel = kinds.length === 0
    ? null
    : kinds.length === 1
      ? (buildKindOptions(intl).find((o) => o.value === String(kinds[0]))?.label ?? intl.formatMessage({ id: 'settings.feed.kindLabel', defaultMessage: "Kind {kind}" }, { kind: kinds[0] }))
      : intl.formatMessage({ id: 'settings.feed.kindCount', defaultMessage: "{count} kinds" }, { count: kinds.length });

  return (
    <div className="rounded-lg border border-border-subtle bg-secondary/30 group">
      <div className="flex items-center gap-2 py-2 px-2.5">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{feed.label}</p>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            {search && (
              <span className="text-[10px] text-muted-foreground bg-secondary rounded px-1 py-0.5 truncate max-w-[140px]">"{search}"</span>
            )}
            {scopeLabel && (
              <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                <Globe className="size-2.5" />{scopeLabel}
              </span>
            )}
            {kindLabel && (
              <span className="text-[10px] text-muted-foreground bg-secondary rounded px-1 py-0.5">{kindLabel}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={onEdit}
            className="size-7 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            aria-label={intl.formatMessage({ id: 'settings.feed.edit', defaultMessage: "Edit" })}
          >
            <Pencil className="size-3.5" />
          </button>
          <button
            onClick={onRemove}
            disabled={isPending}
            className="size-7 flex items-center justify-center rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-40 transition-colors"
            aria-label={intl.formatMessage({ id: 'settings.feed.remove', defaultMessage: "Remove" })}
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function SensitiveContentSection() {
  const intl = useIntl();
  const { config, updateConfig } = useAppContext();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  const policyOptions: { value: ContentWarningPolicy; label: string; description: string }[] = [
    {
      value: 'blur',
      label: intl.formatMessage({ id: 'settings.content.policyBlur', defaultMessage: "Blur until revealed" }),
      description: intl.formatMessage({ id: 'settings.content.policyBlurDescription', defaultMessage: "Hidden behind a warning until you choose to view it." }),
    },
    {
      value: 'hide',
      label: intl.formatMessage({ id: 'settings.content.policyHide', defaultMessage: "Hide completely" }),
      description: intl.formatMessage({ id: 'settings.content.policyHideDescription', defaultMessage: "Removed from your feeds entirely." }),
    },
    {
      value: 'show',
      label: intl.formatMessage({ id: 'settings.content.policyShow', defaultMessage: "Always show" }),
      description: intl.formatMessage({ id: 'settings.content.policyShowDescription', defaultMessage: "Displayed normally, without a warning." }),
    },
  ];

  const handlePolicyChange = async (value: string) => {
    const policy = value as ContentWarningPolicy;
    updateConfig((current) => ({ ...current, contentWarningPolicy: policy }));
    if (user) {
      await updateSettings.mutateAsync({ contentWarningPolicy: policy });
    }
  };

  return (
    <div>
      <p className="text-xs text-muted-foreground px-3 pt-3 pb-1">
        <FormattedMessage id="settings.content.sensitiveDescription" defaultMessage={"How to display posts their author marked as sensitive (NSFW, spoilers, etc)."} />
      </p>

      {/* Policy options — consistent row style with other settings */}
      <RadioGroup
        value={config.contentWarningPolicy}
        onValueChange={handlePolicyChange}
        className="gap-0"
      >
        {policyOptions.map((option) => (
          <label
            key={option.value}
            className="flex items-center justify-between py-3.5 px-3 border-b border-border last:border-b-0 cursor-pointer hover:bg-muted/20 transition-colors"
          >
            <div className="min-w-0">
              <span className="text-sm font-medium">{option.label}</span>
              <p className="text-xs text-muted-foreground mt-0.5">
                {option.description}
              </p>
            </div>
            <RadioGroupItem value={option.value} className="shrink-0" />
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

/**
 * Toggle for exempting followed accounts from content-based filters
 * (muted hashtags and words). Explicit user and thread mutes still apply.
 */
export function MuteFollowExemptionSection() {
  const { config, updateConfig } = useAppContext();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  const exempt = config.exemptFollowsFromFilters === true;

  const handleToggle = async (value: boolean) => {
    updateConfig((current) => ({ ...current, exemptFollowsFromFilters: value }));
    if (user) {
      await updateSettings.mutateAsync({ exemptFollowsFromFilters: value });
    }
  };

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <Label className="text-sm font-medium"><FormattedMessage id="settings.content.exemptFollows" defaultMessage={"Don't filter people you follow"} /></Label>
        <p className="text-xs text-muted-foreground">
          <FormattedMessage id="settings.content.exemptFollowsDescription" defaultMessage={"Muted hashtags and words won't hide posts from accounts you follow. Muted users and threads still apply."} />
        </p>
      </div>
      <Switch
        checked={exempt}
        onCheckedChange={handleToggle}
      />
    </div>
  );
}

/**
 * Toggle for applying muted words to authors' profiles: posts from an account
 * whose name or bio contains a muted word are hidden too.
 */
export function MuteWordsInProfilesSection() {
  const { config, updateConfig } = useAppContext();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  const enabled = config.muteWordsInProfiles === true;

  const handleToggle = async (value: boolean) => {
    updateConfig((current) => ({ ...current, muteWordsInProfiles: value }));
    if (user) {
      await updateSettings.mutateAsync({ muteWordsInProfiles: value });
    }
  };

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <Label className="text-sm font-medium"><FormattedMessage id="settings.content.muteWordsInProfiles" defaultMessage="Check profiles for muted words" /></Label>
        <p className="text-xs text-muted-foreground">
          <FormattedMessage id="settings.content.muteWordsInProfilesDescription" defaultMessage="Also hide posts from accounts whose name or bio contains a muted word." />
        </p>
      </div>
      <Switch
        checked={enabled}
        onCheckedChange={handleToggle}
      />
    </div>
  );
}

/**
 * Toggle for hiding media from accounts the user doesn't follow behind a
 * click-to-reveal overlay. Text still shows; only posts with media are gated,
 * and only when logged in.
 */
export function HideStrangerMediaSection() {
  const { config, updateConfig } = useAppContext();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  const enabled = config.hideMediaFromStrangers === true;

  const handleToggle = async (value: boolean) => {
    updateConfig((current) => ({ ...current, hideMediaFromStrangers: value }));
    if (user) {
      await updateSettings.mutateAsync({ hideMediaFromStrangers: value });
    }
  };

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <Label className="text-sm font-medium"><FormattedMessage id="settings.content.hideStrangerMedia" defaultMessage={"Hide media from people you don't follow"} /></Label>
        <p className="text-xs text-muted-foreground">
          <FormattedMessage id="settings.content.hideStrangerMediaDescription" defaultMessage={"Images, video, and audio from accounts you don't follow stay hidden behind a tap-to-reveal overlay. Text still shows."} />
        </p>
      </div>
      <Switch
        checked={enabled}
        onCheckedChange={handleToggle}
      />
    </div>
  );
}

/**
 * Opt-in toggle for blurring posts that people you follow reported, the way
 * posts with a content warning are. Needs a follow list, so logged-in only.
 */
export function BlurFollowReportedSection() {
  const { config, updateConfig } = useAppContext();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  if (!user) return null;

  const enabled = config.blurFollowReported === true;

  const handleToggle = async (value: boolean) => {
    updateConfig((current) => ({ ...current, blurFollowReported: value }));
    await updateSettings.mutateAsync({ blurFollowReported: value });
  };

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <Label htmlFor="blur-follow-reported" className="text-sm font-medium"><FormattedMessage id="settings.content.blurFollowReported" defaultMessage="Blur posts people you follow reported" /></Label>
        <p className="text-xs text-muted-foreground">
          <FormattedMessage id="settings.content.blurFollowReportedDescription" defaultMessage="When someone you follow reports a post, it's covered like a content warning until you tap to reveal it. Hidden instead if you hide sensitive posts." />
        </p>
      </div>
      <Switch
        id="blur-follow-reported"
        checked={enabled}
        onCheckedChange={handleToggle}
      />
    </div>
  );
}

interface MuteTypeConfig {
  icon: ReactNode;
  label: string;
  inputLabel: string;
  placeholder: string;
}

export function MuteSettingsInternals() {
  const intl = useIntl();
  const { muteItems, isLoading, isPublic, addMute, removeMute, makeMuteListPrivate } = useMuteList();
  const { toast } = useToast();
  const [newMuteType, setNewMuteType] = useState<MuteListItem['type']>('pubkey');
  const [newMuteValue, setNewMuteValue] = useState('');

  const muteTypeConfig: Record<MuteListItem['type'], MuteTypeConfig> = {
    pubkey: {
      icon: <UserX className="size-5" />,
      label: intl.formatMessage({ id: 'settings.content.muteTypes.users', defaultMessage: "Users" }),
      inputLabel: intl.formatMessage({ id: 'settings.content.muteInput.pubkey', defaultMessage: "Public Key (hex or npub)" }),
      placeholder: intl.formatMessage({ id: 'settings.content.mutePlaceholder.pubkey', defaultMessage: "npub1... or hex pubkey" }),
    },
    hashtag: {
      icon: <Hash className="size-5" />,
      label: intl.formatMessage({ id: 'settings.content.muteTypes.hashtags', defaultMessage: "Hashtags" }),
      inputLabel: intl.formatMessage({ id: 'settings.content.muteInput.hashtag', defaultMessage: "Hashtag (without #)" }),
      placeholder: intl.formatMessage({ id: 'settings.content.mutePlaceholder.hashtag', defaultMessage: "hashtag (without #)" }),
    },
    word: {
      icon: <MessageSquareOff className="size-5" />,
      label: intl.formatMessage({ id: 'settings.content.muteTypes.words', defaultMessage: "Words" }),
      inputLabel: intl.formatMessage({ id: 'settings.content.muteInput.word', defaultMessage: "Word or Phrase" }),
      placeholder: intl.formatMessage({ id: 'settings.content.mutePlaceholder.word', defaultMessage: "word or phrase" }),
    },
    thread: {
      icon: <MessageSquareOff className="size-5" />,
      label: intl.formatMessage({ id: 'settings.content.muteTypes.threads', defaultMessage: "Threads" }),
      inputLabel: intl.formatMessage({ id: 'settings.content.muteInput.thread', defaultMessage: "Event ID (hex or note)" }),
      placeholder: intl.formatMessage({ id: 'settings.content.mutePlaceholder.thread', defaultMessage: "note1... or hex event ID" }),
    },
  };

  const muteErrorMessage = useListErrorMessage();

  const handleAddMute = async () => {
    if (!newMuteValue.trim()) {
      toast({ title: intl.formatMessage({ id: 'settings.content.error', defaultMessage: "Error" }), description: intl.formatMessage({ id: 'settings.content.enterValue', defaultMessage: "Please enter a value" }), variant: 'destructive' });
      return;
    }

    try {
      await addMute.mutateAsync({
        type: newMuteType,
        value: newMuteValue.trim(),
      });

      toast({ title: intl.formatMessage({ id: 'settings.content.success', defaultMessage: "Success" }), description: intl.formatMessage({ id: 'settings.content.muteAdded', defaultMessage: "Mute added successfully" }) });
      setNewMuteValue('');
    } catch (error) {
      toast({
        title: intl.formatMessage({ id: 'settings.content.error', defaultMessage: "Error" }),
        description: muteErrorMessage(error, intl.formatMessage({ id: 'settings.content.addMuteFailed', defaultMessage: "Failed to add mute" })),
        variant: 'destructive',
      });
    }
  };

  const handleRemoveMute = async (item: MuteListItem) => {
    try {
      await removeMute.mutateAsync(item);
      toast({ title: intl.formatMessage({ id: 'settings.content.success', defaultMessage: "Success" }), description: intl.formatMessage({ id: 'settings.content.muteRemoved', defaultMessage: "Mute removed successfully" }) });
    } catch (error) {
      toast({
        title: intl.formatMessage({ id: 'settings.content.error', defaultMessage: "Error" }),
        description: muteErrorMessage(error, intl.formatMessage({ id: 'settings.content.removeMuteFailed', defaultMessage: "Failed to remove mute" })),
        variant: 'destructive',
      });
    }
  };

  const handleMakePrivate = async () => {
    try {
      await makeMuteListPrivate.mutateAsync();
    } catch (error) {
      toast({
        title: intl.formatMessage({ id: 'settings.content.error', defaultMessage: "Error" }),
        description: muteErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const groupedMutes = {
    pubkey: muteItems.filter((item) => item.type === 'pubkey'),
    hashtag: muteItems.filter((item) => item.type === 'hashtag'),
    word: muteItems.filter((item) => item.type === 'word'),
    thread: muteItems.filter((item) => item.type === 'thread'),
  };

  return (
    <div>

      {/* Add mute — single compact row */}
      <div className="px-3 py-4 border-b border-border">
        <div className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
          <Select value={newMuteType} onValueChange={(value) => setNewMuteType(value as MuteListItem['type'])}>
            <SelectTrigger id="mute-type" aria-label={intl.formatMessage({ id: 'settings.content.whatToMute', defaultMessage: "What to mute" })} className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pubkey">
                <div className="flex items-center gap-2">
                  <UserX className="h-4 w-4" />
                  <FormattedMessage id="settings.content.muteTypeOptions.user" defaultMessage={"User"} />
                </div>
              </SelectItem>
              <SelectItem value="hashtag">
                <div className="flex items-center gap-2">
                  <Hash className="h-4 w-4" />
                  <FormattedMessage id="settings.content.muteTypeOptions.hashtag" defaultMessage={"Hashtag"} />
                </div>
              </SelectItem>
              <SelectItem value="word">
                <div className="flex items-center gap-2">
                  <MessageSquareOff className="h-4 w-4" />
                  <FormattedMessage id="settings.content.muteTypeOptions.word" defaultMessage={"Word/Phrase"} />
                </div>
              </SelectItem>
              <SelectItem value="thread">
                <div className="flex items-center gap-2">
                  <MessageSquareOff className="h-4 w-4" />
                  <FormattedMessage id="settings.content.muteTypeOptions.thread" defaultMessage={"Thread"} />
                </div>
              </SelectItem>
            </SelectContent>
          </Select>

          <Input
            id="mute-value"
            aria-label={muteTypeConfig[newMuteType].inputLabel}
            value={newMuteValue}
            onChange={(e) => setNewMuteValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddMute();
            }}
            placeholder={muteTypeConfig[newMuteType].placeholder}
            className="h-9"
          />

          <Button
            onClick={handleAddMute}
            disabled={addMute.isPending}
            size="sm"
            className="h-9"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            <FormattedMessage id="common.add" defaultMessage={"Add"} />
          </Button>
        </div>
      </div>

      {isPublic && (
        <div className="px-3 py-4 border-b border-border">
          <ListNotice
            action={(
              <Button variant="outline" size="sm" className="h-7 shrink-0 text-xs" onClick={() => void handleMakePrivate()} disabled={makeMuteListPrivate.isPending}>
                <Lock className="mr-1.5 size-3" aria-hidden />
                <FormattedMessage id="common.makePrivate" defaultMessage="Make private" />
              </Button>
            )}
          >
            <FormattedMessage
              id="settings.content.muteListPublic"
              defaultMessage="Your mute list is public, so anyone can see who and what you've muted. Making it private hides it from others and from apps that can't read private lists."
            />
          </ListNotice>
        </div>
      )}

      {/* Follow exemption toggle */}
      <div className="px-3 py-4 border-b border-border">
        <MuteFollowExemptionSection />
      </div>

      <div className="px-3 py-4 border-b border-border">
        <MuteWordsInProfilesSection />
      </div>

      {/* Muted items list — grouped into collapsible sections */}
      {isLoading ? (
        <div className="space-y-2 px-3 py-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : muteItems.length === 0 ? (
        <p className="text-muted-foreground text-center py-8 text-sm">
          <FormattedMessage id="settings.content.noMutedItems" defaultMessage={"No muted items yet"} />
        </p>
      ) : (
        <Accordion type="multiple">
          {Object.entries(groupedMutes).map(([type, items]) => {
            if (items.length === 0) return null;
            const config = muteTypeConfig[type as MuteListItem['type']];

            return (
              <MuteTypeSection
                key={type}
                type={type as MuteListItem['type']}
                config={config}
                items={items}
                onRemove={handleRemoveMute}
                isPending={removeMute.isPending}
              />
            );
          })}
        </Accordion>
      )}
    </div>
  );
}

/** Renders a muted user's avatar and display name instead of a raw hex pubkey. */
function MutedUserProfile({ pubkey }: { pubkey: string }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const displayName = profileName(metadata) ?? intl.formatMessage({ id: 'common.anonymous', defaultMessage: "Anonymous" });

  if (author.isLoading) {
    return (
      <div className="flex items-center gap-2.5 min-w-0">
        <Skeleton className="size-7 rounded-full shrink-0" />
        <Skeleton className="h-3.5 w-24" />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <Avatar shape={avatarShape} className="size-7 shrink-0">
        <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={displayName} />
        <AvatarFallback className="bg-primary/20 text-primary text-[10px]">
          <AvatarInitial name={displayName} id={pubkey} />
        </AvatarFallback>
      </Avatar>
      <span className="text-sm truncate">{displayName}</span>
    </div>
  );
}

/** Renders a muted thread as a clickable link using the nevent identifier. */
function MutedThreadLink({ eventId }: { eventId: string }) {
  const nevent = nip19.neventEncode({ id: eventId });
  const shortId = eventId.slice(0, 8) + '…' + eventId.slice(-8);

  return (
    <Link
      to={`/${nevent}`}
      className="flex items-center gap-1.5 text-xs font-mono text-primary hover:underline truncate"
      onClick={(e) => e.stopPropagation()}
    >
      <ExternalLink className="size-3 shrink-0" />
      <span className="truncate">{shortId}</span>
    </Link>
  );
}

function MuteTypeSection({
  type,
  config,
  items,
  onRemove,
  isPending,
}: {
  type: MuteListItem['type'];
  config: MuteTypeConfig;
  items: MuteListItem[];
  onRemove: (item: MuteListItem) => void;
  isPending: boolean;
}) {
  const intl = useIntl();

  return (
    <AccordionItem value={type} className="border-b border-border last:border-b-0">
      <AccordionTrigger className="px-3 py-3.5 hover:no-underline hover:bg-muted/20 transition-colors">
        <span className="flex items-center gap-3 min-w-0">
          <span className="text-muted-foreground shrink-0">{config.icon}</span>
          <span className="text-sm font-medium">{config.label}</span>
          <Badge variant="secondary" className="shrink-0 font-normal">{items.length}</Badge>
        </span>
      </AccordionTrigger>
      <AccordionContent className="pb-0">
        <div className="divide-y divide-border border-t border-border">
          {items.map((item, index) => (
            <div
              key={`${item.type}-${item.value}-${index}`}
              className="flex items-center justify-between py-2.5 px-3 pl-12 hover:bg-muted/20 transition-colors"
            >
              <div className="flex items-center gap-2 flex-1 min-w-0">
                {item.type === 'pubkey' ? (
                  <MutedUserProfile pubkey={item.value} />
                ) : item.type === 'thread' ? (
                  <MutedThreadLink eventId={item.value} />
                ) : (
                  <code className="text-xs truncate font-mono bg-muted px-2 py-1 rounded">
                    {item.value}
                  </code>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRemove(item)}
                disabled={isPending}
                aria-label={intl.formatMessage({ id: 'settings.content.removeMuteFor', defaultMessage: "Remove mute for {value}" }, { value: item.value })}
                className="shrink-0 h-8 w-8 p-0"
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          ))}
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}

export function VideoAutoplaySection() {
  const { config, updateConfig } = useAppContext();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  const autoplay = config.autoplayVideos === true;

  const handleToggle = async (value: boolean) => {
    updateConfig((current) => ({ ...current, autoplayVideos: value }));
    if (user) {
      await updateSettings.mutateAsync({ autoplayVideos: value });
    }
  };

  return (
    <div className="flex items-center justify-between">
      <div className="space-y-0.5">
        <Label className="text-sm font-medium"><FormattedMessage id="settings.content.autoplayVideos" defaultMessage={"Autoplay videos"} /></Label>
        <p className="text-xs text-muted-foreground"><FormattedMessage id="settings.content.autoplayVideosDescription" defaultMessage={"Automatically play videos (muted) in feeds and previews"} /></p>
      </div>
      <Switch
        checked={autoplay}
        onCheckedChange={handleToggle}
      />
    </div>
  );
}

/**
 * Tracking-parameter stripping. Publishes nothing of its own; it affects both
 * what this client posts and how it renders and fetches links it receives.
 */
export function LinkPrivacySection() {
  const { config, updateConfig } = useAppContext();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  const cleanLinks = config.stripTrackingParams !== false;

  const handleToggle = async (value: boolean) => {
    updateConfig((current) => ({ ...current, stripTrackingParams: value }));
    if (user) {
      await updateSettings.mutateAsync({ stripTrackingParams: value });
    }
  };

  return (
    <div className="flex items-center justify-between">
      <div className="space-y-0.5">
        <Label className="text-sm font-medium"><FormattedMessage id="settings.content.stripTrackingParams" defaultMessage={"Clean up links"} /></Label>
        <p className="text-xs text-muted-foreground"><FormattedMessage id="settings.content.stripTrackingParamsDescription" defaultMessage={"Remove tracking parameters from links: YouTube's ?si=, utm_ campaign tags, and the click ids ad networks add. Applied to links you post, so they're clean for everyone who reads them, and to links you view, so nothing they carry reaches the sites your app loads previews from. Only known tracking parameters are removed; the link still goes to the same page."} /></p>
      </div>
      <Switch
        checked={cleanLinks}
        onCheckedChange={handleToggle}
      />
    </div>
  );
}

export function ThemePreferencesSection() {
  const { feedSettings, updateFeedSettings } = useFeedSettings();
  const { updateSettings } = useEncryptedSettings();
  const { user } = useCurrentUser();

  const showOnProfiles = feedSettings.showCustomProfileThemes !== false;

  const handleProfileThemeToggle = async (value: boolean) => {
    updateFeedSettings({ showCustomProfileThemes: value });
    if (user) {
      const updatedFeedSettings = { ...feedSettings, showCustomProfileThemes: value };
      await updateSettings.mutateAsync({ feedSettings: updatedFeedSettings });
    }
  };

  return (
    <div className="flex items-center justify-between">
      <div className="space-y-0.5">
        <Label className="text-sm font-medium"><FormattedMessage id="settings.content.showCustomThemes" defaultMessage={"Show custom profile themes"} /></Label>
        <p className="text-xs text-muted-foreground"><FormattedMessage id="settings.content.showCustomThemesDescription" defaultMessage={"Display other users' custom themes when visiting their profiles"} /></p>
      </div>
      <Switch
        checked={showOnProfiles}
        onCheckedChange={handleProfileThemeToggle}
      />
    </div>
  );
}

function HomePageSetting() {
  const intl = useIntl();
  const { config, updateConfig } = useAppContext();
  const { user } = useCurrentUser();
  const { updateSettings } = useEncryptedSettings();
  const { toast } = useToast();

  const handleHomePageChange = async (value: string) => {
    updateConfig((c) => ({ ...c, homePage: value }));
    if (user) {
      await updateSettings.mutateAsync({ homePage: value });
    }
    toast({ title: intl.formatMessage({ id: 'settings.feed.homepageSet', defaultMessage: "Homepage set to {label}" }, { label: formatItemLabel(intl, value) }) });
  };

  return (
    <div className="px-3 pb-4">
      <div className="flex items-center justify-between py-3.5">
        <div className="min-w-0 flex-1">
          <Label className="text-sm font-medium flex items-center gap-2">
            <Home className="size-4" />
            <FormattedMessage id="settings.feed.homepage" defaultMessage={"Homepage"} />
          </Label>
          <p className="text-xs text-muted-foreground mt-0.5">
            <FormattedMessage id="settings.feed.homepageDescription" defaultMessage={"Choose which page to display when you open the app"} />
          </p>
        </div>
        <Select value={config.homePage} onValueChange={handleHomePageChange}>
          <SelectTrigger className="w-[160px] shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SIDEBAR_ITEMS.filter((item) => !item.external).map((item) => (
              <SelectItem key={item.id} value={item.id}>
                <span className="flex items-center gap-2">
                  {formatItemLabel(intl, item.id)}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="h-px bg-border" />
    </div>
  );
}
