import { profileName } from '@/lib/getDisplayName';
import { useState, useCallback, useMemo } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';
import * as nip19 from '@/lib/nip19';
import { useNostr } from '@nostrify/react';
import { NKinds, type NostrEvent } from '@nostrify/nostrify';
import { uriOf, type AnkhRecord } from '@ankh/ref/record';

import { asComment } from '@/ankh/lib/bodies';
import { externalOfUri, isRecord, nostrTargetOf } from '@/ankh/lib/subject';

import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { PartyHat } from '@/components/BirthdayRain';
import { isBirthdayToday, parseBirthdayFromContent } from '@/lib/birthday';
import { getAvatarShape } from '@/lib/avatarShape';
import { Skeleton } from '@/components/ui/skeleton';

import { useCustomEmojis } from '@/hooks/useCustomEmojis';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { MentionAutocomplete } from '@/components/MentionAutocomplete';

import { ComposeView, type ComposeLayoutProps, type ComposeNetwork, type VoiceRecording } from '@/components/ComposeView';
import { EmbeddedPost } from '@/components/EmbeddedPost';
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
import { notificationSuccess } from '@/lib/haptics';
import { bestMime, fileCategory, IMETA_MEDIA_URL_REGEX, mimeFromExt } from '@/lib/mediaUrls';
import { readFileMeta, type FileMeta } from '@/lib/fileMetadata';
import { prepareVideo } from '@/lib/video/processVideo';
import { extractBlossomUris, blossomImetaTag } from '@/lib/blossomUri';
import { describePublishError } from '@/lib/publishError';

import { useProfileUrl } from '@/hooks/useProfileUrl';
import { DITTO_RELAY } from '@/lib/appRelays';
import { rebroadcastEvent } from '@/lib/rebroadcastEvent';
import { resizeImage } from '@/lib/resizeImage';
import { describeUploadError, UPLOAD_ERROR_TOAST_MS } from '@/lib/uploadError';
import { type AttachmentStage } from '@/components/AttachmentProgress';
import { extractHashtags } from '@/lib/hashtag';
import { stripTrackingParamsInText } from '@/lib/trackingParams';
import { parseAddr } from '@/lib/parseAddr';
import { getNip10ThreadRoot, nip22RefTag, type Nip10ThreadRoot } from '@/lib/nostrEvents';
import { isNostrId } from '@/lib/nostrId';
import { hasNoteFormatting } from '@/lib/noteFormatting';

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
  reply?: NostrEvent | ExternalReplyRoot;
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

/**
 * The same for an answer to an Ankh record, which is named by its URI, as
 * anything that isn't on Nostr is. A comment on Ankh may itself be in a thread
 * that starts elsewhere, even at a Nostr event, and then the answer is in that
 * thread too, so whoever reads it finds the answer.
 */
async function resolveRecordScope(nostr: ReturnType<typeof useNostr>['nostr'], record: AnkhRecord): Promise<ReplyScope> {
  const parent = new URL(uriOf(record));
  const comment = asComment(record);
  const first = comment && (comment.ancestors[0] ?? comment.parent);
  if (!first) return { root: parent };

  const target = nostrTargetOf(first);
  if (!target) {
    const root = externalOfUri(first);
    return root ? { root, reply: parent } : { root: parent };
  }

  const addr = target.type === 'addr' ? target.addr : target.type === 'person' ? { kind: 0, pubkey: target.pubkey, identifier: '' } : undefined;
  const [event] = await nostr.query([
    target.type === 'event'
      ? { ids: [target.id], limit: 1 }
      : { kinds: [addr!.kind], authors: [addr!.pubkey], ...(NKinds.addressable(addr!.kind) ? { '#d': [addr!.identifier] } : {}), limit: 1 },
  ], { signal: AbortSignal.timeout(5000) }).catch(() => []);
  if (event) return { ...resolveReplyScope(event), reply: parent };
  if (addr) {
    return {
      root: parent,
      reply: parent,
      rootTags: [nip22RefTag('A', `${addr.kind}:${addr.pubkey}:${addr.identifier}`), ['K', String(addr.kind)], ['P', addr.pubkey]],
    };
  }
  // Without the event its kind isn't known, which its tags need.
  return { root: parent };
}

interface NostrComposeBoxProps extends ComposeLayoutProps {
  onSuccess?: () => void;
  replyTo?: NostrEvent | AnkhRecord | ExternalReplyRoot;
  quotedEvent?: NostrEvent;
  canSwitch?: boolean;
}

