import { profileName } from '@/lib/getDisplayName';
import { lazy, Suspense, useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';
import { Paperclip, Smile, AlertTriangle, X, Loader2, Mic, Square, Sticker, BarChart3, Plus, ChevronLeft } from 'lucide-react';
import { nip19 } from 'nostr-tools';
import { useNostr } from '@nostrify/react';
import type { NostrEvent } from '@nostrify/nostrify';

import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { PartyHat } from '@/components/BirthdayRain';
import { isBirthdayToday, parseBirthdayFromContent } from '@/lib/birthday';
import { getAvatarShape } from '@/lib/avatarShape';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useCustomEmojis } from '@/hooks/useCustomEmojis';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { GifPicker } from '@/components/GifPicker';
import { EmbeddedNote } from '@/components/EmbeddedNote';
import { EmbeddedNaddr } from '@/components/EmbeddedNaddr';
import { MentionAutocomplete } from '@/components/MentionAutocomplete';
import { EmojiShortcodeAutocomplete } from '@/components/EmojiShortcodeAutocomplete';
import { StickerPicker } from '@/components/StickerPicker';

import { NoteContent } from '@/components/NoteContent';

import { useCurrentUserProfile } from '@/hooks/useCurrentUser';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { usePostComment } from '@/hooks/usePostComment';
import { useUploadFile } from '@/hooks/useUploadFile';
import { useQueryClient } from '@tanstack/react-query';
import { insertReplyIntoThreads } from '@/lib/insertReply';
import { useToast } from '@/hooks/useToast';
import { ToastAction } from '@/components/ui/toast';
import { tryNeventEncode } from '@/lib/safeNip19';
import { useAppContext } from '@/hooks/useAppContext';
import { cn } from '@/lib/utils';
import { notificationSuccess } from '@/lib/haptics';
import { bestMime, extractVideoUrls, extractAudioUrls, fileCategory, IMETA_MEDIA_URL_REGEX, IMETA_MEDIA_URL_TEST_REGEX, isFileUrl, mimeFromExt } from '@/lib/mediaUrls';
import { readFileMeta, type FileMeta } from '@/lib/fileMetadata';
import { prepareVideo } from '@/lib/video/processVideo';
import { extractBlossomUris, blossomImetaTag } from '@/lib/blossomUri';
import { describePublishError } from '@/lib/publishError';

/** Lazy-loaded EmojiPicker — keeps emoji-mart + its data out of the main bundle. */
const LazyEmojiPicker = lazy(() => import('@/components/EmojiPicker').then(m => ({ default: m.EmojiPicker })));
import { useProfileUrl } from '@/hooks/useProfileUrl';
import { useInsertText } from '@/hooks/useInsertText';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { formatTime } from '@/lib/formatTime';
import { DITTO_RELAY } from '@/lib/appRelays';
import { rebroadcastEvent } from '@/lib/rebroadcastEvent';
import { resizeImage } from '@/lib/resizeImage';
import { describeUploadError } from '@/lib/uploadError';
import { extractHashtags } from '@/lib/hashtag';
import { stripTrackingParamsInText } from '@/lib/trackingParams';
import { parseAddr } from '@/lib/parseAddr';
import { getNip10ThreadRoot, nip22RefTag, type Nip10ThreadRoot } from '@/lib/nostrEvents';
import { isNostrId } from '@/lib/nostrId';
import { hasNoteFormatting } from '@/lib/noteFormatting';
import { useIsMobile } from '@/hooks/useIsMobile';

const MAX_CHARS = 5000;

/** Short random ID for poll options. */
function pollOptionId(): string {
  return Math.random().toString(36).slice(2, 8);
}

/** Webxdc session details kept per uploaded `.xdc` URL. */
interface WebxdcMeta {
  name?: string;
  iconUrl?: string;
}

/**
 * NIP-92 imeta tags for every attachment referenced in `content`: each URL the
 * user uploaded in this session (whatever its type), every other http media
 * URL (typed from its extension), and BUD-10 `blossom:` URIs.
 */
function buildImetaTags(
  content: string,
  uploads: Map<string, string[][]>,
  webxdcUuids: Map<string, string>,
  webxdcMetas: Map<string, WebxdcMeta>,
): string[][] {
  const tags: string[][] = [];
  const processed = new Set<string>();

  const webxdcFields = (url: string): string[] => {
    const fields: string[] = [];
    const uuid = webxdcUuids.get(url);
    if (uuid) fields.push(`webxdc ${uuid}`);
    const meta = webxdcMetas.get(url);
    if (meta?.name) fields.push(`summary ${meta.name}`);
    if (meta?.iconUrl) fields.push(`image ${meta.iconUrl}`);
    return fields;
  };

  // Uploads first, in the order they appear, so a file of any type keeps the
  // metadata worked out for it when it was attached.
  const uploadedUrls = [...uploads.keys()]
    .map((url) => ({ url, index: content.indexOf(url) }))
    .filter(({ index }) => index !== -1)
    .sort((a, b) => a.index - b.index);
  for (const { url } of uploadedUrls) {
    processed.add(url);
    const fields = uploads.get(url)!.map(([name, value]) => `${name} ${value}`);
    if (url.toLowerCase().endsWith('.xdc')) {
      tags.push(['imeta', ...fields.filter((f) => !f.startsWith('m ')), 'm application/x-webxdc', ...webxdcFields(url)]);
    } else {
      tags.push(['imeta', ...fields]);
    }
  }

  for (const match of content.matchAll(new RegExp(IMETA_MEDIA_URL_REGEX.source, 'gi'))) {
    const url = match[0];
    if (processed.has(url)) continue;
    processed.add(url);
    const ext = match[1].toLowerCase();
    tags.push(['imeta', `url ${url}`, `m ${mimeFromExt(ext)}`, ...(ext === 'xdc' ? webxdcFields(url) : [])]);
  }

  for (const { uri, raw } of extractBlossomUris(content)) {
    if (processed.has(raw)) continue;
    processed.add(raw);
    tags.push(blossomImetaTag(uri, raw));
  }

  return tags;
}

/** Root target for a compose action that isn't a Nostr event — a URL or a NIP-73 hashtag-style identifier (e.g. `bitcoin:tx:...`, `isbn:...`, `iso3166:...`). */
export type ExternalReplyRoot = URL | `#${string}`;

/** True if `replyTo` is an external (non-Nostr-event) root. */
function isExternalRoot(replyTo: NostrEvent | ExternalReplyRoot | undefined): replyTo is ExternalReplyRoot {
  return replyTo instanceof URL || typeof replyTo === 'string';
}

/**
 * Copy a NIP-22 comment's root scope (the uppercase `A`/`E`/`I` reference plus
 * `K`/`P`) so a reply to that comment carries the identical root forward — a
 * NIP-22 root is stable at every depth. Tags are copied verbatim, preserving
 * relay/pubkey hints, and reference tags are validated so a corrupt coordinate
 * like `A "0::"` (or an empty/invalid `E`/`P`) is dropped rather than
 * propagated. Returns `null` when no valid root reference survives, signalling
 * the caller to re-root the new thread at the parent comment instead.
 */
function copyCommentRootScope(parent: NostrEvent): string[][] | null {
  const tags: string[][] = [];
  let hasRootRef = false;

  for (const tag of parent.tags) {
    const [name, value] = tag;
    switch (name) {
      case 'I':
        if (value) { tags.push([...tag]); hasRootRef = true; }
        break;
      case 'A':
        if (parseAddr(value)) { tags.push([...tag]); hasRootRef = true; }
        break;
      case 'E':
        if (value && isNostrId(value)) { tags.push([...tag]); hasRootRef = true; }
        break;
      case 'K':
        if (value) tags.push([...tag]);
        break;
      case 'P':
        if (value && isNostrId(value)) tags.push([...tag]);
        break;
    }
  }

  return hasRootRef ? tags : null;
}

/** NIP-22 comment kinds, which carry their thread root in uppercase tags. */
const NIP22_COMMENT_KINDS = new Set([1111, 1244]);

/**
 * Build the NIP-22 root scope (`E`/`A` + `K` + `P`) for the thread root a
 * NIP-10 reply belongs to, so replying to that reply continues its thread
 * instead of starting a new one rooted at the reply.
 */
function nip10RootScopeTags(root: Nip10ThreadRoot): string[][] {
  const tags: string[][] = [
    root.type === 'addr'
      ? nip22RefTag('A', root.addr, root.relayHint)
      : nip22RefTag('E', root.id, root.relayHint, root.pubkey),
    ['K', root.kind.toString()],
  ];

  // The root author is unknown when a NIP-10 `e` tag omits its pubkey hint;
  // NIP-22 only requires `P` when an author is available.
  if (root.pubkey) tags.push(['P', root.pubkey]);

  return tags;
}

/** The root scope and parent a NIP-22 comment should be published against. */
interface ReplyScope {
  root: NostrEvent | ExternalReplyRoot;
  reply?: NostrEvent;
  rootTags?: string[][];
}

