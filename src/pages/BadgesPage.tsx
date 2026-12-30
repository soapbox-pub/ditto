import { profileName } from '@/lib/getDisplayName';
import type { NostrEvent } from "@nostrify/nostrify";
import { useNostr } from "@nostrify/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSeoMeta } from "@/hooks/useSeoMeta";
import {
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  MoreVertical,
  Pencil,
  RotateCcw,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import * as nip19 from "@/lib/nip19";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FormattedMessage, useIntl } from "react-intl";
import { LazyFeedItem } from "@/components/LazyFeedItem";
import { AwardBadgeDialog } from "@/components/AwardBadgeDialog";
import { LoginArea } from "@/components/auth/LoginArea";
import { BadgeContent } from "@/components/BadgeContent";
import { parseBadgeDefinition, type BadgeData } from "@/lib/parseBadgeDefinition";
import { BadgeRecoveryDialog } from "@/components/BadgeRecoveryDialog";
import { BadgeThumbnail } from "@/components/BadgeThumbnail";
import { CreateBadgeDialog } from "@/components/CreateBadgeDialog";
import { FeedEmptyState } from "@/components/FeedEmptyState";
import { NoteCard } from "@/components/NoteCard";
import { PageHeader } from "@/components/PageHeader";
import { PullToRefresh } from "@/components/PullToRefresh";
import { SortableList, SortableItem } from "@/components/SortableList";
import { ARC_OVERHANG_PX } from "@/components/ArcBackground";
import { SubHeaderBar } from "@/components/SubHeaderBar";
import { TabButton } from "@/components/TabButton";
import { FOLLOWS_TAB_ICON } from "@/lib/tabIcons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useLayoutOptions } from "@/contexts/LayoutContext";
import { useAcceptBadge } from "@/hooks/useAcceptBadge";
import { useAppContext } from "@/hooks/useAppContext";
import { useAuthor } from "@/hooks/useAuthor";
import {
  type BadgeDefinition,
  useBadgeDefinitions,
} from "@/hooks/useBadgeDefinitions";
import { useBadgeFeed } from "@/hooks/useBadgeFeed";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useFeedTab } from "@/hooks/useFeedTab";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { useNostrPublish } from "@/hooks/useNostrPublish";
import { type PendingBadge, usePendingBadges } from "@/hooks/usePendingBadges";
import { useProfileBadges } from "@/hooks/useProfileBadges";
import { useRemoveBadge } from "@/hooks/useRemoveBadge";
import { useReorderBadges } from "@/hooks/useReorderBadges";
import { useToast } from "@/hooks/useToast";
import { useUploadFile } from "@/hooks/useUploadFile";
import { BADGE_AWARD_KIND, BADGE_DEFINITION_KIND, getBadgeATag } from "@/lib/badgeUtils";
import { imageMeta } from "@/lib/fileMetadata";
import { badgeImageTags } from "@/hooks/useCreateBadge";
import { deduplicateEvents } from "@/lib/deduplicateEvents";

// ─── Types ─────────────────────────────────────────────────────────────────────

type BadgesTab = "mine" | "follows";

interface ParsedBadge {
  event: NostrEvent;
  badge: BadgeData;
  aTag: string;
}

// ─── NoteCard Skeleton ─────────────────────────────────────────────────────────

