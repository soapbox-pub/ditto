import { Link } from 'react-router-dom';
import { ArrowUpRight, Plus, Pencil, Check, SeparatorHorizontal, Search, ChevronDown, ChevronUp, LinkIcon } from 'lucide-react';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { sidebarItemIcon, itemPath, itemExternalUrl, formatItemLabel, SIDEBAR_SECTION_ORDER, type SidebarSection } from '@/lib/sidebarItems';
import { NAV_ROOT_STATE } from '@/lib/navRoot';
import { openUrl } from '@/lib/downloadFile';
import { cn } from '@/lib/utils';
import type { HiddenSidebarItem } from '@/hooks/useFeedSettings';
import * as nip19 from '@/lib/nip19';
import { parseNsiteSubdomain } from '@/lib/nsiteSubdomain';

interface SidebarMoreMenuProps {
  editing: boolean;
  hiddenItems: HiddenSidebarItem[];
  onDoneEditing: () => void;
  onStartEditing: () => void;
  onAdd: (id: string) => void;
  onAddDivider: () => void;
  onNavigate?: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sidebar item ID configured as the homepage. */
  homePage?: string;
}

function useScrollCarets(centerOnOpen = false) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const roRef = useRef<ResizeObserver | null>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const update = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollUp(el.scrollTop > 0);
    setCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 1);
  }, []);

  const refCallback = useCallback((el: HTMLDivElement | null) => {
    // Disconnect previous observer if any
    roRef.current?.disconnect();
    roRef.current = null;
    (scrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
    if (!el) return;
    if (centerOnOpen) {
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    roRef.current = ro;
    update();
  }, [centerOnOpen, update]);

  const stopScroll = useCallback(() => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
  }, []);

  const startScroll = useCallback((direction: 'up' | 'down') => {
    stopScroll();
    intervalRef.current = setInterval(() => {
      const el = scrollRef.current;
      if (!el) return stopScroll();
      el.scrollBy({ top: direction === 'up' ? -8 : 8 });
      update();
      // stop automatically when the limit is reached
      const atLimit = direction === 'up' ? el.scrollTop <= 0 : el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if (atLimit) stopScroll();
    }, 16);
  }, [update, stopScroll]);

  // clean up interval on unmount
  useEffect(() => stopScroll, [stopScroll]);

  return { scrollRef, refCallback, canScrollUp, canScrollDown, onScroll: update, startScroll, stopScroll };
}