/**
 * Resolve the NIP-22 root scope and parent item for a reply target.
 *
 * Ditto publishes every reply as a NIP-22 comment, kind 1 notes included (see
 * NIP.md), so this is the single place that decides what a new reply is scoped
 * to. Whatever the target is scoped to, the reply inherits: a comment carries
 * its root in uppercase tags, a NIP-10 reply names its root with a marked
 * `e`/`a` tag, and anything else is a root in its own right.
 */
function resolveReplyScope(replyTo: NostrEvent | ExternalReplyRoot): ReplyScope {
  // External content (URL or NIP-73 identifier) is always the root itself.
  if (isExternalRoot(replyTo)) return { root: replyTo };

  if (NIP22_COMMENT_KINDS.has(replyTo.kind)) {
    // Per NIP-22 the root scope is stable at every depth, so copy the parent
    // comment's uppercase root tags forward unchanged — preserving the real
    // root reference and its relay/pubkey hints — instead of reconstructing
    // them, which used to corrupt an E-referenced root into `A "0::"`. When
    // the parent carries no usable root reference (e.g. a legacy corrupt
    // "A 0::" comment), `copyCommentRootScope` returns null and the new
    // thread re-roots at the parent comment itself.
    return { root: replyTo, reply: replyTo, rootTags: copyCommentRootScope(replyTo) ?? undefined };
  }

  const threadRoot = getNip10ThreadRoot(replyTo);
  if (threadRoot) {
    return { root: replyTo, reply: replyTo, rootTags: nip10RootScopeTags(threadRoot) };
  }

  // A top-level event of any kind: it is both the root and the parent.
  return { root: replyTo };
}

interface ComposeBoxProps {
  onSuccess?: () => void;
  placeholder?: string;
  compact?: boolean;
  /** Event being replied to – adds NIP-10 reply tags when set. A URL or NIP-73 identifier triggers NIP-22 comment mode. */
  replyTo?: NostrEvent | ExternalReplyRoot;
  /** Event being quoted – shows embedded preview and adds quote tags. */
  quotedEvent?: NostrEvent;
  /** If true, the compose area is always expanded (e.g. inside a modal). */
  forceExpanded?: boolean;
  /** If true, hides the avatar (useful inside modals with their own layout). */
  hideAvatar?: boolean;
  /** If true, suppresses the bottom border. Use when the composer sits directly above a visually distinct section (e.g. tabs with an arc background) that already provides separation. */
  hideBorder?: boolean;
  /** Controlled preview mode (for modal usage). */
  previewMode?: boolean;
  /** Callback to notify parent of previewable content changes. */
  onHasPreviewableContentChange?: (hasContent: boolean) => void;
  /** Pre-filled content for the compose box. */
  initialContent?: string;
  /** Files to upload as attachments once, as soon as there's a user to upload as. */
  initialFiles?: File[];
  /** Open directly in poll mode. */
  initialMode?: 'post' | 'poll';
}

/** Circular progress ring for character count. */
function CharRing({ count, max }: { count: number; max: number }) {
  const radius = 10;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.min(count / max, 1);
  const offset = circumference * (1 - ratio);
  const overLimit = count > max;
  const nearLimit = count > max * 0.9;

  return (
    <div className="relative flex items-center justify-center size-7">
      <svg width="28" height="28" viewBox="0 0 28 28" className="-rotate-90">
        {/* Background ring */}
        <circle
          cx="14" cy="14" r={radius}
          fill="none"
          strokeWidth="2.5"
          className="stroke-secondary"
        />
        {/* Progress ring */}
        <circle
          cx="14" cy="14" r={radius}
          fill="none"
          strokeWidth="2.5"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={cn(
            'transition-all duration-150',
            overLimit ? 'stroke-destructive' : nearLimit ? 'stroke-amber-500' : 'stroke-primary',
          )}
        />
      </svg>
    </div>
  );
}


