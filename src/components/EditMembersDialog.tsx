/**
 * EditMembersDialog
 *
 * Owner dialog for managing the members of a follow set (kind 30000) or
 * follow pack (kind 39089). With an empty search box it lists the current
 * members with remove buttons; typing searches profiles via NIP-50 to add
 * new people. Search results that are already members can be removed in
 * place, so the whole membership is editable from one dialog. Pasting an
 * npub, nprofile, hex pubkey or NIP-05 address resolves straight to that
 * account, like the wallet's recipient picker.
 */
import { VerifiedNip05Text } from '@/components/Nip05Badge';
import { profileName } from '@/lib/getDisplayName';
import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Search, Loader2, Plus, UserPlus, Users, Check, X } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Button } from '@/components/ui/button';
import { useAuthor } from '@/hooks/useAuthor';
import { useAuthors } from '@/hooks/useAuthors';
import { useNip05Resolve } from '@/hooks/useNip05Resolve';
import { useSearchProfiles } from '@/hooks/useSearchProfiles';
import { detectIdentifier } from '@/lib/nostrIdentifier';
import { useUserLists } from '@/hooks/useUserLists';
import { useFollowPackActions } from '@/hooks/useFollowPacks';
import { toast } from '@/hooks/useToast';
import { parseProfileImeta } from '@/lib/profileImeta';
import type { NostrMetadata } from '@nostrify/nostrify';
import type { ImetaEntry } from '@/lib/imeta';
import { MenuDivider } from '@/components/ActionMenu';

interface EditMembersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  /** The list's kind — 30000 (follow set, default) or 39089 (follow pack). */
  listKind?: number;
  listPubkeys: string[];
}

