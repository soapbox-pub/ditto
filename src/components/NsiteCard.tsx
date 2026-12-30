import type { NostrEvent } from "@nostrify/nostrify";
import { ExternalLink, FileText, Globe, History, Pin, PinOff, Play, Rocket, Server } from "lucide-react";
import * as nip19 from "@/lib/nip19";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { ExternalFavicon } from "@/components/ExternalFavicon";
import { NsitePreviewDialog } from "@/components/NsitePreviewDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useNsitePlayer } from "@/contexts/NsitePlayerContext";
import { useFeedSettings } from "@/hooks/useFeedSettings";
import { useLinkPreview } from "@/hooks/useLinkPreview";
import { toast } from "@/hooks/useToast";
import {
	getNsiteAggregateHash,
	getNsiteSiteId,
	getNsiteSubdomain,
	getSnapshotParent,
	NSITE_NAMED_KIND,
	NSITE_SNAPSHOT_KIND,
} from "@/lib/nsiteSubdomain";
import { sanitizeUrl } from "@/lib/sanitizeUrl";
import { cn } from "@/lib/utils";
import { GatedImg } from '@/components/MediaGate';

interface NsiteCardProps {
	event: NostrEvent;
	/**
	 * When set, automatically open the nsite preview. Change the value
	 * (e.g. increment a counter) to re-trigger even if the component is
	 * already mounted. `undefined` / `0` = don't auto-play.
	 */
	autoPlayKey?: number;
}