function NoteCardSkeleton() {
  return (
    <div className="px-4 py-3 border-b border-border-subtle">
      <div className="flex items-center gap-3">
        <Skeleton className="size-11 rounded-full shrink-0" />
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-36" />
        </div>
      </div>
      <div className="mt-2 space-y-1.5">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <div className="flex items-center gap-6 mt-3 -ml-2">
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 w-8" />
      </div>
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export function BadgesPage() {
  const intl = useIntl();
  const { config } = useAppContext();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  // Fetch pending badges at page level so we can show a counter on the tab
  const {
    pendingBadges,
    count: pendingCount,
    isLoading: isLoadingPending,
  } = usePendingBadges(user?.pubkey);

  useLayoutOptions({
    showFAB: true,
    onFabClick: () => setCreateDialogOpen(true),
    fabIcon: <Award className="size-5" />,
    hasSubHeader: !!user,
  });

  const [activeTab, setActiveTab] = useFeedTab<BadgesTab>("badges", [
    "mine",
    "follows",
  ]);

  useSeoMeta({
    title: intl.formatMessage(
      { id: "badgesPage.seoTitle", defaultMessage: "Badges | {appName}" },
      { appName: config.appName },
    ),
    description: intl.formatMessage({ id: "badgesPage.seoDescription", defaultMessage: "Discover badges, create new ones, and show them off on your profile" }),
  });

  return (
    <main>
      <PageHeader title={intl.formatMessage({ id: "badgesPage.title", defaultMessage: "Badges" })} icon={<Award className="size-5" />} />

      {/* Follows / My Badges tabs */}
      {user && (
        <SubHeaderBar>
          <TabButton
            label={intl.formatMessage({ id: "settings.feed.follows", defaultMessage: "Follows" })}
            icon={FOLLOWS_TAB_ICON}
            active={activeTab === "follows"}
            onClick={() => setActiveTab("follows")}
          />
          <TabButton
            label={intl.formatMessage({ id: "badgesPage.myBadges", defaultMessage: "My Badges" })}
            active={activeTab === "mine"}
            onClick={() => setActiveTab("mine")}
          >
            <span className="inline-flex items-center gap-1.5">
              <FormattedMessage id="badgesPage.myBadges" defaultMessage="My Badges" />
              {pendingCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full bg-primary text-primary-foreground text-[11px] font-bold leading-none">
                  {pendingCount}
                </span>
              )}
            </span>
          </TabButton>
        </SubHeaderBar>
      )}

      {/* Arc overhang spacer (matches Feed.tsx) */}
      {user && <div style={{ height: ARC_OVERHANG_PX }} />}

      {/* Tab content */}
      {activeTab === "mine" ? (
        <MyBadgesTab
          pendingBadges={pendingBadges}
          pendingCount={pendingCount}
          isLoadingPending={isLoadingPending}
        />
      ) : (
        <FollowsFeedTab
          onRefresh={() =>
            queryClient.invalidateQueries({
              queryKey: ["badge-feed", "follows"],
            })
          }
        />
      )}

      <CreateBadgeDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
      />
    </main>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// My Badges Tab
// ═══════════════════════════════════════════════════════════════════════════════

interface MyBadgesTabProps {
  pendingBadges: PendingBadge[];
  pendingCount: number;
  isLoadingPending: boolean;
}

function MyBadgesTab({
  pendingBadges,
  pendingCount,
  isLoadingPending,
}: MyBadgesTabProps) {
  const { user } = useCurrentUser();

  if (!user) {
    return (
      <div className="py-20 px-8 flex flex-col items-center gap-6 text-center">
        <div className="p-4 rounded-full bg-primary/10">
          <Award className="size-8 text-primary" />
        </div>
        <div className="space-y-2 max-w-xs">
          <h2 className="text-xl font-bold"><FormattedMessage id="badgesPage.manageTitle" defaultMessage="Manage your badges" /></h2>
          <p className="text-muted-foreground text-sm">
            <FormattedMessage id="badgesPage.manageDescription" defaultMessage="Log in to view, accept, and organize your Nostr badges." />
          </p>
        </div>
        <LoginArea className="max-w-60" />
      </div>
    );
  }

  return (
    <MyBadgesContent
      pendingBadges={pendingBadges}
      pendingCount={pendingCount}
      isLoadingPending={isLoadingPending}
    />
  );
}

function MyBadgesContent({
  pendingBadges,
  pendingCount,
  isLoadingPending,
}: MyBadgesTabProps) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const { nostr } = useNostr();
  const [recoveryOpen, setRecoveryOpen] = useState(false);

  // Accepted badges
  const { refs, isLoading: isLoadingRefs } = useProfileBadges(user?.pubkey);
  const { badgeMap, isLoading: isLoadingDefs } = useBadgeDefinitions(refs);

  // Pending badges (data passed down from parent to share with tab counter)
  const pendingRefs = useMemo(
    () =>
      pendingBadges.map((p) => ({
        pubkey: p.issuerPubkey,
        identifier: p.identifier,
      })),
    [pendingBadges],
  );
  const { badgeMap: pendingBadgeMap, isLoading: isLoadingPendingDefs } =
    useBadgeDefinitions(pendingRefs);

  // Created badges
  const { data: rawCreatedEvents, isLoading: isLoadingCreated } = useQuery({
    queryKey: ["my-created-badges", user?.pubkey ?? ""],
    queryFn: async ({ signal }) => {
      if (!user) return [];
      return nostr.query(
        [
          {
            kinds: [BADGE_DEFINITION_KIND],
            authors: [user.pubkey],
            limit: 200,
          },
        ],
        { signal },
      );
    },
    enabled: !!user,
    staleTime: 60_000,
  });

  const createdBadges = useMemo(() => {
    if (!rawCreatedEvents) return [];
    const parsed: ParsedBadge[] = [];
    for (const event of rawCreatedEvents) {
      const badge = parseBadgeDefinition(event);
      if (!badge) continue;
      parsed.push({ event, badge, aTag: getBadgeATag(event) });
    }
    return parsed.sort((a, b) => b.event.created_at - a.event.created_at);
  }, [rawCreatedEvents]);

  // Optimistic local ordering state for accepted badges
  const [localRefs, setLocalRefs] = useState(refs);
  useEffect(() => {
    setLocalRefs(refs);
  }, [refs]);

  const isLoadingAccepted = isLoadingRefs || isLoadingDefs;

  return (
    <div className="px-4 py-4 space-y-6">
      {/* ── Pending Badges ── */}
      {(pendingCount > 0 || isLoadingPending) && (
        <section>
          <SectionHeader
            title={intl.formatMessage({ id: "badgesPage.pending", defaultMessage: "Pending" })}
            count={isLoadingPending ? undefined : pendingCount}
            icon={<Clock className="size-4" />}
          />
          {isLoadingPending || isLoadingPendingDefs ? (
            <div className="space-y-2 mt-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <PendingBadgeSkeleton key={i} />
              ))}
            </div>
          ) : (
            <PendingBadgeList
              pendingBadges={pendingBadges}
              badgeMap={pendingBadgeMap}
            />
          )}
        </section>
      )}

      {/* ── Accepted Badges ── */}
      <section>
        <SectionHeader
          title={intl.formatMessage({ id: "badgesPage.accepted", defaultMessage: "Accepted" })}
          count={isLoadingAccepted ? undefined : localRefs.length}
          icon={<Check className="size-4" />}
          action={
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs gap-1.5 text-muted-foreground can-hover:text-foreground"
              onClick={() => setRecoveryOpen(true)}
            >
              <RotateCcw className="size-3.5" />
              <FormattedMessage id="badgesPage.recovery" defaultMessage="Recovery" />
            </Button>
          }
        />
        <AcceptedBadgeList
          refs={localRefs}
          setRefs={setLocalRefs}
          badgeMap={badgeMap}
          isLoading={isLoadingAccepted}
        />
      </section>

      {/* ── Created Badges ── */}
      <section>
        <SectionHeader
          title={intl.formatMessage({ id: "badgesPage.created", defaultMessage: "Created" })}
          count={isLoadingCreated ? undefined : createdBadges.length}
          icon={<Pencil className="size-4" />}
        />
        <CreatedBadgeList badges={createdBadges} isLoading={isLoadingCreated} />
      </section>

      <BadgeRecoveryDialog
        open={recoveryOpen}
        onOpenChange={setRecoveryOpen}
      />
    </div>
  );
}