export function ComposeBox({ 
  onSuccess, 
  placeholder, 
  compact = false, 
  replyTo, 
  quotedEvent, 
  forceExpanded = false, 
  hideAvatar = false,
  hideBorder = false,
  previewMode: controlledPreviewMode,
  onHasPreviewableContentChange,
  initialContent = '',
  initialFiles,
  initialMode = 'post',
}: ComposeBoxProps) {
  const { user, metadata, imeta: userImeta, event: userEvent, isLoading: isProfileLoading } = useCurrentUserProfile();
  const avatarShape = getAvatarShape(metadata);
  const userProfileUrl = useProfileUrl(user?.pubkey ?? '', metadata);
  // NIP-24 birthday — the current user's own avatar wears a party hat all day.
  const isUserBirthday = useMemo(
    () => isBirthdayToday(parseBirthdayFromContent(userEvent?.content)),
    [userEvent?.content],
  );
  const { nostr } = useNostr();
  const { mutateAsync: createEvent, isPending, isPending: isPollPending } = useNostrPublish();
  const { mutateAsync: postComment, isPending: isCommentPending } = usePostComment();
  const { mutateAsync: uploadFile, isPending: isSendingFile } = useUploadFile();
  /** Images being converted or resized before they upload. */
  const [preparingImages, setPreparingImages] = useState(0);
  const isUploading = isSendingFile || preparingImages > 0;
  const { feedSettings } = useFeedSettings();
  const customEmojisEnabled = feedSettings.showCustomEmojis !== false;
  const { emojis: allCustomEmojis } = useCustomEmojis();
  const customEmojis = useMemo(() => customEmojisEnabled ? allCustomEmojis : [], [customEmojisEnabled, allCustomEmojis]);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const intl = useIntl();
  const { config } = useAppContext();
  const imageQuality = config.imageQuality;
  const isMobile = useIsMobile();

  /**
   * Explain a failed publish. Everything from a cancelled signing request to a
   * relay-wide rejection arrives here as an opaque `unknown`, so it goes
   * through `describePublishError` rather than a single catch-all string.
   */
  const showPublishErrorToast = useCallback((error: unknown) => {
    const { title, description, values } = describePublishError(error);
    toast({
      title: intl.formatMessage(title),
      description: intl.formatMessage(description, values),
      variant: 'destructive',
    });
  }, [intl, toast]);

  // Build a stable localStorage key based on compose context.
  // Different contexts (new post, reply, quote) each get their own draft slot.
  const draftKey = useMemo(() => {
    if (replyTo instanceof URL) return `compose-draft:url:${replyTo.href}`;
    if (typeof replyTo === 'string') return `compose-draft:ext:${replyTo}`;
    if (replyTo) return `compose-draft:reply:${replyTo.id}`;
    if (quotedEvent) return `compose-draft:quote:${quotedEvent.id}`;
    return 'compose-draft:new';
  }, [replyTo, quotedEvent]);

  const [content, setContent] = useState(() => {
    if (initialContent) return initialContent;
    try {
      return localStorage.getItem(draftKey) ?? '';
    } catch {
      return '';
    }
  });
  const [expanded, setExpanded] = useState(false);
  const [cwEnabled, setCwEnabled] = useState(false);
  const [cwText, setCwText] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'emoji' | 'gif' | 'stickers'>('emoji');
  // While the user is actively searching GIFs or stickers, the results grid
  // dominates the available height instead of the idle textarea.
  const [gifSearchActive, setGifSearchActive] = useState(false);
  const [stickerSearchActive, setStickerSearchActive] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [internalPreviewMode, setInternalPreviewMode] = useState(false);

  // Poll mode state
  const [mode, setMode] = useState<'post' | 'poll'>(initialMode);
  const [pollOptions, setPollOptions] = useState([
    { id: pollOptionId(), label: '' },
    { id: pollOptionId(), label: '' },
  ]);
  const [pollType, setPollType] = useState<'singlechoice' | 'multiplechoice'>('singlechoice');
  const [pollDuration, setPollDuration] = useState<7 | 3 | 1 | 0>(7);
  const [removedEmbeds, setRemovedEmbeds] = useState<Set<string>>(new Set());
  /** Maps uploaded file URLs to their NIP-94 tags (grouped per upload). */
  const [uploadedFileGroups, setUploadedFileGroups] = useState<Map<string, string[][]>>(new Map());
  /** Progress (0..1) of each video being compressed before upload. */
  const [videoJobs, setVideoJobs] = useState<Map<symbol, number>>(new Map());
  const videoProgress = videoJobs.size > 0 ? Math.min(...videoJobs.values()) : null;
  /** Maps .xdc URLs to their generated webxdc UUIDs. */
  const [webxdcUuids, setWebxdcUuids] = useState<Map<string, string>>(new Map());
  /** Maps .xdc URLs to extracted metadata (name + icon URL). */
  const [webxdcMetas, setWebxdcMetas] = useState<Map<string, WebxdcMeta>>(new Map());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const { insertAtCursor, insertEmoji: insertEmojiAtCursor } = useInsertText(textareaRef, setContent);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  /** dragenter/dragleave fire for every child element crossed, so count depth to know when the drag truly leaves. */
  const dragDepthRef = useRef(0);

  // Voice recording
  const voiceRecorder = useVoiceRecorder();
  const [isPublishingVoice, setIsPublishingVoice] = useState(false);

  const resetComposeState = useCallback(() => {
    setContent('');
    setCwEnabled(false);
    setCwText('');
    setExpanded(false);
    setPickerOpen(false);
    setTrayOpen(false);
    setInternalPreviewMode(false);
    setMode(initialMode);
    setPollOptions([{ id: pollOptionId(), label: '' }, { id: pollOptionId(), label: '' }]);
    setPollType('singlechoice');
    setPollDuration(7);
    setRemovedEmbeds(new Set());
    setUploadedFileGroups(new Map());
    setWebxdcUuids(new Map());
    setWebxdcMetas(new Map());
    // Clear the auto-saved draft
    try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
  }, [initialMode, draftKey]);

  // Use controlled preview mode if provided, otherwise use internal state
  const previewMode = controlledPreviewMode !== undefined ? controlledPreviewMode : internalPreviewMode;

  // Auto-expand when quotedEvent is provided or draft is restored
  useEffect(() => {
    if (quotedEvent || content) {
      setExpanded(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotedEvent]); // Only run on mount / quotedEvent change, not on every content change

  // Auto-resize textarea height as content grows/shrinks.
  // Also re-run when previewMode toggles off so the remounted textarea
  // is sized to fit its content immediately.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    // In full-screen (forceExpanded) mode the textarea grows inside an
    // overflow-y-auto container. Momentarily resetting the height to 'auto'
    // collapses the textarea, which makes the container's content shorter than
    // its viewport and clamps scrollTop back to 0 — the "jumps back up" bug.
    // Capture the scroll position up front so we can restore it afterwards.
    const container = scrollContainerRef.current;
    const prevScrollTop = container?.scrollTop ?? 0;
    // Reset to auto so shrinking is detected correctly
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    if (forceExpanded && container) {
      // Undo the scroll clamp caused by the 'auto' reset above.
      container.scrollTop = prevScrollTop;
      // When typing at the end, follow the caret so newly typed text stays
      // visible once the textarea grows past the bottom of the viewport.
      const caretAtEnd =
        el.selectionStart === el.selectionEnd &&
        el.selectionStart === el.value.length;
      if (caretAtEnd) {
        const containerRect = container.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const textareaBottom =
          elRect.bottom - containerRect.top + container.scrollTop;
        const desired = textareaBottom - container.clientHeight;
        if (desired > container.scrollTop) {
          container.scrollTop = desired;
        }
      }
    }
  }, [content, previewMode, forceExpanded]);

  // Auto-save draft content to localStorage (debounced to avoid thrashing)
  useEffect(() => {
    if (initialContent) return; // Don't auto-save when content was pre-filled
    const timer = setTimeout(() => {
      try {
        if (content.trim()) {
          localStorage.setItem(draftKey, content);
        } else {
          localStorage.removeItem(draftKey);
        }
      } catch {
        // localStorage might be full or unavailable
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [content, draftKey, initialContent]);

  // On mobile, blur the textarea when the picker opens to dismiss the keyboard.
  // Refocusing on close happens synchronously inside the close gesture handlers
  // (toggle button, GIF/sticker select) — iOS only raises the keyboard for
  // focus() calls made during a user gesture, so a delayed effect won't work.
  useEffect(() => {
    if (isMobile && pickerOpen) {
      textareaRef.current?.blur();
    }
  }, [pickerOpen, isMobile]);

  const charCount = content.length;
  const remaining = MAX_CHARS - charCount;

  const expand = useCallback(() => {
    if (!expanded) setExpanded(true);
  }, [expanded]);

  // When the compose box transitions from collapsed → expanded (feed context),
  // ensure the textarea keeps focus.  The height change re-render can
  // occasionally drop focus on desktop browsers.  On iOS the native tap
  // already handles focus, so this is mainly a desktop safety net.
  const wasExpanded = useRef(false);
  useEffect(() => {
    if (expanded && !wasExpanded.current) {
      textareaRef.current?.focus();
    }
    wasExpanded.current = expanded;
  }, [expanded]);

  // Detect embeds in content (nevent, note, naddr, URLs) with their positions
  const detectedEmbeds = useMemo(() => {
    const embeds: Array<{ 
      type: 'nevent' | 'note' | 'naddr' | 'link'; 
      value: string; 
      index: number;
      eventId?: string; 
      addr?: { kind: number; pubkey: string; identifier: string } 
    }> = [];
    
    // Detect nostr: URIs
    const nostrMatches = content.matchAll(/nostr:(nevent1|note1|naddr1)[023456789acdefghjklmnpqrstuvwxyz]+/g);
    for (const match of nostrMatches) {
      const bech32 = match[0].slice('nostr:'.length);
      try {
        const decoded = nip19.decode(bech32);
        if (decoded.type === 'nevent') {
          embeds.push({ type: 'nevent', value: match[0], index: match.index!, eventId: decoded.data.id });
        } else if (decoded.type === 'note') {
          embeds.push({ type: 'note', value: match[0], index: match.index!, eventId: decoded.data });
        } else if (decoded.type === 'naddr') {
          embeds.push({ 
            type: 'naddr', 
            value: match[0], 
            index: match.index!,
            addr: { 
              kind: decoded.data.kind, 
              pubkey: decoded.data.pubkey, 
              identifier: decoded.data.identifier 
            } 
          });
        }
      } catch {
        // Invalid bech32, skip
      }
    }

    // Detect raw NIP-19 identifiers (without nostr: prefix)
    const rawNip19Matches = content.matchAll(/\b(nevent1|note1|naddr1)[023456789acdefghjklmnpqrstuvwxyz]+\b/g);
    for (const match of rawNip19Matches) {
      const bech32 = match[0];
      // Skip if it's already prefixed with nostr: (already handled above)
      const beforeIndex = match.index! - 6;
      const before = content.substring(Math.max(0, beforeIndex), match.index);
      if (before.endsWith('nostr:')) continue;
      
      try {
        const decoded = nip19.decode(bech32);
        if (decoded.type === 'nevent') {
          embeds.push({ type: 'nevent', value: match[0], index: match.index!, eventId: decoded.data.id });
        } else if (decoded.type === 'note') {
          embeds.push({ type: 'note', value: match[0], index: match.index!, eventId: decoded.data });
        } else if (decoded.type === 'naddr') {
          embeds.push({ 
            type: 'naddr', 
            value: match[0], 
            index: match.index!,
            addr: { 
              kind: decoded.data.kind, 
              pubkey: decoded.data.pubkey, 
              identifier: decoded.data.identifier 
            } 
          });
        }
      } catch {
        // Invalid bech32, skip
      }
    }

    // Detect regular URLs (but not image/video URLs that will be rendered inline)
    const urlMatches = content.matchAll(/https?:\/\/[^\s]+/g);
    for (const match of urlMatches) {
      const url = match[0];
      // Skip media URLs that render inline
      // Note: SVGs not excluded - LinkPreview checks content-type and handles both cases
      // Attached files render as file cards, not unfurled pages.
      if (!IMETA_MEDIA_URL_TEST_REGEX.test(url) && !uploadedFileGroups.has(url) && !isFileUrl(url)) {
        embeds.push({ type: 'link', value: url, index: match.index! });
      }
    }

    // Sort by position in content
    return embeds.sort((a, b) => a.index - b.index);
  }, [content, uploadedFileGroups]);

  // Filter out removed embeds
  const visibleEmbeds = useMemo(() => 
    detectedEmbeds.filter(embed => !removedEmbeds.has(embed.value)),
    [detectedEmbeds, removedEmbeds]
  );

  // Extract videos for preview mode
  const previewVideos = useMemo(() => content ? extractVideoUrls(content) : [], [content]);

  // Extract audio for preview mode
  const previewAudios = useMemo(() => content ? extractAudioUrls(content) : [], [content]);

  // Detect inline images for preview mode
  const hasPreviewImages = useMemo(() => {
    if (!content) return false;
    return /https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp|svg|avif)(\?[^\s]*)?/i.test(content);
  }, [content]);

  // Detect nostr:npub/nprofile mentions in content
  const hasMentions = useMemo(() => {
    return /nostr:(npub1|nprofile1)[023456789acdefghjklmnpqrstuvwxyz]+/.test(content);
  }, [content]);

  // Detect custom emojis in content for preview mode
  const hasCustomEmojis = useMemo(() => {
    if (customEmojis.length === 0 || !content) return false;
    const emojiSet = new Set(customEmojis.map((e) => e.shortcode));
    const matches = content.matchAll(/:([a-zA-Z0-9_-]+):/g);
    for (const match of matches) {
      if (emojiSet.has(match[1])) return true;
    }
    return false;
  }, [content, customEmojis]);

  // Detect greentext lines and ~~strikethrough~~, which render differently from the raw text
  const hasFormatting = useMemo(() => !!content && hasNoteFormatting(content), [content]);

  // Detect webxdc attachments for preview mode
  const hasWebxdc = useMemo(() => webxdcUuids.size > 0, [webxdcUuids]);

  // Detect BUD-10 blossom: media URIs (image/video/audio) for preview mode.
  const hasBlossomMedia = useMemo(() => {
    if (!content) return false;
    return extractBlossomUris(content).some(({ uri }) => {
      const mime = mimeFromExt(uri.ext);
      return mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/');
    });
  }, [content]);

  // Detect attached files of other types (3D models, documents, archives, …).
  const hasFileAttachments = useMemo(() => {
    if (!content) return false;
    if ([...uploadedFileGroups.keys()].some((url) => content.includes(url))) return true;
    return (content.match(/https?:\/\/[^\s]+/g) ?? []).some(isFileUrl);
  }, [content, uploadedFileGroups]);

  // Check if content has any previewable content (link previews, images, videos, audio, webxdc, files, mentions, custom emojis, or text formatting)
  const hasPreviewableContent = useMemo(() => {
    return visibleEmbeds.length > 0 || hasPreviewImages || previewVideos.length > 0 || previewAudios.length > 0 || hasWebxdc || hasFileAttachments || hasMentions || hasCustomEmojis || hasBlossomMedia || hasFormatting;
  }, [visibleEmbeds, hasPreviewImages, previewVideos, previewAudios, hasWebxdc, hasFileAttachments, hasMentions, hasCustomEmojis, hasBlossomMedia, hasFormatting]);

  // Notify parent of previewable content changes
  useEffect(() => {
    if (onHasPreviewableContentChange) {
      onHasPreviewableContentChange(hasPreviewableContent);
    }
  }, [hasPreviewableContent, onHasPreviewableContentChange]);

  // Include quoted event if provided and not removed.
  // Use naddr for addressable events (kinds 30000-39999) so the reference
  // stays stable across event updates; use nevent for everything else.
  const quotedEventNip19 = useMemo(() => {
    if (!quotedEvent) return null;
    if (quotedEvent.kind >= 30000 && quotedEvent.kind < 40000) {
      const dTag = quotedEvent.tags.find(([name]) => name === 'd')?.[1] ?? '';
      return nip19.naddrEncode({
        kind: quotedEvent.kind,
        pubkey: quotedEvent.pubkey,
        identifier: dTag,
        relays: [DITTO_RELAY],
      });
    }
    return nip19.neventEncode({ id: quotedEvent.id, author: quotedEvent.pubkey, relays: [DITTO_RELAY] });
  }, [quotedEvent]);
  const quotedEventKey = quotedEventNip19 ? `nostr:${quotedEventNip19}` : null;
  const showQuotedEvent = quotedEvent && quotedEventKey && !removedEmbeds.has(quotedEventKey);

  // Create mock event for preview
  const mockEvent = useMemo(() => {
    if (!user || !content) return null;
    
    const hashtags = extractHashtags(content);
    const tags: string[][] = hashtags.map((t) => ['t', t]);

    // NIP-30: Add emoji tags for custom emojis referenced in content
    if (customEmojis.length > 0) {
      const emojiMap = new Map(customEmojis.map((e) => [e.shortcode, e.url]));
      const shortcodeRegex = /:([a-zA-Z0-9_-]+):/g;
      const usedEmojis = new Set<string>();
      let match;
      while ((match = shortcodeRegex.exec(content)) !== null) {
        const shortcode = match[1];
        if (emojiMap.has(shortcode) && !usedEmojis.has(shortcode)) {
          usedEmojis.add(shortcode);
          tags.push(['emoji', shortcode, emojiMap.get(shortcode)!]);
        }
      }
    }

    // NIP-92: imeta for attachments, so the preview matches what's published.
    tags.push(...buildImetaTags(content, uploadedFileGroups, webxdcUuids, webxdcMetas));
    
    return {
      id: 'preview',
      pubkey: user.pubkey,
      content: content.trim(),
      created_at: Math.floor(Date.now() / 1000),
      kind: 1,
      tags,
      sig: '',
    };
  }, [user, content, customEmojis, uploadedFileGroups, webxdcUuids, webxdcMetas]);

  const insertEmoji = useCallback((emoji: string) => {
    insertEmojiAtCursor(emoji);
    expand();
  }, [insertEmojiAtCursor, expand]);

  const handleInsertMention = insertAtCursor;

  const handleInsertShortcodeEmoji = insertAtCursor;

  const handleFileUpload = useCallback(async (file: File) => {
    try {
      const dot = file.name.lastIndexOf('.');
      const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
      const mime = bestMime(file.type, ext);
      const isXdc = ext === 'xdc';

      // Browsers leave some types blank (`.xdc`, `.glb`, …) or wrong; Blossom
      // servers may reject an empty Content-Type, and the type decides how the
      // file is probed below.
      let uploadableFile = mime === file.type
        ? file
        : new File([file], file.name, { type: mime, lastModified: file.lastModified });

      if (mime.startsWith('image/') && imageQuality === 'compressed') {
        // Resize & optimize images before uploading for better performance.
        setPreparingImages((n) => n + 1);
        try {
          uploadableFile = (await resizeImage(uploadableFile)).file;
        } finally {
          setPreparingImages((n) => n - 1);
        }
      }

      // Videos are compressed first, which also yields their metadata and poster.
      let videoMeta: FileMeta | undefined;
      if (fileCategory(mime) === 'video') {
        const job = Symbol('video');
        let lastPercent = -1;
        setVideoJobs((prev) => new Map(prev).set(job, 0));
        try {
          const prepared = await prepareVideo(uploadableFile, {
            onProgress: (progress) => {
              const percent = Math.floor(progress * 100);
              if (percent === lastPercent) return;
              lastPercent = percent;
              setVideoJobs((prev) => new Map(prev).set(job, progress));
            },
          });
          uploadableFile = prepared.file;
          videoMeta = prepared.meta;
        } finally {
          setVideoJobs((prev) => {
            const next = new Map(prev);
            next.delete(job);
            return next;
          });
        }
      }

      // Probe the file (dimensions, duration, preview render, …) while it uploads.
      const [tags, meta] = await Promise.all([
        uploadFile(uploadableFile),
        // Its own type: a HEIC has become a JPEG by now.
        videoMeta ?? readFileMeta(uploadableFile, uploadableFile.type),
      ]);
      const [[, url]] = tags;

      // Anything the server already said about the blob wins.
      const hasTag = (name: string) => tags.some((t) => t[0] === name);
      for (const [name, value] of meta.fields) {
        if (!hasTag(name)) tags.push([name, value]);
      }
      if (meta.preview && !hasTag('image')) {
        try {
          const [[, previewUrl]] = await uploadFile(meta.preview);
          tags.push(['image', previewUrl]);
        } catch {
          // The file is up; a missing preview just means a plainer card.
        }
      }

      // Store the full NIP-94 tags for later use in imeta
      setUploadedFileGroups((prev) => new Map(prev).set(url, tags));
      setContent((prev) => (prev ? prev + '\n' + url : url));

      // For .xdc files, generate a UUID and extract manifest metadata
      if (isXdc) {
        const uuid = crypto.randomUUID();
        setWebxdcUuids((prev) => new Map(prev).set(url, uuid));

        // Extract name and icon from the .xdc archive
        try {
          const { extractWebxdcMeta } = await import('@/lib/webxdcMeta');
          const xdcMeta = await extractWebxdcMeta(file);
          const metaEntry: WebxdcMeta = { name: xdcMeta.name };

          // Upload the icon to Blossom if present
          if (xdcMeta.iconFile) {
            try {
              const iconTags = await uploadFile(xdcMeta.iconFile);
              const [[, iconUrl]] = iconTags;
              metaEntry.iconUrl = iconUrl;
            } catch {
              // Icon upload failed — continue without it
            }
          }

          setWebxdcMetas((prev) => new Map(prev).set(url, metaEntry));
        } catch {
          // Metadata extraction failed — continue without it
        }
      }

      expand();
    } catch (error) {
      console.error('Failed to upload file:', error);
      toast({
        title: intl.formatMessage({ id: 'compose.uploadFailed', defaultMessage: 'Upload failed' }),
        description: describeUploadError(intl, error) ?? intl.formatMessage({ id: 'compose.uploadFailedDescription', defaultMessage: 'Could not upload file.' }),
        variant: 'destructive',
      });
    }
  }, [uploadFile, expand, toast, imageQuality, intl]);

  // Attach files handed in by the caller (e.g. a share into the PWA) once.
  const uploadedInitialFilesRef = useRef<File[] | undefined>(undefined);
  useEffect(() => {
    if (!user || !initialFiles?.length || uploadedInitialFilesRef.current === initialFiles) return;
    uploadedInitialFilesRef.current = initialFiles;
    for (const file of initialFiles) void handleFileUpload(file);
  }, [user, initialFiles, handleFileUpload]);

  const handlePaste = useCallback(async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    // Pasted files of any type upload as attachments; plain text pastes as usual.
    const files = Array.from(items)
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((file): file is File => !!file);
    if (files.length === 0) return;
    e.preventDefault();
    await Promise.all(files.map((file) => handleFileUpload(file)));
  }, [handleFileUpload]);

  /** Only react to drags carrying files, so dragging selected text around the textarea still works. */
  const isFileDrag = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');

  const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!user || !isFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  }, [user]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!user || !isFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, [user]);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!user || !isFileDrag(e)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFile(false);
  }, [user]);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!user || !isFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);

    Array.from(e.dataTransfer.files).forEach((file) => handleFileUpload(file));
  }, [user, handleFileUpload]);

  /** Start voice recording. */
  const handleStartRecording = useCallback(async () => {
    try {
      await voiceRecorder.startRecording();
      expand();
    } catch {
      toast({
        title: intl.formatMessage({ id: 'compose.micDenied', defaultMessage: 'Microphone access denied' }),
        description: intl.formatMessage({ id: 'compose.micDeniedDescription', defaultMessage: 'Please allow microphone access to record voice messages.' }),
        variant: 'destructive',
      });
    }
  }, [voiceRecorder, expand, toast, intl]);

  /** Stop recording, upload, and publish as kind 1222 or 1244. */
  const handleStopAndPublishVoice = useCallback(async () => {
    if (!user) return;
    setIsPublishingVoice(true);
    try {
      let audioUrl: string;
      let imetaTag: string[];

      // Recording and uploading fail for their own reasons (no audio captured,
      // Blossom rejected the blob) and mustn't be reported as a publish failure.
      try {
        const recording = await voiceRecorder.stopRecording();
        if (!recording) return;

        // Determine file extension from MIME type
        const extMap: Record<string, string> = {
          'audio/mp4': '.m4a',
          'audio/mp4;codecs=aac': '.m4a',
          'audio/aac': '.aac',
          'audio/webm;codecs=opus': '.webm',
          'audio/webm': '.webm',
          'audio/ogg;codecs=opus': '.ogg',
        };
        const ext = extMap[recording.mimeType] ?? '.webm';
        const fileName = `voice-message-${Date.now()}${ext}`;
        const file = new File([recording.blob], fileName, { type: recording.mimeType });

        // Upload to Blossom
        const tags = await uploadFile(file);
        [[, audioUrl]] = tags;

        // Build NIP-A0 imeta tag with waveform and duration
        imetaTag = [
          'imeta',
          `url ${audioUrl}`,
          `m ${recording.mimeType}`,
          `waveform ${recording.waveform.join(' ')}`,
          `duration ${Math.round(recording.duration)}`,
        ];
      } catch (error) {
        console.error('Failed to upload voice message:', error);
        toast({
          title: intl.formatMessage({ id: 'compose.uploadFailed', defaultMessage: 'Upload failed' }),
          description: describeUploadError(intl, error) ?? intl.formatMessage({ id: 'compose.voiceUploadFailedDescription', defaultMessage: 'Could not upload your voice message.' }),
          variant: 'destructive',
        });
        return;
      }

      try {
        if (replyTo) {
          // Every voice reply is a NIP-22 voice comment (kind 1244), whatever it
          // replies to — postComment handles the root scope, the rebroadcast,
          // and inserting it into the open thread.
          await postComment({
            ...resolveReplyScope(replyTo),
            content: audioUrl,
            tags: [imetaTag],
            kind: 1244,
          });
        } else {
          // Root voice message (kind 1222)
          await createEvent({
            kind: 1222,
            content: audioUrl,
            tags: [imetaTag],
          });
        }
      } catch (error) {
        console.error('Failed to publish voice message:', error);
        showPublishErrorToast(error);
        return;
      }

      notificationSuccess();
      toast({
        title: intl.formatMessage({ id: 'compose.voiceSent', defaultMessage: 'Voice message sent!' }),
        description: intl.formatMessage({ id: 'compose.voiceSentDescription', defaultMessage: 'Your voice message has been published.' }),
      });
      onSuccess?.();
    } finally {
      setIsPublishingVoice(false);
    }
  }, [user, voiceRecorder, uploadFile, createEvent, postComment, replyTo, toast, intl, showPublishErrorToast, onSuccess]);

  /**
   * Strip tracking parameters from the links in an outgoing note, unless the
   * user turned that off. Applied before the content is tagged and published,
   * so what lands on the relay is clean for every client and every future
   * reader — but never applied to an uploaded attachment's URL, which is
   * matched to its `imeta` tag by exact string (and carries no tracking to
   * begin with).
   */
  const canonicalizeLinks = useCallback(
    (text: string) => (
      config.stripTrackingParams === false
        ? text
        : stripTrackingParamsInText(text, new Set(uploadedFileGroups.keys()))
    ),
    [config.stripTrackingParams, uploadedFileGroups],
  );

  const handleSubmit = async () => {
    if (!content.trim() || !user || charCount > MAX_CHARS) return;

    let published: NostrEvent;
    /** The NIP-22 thread root, which isn't always the event being replied to. */
    let threadRoot: NostrEvent | URL | `#${string}` | undefined;

    // Only the publish itself belongs in this try. The optimistic cache
    // updates that follow it run after the note is already on a relay, and
    // must never be reported as a failure to publish.
    try {
      const hashtags = extractHashtags(content);
      const tags: string[][] = hashtags.map((t) => ['t', t]);

      // NIP-27 mention p tags — extract nostr:npub1/nprofile1 from content
      const mentionMatches = content.matchAll(/nostr:((?:npub1|nprofile1)[023456789acdefghjklmnpqrstuvwxyz]+)/g);
      const mentionedPubkeys = new Set<string>();
      for (const match of mentionMatches) {
        try {
          const decoded = nip19.decode(match[1]);
          if (decoded.type === 'npub') {
            mentionedPubkeys.add(decoded.data);
          } else if (decoded.type === 'nprofile') {
            mentionedPubkeys.add(decoded.data.pubkey);
          }
        } catch {
          // Invalid bech32, skip
        }
      }
      // Don't include ourselves
      mentionedPubkeys.delete(user.pubkey);
      for (const pk of mentionedPubkeys) {
        tags.push(['p', pk]);
      }

      // Quote tags (if quoted event and not removed)
      // Per NIP-18, quotes should use the q tag and include the nostr: URI in content.
      // For addressable events (kinds 30000-39999), use event address coordinates
      // so the reference stays stable across event updates.
      let finalContent = canonicalizeLinks(content.trim());
      if (showQuotedEvent && quotedEvent && quotedEventNip19) {
        if (quotedEvent.kind >= 30000 && quotedEvent.kind < 40000) {
          const dTag = quotedEvent.tags.find(([name]) => name === 'd')?.[1] ?? '';
          tags.push(['q', `${quotedEvent.kind}:${quotedEvent.pubkey}:${dTag}`, DITTO_RELAY]);
        } else {
          tags.push(['q', quotedEvent.id, DITTO_RELAY, quotedEvent.pubkey]);
        }
        // Add the nostr: URI to the content if not already present
        const quoteUri = `nostr:${quotedEventNip19}`;
        if (!finalContent.includes(quoteUri)) {
          finalContent = finalContent + '\n\n' + quoteUri;
        }
      }

      // NIP-36: content warning
      if (cwEnabled) {
        tags.push(['content-warning', cwText || '']);
        tags.push(['L', 'content-warning']);
        if (cwText) {
          tags.push(['l', cwText, 'content-warning']);
        }
      }

      // NIP-30: Add emoji tags for custom emojis referenced in content
      if (customEmojis.length > 0) {
        const emojiMap = new Map(customEmojis.map((e) => [e.shortcode, e.url]));
        const shortcodeRegex = /:([a-zA-Z0-9_-]+):/g;
        const usedEmojis = new Set<string>();
        let emojiMatch;
        while ((emojiMatch = shortcodeRegex.exec(finalContent)) !== null) {
          const shortcode = emojiMatch[1];
          if (emojiMap.has(shortcode) && !usedEmojis.has(shortcode)) {
            usedEmojis.add(shortcode);
            tags.push(['emoji', shortcode, emojiMap.get(shortcode)!]);
          }
        }
      }

      // NIP-92: imeta for every attachment in the content.
      tags.push(...buildImetaTags(finalContent, uploadedFileGroups, webxdcUuids, webxdcMetas));

      if (replyTo) {
        // Every reply is a NIP-22 comment (kind 1111), kind 1 notes included.
        const scope = resolveReplyScope(replyTo);
        threadRoot = scope.root;
        published = await postComment({ ...scope, content: finalContent, tags });
      } else {
        published = await createEvent({
          kind: 1,
          content: finalContent,
          tags,
          created_at: Math.floor(Date.now() / 1000),
        });
      }
    } catch (error) {
      console.error('Failed to publish note:', error);
      showPublishErrorToast(error);
      return;
    }

    resetComposeState();

    try {
      // Rebroadcast the quoted event alongside the new note (best-effort).
      // Reply targets are rebroadcast inside usePostComment.
      if (showQuotedEvent && quotedEvent) {
        rebroadcastEvent(nostr, quotedEvent);
      }
      if (replyTo) {
        // Show the reply in the open thread right away. Keying off `replyTo.id`
        // alone isn't enough: reply lists are keyed by the thread ROOT, so
        // replying to a sub-reply would miss the query being displayed.
        insertReplyIntoThreads(queryClient, published, threadRoot ?? replyTo);
      }
      if (quotedEvent) {
        queryClient.invalidateQueries({ queryKey: ['event-interactions', quotedEvent.id] });
      }
    } catch (error) {
      // The note is already published; a failed cache update is cosmetic and
      // resolves itself on the next refetch.
      console.error('Failed to update the UI after publishing:', error);
    }

    notificationSuccess();
    const nevent = tryNeventEncode({ id: published.id, author: published.pubkey, kind: published.kind });
    toast({
      title: intl.formatMessage({ id: 'compose.toast.posted', defaultMessage: 'Posted!' }),
      description: replyTo
        ? intl.formatMessage({ id: 'compose.toast.replyPublished', defaultMessage: 'Your reply has been published.' })
        : quotedEvent
          ? intl.formatMessage({ id: 'compose.toast.quotePublished', defaultMessage: 'Your quote has been published.' })
          : intl.formatMessage({ id: 'compose.toast.notePublished', defaultMessage: 'Your note has been published.' }),
      action: nevent ? (
        <ToastAction altText={intl.formatMessage({ id: 'compose.toast.viewPost', defaultMessage: 'View post' })} asChild>
          <Link to={`/${nevent}`}><FormattedMessage id="compose.toast.view" defaultMessage="View" /></Link>
        </ToastAction>
      ) : undefined,
    });
    onSuccess?.();
  };

  const handlePollSubmit = async () => {
    const filledOptions = pollOptions.filter((o) => o.label.trim());
    const finalContent = canonicalizeLinks(content.trim());
    if (!finalContent || filledOptions.length < 2 || !user || isPollPending) return;

    const tags: string[][] = [];
    for (const opt of filledOptions) {
      tags.push(['option', opt.id, opt.label.trim()]);
    }
    tags.push(['polltype', pollType]);
    if (pollDuration > 0) {
      tags.push(['endsAt', String(Math.floor(Date.now() / 1000) + pollDuration * 86_400)]);
    }

    // NIP-92: imeta for every attachment in the content.
    tags.push(...buildImetaTags(finalContent, uploadedFileGroups, webxdcUuids, webxdcMetas));

    tags.push(['alt', `Poll: ${finalContent}`]);

    try {
      await createEvent({ kind: 1068, content: finalContent, tags });
    } catch (error) {
      console.error('Failed to publish poll:', error);
      showPublishErrorToast(error);
      return;
    }

    resetComposeState();
    notificationSuccess();
    toast({ title: intl.formatMessage({ id: 'compose.toast.pollPublished', defaultMessage: 'Poll published!' }) });
    onSuccess?.();
  };

  const pollFilledCount = pollOptions.filter((o) => o.label.trim()).length;
  const isPollValid = content.trim().length > 0 && pollFilledCount >= 2;

  const isExpanded = forceExpanded || expanded || content.length > 0 || !compact;
  const searchDominant = pickerOpen && (
    (pickerTab === 'gif' && gifSearchActive) ||
    (pickerTab === 'stickers' && stickerSearchActive)
  );

  // Early return after all hooks to avoid violating Rules of Hooks
  if (!user && compact) return null;

  return (
    <div
      className={cn(
        "relative px-4 pt-3 bg-surface flex flex-col",
        forceExpanded ? "flex-1 min-h-0 rounded-2xl" : "",
        pickerOpen ? "pb-0" : "pb-3",
        !forceExpanded && !hideBorder && "border-b border-border-subtle",
      )}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drop-to-upload overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-background/90 text-primary motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150">
          <Paperclip className="size-6" />
          <span className="text-sm font-medium">
            <FormattedMessage id="compose.drop.overlay" defaultMessage="Drop to attach" />
          </span>
        </div>
      )}

      {/* Preview toggle at top when not controlled and has previewable content */}
      {hasPreviewableContent && controlledPreviewMode === undefined && (
        <div className="flex items-center justify-end mb-3">
          <div className="inline-flex items-center gap-0.5 p-1 bg-muted/50 rounded-lg">
            <button
              onClick={() => setInternalPreviewMode(false)}
              className={cn(
                "px-3.5 py-1.5 text-xs font-medium rounded-md transition-all",
                !previewMode 
                  ? "bg-background text-foreground shadow-sm" 
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FormattedMessage id="compose.tab.edit" defaultMessage="Edit" />
            </button>
            <button
              onClick={() => setInternalPreviewMode(true)}
              className={cn(
                "px-3.5 py-1.5 text-xs font-medium rounded-md transition-all",
                previewMode 
                  ? "bg-background text-foreground shadow-sm" 
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FormattedMessage id="compose.tab.preview" defaultMessage="Preview" />
            </button>
          </div>
        </div>
      )}

      <div className={cn("flex gap-3", forceExpanded && "flex-1 min-h-0")}>
        {!hideAvatar && user && (
          isProfileLoading ? (
            <Skeleton className="size-12 shrink-0 mt-0.5 rounded-full" />
          ) : (
            <Link to={userProfileUrl} className="relative shrink-0 mt-0.5">
              <Avatar shape={avatarShape} className="size-12">
                <AvatarImage src={metadata?.picture} imeta={userImeta?.picture} alt={metadata?.name} />
                <AvatarFallback className="bg-primary/20 text-primary text-sm">
                  {(profileName(metadata) || intl.formatMessage({ id: 'common.anonymous', defaultMessage: 'Anonymous' }))[0]?.toUpperCase() ?? '?'}
                </AvatarFallback>
              </Avatar>
              {/* Birthday party hat — perched on the current user's avatar
                  all day. Nothing clips it here, so it sits up on the head. */}
              {isUserBirthday && (
                <div className="pointer-events-none absolute -top-3 -right-1.5 z-10 rotate-[18deg]">
                  <PartyHat className="size-8 drop-shadow-sm" pomScale={1.15} />
                </div>
              )}
            </Link>
          )
        )}

        <div className={cn("flex-1 min-w-0", forceExpanded && "flex flex-col min-h-0")}>
          {/* Scrollable content area (textarea, poll, CW, quoted event) */}
          <div ref={scrollContainerRef} className={cn(forceExpanded && "flex-1 min-h-0 overflow-y-auto")}>
          {!previewMode ? (
          /* ── Edit mode — Textarea ────────────────────────────── */
          <div className="relative">
            <textarea
              ref={textareaRef}
              dir="auto"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onPointerDown={expand}
              onFocus={expand}
              onPaste={handlePaste}
              placeholder={mode === 'poll'
                ? intl.formatMessage({ id: 'compose.poll.questionPlaceholder', defaultMessage: 'Ask a question…' })
                : placeholder ?? intl.formatMessage({ id: 'compose.placeholder', defaultMessage: "What's on your mind?" })}
              className={cn(
                'w-full bg-transparent text-foreground placeholder:text-muted-foreground resize-none outline-none text-lg pt-2.5 pb-2 opacity-85 break-words overflow-hidden transition-[min-height] duration-200 ease-in-out',
                isExpanded ? 'min-h-[100px]' : 'min-h-[44px]',
              )}
              rows={1}
              disabled={!user}
              // In modal context, auto-focus the textarea so the keyboard
              // opens immediately — especially important on iOS where
              // programmatic focus() outside a user gesture is ignored.
              autoFocus={forceExpanded}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  handleSubmit();
                }
              }}
            />
            <MentionAutocomplete
              textareaRef={textareaRef}
              content={content}
              onInsertMention={handleInsertMention}
            />
            <EmojiShortcodeAutocomplete
              textareaRef={textareaRef}
              content={content}
              onInsertEmoji={handleInsertShortcodeEmoji}
            />
          </div>
        ) : (
          /* Preview mode - Show how post will look */
          mockEvent && (
            <div className="pt-2.5 pb-2 min-h-[100px] overflow-hidden motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
              <div className="text-lg opacity-85">
                <NoteContent event={mockEvent} className="text-foreground" />
              </div>
            </div>
          )
        )}

        {/* Poll options + settings — shown below the normal textarea/preview */}
        {mode === 'poll' && (
          <div className="space-y-3 pt-1 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-2 motion-safe:duration-200">
            {/* Back to post link — hidden when poll mode is the only mode */}
            {initialMode !== 'poll' && (
              <button
                type="button"
                onClick={() => setMode('post')}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <ChevronLeft className="size-3.5" />
                <FormattedMessage id="compose.poll.backToPost" defaultMessage="Back to post" />
              </button>
            )}

            {/* Options */}
            <div className="space-y-1.5">
              {pollOptions.map((opt, idx) => (
                <div key={opt.id} className="flex items-center gap-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-150">
                  <input
                    type="text"
                    value={opt.label}
                    onChange={(e) =>
                      setPollOptions((prev) =>
                        prev.map((o) => (o.id === opt.id ? { ...o, label: e.target.value } : o)),
                      )
                    }
                    placeholder={intl.formatMessage({ id: 'compose.poll.optionPlaceholder', defaultMessage: 'Option {number}' }, { number: idx + 1 })}
                    maxLength={100}
                    className="flex-1 bg-secondary/40 rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-primary/40 placeholder:text-muted-foreground"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (pollOptions.length > 2) {
                        setPollOptions((prev) => prev.filter((o) => o.id !== opt.id));
                      }
                    }}
                    disabled={pollOptions.length <= 2}
                    className="p-1 rounded-full text-muted-foreground hover:text-destructive transition-colors disabled:opacity-20"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}

              {pollOptions.length < 8 && (
                <button
                  type="button"
                  onClick={() =>
                    setPollOptions((prev) => [...prev, { id: pollOptionId(), label: '' }])
                  }
                  className="flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 transition-colors pt-0.5"
                >
                  <Plus className="size-3" />
                  <FormattedMessage id="compose.poll.addOption" defaultMessage="Add option" />
                </button>
              )}
            </div>

            {/* Settings row — pill toggles */}
            <div className="flex flex-wrap gap-2 pt-0.5">
              {(['singlechoice', 'multiplechoice'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPollType(t)}
                  className={cn(
                    'text-xs px-2.5 py-1 rounded-full border transition-colors',
                    pollType === t
                      ? 'border-primary bg-primary/10 text-primary font-medium'
                      : 'border-border text-muted-foreground hover:text-foreground hover:border-foreground/30',
                  )}
                >
                  {t === 'singlechoice'
                    ? <FormattedMessage id="compose.poll.singleChoice" defaultMessage="Single choice" />
                    : <FormattedMessage id="compose.poll.multipleChoice" defaultMessage="Multiple choice" />}
                </button>
              ))}
              <div className="w-px bg-border self-stretch mx-0.5" />
              {([1, 3, 7, 0] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setPollDuration(d)}
                  className={cn(
                    'text-xs px-2.5 py-1 rounded-full border transition-colors',
                    pollDuration === d
                      ? 'border-primary bg-primary/10 text-primary font-medium'
                      : 'border-border text-muted-foreground hover:text-foreground hover:border-foreground/30',
                  )}
                >
                  {d === 0 ? <span className="text-[15px]" style={{ lineHeight: 1, position: 'relative', top: '-1px' }}>∞</span> : <FormattedMessage id="compose.poll.days" defaultMessage="{days}d" values={{ days: d }} />}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Content warning input */}
        {cwEnabled && (
          <div className="flex items-center gap-2 mb-2 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200">
            <AlertTriangle className="size-4 text-amber-500 shrink-0" />
            <Input
              value={cwText}
              onChange={(e) => setCwText(e.target.value)}
              placeholder={intl.formatMessage({ id: 'compose.cwPlaceholder', defaultMessage: 'Content warning reason (optional)' })}
              className="h-8 text-base md:text-sm bg-secondary/50 border-0 rounded-lg"
            />
            <button
              onClick={() => { setCwEnabled(false); setCwText(''); }}
              className="p-1 rounded-full text-muted-foreground hover:text-foreground transition-colors shrink-0"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* Quoted event preview */}
        {showQuotedEvent && quotedEvent && quotedEventKey && (
          <div className="mt-4 mb-3 overflow-hidden">
            {quotedEvent.kind >= 30000 && quotedEvent.kind < 40000 ? (
              <EmbeddedNaddr addr={{
                kind: quotedEvent.kind,
                pubkey: quotedEvent.pubkey,
                identifier: quotedEvent.tags.find(([name]) => name === 'd')?.[1] ?? '',
              }} />
            ) : (
              <EmbeddedNote eventId={quotedEvent.id} authorHint={quotedEvent.pubkey} />
            )}
           </div>
        )}
        </div>{/* end scrollable content area */}

        </div>{/* end flex-1 content column */}
      </div>{/* end avatar + content row */}

        {/* Toolbar + post button — full width, not indented by avatar */}
        {isExpanded && (
          voiceRecorder.isRecording || isPublishingVoice ? (
            /* ── Voice recording UI ─────────────────────────────── */
            <div className="flex items-center gap-3 mt-3 rounded-xl bg-destructive/5 border border-destructive/20 px-3 py-2.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200">
              {/* Recording indicator */}
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-2.5 rounded-full bg-destructive animate-pulse shrink-0" />
                <span className="text-sm font-medium tabular-nums text-destructive">
                  {formatTime(voiceRecorder.recordingDuration)}
                </span>
              </div>

              {/* Live waveform preview */}
              <div className="flex-1 flex items-center gap-[2px] h-6 overflow-hidden">
                {voiceRecorder.liveWaveform.slice(-60).map((amp, i) => {
                  const h = 3 + (amp / 100) * 21;
                  return (
                    <div
                      key={i}
                      className="w-[3px] shrink-0 rounded-full bg-destructive/60"
                      style={{ height: `${h}px` }}
                    />
                  );
                })}
              </div>

              {/* Cancel button */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={voiceRecorder.cancelRecording}
                    disabled={isPublishingVoice}
                    className="p-2 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all motion-safe:active:scale-90 disabled:opacity-40"
                  >
                    <X className="size-[18px]" />
                  </button>
                </TooltipTrigger>
                <TooltipContent><FormattedMessage id="common.cancel" defaultMessage="Cancel" /></TooltipContent>
              </Tooltip>

              {/* Stop & send button */}
              <Button
                onClick={handleStopAndPublishVoice}
                disabled={isPublishingVoice || voiceRecorder.recordingDuration < 0.5}
                className="rounded-full px-4 font-bold"
                size="sm"
              >
                {isPublishingVoice ? (
                  <Loader2 className="size-4 animate-spin mr-1.5" />
                ) : (
                  <Square className="size-3.5 mr-1.5" fill="currentColor" />
                )}
                {isPublishingVoice
                  ? <FormattedMessage id="compose.voice.sending" defaultMessage="Sending..." />
                  : <FormattedMessage id="compose.voice.send" defaultMessage="Send" />}
              </Button>
            </div>
          ) : (
            /* ── Normal toolbar ──────────────────────────────────── */
            <div className={cn("flex items-center justify-between mt-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150", forceExpanded && "shrink-0")}>
              {/* Left: action icons */}
              <div className="flex items-center gap-1">
                {/* File upload */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading || videoProgress !== null || !user}
                      className="p-2 rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all motion-safe:active:scale-90 disabled:opacity-40"
                    >
                      {isUploading || videoProgress !== null ? <Loader2 className="size-[18px] animate-spin" /> : <Paperclip className="size-[18px]" />}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent><FormattedMessage id="compose.attachFile" defaultMessage="Attach file" /></TooltipContent>
                </Tooltip>
                {videoProgress !== null && (
                  <span className="pr-1 text-xs tabular-nums text-muted-foreground" role="status">
                    <FormattedMessage
                      id="compose.compressingVideo"
                      defaultMessage="Compressing video… {progress, number, percent}"
                      values={{ progress: videoProgress }}
                    />
                  </span>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = e.target.files;
                    if (files) {
                      Array.from(files).forEach((file) => handleFileUpload(file));
                    }
                    e.target.value = '';
                  }}
                />

                {/* Voice recording */}
                {voiceRecorder.isSupported && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={handleStartRecording}
                        disabled={!user}
                        className="p-2 rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all motion-safe:active:scale-90 disabled:opacity-40"
                      >
                        <Mic className="size-[18px]" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent><FormattedMessage id="compose.voiceMessage" defaultMessage="Voice message" /></TooltipContent>
                  </Tooltip>
                )}

                 {/* Emoji / GIF picker toggle — inline panel renders below the toolbar */}
                 <Tooltip>
                   <TooltipTrigger asChild>
                     <button
                       type="button"
                       disabled={!user}
                       onClick={() => {
                         if (pickerOpen) {
                           // Refocus synchronously within the tap gesture so
                           // iOS raises the keyboard again.
                           textareaRef.current?.focus();
                         }
                         setPickerOpen(!pickerOpen);
                       }}
                       className={cn(
                         'p-2 rounded-full transition-all motion-safe:active:scale-90 disabled:opacity-40',
                         pickerOpen
                           ? 'text-primary bg-primary/10'
                           : 'text-muted-foreground hover:text-primary hover:bg-primary/10',
                       )}
                     >
                       <Smile className="size-[18px]" />
                     </button>
                   </TooltipTrigger>
                   {!pickerOpen && <TooltipContent><FormattedMessage id="compose.emojiGif" defaultMessage="Emoji / GIF" /></TooltipContent>}
                 </Tooltip>

                {/* Overflow: Poll + CW */}
                <Popover open={trayOpen} onOpenChange={setTrayOpen}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          disabled={!user}
                          className={cn(
                            'p-2 rounded-full transition-all motion-safe:active:scale-90 disabled:opacity-40',
                            trayOpen && 'motion-safe:rotate-45',
                            (trayOpen || mode === 'poll' || cwEnabled)
                              ? 'text-primary bg-primary/10'
                              : 'text-muted-foreground hover:text-primary hover:bg-primary/10',
                          )}
                        >
                          <Plus className="size-[18px]" strokeWidth={2.5} />
                        </button>
                      </PopoverTrigger>
                    </TooltipTrigger>
                    {!trayOpen && <TooltipContent><FormattedMessage id="compose.more" defaultMessage="More" /></TooltipContent>}
                  </Tooltip>
                  <PopoverContent side="top" align="start" sideOffset={6} className="w-44 p-1.5 rounded-xl border-border shadow-lg">
                    <div className="flex flex-col gap-0.5">
                      {!replyTo && (
                        <button
                          type="button"
                          onClick={() => { setMode((m) => m === 'poll' ? 'post' : 'poll'); setTrayOpen(false); expand(); }}
                          className={cn('flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm transition-colors', mode === 'poll' ? 'text-primary bg-primary/10' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60')}
                        >
                          <BarChart3 className="size-4" /><span className="font-medium"><FormattedMessage id="compose.tray.poll" defaultMessage="Poll" /></span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => { setCwEnabled((v) => !v); setTrayOpen(false); expand(); }}
                        className={cn('flex items-center gap-2.5 w-full px-3 py-2 rounded-lg text-sm transition-colors', cwEnabled ? 'text-amber-500 bg-amber-500/10' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60')}
                      >
                        <AlertTriangle className="size-4" /><span className="font-medium"><FormattedMessage id="compose.tray.spoiler" defaultMessage="Spoiler" /></span>
                      </button>
                    </div>
                  </PopoverContent>
                </Popover>

              </div>

              {/* Spacer */}
              <div className="flex-1" />

              {/* Right: char count + post/poll button */}
              <div className="flex items-center gap-3">
                {mode === 'post' && charCount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <CharRing count={charCount} max={MAX_CHARS} />
                    <span className={cn(
                      'text-xs tabular-nums',
                      remaining < 0 ? 'text-destructive font-semibold' : remaining < 500 ? 'text-amber-500' : 'text-muted-foreground',
                    )}>
                      {remaining}
                    </span>
                  </div>
                )}

                {mode === 'poll' ? (
                  <Button
                    onClick={handlePollSubmit}
                    disabled={!isPollValid || isPollPending || !user}
                    className="rounded-full px-5 font-bold transition-all motion-safe:active:scale-95"
                    size="sm"
                  >
                    {isPollPending
                      ? <FormattedMessage id="compose.poll.publishing" defaultMessage="Publishing..." />
                      : <FormattedMessage id="compose.poll.publish" defaultMessage="Publish poll" />}
                  </Button>
                ) : (
                  <Button
                    onClick={handleSubmit}
                    disabled={!content.trim() || isPending || isCommentPending || !user || charCount > MAX_CHARS}
                    className="rounded-full px-5 font-bold transition-all motion-safe:active:scale-95"
                    size="sm"
                  >
                    {isPending || isCommentPending
                      ? <FormattedMessage id="compose.posting" defaultMessage="Posting..." />
                      : <FormattedMessage id="compose.post" defaultMessage="Post!" />}
                  </Button>
                )}
              </div>
            </div>
          )
        )}

      {/* Inline emoji / GIF / sticker picker panel — full-bleed sheet with
          its own background and rounded top. The entrance animates transform
          and opacity only (compositor-friendly); layout changes happen in a
          single reflow so nothing fights keyboard/viewport resizes. */}
      {pickerOpen && (
        <div className={cn(
          "-mx-4 mt-2 shrink-0 overflow-hidden rounded-t-2xl bg-popover motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-200",
          forceExpanded && "rounded-b-2xl",
          // While searching GIFs or stickers in the modal, grow to claim
          // nearly all free space. basis-0 + shrink are critical: with the
          // default `shrink-0 basis-auto` the tray sizes to the grid's
          // content height and silently overflows the modal, leaving the
          // scroller with nothing to scroll. This only applies on mobile,
          // where the dialog has a fixed (visual-viewport) height; on desktop
          // the dialog is `h-auto` and the inner content carries an explicit
          // height instead, so reset to the default sizing there.
          searchDominant && forceExpanded && "flex flex-col grow-[999] shrink basis-0 min-h-0 sm:grow-0 sm:shrink-0 sm:basis-auto",
        )}>
          {/* Tab bar — pill highlight style for inline mode */}
          <div className="flex gap-1 px-3 pt-2 shrink-0">
              <button
                type="button"
                onClick={() => setPickerTab('emoji')}
                className={cn(
                  'flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition-all motion-safe:active:scale-95',
                  pickerTab === 'emoji'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                )}
              >
                <Smile className="size-3.5" />
                <FormattedMessage id="compose.picker.emoji" defaultMessage="Emoji" />
              </button>
              <button
                type="button"
                onClick={() => setPickerTab('gif')}
                className={cn(
                  'flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition-all motion-safe:active:scale-95',
                  pickerTab === 'gif'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                )}
              >
                <svg className="block size-3.5 shrink-0" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <rect x="1" y="1" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.5" fill="none"/>
                  <text x="9" y="9" textAnchor="middle" dominantBaseline="central" fontSize="7" fontWeight="700" fontFamily="system-ui,sans-serif" fill="currentColor" letterSpacing="0.5">GIF</text>
                </svg>
                <FormattedMessage id="compose.picker.gif" defaultMessage="GIF" />
              </button>
              {customEmojisEnabled && (
                <button
                  type="button"
                  onClick={() => setPickerTab('stickers')}
                  className={cn(
                    'flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition-all motion-safe:active:scale-95',
                    pickerTab === 'stickers'
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                  )}
                >
                  <Sticker className="size-3.5" />
                  <FormattedMessage id="compose.picker.stickers" defaultMessage="Stickers" />
                </button>
              )}
            </div>
            {/* Picker content — capped to a fraction of the *visible* viewport
                (via --visual-viewport-height, set by the compose modal) so the
                virtual keyboard (e.g. while searching) never squeezes the
                composer out of the screen. During an active GIF/sticker search
                the results dominate: fill the tray in the modal, or take half
                the viewport inline. */}
            <div className={cn(
              "min-h-[160px]",
              searchDominant
                // In the modal, fill the fixed-height sheet with `flex-1`. That
                // only works on mobile, where the dialog is sized to the visual
                // viewport; on desktop the dialog is `h-auto` (capped at 85dvh),
                // so a `flex-1`/`basis-0` child has no free space to claim and
                // collapses to `min-h-[160px]` — the "clicking search collapses
                // the section" bug. Give desktop an explicit tall height.
                ? (forceExpanded ? "flex-1 sm:flex-none sm:h-[min(420px,50dvh)]" : "h-[min(420px,50dvh)]")
                : "h-[min(280px,calc(var(--visual-viewport-height,100dvh)*0.4))]",
            )}>
              {/* Keyed on the active tab so switching cross-fades the content */}
              <div key={pickerTab} className="h-full motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-150">
              {pickerTab === 'emoji' ? (
                <Suspense fallback={<div className="w-full h-full flex items-center justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>}>
                  <LazyEmojiPicker
                    customEmojis={customEmojis}
                    height="100%"
                    onSelect={(selection) => {
                      if (selection.type === 'native') {
                        insertEmoji(selection.emoji);
                      } else {
                        insertEmoji(`:${selection.shortcode}:`);
                      }
                    }}
                  />
                </Suspense>
              ) : pickerTab === 'stickers' ? (
                <StickerPicker
                  customEmojis={customEmojis}
                  height="100%"
                  autoFocus={!isMobile}
                  onSearchActiveChange={setStickerSearchActive}
                  onSelect={(emoji) => {
                    setContent((prev) => (prev ? prev + '\n' + emoji.url : emoji.url));
                    setPickerOpen(false);
                    expand();
                    // Within the tap gesture, so iOS raises the keyboard again.
                    textareaRef.current?.focus();
                  }}
                />
              ) : (
                <GifPicker
                  autoFocus={!isMobile}
                  onSearchActiveChange={setGifSearchActive}
                  onSelect={(gif) => {
                    setContent((prev) => (prev ? prev + '\n' + gif.url : gif.url));
                    setPickerOpen(false);
                    expand();
                    // Within the tap gesture, so iOS raises the keyboard again.
                    textareaRef.current?.focus();
                  }}
                />
              )}
              </div>{/* end keyed tab content */}
            </div>{/* end viewport-capped height */}
        </div>
      )}

    </div>
  );
}