function ScrollCaret({ direction, onMouseEnter, onMouseLeave }: { direction: 'up' | 'down'; onMouseEnter: () => void; onMouseLeave: () => void }) {
  return (
    <button className="flex cursor-default items-center justify-center py-1 w-full shrink-0" onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
      {direction === 'up' ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </button>
  );
}

const sectionMessages = defineMessages({
  yours: { id: 'sidebar.section.yours', defaultMessage: "Yours" },
  app: { id: 'sidebar.section.app', defaultMessage: "App" },
  social: { id: 'sidebar.section.social', defaultMessage: "Social" },
  media: { id: 'sidebar.section.media', defaultMessage: "Media" },
  reading: { id: 'sidebar.section.reading', defaultMessage: "Reading" },
  fun: { id: 'sidebar.section.fun', defaultMessage: "Fun" },
  personalize: { id: 'sidebar.section.personalize', defaultMessage: "Personalize" },
  tools: { id: 'sidebar.section.tools', defaultMessage: "Tools" },
});

/** Bucket items by section, dropping empty sections and preserving section order. */
function groupBySection(items: HiddenSidebarItem[]): Array<[SidebarSection, HiddenSidebarItem[]]> {
  const groups = new Map<SidebarSection, HiddenSidebarItem[]>();
  for (const item of items) {
    const bucket = groups.get(item.section);
    if (bucket) bucket.push(item);
    else groups.set(item.section, [item]);
  }
  return SIDEBAR_SECTION_ORDER.flatMap((section) => {
    const bucket = groups.get(section);
    return bucket ? [[section, bucket] as [SidebarSection, HiddenSidebarItem[]]] : [];
  });
}

function SectionHeader({ section, first }: { section: SidebarSection; first?: boolean }) {
  return (
    <div className={cn('px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground/70', first ? 'pt-1' : 'pt-3')}>
      <FormattedMessage {...sectionMessages[section]} />
    </div>
  );
}

function ItemRow({ item, onAdd, onClose }: { item: HiddenSidebarItem; onAdd: (id: string) => void; onClose: () => void }) {
  const intl = useIntl();
  const label = formatItemLabel(intl, item.id);
  return (
    <div className="flex items-center">
      <button
        onClick={() => { onAdd(item.id); onClose(); }}
        className="flex items-center gap-3 flex-1 min-w-0 px-2 py-2 rounded-sm text-sm hover:bg-secondary/60 transition-colors cursor-pointer"
      >
        {sidebarItemIcon(item.id, 'size-5 shrink-0')}
        <span className="truncate" style={{ fontFamily: 'var(--title-font-family, inherit)' }}>{label}</span>
      </button>
      <button
        onClick={() => { onAdd(item.id); onClose(); }}
        className="size-8 flex items-center justify-center shrink-0 rounded-sm text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
        title={intl.formatMessage({ id: 'sidebar.addToSidebar', defaultMessage: "Add {label} to sidebar" }, { label })}
      >
        <Plus className="size-4" strokeWidth={4} />
      </button>
    </div>
  );
}

/**
 * The navigable half of a "More..." row. Items that live on another site open
 * with `openUrl()` — routing to their https path would land on the 404 page.
 */
function MenuItemLink({ id, label, homePage, onNavigate }: { id: string; label: string; homePage?: string; onNavigate: () => void }) {
  const externalUrl = itemExternalUrl(id);
  const className = 'flex items-center gap-3 flex-1 min-w-0 px-2 py-2 rounded-sm text-sm hover:bg-secondary/60 transition-colors';
  const body = (
    <>
      {sidebarItemIcon(id, 'size-5 shrink-0')}
      <span className="truncate" style={{ fontFamily: 'var(--title-font-family, inherit)' }}>{label}</span>
      {externalUrl && <ArrowUpRight className="size-3.5 shrink-0 ml-auto text-muted-foreground/60" />}
    </>
  );

  if (externalUrl) {
    return (
      <button type="button" onClick={() => { onNavigate(); openUrl(externalUrl); }} className={cn(className, 'text-left')}>
        {body}
      </button>
    );
  }

  return (
    <Link to={itemPath(id, undefined, homePage)} state={NAV_ROOT_STATE} onClick={onNavigate} className={className}>
      {body}
    </Link>
  );
}

export function SidebarMoreMenu({
  editing, hiddenItems, onDoneEditing, onStartEditing, onAdd, onAddDivider, onNavigate, open, onOpenChange, homePage,
}: SidebarMoreMenuProps) {
  const intl = useIntl();
  const [query, setQuery] = useState('');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [linkInput, setLinkInput] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [linkError, setLinkError] = useState('');

  /** Translated label for a hidden item, so menus and filtering match the UI language. */
  const labelOf = useCallback((item: HiddenSidebarItem) => formatItemLabel(intl, item.id), [intl]);

  const filtered = hiddenItems.filter((item) => labelOf(item).toLowerCase().includes(query.toLowerCase()));
  const addFiltered = hiddenItems.filter((item) => labelOf(item).toLowerCase().includes(addQuery.toLowerCase()));

  const handleAddLink = () => {
    const raw = linkValue.trim();
    if (!raw) return;

    // External content: URLs
    if (raw.startsWith('https://') || raw.startsWith('http://')) {
      onAdd(raw);
      setLinkInput(false);
      setLinkValue('');
      setLinkError('');
      return;
    }

    // External content: iso3166 codes
    if (raw.startsWith('iso3166:')) {
      const code = raw.slice('iso3166:'.length);
      if (!/^[A-Za-z]{2}(-[A-Za-z0-9]+)?$/.test(code)) {
        setLinkError(intl.formatMessage({ id: 'sidebar.invalidCountryCode', defaultMessage: "Invalid country/region code" }));
        return;
      }
      onAdd(raw);
      setLinkInput(false);
      setLinkValue('');
      setLinkError('');
      return;
    }

    // External content: isbn
    if (raw.startsWith('isbn:')) {
      onAdd(raw);
      setLinkInput(false);
      setLinkValue('');
      setLinkError('');
      return;
    }

    // Nsite URI: nsite://<subdomain>
    if (raw.startsWith('nsite://')) {
      const subdomain = raw.slice('nsite://'.length);
      const parsed = parseNsiteSubdomain(subdomain);
      if (!parsed) {
        // New id, not a reworded `sidebar.invalidNsite`: that string asserted
        // "only named sites are supported", which is no longer true, and its
        // de/ja translations still say so. A fresh id drops them cleanly.
        setLinkError(intl.formatMessage({ id: 'sidebar.invalidNsiteId', defaultMessage: "Invalid nsite identifier" }));
        return;
      }
      onAdd(raw);
      setLinkInput(false);
      setLinkValue('');
      setLinkError('');
      return;
    }

    // Nostr: strip "nostr:" prefix if present for validation
    const bech32 = raw.startsWith('nostr:') ? raw.slice(6) : raw;

    // Validate it's a valid NIP-19 identifier
    try {
      const decoded = nip19.decode(bech32);
      const validTypes = ['npub', 'nprofile', 'note', 'nevent', 'naddr'];
      if (!validTypes.includes(decoded.type)) {
        setLinkError(intl.formatMessage({ id: 'sidebar.unsupportedIdentifier', defaultMessage: "Unsupported identifier type" }));
        return;
      }
    } catch {
      setLinkError(intl.formatMessage({ id: 'sidebar.invalidIdentifier', defaultMessage: "Invalid identifier" }));
      return;
    }

    // Normalize to "nostr:" prefixed form
    const nostrUri = `nostr:${bech32}`;
    onAdd(nostrUri);
    setLinkInput(false);
    setLinkValue('');
    setLinkError('');
  };

  const main = useScrollCarets(true);
  const add = useScrollCarets();

  // When the keyboard shrinks the viewport, the scrollable nav shrinks with it
  // and can clip the trigger off its bottom edge, leaving the menu anchored
  // under the keyboard. Scroll the trigger back into view so the menu follows.
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const keepTriggerVisible = () => triggerRef.current?.scrollIntoView({ block: 'nearest' });
    vv.addEventListener('resize', keepTriggerVisible);
    return () => vv.removeEventListener('resize', keepTriggerVisible);
  }, [open]);

  if (editing) {
    return (
      <div className="flex flex-col gap-0.5">
        <DropdownMenu open={addMenuOpen} onOpenChange={(o) => { setAddMenuOpen(o); if (!o) setAddQuery(''); }}>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-4 px-4 py-2.5 rounded-full transition-colors text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/60 bg-surface">
              <Plus className="size-4" />
              <span><FormattedMessage id="common.add" defaultMessage={"Add"} /></span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" collisionPadding={8} className="w-[240px] p-1 flex flex-col max-h-[calc(var(--radix-dropdown-menu-content-available-height)-12px-var(--safe-area-inset-top,env(safe-area-inset-top,0px)))]">
            <div className="flex items-center gap-2 mx-1 mt-1 mb-2 px-3 py-2 shrink-0 rounded-full bg-secondary">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <input value={addQuery} onChange={(e) => setAddQuery(e.target.value)} placeholder={intl.formatMessage({ id: 'common.searchPlaceholder', defaultMessage: "Search..." })} className="flex-1 min-w-0 bg-transparent text-base md:text-sm outline-none placeholder:text-muted-foreground/60" autoFocus />
            </div>
            {add.canScrollUp && <ScrollCaret direction="up" onMouseEnter={() => add.startScroll('up')} onMouseLeave={add.stopScroll} />}
            <div ref={add.refCallback} className="overflow-y-auto flex-1 min-h-0" onScroll={add.onScroll}>
              {groupBySection(addFiltered).map(([section, items], i) => (
                <div key={section}>
                  <SectionHeader section={section} first={i === 0} />
                  {items.map((item) => <ItemRow key={item.id} item={item} onAdd={onAdd} onClose={() => setAddMenuOpen(false)} />)}
                </div>
              ))}
              {addFiltered.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground text-center"><FormattedMessage id="common.noResults" defaultMessage={"No results"} /></p>}
            </div>
            {add.canScrollDown && <ScrollCaret direction="down" onMouseEnter={() => add.startScroll('down')} onMouseLeave={add.stopScroll} />}
          </DropdownMenuContent>
        </DropdownMenu>
        <button onClick={onAddDivider} className="flex items-center gap-4 px-4 py-2.5 rounded-full transition-colors text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/60 bg-surface">
          <SeparatorHorizontal className="size-4" />
          <span><FormattedMessage id="sidebar.addDivider" defaultMessage={"Add divider"} /></span>
        </button>
        {linkInput ? (
          <div className="flex flex-col gap-1 px-4 py-2 bg-surface rounded-2xl">
            <div className="flex items-center gap-2">
              <LinkIcon className="size-4 text-muted-foreground shrink-0" />
              <input
                value={linkValue}
                onChange={(e) => { setLinkValue(e.target.value); setLinkError(''); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddLink();
                  } else if (e.key === 'Escape') {
                    setLinkInput(false);
                    setLinkValue('');
                    setLinkError('');
                  }
                }}
                placeholder={intl.formatMessage({ id: 'sidebar.linkInputPlaceholder', defaultMessage: "URL, npub1..., nsite://..., ..." })}
                className="flex-1 min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
                autoFocus
              />
            </div>
            {linkError && <p className="text-xs text-destructive pl-6">{linkError}</p>}
            <div className="flex items-center gap-1.5 pl-6">
              <button
                onClick={handleAddLink}
                className="text-xs font-medium text-primary hover:underline"
              >
                <FormattedMessage id="common.add" defaultMessage={"Add"} />
              </button>
              <button
                onClick={() => { setLinkInput(false); setLinkValue(''); setLinkError(''); }}
                className="text-xs text-muted-foreground hover:underline"
              >
                <FormattedMessage id="common.cancel" defaultMessage={"Cancel"} />
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setLinkInput(true)}
            className="flex items-center gap-4 px-4 py-2.5 rounded-full transition-colors text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/60 bg-surface"
          >
            <LinkIcon className="size-4" />
            <span><FormattedMessage id="sidebar.addLink" defaultMessage={"Add link"} /></span>
          </button>
        )}
        <button onClick={onDoneEditing} className="flex items-center gap-4 px-4 py-2.5 rounded-full transition-colors text-sm text-primary font-medium hover:bg-primary/10 bg-surface">
          <Check className="size-4" />
          <span><FormattedMessage id="sidebar.doneEditing" defaultMessage={"Done editing"} /></span>
        </button>
      </div>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setQuery(''); }}>
      <DropdownMenuTrigger asChild>
        <button ref={triggerRef} className="flex items-center gap-4 px-4 py-2.5 rounded-full transition-colors text-sm text-muted-foreground/60 hover:text-muted-foreground hover:bg-secondary/40 bg-surface">
          {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          <span><FormattedMessage id="sidebar.more" defaultMessage={"More..."} /></span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" collisionPadding={8} className="w-[240px] p-1 flex flex-col max-h-[calc(var(--radix-dropdown-menu-content-available-height)-12px-var(--safe-area-inset-top,env(safe-area-inset-top,0px)))]">
        <div className="flex items-center gap-2 mx-1 mt-1 mb-2 px-3 py-2 shrink-0 rounded-full bg-secondary">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={intl.formatMessage({ id: 'common.searchPlaceholder', defaultMessage: "Search..." })} className="flex-1 min-w-0 bg-transparent text-base md:text-sm outline-none placeholder:text-muted-foreground/60" autoFocus />
        </div>
        {main.canScrollUp && <ScrollCaret direction="up" onMouseEnter={() => main.startScroll('up')} onMouseLeave={main.stopScroll} />}
        <div ref={main.refCallback} className="overflow-y-auto flex-1 min-h-0" onScroll={main.onScroll}>
          {groupBySection(filtered).map(([section, items], i) => (
            <div key={section}>
              <SectionHeader section={section} first={i === 0} />
              {items.map((item) => (
                <div key={item.id} className="flex items-center">
                  <MenuItemLink
                    id={item.id}
                    label={labelOf(item)}
                    homePage={homePage}
                    onNavigate={() => { onOpenChange(false); onNavigate?.(); }}
                  />
                  <button onClick={() => { onAdd(item.id); onOpenChange(false); }} className="size-8 flex items-center justify-center shrink-0 rounded-sm text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors" title={intl.formatMessage({ id: 'sidebar.addToSidebar', defaultMessage: "Add {label} to sidebar" }, { label: labelOf(item) })}>
                    <Plus className="size-4" strokeWidth={4} />
                  </button>
                </div>
              ))}
            </div>
          ))}
          {filtered.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground text-center"><FormattedMessage id="common.noResults" defaultMessage={"No results"} /></p>}
        </div>
        {main.canScrollDown && <ScrollCaret direction="down" onMouseEnter={() => main.startScroll('down')} onMouseLeave={main.stopScroll} />}
        <div className="h-px bg-border my-1 shrink-0" />
        <button onClick={() => { onStartEditing(); onOpenChange(false); }} className="flex items-center gap-3 w-full px-2 py-2 rounded-sm text-sm hover:bg-secondary/60 transition-colors cursor-pointer shrink-0">
          <Pencil className="size-5" />
          <span><FormattedMessage id="sidebar.editSidebar" defaultMessage={"Edit sidebar"} /></span>
        </button>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
