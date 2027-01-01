import { profileName } from '@/lib/getDisplayName';
import { useState, useCallback, useMemo, useRef } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';
import * as nip19 from '@/lib/nip19';
import { useNostr } from '@nostrify/react';
import type { NostrEvent } from '@nostrify/nostrify';
import { uriOf, type AnkhRecord } from '@ankh-protocol/ankh/record';

import { useAnkhCopying, type PostedOnNostr } from '@/ankh/hooks/useAnkhCopying';
import { useFindNostrVersion } from '@/ankh/hooks/useNostrCopies';
import { newSlot } from '@/ankh/lib/compose';
import { describeAnkhError } from '@/ankh/lib/errors';
import { isRecord } from '@/ankh/lib/subject';

import { AvatarInitial } from '@/components/AvatarInitial';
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
import { rebroadcastEvent } from '@/lib/rebroadcastEvent';
import { resizeImage } from '@/lib/resizeImage';
import { describeUploadError, UPLOAD_ERROR_TOAST_MS } from '@/lib/uploadError';
import { type AttachmentStage } from '@/components/AttachmentProgress';
import { extractHashtags } from '@/lib/hashtag';
import { contentWarningTags, emojiTags, quoteOf } from '@/lib/noteTags';
import { stripTrackingParamsInText } from '@/lib/trackingParams';
import { resolveRecordScope, resolveReplyScope, type ExternalReplyRoot, type ReplyScope } from '@/lib/replyScope';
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

export type { ExternalReplyRoot };

interface NostrComposeBoxProps extends ComposeLayoutProps {
  onSuccess?: () => void;
  replyTo?: NostrEvent | AnkhRecord | ExternalReplyRoot;
  quotedEvent?: NostrEvent;
  /** Never copied to Ankh, as it wouldn't show there. */
  onlyNostr?: boolean;
}

/** Ditto's composer, writing Nostr events. */
export function NostrComposeBox({ onSuccess, replyTo, quotedEvent, onlyNostr, ...layout }: NostrComposeBoxProps) {
  const { user, metadata, imeta: userImeta, event: userEvent, isLoading: isProfileLoading } = useCurrentUserProfile();
  const avatarShape = getAvatarShape(metadata);
  const userProfileUrl = useProfileUrl(user?.pubkey ?? '', metadata);
  // NIP-24 birthday — the current user's own avatar wears a party hat all day.
  const isUserBirthday = useMemo(
    () => isBirthdayToday(parseBirthdayFromContent(userEvent?.content)),
    [userEvent?.content],
  );
  const { nostr } = useNostr();
  const findVersion = useFindNostrVersion();
  const scopeOf = async (target: NostrEvent | AnkhRecord | ExternalReplyRoot): Promise<ReplyScope> => {
    if (!isRecord(target)) return resolveReplyScope(target);
    // Whoever reads the same post on Nostr sees an answer to it only there.
    const version = await findVersion(target).catch(() => undefined);
    return version ? resolveReplyScope(version) : resolveRecordScope(nostr, target);
  };
  const ankh = useAnkhCopying();
  const copies = onlyNostr ? undefined : ankh.copies;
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
  /** The files themselves, by the same URLs, for a copy of the post on Ankh. */
  const files = useRef<ReadonlyMap<string, File>>(new Map());
  const handleReset = useCallback(() => {
    files.current = new Map();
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

  /** Copies what was posted to Ankh. Nothing waits for it: the post is out, and stays that way if this fails. */
  const copyToAnkh = (posted: PostedOnNostr): void => {
    ankh.copy(posted).catch((error: unknown) => {
      console.warn('Failed to copy a post to Ankh:', error);
      toast({
        title: intl.formatMessage({ id: 'compose.copy.failed', defaultMessage: 'Posted on Nostr, but not on Ankh' }),
        description: describeAnkhError(intl, error),
        action: (
          <ToastAction altText={intl.formatMessage({ id: 'ankh.copy.retry', defaultMessage: 'Try again' })} onClick={() => copyToAnkh(posted)}>
            <FormattedMessage id="ankh.copy.retry" defaultMessage="Try again" />
          </ToastAction>
        ),
      });
    });
  };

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

  // Create mock event for preview
  const renderPreview = useCallback((content: string) => {
    if (!user || !content) return null;
    
    const hashtags = extractHashtags(content);
    const tags: string[][] = hashtags.map((t) => ['t', t]);

    tags.push(...emojiTags(content, customEmojis));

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
    files.current = new Map(files.current).set(url, uploadableFile);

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

    let published: NostrEvent;
    try {
      if (replyTo) {
        // Every voice reply is a NIP-22 voice comment (kind 1244), whatever it
        // replies to — postComment handles the root scope, the rebroadcast,
        // and inserting it into the open thread.
        published = await postComment({
          ...await scopeOf(replyTo),
          content: audioUrl,
          tags: [imetaTag],
          kind: 1244,
        });
      } else {
        // Root voice message (kind 1222)
        published = await createEvent({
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
    if (copies) copyToAnkh({ event: published, text: '', files: new Map(), sensitive: false, replyTo, voice: recording, slot: newSlot() });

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
    const text = canonicalizeLinks(content);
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

      let finalContent = text;
      if (quotedEvent) {
        const { uri, tag } = quoteOf(quotedEvent);
        tags.push(tag);
        if (!finalContent.includes(uri)) finalContent += '\n\n' + uri;
      }

      if (spoiler) tags.push(...contentWarningTags(spoilerText));
      tags.push(...emojiTags(finalContent, customEmojis));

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
    if (copies) copyToAnkh({ event: published, text, files: files.current, sensitive: spoiler, replyTo, quoted: quotedEvent, slot: newSlot() });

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
    toast({
      title: intl.formatMessage({ id: 'compose.toast.pollPublished', defaultMessage: 'Poll published!' }),
      description: copies ? intl.formatMessage({ id: 'compose.copy.noPolls', defaultMessage: "It's only on Nostr: polls aren't copied to Ankh." }) : undefined,
    });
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
                  <AvatarInitial name={profileName(metadata)} id={user?.pubkey} />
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