// ─── Section Header ────────────────────────────────────────────────────────────

function SectionHeader({
  title,
  count,
  icon,
  action,
}: {
  title: string;
  count?: number;
  icon: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 mb-2">
      <span className="text-muted-foreground">{icon}</span>
      <h2 className="text-sm font-semibold">{title}</h2>
      {count !== undefined && (
        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
          {count}
        </Badge>
      )}
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}

// ─── Pending Badge Carousel ────────────────────────────────────────────────────

function PendingBadgeList({
  pendingBadges,
  badgeMap,
}: {
  pendingBadges: PendingBadge[];
  badgeMap: Map<string, BadgeDefinition>;
}) {
  const [dismissedATags, setDismissedATags] = useState<Set<string>>(new Set());
  const [currentIndex, setCurrentIndex] = useState(0);
  const intl = useIntl();
  const { toast } = useToast();
  const { mutate: acceptBadge, isPending: isAccepting } = useAcceptBadge();

  const visibleBadges = pendingBadges.filter(
    (p) => !dismissedATags.has(p.aTag),
  );

  // Clamp index when badges are dismissed
  useEffect(() => {
    if (currentIndex >= visibleBadges.length && visibleBadges.length > 0) {
      setCurrentIndex(visibleBadges.length - 1);
    }
  }, [currentIndex, visibleBadges.length]);

  const handleDismiss = useCallback((aTag: string) => {
    setDismissedATags((prev) => new Set(prev).add(aTag));
  }, []);

  if (visibleBadges.length === 0) return null;

  const current = visibleBadges[currentIndex];
  const badge = badgeMap.get(current.aTag);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex < visibleBadges.length - 1;

  const handleAccept = () => {
    acceptBadge(
      { aTag: current.aTag, awardEventId: current.awardEvent.id },
      {
        onSuccess: () => toast({ title: intl.formatMessage({ id: "badgesPage.acceptedToast", defaultMessage: "Badge accepted!" }) }),
        onError: () =>
          toast({ title: intl.formatMessage({ id: "badgesPage.acceptFailed", defaultMessage: "Failed to accept badge" }), variant: "destructive" }),
      },
    );
  };

  const badgeNaddr = nip19.naddrEncode({
    kind: BADGE_DEFINITION_KIND,
    pubkey: current.issuerPubkey,
    identifier: current.identifier,
  });

  return (
    <div className="mt-2 overflow-hidden">
      {/* Badge showcase -- notification-style presentation */}
      <Link to={`/${badgeNaddr}`} className="block">
        {badge?.event ? (
          <BadgeContent event={badge.event} />
        ) : (
          <div className="flex flex-col items-center py-10">
            <Skeleton className="size-28 rounded-2xl" />
            <div className="mt-4 space-y-2 flex flex-col items-center">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
        )}
      </Link>

      {/* Issuer line */}
      <div className="flex items-center justify-center gap-2 pb-2 -mt-1">
        <FormattedMessage
          id="badgesPage.fromIssuer"
          defaultMessage="<muted>from</muted> {issuer}"
          values={{
            muted: (chunks: React.ReactNode[]) => (
              <span className="text-xs text-muted-foreground">{chunks}</span>
            ),
            issuer: <IssuerName pubkey={current.issuerPubkey} />,
          }}
        />
      </div>

      {/* Actions */}
      <div className="flex justify-center gap-3 pb-4 pt-1">
        <Button
          className="rounded-full px-6 h-10 text-sm font-semibold gap-2 shadow-md can-hover:scale-105 active:scale-95 transition-all"
          onClick={handleAccept}
          disabled={isAccepting}
          style={{ filter: 'drop-shadow(0 2px 8px hsl(var(--primary) / 0.25))' }}
        >
          {isAccepting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <>
              <Award className="size-4" />
              <FormattedMessage id="badgesPage.accept" defaultMessage="Accept Badge" />
            </>
          )}
        </Button>
        <Button
          variant="ghost"
          className="rounded-full h-10 px-4 text-sm text-muted-foreground"
          onClick={() => handleDismiss(current.aTag)}
          disabled={isAccepting}
        >
          <FormattedMessage id="badgesPage.dismiss" defaultMessage="Dismiss" />
        </Button>
      </div>

      {/* Navigation bar */}
      {visibleBadges.length > 1 && (
        <div className="flex items-center justify-between px-3 py-2">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full"
            onClick={() => setCurrentIndex((i) => i - 1)}
            disabled={!hasPrev}
            aria-label={intl.formatMessage({ id: "badgesPage.previous", defaultMessage: "Previous badge" })}
          >
            <ChevronLeft className="size-4" strokeWidth={4} />
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            <FormattedMessage
              id="badgesPage.position"
              defaultMessage="{current} of {total}"
              values={{ current: currentIndex + 1, total: visibleBadges.length }}
            />
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full"
            onClick={() => setCurrentIndex((i) => i + 1)}
            disabled={!hasNext}
            aria-label={intl.formatMessage({ id: "badgesPage.next", defaultMessage: "Next badge" })}
          >
            <ChevronRight className="size-4" strokeWidth={4} />
          </Button>
        </div>
      )}
    </div>
  );
}