/** Renders an nsite deployment card with a rich link preview. */
export function NsiteCard({ event, autoPlayKey }: NsiteCardProps) {
	const intl = useIntl();
	const title = event.tags.find(([n]) => n === "title")?.[1];
	const description = event.tags.find(([n]) => n === "description")?.[1];
	const dTag = event.tags.find(([n]) => n === "d")?.[1];
	const sourceUrl = sanitizeUrl(event.tags.find(([n]) => n === "source")?.[1]);
	const pathTags = event.tags.filter(([n]) => n === "path");
	const serverTags = event.tags.filter(([n]) => n === "server");

	const isNamed = event.kind === NSITE_NAMED_KIND && !!dTag;
	const isSnapshot = event.kind === NSITE_SNAPSHOT_KIND;
	const nsiteSubdomain = getNsiteSubdomain(event);
	const siteId = getNsiteSiteId(event);
	// A named site whose d tag has no NIP-5A subdomain can still run in the
	// preview, but it has no gateway URL.
	const siteUrl = nsiteSubdomain ? `https://${nsiteSubdomain}.nsite.lol` : undefined;
	const displayName = title || (isNamed ? dTag : isSnapshot ? intl.formatMessage({ id: "nsiteCard.snapshot", defaultMessage: "Snapshot" }) : intl.formatMessage({ id: "nsiteCard.rootSite", defaultMessage: "Root Site" }));

	const aggregateHash = isSnapshot ? getNsiteAggregateHash(event) : undefined;

	// The site this snapshot captures, so the card can link back to the
	// living manifest the version was taken from.
	const parent = isSnapshot ? getSnapshotParent(event) : null;
	const parentPath = parent
		? `/${nip19.naddrEncode({ kind: parent.kind, pubkey: parent.pubkey, identifier: parent.identifier })}`
		: undefined;

	const { addToSidebar, removeFromSidebar, orderedItems } = useFeedSettings();
	const sidebarUri = nsiteSubdomain
		? `nsite://${nsiteSubdomain}`
		: `nostr:${nip19.naddrEncode({ kind: event.kind, pubkey: event.pubkey, identifier: dTag ?? "" })}`;
	const isPinned = orderedItems.includes(sidebarUri);

	const { data: preview, isLoading } = useLinkPreview(siteUrl ?? null);
	const image = preview?.thumbnail_url;
	const previewTitle = preview?.title;

	const { activeSubdomain, setActiveSubdomain } = useNsitePlayer();
	const [previewOpen, setPreviewOpen] = useState(!!autoPlayKey);

	// Ref tracks the latest activeSubdomain so the unmount cleanup can
	// guard against clearing a *different* nsite's active state.
	const activeRef = useRef(activeSubdomain);
	activeRef.current = activeSubdomain;

	const handleTogglePin = useCallback(() => {
		if (isPinned) {
			removeFromSidebar(sidebarUri);
			toast({ title: intl.formatMessage({ id: "nsiteCard.removedFromSidebar", defaultMessage: "Removed from sidebar" }) });
		} else {
			addToSidebar(sidebarUri);
			toast({ title: intl.formatMessage({ id: "nsiteCard.addedToSidebar", defaultMessage: "Added to sidebar" }) });
		}
	}, [sidebarUri, isPinned, addToSidebar, removeFromSidebar, intl]);

	// Sync open/close state with the global NsitePlayerContext.
	const handlePreviewOpenChange = useCallback((open: boolean) => {
		setPreviewOpen(open);
		setActiveSubdomain(open ? siteId : null);
	}, [siteId, setActiveSubdomain]);

	// Open the player when autoPlayKey changes (e.g. sidebar clicked again).
	useEffect(() => {
		if (autoPlayKey) {
			handlePreviewOpenChange(true);
		}
	}, [autoPlayKey, handlePreviewOpenChange]);

	// Register on mount if auto-playing, and clean up on unmount.
	useEffect(() => {
		if (previewOpen) {
			setActiveSubdomain(siteId);
		}
		return () => {
			// Only clear if we are still the active subdomain.
			if (activeRef.current === siteId) {
				setActiveSubdomain(null);
			}
		};
	}, []); // eslint-disable-line react-hooks/exhaustive-deps

	if (isLoading) {
		return <NsiteCardSkeleton />;
	}

	return (
		<>
		<div
			className={cn(
				"group mt-2 object-card",
				"hover:bg-secondary/70 transition-colors",
			)}
			onClick={(e) => e.stopPropagation()}
		>
			{/* Link preview thumbnail — clicking navigates to the site */}
			<a
				href={siteUrl}
				target="_blank"
				rel="noopener noreferrer"
				className="block"
				onClick={(e) => e.stopPropagation()}
			>
				{image && (
					<div className="relative w-full overflow-hidden bg-muted" style={{ aspectRatio: '1.91', maxHeight: '85dvh' }}>
						<GatedImg
							src={image}
							alt=""
							className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
							loading="lazy"
							onError={(e) => {
								(e.currentTarget.parentElement as HTMLElement).style.display = "none";
							}}
							decoding="async"
						/>
					</div>
				)}

				<div className="px-3.5 pt-2.5 pb-1.5 space-y-1.5">
					{/* Title with favicon */}
					<div className="flex items-center gap-2 min-w-0">
						<ExternalFavicon url={siteUrl} size={16} className="shrink-0" />
						<p className="text-sm font-semibold leading-snug line-clamp-2">
							{previewTitle || displayName}
						</p>
						{isSnapshot && (
							<span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
								<FormattedMessage id="nsiteCard.snapshot" defaultMessage="Snapshot" />
							</span>
						)}
					</div>

					{/* Description — prefer event description (it's curated), fall back to OEmbed author */}
					{(description || preview?.author_name) && (
						<p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
							{description || preview?.author_name}
						</p>
					)}

					{/* Deployment stats */}
					{(pathTags.length > 0 || serverTags.length > 0 || !!aggregateHash) && (
						<div className="flex items-center gap-3 pt-0.5 text-[11px] text-muted-foreground">
							{/* The aggregate hash identifies which version of the site this
							    is. The snapshot's own timestamp is already in the card's
							    author row, so the hash is the only version marker worth
							    repeating here. */}
							{isSnapshot && aggregateHash && (
								<span className="inline-flex items-center gap-1" title={aggregateHash}>
									<History className="size-3" />
									{aggregateHash.slice(0, 8)}
								</span>
							)}
							{pathTags.length > 0 && (
								<span className="inline-flex items-center gap-1">
									<FileText className="size-3" />
									<FormattedMessage id="nsiteCard.fileCount" defaultMessage="{count, plural, one {# file} other {# files}}" values={{ count: pathTags.length }} />
								</span>
							)}
							{serverTags.length > 0 && (
								<span className="inline-flex items-center gap-1">
									<Server className="size-3" />
									<FormattedMessage id="nsiteCard.serverCount" defaultMessage="{count, plural, one {# server} other {# servers}}" values={{ count: serverTags.length }} />
								</span>
							)}
						</div>
					)}
				</div>
			</a>

			{/* Action row */}
			<div className="px-3.5 pb-2.5 flex items-center gap-2">
				<Button
					size="sm"
					className="h-7 text-xs"
					onClick={(e) => { e.stopPropagation(); handlePreviewOpenChange(true); }}
				>
					<Play className="size-3 mr-1" />
					<FormattedMessage id="nsiteCard.run" defaultMessage="Run" />
				</Button>
				{sourceUrl ? (
					<Button asChild size="sm" variant="secondary" className="h-7 text-xs">
						<a
							href={sourceUrl}
							target="_blank"
							rel="noopener noreferrer"
							onClick={(e) => e.stopPropagation()}
						>
							<Globe className="size-3 mr-1" />
							<FormattedMessage id="nsiteCard.source" defaultMessage="Source" />
						</a>
					</Button>
				) : siteUrl && (
					<Button asChild size="sm" variant="secondary" className="h-7 text-xs">
						<a
							href={siteUrl}
							target="_blank"
							rel="noopener noreferrer"
							onClick={(e) => e.stopPropagation()}
						>
							<ExternalLink className="size-3 mr-1" />
							<FormattedMessage id="nsiteCard.visit" defaultMessage="Visit" />
						</a>
					</Button>
				)}
				{parentPath && (
					<Button asChild size="sm" variant="secondary" className="h-7 text-xs">
						<Link to={parentPath} onClick={(e) => e.stopPropagation()}>
							<Rocket className="size-3 mr-1" />
							<FormattedMessage id="nsiteCard.site" defaultMessage="Site" />
						</Link>
					</Button>
				)}
				<Button
					size="sm"
					variant="ghost"
					className="h-7 text-xs ml-auto text-muted-foreground"
					onClick={(e) => { e.stopPropagation(); handleTogglePin(); }}
				>
					{isPinned ? <PinOff className="size-3 mr-1" /> : <Pin className="size-3 mr-1" />}
					{isPinned ? <FormattedMessage id="nsiteCard.unpin" defaultMessage="Unpin" /> : <FormattedMessage id="nsiteCard.pin" defaultMessage="Pin" />}
				</Button>
			</div>
		</div>

	<NsitePreviewDialog
		event={event}
		appName={previewTitle || displayName || "nsite"}
		appPicture={undefined}
		open={previewOpen}
		onOpenChange={handlePreviewOpenChange}
	/>
		</>
	);
}

function NsiteCardSkeleton() {
	return (
		<div className="mt-2 object-card">
			<Skeleton className="w-full rounded-none" style={{ aspectRatio: '1.91', maxHeight: '85dvh' }} />
			<div className="px-3.5 py-2.5 space-y-1.5">
				<Skeleton className="h-3 w-28" />
				<Skeleton className="h-4 w-3/4" />
				<Skeleton className="h-3 w-full" />
				<Skeleton className="h-3 w-32" />
			</div>
		</div>
	);
}