export function EditMembersDialog({ open, onOpenChange, listId, listKind = 30000, listPubkeys }: EditMembersDialogProps) {
  const intl = useIntl();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [pendingPubkeys, setPendingPubkeys] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // A pasted npub / nprofile / hex pubkey / NIP-05 address names one account
  // directly. Other identifier types (notes, events, addresses) aren't people.
  const identifier = useMemo(() => {
    const m = detectIdentifier(query);
    switch (m?.type) {
      case 'npub':
      case 'nprofile':
        return { pubkey: m.pubkey };
      case 'hex':
        return { pubkey: m.hex };
      case 'nip05':
        return { nip05: m.identifier };
      default:
        return undefined;
    }
  }, [query]);
  const { data: nip05Pubkey, isLoading: nip05Loading } = useNip05Resolve(identifier?.nip05);
  const resolvedPubkey = identifier?.pubkey ?? nip05Pubkey ?? undefined;
  const { data: resolvedAuthor } = useAuthor(resolvedPubkey);

  // A key can't match anything in a NIP-50 name search, so don't send it to
  // the relay. A NIP-05 address still can (it's matched against nip05 fields).
  const { data: searchResults, isLoading, isFetching } = useSearchProfiles(identifier?.pubkey ? '' : query);
  const { addToList, removeFromList } = useUserLists();
  const { addToPack, removeFromPack } = useFollowPackActions();
  const isPack = listKind === 39089;
  const listType = isPack ? 'pack' : 'list';

  // Metadata for the current members (shared cache with the detail page).
  const { data: membersMap } = useAuthors(listPubkeys);

  // Existing member set — the prop updates after each mutation because the
  // mutations sync the addr-event cache, so this always reflects relay state.
  const existingMembers = useMemo(() => new Set(listPubkeys), [listPubkeys]);

  const isSearching = !!query.trim();

  // Search rows: the resolved identifier first (if any), then NIP-50 results
  // without that same account repeated.
  const results = useMemo<ResultRow[]>(() => {
    const rows: ResultRow[] = [];
    if (resolvedPubkey) {
      rows.push({ pubkey: resolvedPubkey, metadata: resolvedAuthor?.metadata, pictureImeta: resolvedAuthor?.imeta?.picture });
    }
    for (const profile of searchResults ?? []) {
      if (profile.pubkey === resolvedPubkey) continue;
      rows.push({
        pubkey: profile.pubkey,
        metadata: profile.metadata,
        pictureImeta: parseProfileImeta(profile.event.tags, profile.metadata)?.picture,
      });
    }
    return rows;
  }, [resolvedPubkey, resolvedAuthor, searchResults]);

  const resultsLoading = (isLoading && !searchResults?.length) || (!!identifier?.nip05 && nip05Loading);

  // Reset state when dialog opens/closes
  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setPendingPubkeys(new Set());
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  // Reset selection when results change
  useEffect(() => {
    setSelectedIdx(0);
  }, [results.length]);

  /** Add or remove a member depending on current membership. */
  const handleToggle = useCallback(async (pubkey: string, metadata: NostrMetadata | undefined) => {
    if (pendingPubkeys.has(pubkey)) return;
    const isMember = existingMembers.has(pubkey);
    const name = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });
    setPendingPubkeys((prev) => new Set(prev).add(pubkey));
    try {
      if (isMember) {
        if (isPack) {
          await removeFromPack.mutateAsync({ packId: listId, pubkey });
        } else {
          await removeFromList.mutateAsync({ listId, pubkey });
        }
        toast({
          title: intl.formatMessage(
            { id: 'editMembers.removed', defaultMessage: 'Removed {name} from {listType, select, pack {pack} other {list}}' },
            { name, listType },
          ),
        });
      } else {
        if (isPack) {
          await addToPack.mutateAsync({ packId: listId, pubkey });
        } else {
          await addToList.mutateAsync({ listId, pubkey });
        }
        toast({
          title: intl.formatMessage(
            { id: 'editMembers.added', defaultMessage: 'Added {name} to {listType, select, pack {pack} other {list}}' },
            { name, listType },
          ),
        });
      }
    } catch {
      toast({
        title: isMember
          ? intl.formatMessage({ id: 'editMembers.removeFailed', defaultMessage: 'Failed to remove member' })
          : intl.formatMessage({ id: 'editMembers.addFailed', defaultMessage: 'Failed to add member' }),
        variant: 'destructive',
      });
    } finally {
      setPendingPubkeys((prev) => {
        const next = new Set(prev);
        next.delete(pubkey);
        return next;
      });
    }
  }, [pendingPubkeys, existingMembers, isPack, listType, listId, intl, addToList, removeFromList, addToPack, removeFromPack]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isSearching || results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((prev) => Math.min(prev + 1, results.length - 1));
      scrollSelectedIntoView(selectedIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((prev) => Math.max(prev - 1, 0));
      scrollSelectedIntoView(selectedIdx - 1);
    } else if (e.key === 'Enter' && results[selectedIdx]) {
      e.preventDefault();
      const row = results[selectedIdx];
      // Enter only adds, like a row click; removing needs the explicit button.
      if (!existingMembers.has(row.pubkey)) handleToggle(row.pubkey, row.metadata);
    }
  };

  const scrollSelectedIntoView = (idx: number) => {
    const container = listRef.current;
    if (!container) return;
    const item = container.children[idx] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[70dvh] p-0 gap-0 rounded-2xl overflow-hidden [&>button]:hidden flex flex-col">
        <div className="px-4 py-3 shrink-0">
          <DialogHeader className="p-0 space-y-0 mb-3">
            <DialogTitle className="text-base font-bold"><FormattedMessage id="editMembers.title" defaultMessage="Edit Members" /></DialogTitle>
          </DialogHeader>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={intl.formatMessage({ id: 'editMembers.searchPlaceholder', defaultMessage: 'Search or paste an npub to add people…' })}
              className="pl-9 pr-8 rounded-full"
            />
            {(isFetching || nip05Loading) && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground animate-spin" />
            )}
          </div>
        </div>

        <MenuDivider className="mx-4 shrink-0" />
        <div ref={listRef} className="overflow-y-auto flex-1">
          {!isSearching ? (
            // ── Current members ────────────────────────────────────────────
            listPubkeys.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground text-sm px-6">
                <UserPlus className="size-8 mx-auto mb-2 opacity-50" />
                <FormattedMessage id="editMembers.empty" defaultMessage="No members yet. Search above to add people." />
              </div>
            ) : (
              <>
                <p className="px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Users className="size-3.5" />
                  <FormattedMessage id="editMembers.count" defaultMessage="Members ({count})" values={{ count: listPubkeys.length }} />
                </p>
                {listPubkeys.map((pk) => (
                  <MemberRow
                    key={pk}
                    pubkey={pk}
                    metadata={membersMap?.get(pk)?.metadata}
                    pictureImeta={membersMap?.get(pk)?.imeta?.picture}
                    isMember
                    isPending={pendingPubkeys.has(pk)}
                    onToggle={handleToggle}
                  />
                ))}
              </>
            )
          ) : results.length === 0 && resultsLoading ? (
            <div className="py-12 text-center">
              <Loader2 className="size-5 animate-spin mx-auto text-muted-foreground" />
            </div>
          ) : results.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">
              <FormattedMessage id="editMembers.noProfiles" defaultMessage="No profiles found." />
            </div>
          ) : (
            // ── Search results — add new people, remove existing ones ──────
            results.map((row, idx) => (
              <MemberRow
                key={row.pubkey}
                pubkey={row.pubkey}
                metadata={row.metadata}
                pictureImeta={row.pictureImeta}
                isMember={existingMembers.has(row.pubkey)}
                isPending={pendingPubkeys.has(row.pubkey)}
                isSelected={idx === selectedIdx}
                onMouseEnter={() => setSelectedIdx(idx)}
                onToggle={handleToggle}
              />
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface ResultRow {
  pubkey: string;
  metadata?: NostrMetadata;
  pictureImeta?: ImetaEntry;
}

// ─── MemberRow ────────────────────────────────────────────────────────────────

interface MemberRowProps {
  pubkey: string;
  metadata?: NostrMetadata;
  pictureImeta?: ImetaEntry;
  isMember: boolean;
  isPending: boolean;
  isSelected?: boolean;
  onMouseEnter?: () => void;
  onToggle: (pubkey: string, metadata: NostrMetadata | undefined) => void;
}

function MemberRow({ pubkey, metadata, pictureImeta, isMember, isPending, isSelected, onMouseEnter, onToggle }: MemberRowProps) {
  const intl = useIntl();
  const name = profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' });

  return (
    <div
      className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${
        isMember ? '' : 'cursor-pointer'
      } ${isSelected ? 'bg-secondary/60' : 'hover:bg-secondary/30'}`}
      // Row click only adds — removing requires the explicit button so an
      // accidental tap on a member row can't kick someone out.
      onClick={() => { if (!isMember) onToggle(pubkey, metadata); }}
      onMouseEnter={onMouseEnter}
    >
      <Avatar shape={getAvatarShape(metadata)} className="size-9 shrink-0">
        <AvatarImage src={metadata?.picture} imeta={pictureImeta} alt={name} />
        <AvatarFallback className="bg-primary/20 text-primary text-xs">
          <AvatarInitial name={name} id={pubkey} />
        </AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium truncate flex items-center gap-1.5">
          <span className="truncate">{name}</span>
          {isMember && (
            <Check className="size-3.5 text-green-600 dark:text-green-400 shrink-0" aria-label={intl.formatMessage({ id: 'editMembers.alreadyMember', defaultMessage: 'Already a member' })} />
          )}
        </div>
        {metadata?.nip05 && (
          <VerifiedNip05Text nip05={metadata.nip05} pubkey={pubkey} className="text-xs text-muted-foreground truncate block" />
        )}
      </div>
      <Button
        size="sm"
        variant={isMember ? 'outline' : 'default'}
        className={`h-7 px-2.5 text-xs shrink-0 gap-1 ${
          isMember ? 'text-destructive can-hover:text-destructive can-hover:bg-destructive/10' : ''
        }`}
        disabled={isPending}
        onClick={(e) => { e.stopPropagation(); onToggle(pubkey, metadata); }}
      >
        {isPending ? (
          <Loader2 className="size-3 animate-spin" />
        ) : isMember ? (
          <><X className="size-3" /> <FormattedMessage id="editMembers.remove" defaultMessage="Remove" /></>
        ) : (
          <><Plus className="size-3" /> <FormattedMessage id="common.add" defaultMessage="Add" /></>
        )}
      </Button>
    </div>
  );
}