function PendingBadgeSkeleton() {
  return (
    <div className="overflow-hidden">
      <div className="flex flex-col items-center py-10">
        <Skeleton className="size-28 rounded-2xl" />
        <div className="mt-4 space-y-2 flex flex-col items-center">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-48" />
        </div>
      </div>
      <div className="flex justify-center gap-3 pb-4 pt-1">
        <Skeleton className="h-10 w-36 rounded-full" />
        <Skeleton className="h-10 w-20 rounded-full" />
      </div>
    </div>
  );
}

// ─── Accepted Badge List ───────────────────────────────────────────────────────

interface AcceptedRef {
  aTag: string;
  eTag?: string;
  kind: number;
  pubkey: string;
  identifier: string;
}

function AcceptedBadgeList({
  refs,
  setRefs,
  badgeMap,
  isLoading,
}: {
  refs: AcceptedRef[];
  setRefs: React.Dispatch<React.SetStateAction<AcceptedRef[]>>;
  badgeMap: Map<string, BadgeDefinition>;
  isLoading: boolean;
}) {
  const intl = useIntl();
  const { toast } = useToast();
  const { mutate: reorderBadges, isPending: isReordering } = useReorderBadges();
  const { mutate: removeBadge } = useRemoveBadge();

  const handleReorder = useCallback(
    (newRefs: AcceptedRef[]) => {
      setRefs(newRefs);
      reorderBadges(
        newRefs.map((r) => ({ aTag: r.aTag, eTag: r.eTag })),
        {
          onError: () =>
            toast({
              title: intl.formatMessage({ id: "badgesPage.reorderFailed", defaultMessage: "Failed to reorder badges" }),
              variant: "destructive",
            }),
        },
      );
    },
    [setRefs, reorderBadges, toast, intl],
  );

  const handleRemove = useCallback(
    (aTag: string) => {
      setRefs((prev) => prev.filter((r) => r.aTag !== aTag));
      removeBadge(aTag, {
        onError: () =>
          toast({ title: intl.formatMessage({ id: "badgesPage.removeFailed", defaultMessage: "Failed to remove badge" }), variant: "destructive" }),
      });
    },
    [setRefs, removeBadge, toast, intl],
  );

  return (
    <div className="relative mt-2">
      {isReordering && (
        <div className="absolute inset-0 bg-background/40 backdrop-blur-[1px] z-20 flex items-center justify-center rounded-xl pointer-events-none">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      )}
      <ScrollArea className="h-[24rem]">
        <div className="space-y-1.5">
          {isLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <AcceptedBadgeSkeleton key={i} />
            ))
          ) : refs.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-muted-foreground">
                <FormattedMessage id="badgesPage.noAccepted" defaultMessage="No accepted badges yet. When you accept a badge, it will appear here." />
              </p>
            </div>
          ) : (
            <SortableList
              items={refs}
              getItemId={(ref) => ref.aTag}
              onReorder={handleReorder}
              className="space-y-1.5"
              renderItem={(ref, index) => (
                <SortableItem
                  key={ref.aTag}
                  id={ref.aTag}
                   className="items-center rounded-xl hover:bg-accent/30"
                >
                  <div className="flex items-center gap-3 p-3">
                    <span className="text-xs font-mono text-muted-foreground w-5 text-center shrink-0">
                      {index + 1}
                    </span>
                    {badgeMap.get(ref.aTag) ? (
                      <BadgeThumbnail badge={badgeMap.get(ref.aTag)!} size={40} className="shrink-0" />
                    ) : (
                      <Skeleton className="size-10 rounded-lg shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium truncate block">
                        {badgeMap.get(ref.aTag)?.name ?? ref.identifier}
                      </span>
                      <IssuerName pubkey={ref.pubkey} />
                    </div>
                    <BadgeOverflowMenu
                      naddr={nip19.naddrEncode({
                        kind: ref.kind,
                        pubkey: ref.pubkey,
                        identifier: ref.identifier,
                      })}
                      onRemove={() => handleRemove(ref.aTag)}
                    />
                  </div>
                </SortableItem>
              )}
            />
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

function AcceptedBadgeSkeleton() {
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl">
      <Skeleton className="size-5 rounded shrink-0" />
      <Skeleton className="size-10 rounded-lg shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-20" />
      </div>
    </div>
  );
}

// ─── Created Badge List ────────────────────────────────────────────────────────

function CreatedBadgeList({ badges, isLoading }: { badges: ParsedBadge[]; isLoading: boolean }) {
  const [editingBadge, setEditingBadge] = useState<ParsedBadge | null>(null);

  if (editingBadge) {
    return (
      <div className="mt-2 max-w-lg">
        <div className="flex items-center gap-3 mb-3">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 -ml-2"
            onClick={() => setEditingBadge(null)}
          >
            <X className="size-4" />
            <FormattedMessage id="common.cancel" defaultMessage="Cancel" />
          </Button>
          <h3 className="text-xs font-semibold text-muted-foreground">
            <FormattedMessage
              id="badgesPage.editing"
              defaultMessage="Editing: {name}"
              values={{ name: editingBadge.badge.name }}
            />
          </h3>
        </div>
        <EditBadgeForm
          badge={editingBadge}
          onClose={() => setEditingBadge(null)}
        />
      </div>
    );
  }

  return (
    <ScrollArea className="h-[24rem] mt-2">
      <div className="space-y-2">
        {isLoading ? (
          Array.from({ length: 2 }).map((_, i) => (
            <CreatedBadgeSkeleton key={i} />
          ))
        ) : badges.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">
              <FormattedMessage id="badgesPage.noCreated" defaultMessage="You haven't created any badges yet." />
            </p>
          </div>
        ) : (
          badges.map((badge) => (
            <CreatedBadgeRow
              key={badge.aTag}
              badge={badge}
              onEdit={setEditingBadge}
            />
          ))
        )}
      </div>
    </ScrollArea>
  );
}

function CreatedBadgeRow({
  badge,
  onEdit,
}: {
  badge: ParsedBadge;
  onEdit: (badge: ParsedBadge) => void;
}) {
  const intl = useIntl();
  const { toast } = useToast();
  const { nostr } = useNostr();
  const queryClient = useQueryClient();
  const { mutateAsync: publishEvent } = useNostrPublish();
  const [awardOpen, setAwardOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const badgeATag = `${BADGE_DEFINITION_KIND}:${badge.event.pubkey}:${badge.badge.identifier}`;

      // Query all award events (kind 8) the user published for this badge
      const awardEvents = await nostr.query([
        { kinds: [BADGE_AWARD_KIND], authors: [badge.event.pubkey], '#a': [badgeATag], limit: 500 },
      ]);

      // Build deletion tags: badge definition + all awards
      const tags: string[][] = [
        ["e", badge.event.id],
        ["a", badgeATag],
        ["k", BADGE_DEFINITION_KIND.toString()],
      ];

      for (const award of awardEvents) {
        tags.push(["e", award.id]);
      }

      if (awardEvents.length > 0) {
        tags.push(["k", BADGE_AWARD_KIND.toString()]);
      }

      await publishEvent({
        kind: 5,
        content: "",
        tags,
      } as Omit<NostrEvent, "id" | "pubkey" | "sig">);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-created-badges"] });
      toast({
        title: intl.formatMessage({ id: "badgesPage.deletionRequested", defaultMessage: "Deletion requested" }),
        description: intl.formatMessage({ id: "badgesPage.deletionRequestedDescription", defaultMessage: "The badge and all its awards have been requested for deletion." }),
      });
    },
    onError: () => {
      toast({ title: intl.formatMessage({ id: "badgesPage.deleteFailed", defaultMessage: "Failed to delete" }), variant: "destructive" });
    },
  });

  const naddr = nip19.naddrEncode({
    kind: BADGE_DEFINITION_KIND,
    pubkey: badge.event.pubkey,
    identifier: badge.badge.identifier,
  });

  return (
    <>
      <div className="group transition-colors rounded-xl hover:bg-accent/30">
        <div className="flex items-center gap-4 p-4">
          <BadgeThumbnail badge={badge.badge} size={48} />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm truncate">{badge.badge.name}</p>
            {badge.badge.description && (
              <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                {badge.badge.description}
              </p>
            )}
            <p className="text-[10px] text-muted-foreground/60 font-mono mt-1">
              {badge.badge.identifier}
            </p>
          </div>
          <BadgeOverflowMenu
            naddr={naddr}
            onAward={() => setAwardOpen(true)}
            onEdit={() => onEdit(badge)}
            onDelete={() => setDeleteOpen(true)}
          />

          <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  <FormattedMessage
                    id="badgesPage.deleteTitle"
                    defaultMessage='Delete "{name}"?'
                    values={{ name: badge.badge.name }}
                  />
                </AlertDialogTitle>
                <AlertDialogDescription>
                  <FormattedMessage
                    id="badgesPage.deleteDescription"
                    defaultMessage="This publishes a deletion request (NIP-09). Relays should remove the badge definition and all awards you issued for it."
                  />
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel><FormattedMessage id="common.cancel" defaultMessage="Cancel" /></AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => deleteMutation.mutate()}
                  disabled={deleteMutation.isPending}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {deleteMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin mr-1.5" />
                  ) : null}
                  <FormattedMessage id="articles.mine.delete" defaultMessage="Delete" />
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <AwardBadgeDialog
        open={awardOpen}
        onOpenChange={setAwardOpen}
        badgeATag={badge.aTag}
        badgeName={badge.badge.name}
      />
    </>
  );
}