/** Ditto's composer, writing Nostr events. */
export function NostrComposeBox({ onSuccess, replyTo, quotedEvent, canSwitch = true, ...layout }: NostrComposeBoxProps) {
  const { user, metadata, imeta: userImeta, event: userEvent, isLoading: isProfileLoading } = useCurrentUserProfile();
  const avatarShape = getAvatarShape(metadata);
  const userProfileUrl = useProfileUrl(user?.pubkey ?? '', metadata);
  // NIP-24 birthday — the current user's own avatar wears a party hat all day.
  const isUserBirthday = useMemo(
    () => isBirthdayToday(parseBirthdayFromContent(userEvent?.content)),
    [userEvent?.content],
  );
  const { nostr } = useNostr();
  const scopeOf = async (target: NostrEvent | AnkhRecord | ExternalReplyRoot): Promise<ReplyScope> =>
    isRecord(target) ? resolveRecordScope(nostr, target) : resolveReplyScope(target);
  const { mutateAsync: createEvent, isPending } = useNostrPublish();
  const { mutateAsync: postComment, isPending: isCommentPending } = usePostComment();
  const { mutateAsync: uploadFile } = useUploadFile();
  const { feedSettings } = useFeedSettings();
  const customEmojisEnabled = feedSettings.showCustomEmojis !== false;
  const { emojis: allCustomEmojis } = useCustomEmojis();
  const customEmojis = useMemo(() => customEmojisEnabled ? allCustomEmojis : [], [customEmojisEnabled, allCustomEmojis]);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const intl = useIntl();
  const { config } = useAppContext();
  const imageQuality = config.imageQuality;

  /** Maps uploaded file URLs to their NIP-94 tags (grouped per upload). */
  const [uploadedFileGroups, setUploadedFileGroups] = useState<Map<string, string[][]>>(new Map());
  /** Maps .xdc URLs to their generated webxdc UUIDs. */
  const [webxdcUuids, setWebxdcUuids] = useState<Map<string, string>>(new Map());
  /** Maps .xdc URLs to extracted metadata (name + icon URL). */
  const [webxdcMetas, setWebxdcMetas] = useState<Map<string, WebxdcMeta>>(new Map());
  const handleReset = useCallback(() => {
    setUploadedFileGroups(new Map());
    setWebxdcUuids(new Map());
    setWebxdcMetas(new Map());
  }, []);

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
    if (replyTo) return `compose-draft:reply:${isRecord(replyTo) ? uriOf(replyTo) : replyTo.id}`;
    if (quotedEvent) return `compose-draft:quote:${quotedEvent.id}`;
    return 'compose-draft:new';
  }, [replyTo, quotedEvent]);

  /** Whether a preview would show more than the text: embeds, media, files, mentions, custom emojis or formatting. */
  const isPreviewable = useCallback((content: string): boolean => {
    // Posts and addresses that show embedded, with or without `nostr:`, and people's names.
    for (const match of content.matchAll(/\b(?:nevent1|note1|naddr1)[023456789acdefghjklmnpqrstuvwxyz]+\b/g)) {
      try {
        nip19.decode(match[0]);
        return true;
      } catch {
        // Invalid bech32, skip
      }
    }
    if (/nostr:(npub1|nprofile1)[023456789acdefghjklmnpqrstuvwxyz]+/.test(content)) return true;
    // Every link shows as something: a preview card, media, or a file card.
    if (/https?:\/\/[^\s]+/.test(content)) return true;
    if (webxdcUuids.size > 0) return true;
    // BUD-10 blossom: media URIs
    if (extractBlossomUris(content).some(({ uri }) => /^(?:image|video|audio)\//.test(mimeFromExt(uri.ext)))) return true;
    if (hasNoteFormatting(content)) return true;
    const shortcodes = new Set(customEmojis.map((e) => e.shortcode));
    return [...content.matchAll(/:([a-zA-Z0-9_-]+):/g)].some((m) => shortcodes.has(m[1]));
  }, [customEmojis, webxdcUuids]);

  // Include quoted event if provided.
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
  // Create mock event for preview
  const renderPreview = useCallback((content: string) => {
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
    
    const event: NostrEvent = {
      id: 'preview',
      pubkey: user.pubkey,
      content: content.trim(),
      created_at: Math.floor(Date.now() / 1000),
      kind: 1,
      tags,
      sig: '',
    };
    return <NoteContent event={event} className="text-foreground" />;
  }, [user, customEmojis, uploadedFileGroups, webxdcUuids, webxdcMetas]);

  const handleAttach = useCallback(async (file: File, onStage: (stage: AttachmentStage) => void): Promise<string> => {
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
      onStage({ step: 'preparing' });
      uploadableFile = (await resizeImage(uploadableFile)).file;
    }

    // Videos are compressed first, which also yields their metadata and poster.
    let videoMeta: FileMeta | undefined;
    if (fileCategory(mime) === 'video') {
      let lastPercent = 0;
      onStage({ step: 'compressing', progress: 0 });
      const prepared = await prepareVideo(uploadableFile, {
        onProgress: (progress) => {
          const percent = Math.floor(progress * 100);
          if (percent === lastPercent) return;
          lastPercent = percent;
          onStage({ step: 'compressing', progress });
        },
      });
      uploadableFile = prepared.file;
      videoMeta = prepared.meta;
    }

    onStage({ step: 'uploading' });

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
    return url;
  }, [uploadFile, imageQuality]);

  /** Upload a recording and publish it as kind 1222 or 1244. */
  const handleVoice = async (recording: VoiceRecording): Promise<boolean> => {
    let audioUrl: string;
    let imetaTag: string[];

    // Recording and uploading fail for their own reasons (no audio captured,
    // Blossom rejected the blob) and mustn't be reported as a publish failure.
    try {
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
        duration: UPLOAD_ERROR_TOAST_MS,
        variant: 'destructive',
      });
      return false;
    }

    try {
      if (replyTo) {
        // Every voice reply is a NIP-22 voice comment (kind 1244), whatever it
        // replies to — postComment handles the root scope, the rebroadcast,
        // and inserting it into the open thread.
        await postComment({
          ...await scopeOf(replyTo),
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
      return false;
    }

    notificationSuccess();
    toast({
      title: intl.formatMessage({ id: 'compose.voiceSent', defaultMessage: 'Voice message sent!' }),
      description: intl.formatMessage({ id: 'compose.voiceSentDescription', defaultMessage: 'Your voice message has been published.' }),
    });
    return true;
  };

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

  const handlePublish: ComposeNetwork['publish'] = async ({ content, spoiler, spoilerText }) => {
    if (!user) return false;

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
      let finalContent = canonicalizeLinks(content);
      if (quotedEvent && quotedEventNip19) {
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
      if (spoiler) {
        tags.push(['content-warning', spoilerText || '']);
        tags.push(['L', 'content-warning']);
        if (spoilerText) {
          tags.push(['l', spoilerText, 'content-warning']);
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
        const scope = await scopeOf(replyTo);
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
      return false;
    }

    try {
      // Rebroadcast the quoted event alongside the new note (best-effort).
      // Reply targets are rebroadcast inside usePostComment.
      if (quotedEvent) {
        rebroadcastEvent(nostr, quotedEvent);
      }
      if (replyTo) {
        // Show the reply in the open thread right away. Keying off `replyTo.id`
        // alone isn't enough: reply lists are keyed by the thread ROOT, so
        // replying to a sub-reply would miss the query being displayed.
        insertReplyIntoThreads(queryClient, published, threadRoot);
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
    return true;
  };

  const handlePoll: ComposeNetwork['publishPoll'] = async ({ question, options, multiple, days }) => {
    const finalContent = canonicalizeLinks(question);
    const tags: string[][] = [];
    for (const opt of options) {
      tags.push(['option', opt.id, opt.label]);
    }
    tags.push(['polltype', multiple ? 'multiplechoice' : 'singlechoice']);
    if (days > 0) {
      tags.push(['endsAt', String(Math.floor(Date.now() / 1000) + days * 86_400)]);
    }

    // NIP-92: imeta for every attachment in the content.
    tags.push(...buildImetaTags(finalContent, uploadedFileGroups, webxdcUuids, webxdcMetas));

    tags.push(['alt', `Poll: ${finalContent}`]);

    try {
      await createEvent({ kind: 1068, content: finalContent, tags });
    } catch (error) {
      console.error('Failed to publish poll:', error);
      showPublishErrorToast(error);
      return false;
    }

    notificationSuccess();
    toast({ title: intl.formatMessage({ id: 'compose.toast.pollPublished', defaultMessage: 'Poll published!' }) });
    return true;
  };

  const avatar = user && (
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
  );

  return (
    <ComposeView
      {...layout}
      network={{
        canPost: !!user,
        avatar,
        draftKey,
        canPoll: !replyTo,
        canSwitch,
        spoilerReason: true,
        isPending: isPending || isCommentPending,
        isPollPending: isPending,
        isPreviewable,
        renderPreview,
        quote: quotedEvent && <EmbeddedPost event={quotedEvent} />,
        renderMentions: (props) => <MentionAutocomplete {...props} />,
        attach: handleAttach,
        publish: handlePublish,
        publishPoll: handlePoll,
        publishVoice: handleVoice,
        onReset: handleReset,
        onSuccess,
      }}
    />
  );
}