function CreatedBadgeSkeleton() {
  return (
    <div className="flex items-center gap-4 p-4 rounded-xl">
      <Skeleton className="size-12 rounded-lg shrink-0" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-48" />
      </div>
      <div className="flex gap-1">
        <Skeleton className="size-8 rounded" />
        <Skeleton className="size-8 rounded" />
        <Skeleton className="size-8 rounded" />
      </div>
    </div>
  );
}

// ─── Edit Badge Form (inline) ──────────────────────────────────────────────────

function EditBadgeForm({
  badge,
  onClose,
}: {
  badge: ParsedBadge;
  onClose: () => void;
}) {
  const intl = useIntl();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { mutateAsync: publishEvent } = useNostrPublish();
  const { mutateAsync: uploadFile, isPending: isUploading } = useUploadFile();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(badge.badge.name);
  const [description, setDescription] = useState(badge.badge.description ?? "");
  const [imageUrl, setImageUrl] = useState(badge.badge.image ?? "");
  const [imageDimensions, setImageDimensions] = useState<string>();
  const [imagePreview, setImagePreview] = useState(badge.badge.image ?? "");
  const [isSaving, setIsSaving] = useState(false);

  const identifier = badge.badge.identifier;

  const handleFileSelect = useCallback(
    async (file: File) => {
      if (!file.type.startsWith("image/")) {
        toast({
          title: intl.formatMessage({ id: "badgesPage.invalidFile", defaultMessage: "Invalid file" }),
          description: intl.formatMessage({ id: "badgesPage.selectImage", defaultMessage: "Please select an image file." }),
          variant: "destructive",
        });
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => setImagePreview(e.target?.result as string);
      reader.readAsDataURL(file);
      try {
        const [tags, meta] = await Promise.all([uploadFile(file), imageMeta(file)]);
        const [[, url]] = tags;
        setImageUrl(url);
        setImageDimensions(tags.find(([n]) => n === "dim")?.[1] ?? meta.fields.find(([n]) => n === "dim")?.[1]);
      } catch {
        toast({ title: intl.formatMessage({ id: "settings.profile.uploadFailed", defaultMessage: "Upload failed" }), variant: "destructive" });
      }
    },
    [uploadFile, toast, intl],
  );

  const handleSave = useCallback(async () => {
    if (!name.trim()) return;
    setIsSaving(true);
    try {
      const newTags: string[][] = [];
      newTags.push(["d", identifier]);
      newTags.push(["name", name.trim()]);
      if (description.trim()) newTags.push(["description", description.trim()]);
      if (imageUrl === (badge.badge.image ?? "")) {
        // Image untouched: keep its tags as they were, thumbnails and dimensions included.
        newTags.push(...badge.event.tags.filter(([n]) => n === "image" || n === "thumb"));
      } else if (imageUrl) {
        newTags.push(...badgeImageTags(imageUrl, imageDimensions));
      }
      for (const tag of badge.event.tags) {
        if (["d", "name", "description", "image", "thumb"].includes(tag[0]))
          continue;
        newTags.push(tag);
      }
      await publishEvent({
        kind: BADGE_DEFINITION_KIND,
        content: "",
        tags: newTags,
      } as Omit<NostrEvent, "id" | "pubkey" | "sig">);
      queryClient.invalidateQueries({ queryKey: ["my-created-badges"] });
      toast({ title: intl.formatMessage({ id: "badgesPage.updated", defaultMessage: "Badge updated!" }) });
      onClose();
    } catch {
      toast({ title: intl.formatMessage({ id: "badgesPage.updateFailed", defaultMessage: "Failed to update badge" }), variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  }, [
    name,
    description,
    imageUrl,
    imageDimensions,
    identifier,
    badge.badge.image,
    badge.event.tags,
    publishEvent,
    queryClient,
    toast,
    onClose,
    intl,
  ]);

  return (
    <div className="space-y-4">
      <div>
        <Label className="text-sm font-medium mb-1.5 block"><FormattedMessage id="blobbiRoom.frame.image" defaultMessage="Image" /></Label>
        <div
          className="relative w-24 h-24 rounded-xl overflow-hidden border border-border-subtle cursor-pointer group"
          onClick={() => fileInputRef.current?.click()}
        >
          {imagePreview ? (
            <img
              src={imagePreview}
              alt=""
              className="w-full h-full object-cover"
              decoding="async"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-secondary/20">
              <Upload className="size-5 text-muted-foreground" />
            </div>
          )}
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Pencil className="size-4 text-white" />
          </div>
          {isUploading && (
            <div className="absolute inset-0 bg-background/60 flex items-center justify-center">
              <Loader2 className="size-5 animate-spin" />
            </div>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) =>
            e.target.files?.[0] && handleFileSelect(e.target.files[0])
          }
        />
        <p className="text-xs text-muted-foreground mt-1.5">
          <FormattedMessage id="badgesPage.aspectHint" defaultMessage="Recommended aspect ratio is 1:1 (max 1024x1024 px)." />
        </p>
      </div>
      <div>
        <Label htmlFor="edit-name" className="text-sm font-medium mb-1.5 block">
          <FormattedMessage id="editProfile.name.label" defaultMessage="Name" />
        </Label>
        <Input
          id="edit-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div>
        <Label className="text-sm font-medium mb-1.5 block"><FormattedMessage id="badgesPage.identifier" defaultMessage="Identifier" /></Label>
        <Input value={identifier} disabled className="text-muted-foreground" />
      </div>
      <div>
        <Label htmlFor="edit-desc" className="text-sm font-medium mb-1.5 block">
          <FormattedMessage id="torrent.description" defaultMessage="Description" />
        </Label>
        <Textarea
          id="edit-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
        />
      </div>
      <div className="flex gap-2 justify-end pt-2">
        <Button variant="outline" onClick={onClose}>
          <FormattedMessage id="common.cancel" defaultMessage="Cancel" />
        </Button>
        <Button onClick={handleSave} disabled={isSaving || !name.trim()}>
          {isSaving ? <Loader2 className="size-4 animate-spin mr-1.5" /> : null}
          <FormattedMessage id="badgesPage.saveChanges" defaultMessage="Save Changes" />
        </Button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Follows Feed Tab
// ═══════════════════════════════════════════════════════════════════════════════

function FollowsFeedTab({ onRefresh }: { onRefresh: () => Promise<void> }) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const feedQuery = useBadgeFeed("follows");

  const {
    data: rawData,
    isPending,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = feedQuery;

  const { scrollRef } = useInfiniteScroll({
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    pageCount: rawData?.pages?.length,
  });

  const feedEvents = deduplicateEvents(rawData?.pages as NostrEvent[][]);

  const showSkeleton = isPending || (isLoading && !rawData);

  return (
    <PullToRefresh onRefresh={onRefresh}>
      {showSkeleton ? (
        <div className="divide-y divide-border">
          {Array.from({ length: 5 }).map((_, i) => (
            <NoteCardSkeleton key={i} />
          ))}
        </div>
      ) : feedEvents.length > 0 ? (
        <div>
          {feedEvents.map((event, i) => (
            <LazyFeedItem key={event.id} cacheKey={event.id} className="cv-feed-item" initialInView={i < 10}>
              <NoteCard event={event} />
            </LazyFeedItem>
          ))}
          {hasNextPage && (
            <div ref={scrollRef} className="py-4">
              {isFetchingNextPage && (
                <div className="flex justify-center">
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <FeedEmptyState
          message={user
            ? intl.formatMessage({ id: "badgesPage.emptyFollows", defaultMessage: "No badge activity from people you follow yet." })
            : intl.formatMessage({ id: "badgesPage.empty", defaultMessage: "No badge activity found yet." })}
        />
      )}
    </PullToRefresh>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Shared
// ═══════════════════════════════════════════════════════════════════════════════

function IssuerName({ pubkey }: { pubkey: string }) {
  const intl = useIntl();
  const author = useAuthor(pubkey);
  const name = profileName(author.data?.metadata) ?? intl.formatMessage({ id: "common.anonymous", defaultMessage: "Anonymous" });
  return (
    <span className="text-xs text-muted-foreground truncate">
      <FormattedMessage id="badgesPage.byIssuer" defaultMessage="by {name}" values={{ name }} />
    </span>
  );
}

/** Shared overflow menu for accepted and created badge rows. */
function BadgeOverflowMenu({
  naddr,
  onAward,
  onEdit,
  onDelete,
  onRemove,
}: {
  naddr: string;
  onAward?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onRemove?: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground shrink-0"
        >
          <MoreVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to={`/${naddr}`}>
            <ExternalLink className="size-4 mr-2" />
            <FormattedMessage id="badgesPage.view" defaultMessage="View" />
          </Link>
        </DropdownMenuItem>
        {onAward && (
          <DropdownMenuItem onClick={onAward}>
            <Users className="size-4 mr-2" />
            <FormattedMessage id="badgesPage.award" defaultMessage="Award" />
          </DropdownMenuItem>
        )}
        {onEdit && (
          <DropdownMenuItem onClick={onEdit}>
            <Pencil className="size-4 mr-2" />
            <FormattedMessage id="settings.feed.edit" defaultMessage="Edit" />
          </DropdownMenuItem>
        )}
        {(onDelete || onRemove) && <DropdownMenuSeparator />}
        {onRemove && (
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={onRemove}
          >
            <Trash2 className="size-4 mr-2" />
            <FormattedMessage id="settings.feed.remove" defaultMessage="Remove" />
          </DropdownMenuItem>
        )}
        {onDelete && (
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={onDelete}
          >
            <Trash2 className="size-4 mr-2" />
            <FormattedMessage id="articles.mine.delete" defaultMessage="Delete" />
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
