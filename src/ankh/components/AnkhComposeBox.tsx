// Ditto's composer, writing Ankh records: posts, comments, quotes, polls and
// edits. What's answered or quoted may be on Ankh, on Nostr, or a web page.

import { uriOf, type AnkhRecord, type Body } from '@ankh-protocol/ankh/record';
import type { NostrEvent } from '@nostrify/nostrify';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import type { AttachmentStage } from '@/components/AttachmentProgress';
import { ComposeView, MAX_CHARS, type ComposeLayoutProps, type ComposeNetwork, type VoiceRecording } from '@/components/ComposeView';
import { EmbeddedPost } from '@/components/EmbeddedPost';
import { ToastAction } from '@/components/ui/toast';
import { useAppContext } from '@/hooks/useAppContext';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useCustomEmojis } from '@/hooks/useCustomEmojis';
import { fetchLinkPreview } from '@/hooks/useLinkPreview';
import { toast } from '@/hooks/useToast';
import { notificationSuccess } from '@/lib/haptics';
import { describePublishError } from '@/lib/publishError';
import { stripTrackingParamsInText } from '@/lib/trackingParams';

import { useAnkhUser } from '../hooks/useAnkh';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { useAnkhProfile } from '../hooks/useAnkhRecords';
import { useNostrCopying, type Posted } from '../hooks/useNostrAccount';
import { asText, type EmojiBody, type MediaBody, type RefBody } from '../lib/bodies';
import { firstLink, postBody, type Written } from '../lib/compose';
import { describeAnkhError } from '../lib/errors';
import { ankhPath, personPath, shortIdentity } from '../lib/paths';
import { isRecord, type SubjectSource } from '../lib/subject';
import { AnkhMedia } from './AnkhMedia';
import { AnkhMentionAutocomplete } from './AnkhMentionAutocomplete';
import { AnkhAvatar } from './AnkhPerson';
import { AnkhQuote } from './AnkhRecordCard';
import { AnkhText } from './AnkhText';

const DAY_MS = 24 * 60 * 60_000;
/** How long a post waits for the preview of a page it links. */
const PREVIEW_MS = 4000;
const MAX_TITLE = 256;
const MAX_SUMMARY = 1000;
const MAX_MEDIA = 20;

/** What the text alone doesn't say: whom its `@names` are, and what its URLs of files are. Kept with the draft. */
interface Extras {
  picked: [string, string][];
  media: [string, MediaBody][];
}

const NOTHING: Extras = { picked: [], media: [] };
const extrasKey = (draftKey: string) => `${draftKey}:ankh`;

function readExtras(draftKey: string): Extras {
  try {
    const kept = JSON.parse(localStorage.getItem(extrasKey(draftKey)) ?? 'null') as Partial<Extras> | null;
    return { picked: Array.isArray(kept?.picked) ? kept.picked : [], media: Array.isArray(kept?.media) ? kept.media : [] };
  } catch {
    return NOTHING;
  }
}

/** Takes the URLs that stand for files out of the text, and gives the files in the order they were in it. */
function takeMedia(content: string, known: readonly [string, MediaBody][]): { text: string; media: MediaBody[] } {
  const found = known.map(([url, body]) => ({ url, body, at: content.indexOf(url) })).filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at).slice(0, MAX_MEDIA);
  let text = content;
  for (const { url } of found) text = text.replace(url, '');
  return { text: found.length > 0 ? text.replace(/[^\S\n]+$/gmu, '').replace(/\n{3,}/gu, '\n\n').trim() : text.trim(), media: found.map(({ body }) => body) };
}

/** The names and files of a post that's being changed, as if they had just been put in. */
function extrasOf(record: AnkhRecord): Extras {
  const text = asText(record);
  const points = [...(text?.content ?? '')];
  const facets = Array.isArray(record.body.facets) ? (record.body.facets as unknown as { start: number; end: number; feature?: { variant: string; uri: string } }[]) : [];
  return {
    picked: facets.flatMap((f): [string, string][] => (f.feature?.variant === 'mention' ? [[points.slice(f.start, f.end).join(''), f.feature.uri]] : [])),
    media: (text?.media ?? []).map((m) => [m.url, m]),
  };
}

const contentOf = (record: AnkhRecord): string => [asText(record)?.content, ...(asText(record)?.media ?? []).map((m) => m.url)].filter(Boolean).join('\n');

/** What an edit writes anew. The rest of the body stays as it was. */
const WRITTEN_FIELDS = ['content', 'facets', 'topics', 'labels', 'media', 'emojis'];

function targetKey(target: SubjectSource): string {
  if (target instanceof URL) return `url:${target.href}`;
  if (typeof target === 'string') return `ext:${target}`;
  return isRecord(target) ? uriOf(target) : target.id;
}

interface AnkhComposeBoxProps extends ComposeLayoutProps {
  onSuccess?: () => void;
  replyTo?: SubjectSource;
  quoted?: AnkhRecord | NostrEvent;
  /** A post of one's own to change. */
  edit?: AnkhRecord;
  /** Someone on Ankh to start the text with. */
  mention?: string;
}

export function AnkhComposeBox({ onSuccess, replyTo, quoted, edit, mention, ...layout }: AnkhComposeBoxProps) {
  const intl = useIntl();
  const client = useQueryClient();
  const { config } = useAppContext();
  const { me } = useAnkhUser();
  const { user } = useCurrentUser();
  const { emojis: customEmojis } = useCustomEmojis();
  const { about, attach, attachCopy, customEmoji, post, comment, poll, edit: change } = useAnkhActions();
  const { copies, copy } = useNostrCopying();
  const [isPending, setIsPending] = useState(false);
  // A post keeps its text, so someone without a name is called by their identity in it.
  const { profile: mentioned } = useAnkhProfile(mention);
  const mentionText = `@${mentioned.name?.trim() || (mention ? shortIdentity(mention) : '')}`;

  // The same as Nostr's for the same thing, so that switching networks keeps the text.
  const draftKey = edit ? `compose-draft:edit:${uriOf(edit)}`
    : replyTo ? `compose-draft:${typeof replyTo === 'string' || replyTo instanceof URL ? '' : 'reply:'}${targetKey(replyTo)}`
      : quoted ? `compose-draft:quote:${targetKey(quoted)}` : 'compose-draft:new';

  const [extras, setExtras] = useState<Extras>(() => {
    if (edit) return extrasOf(edit);
    const kept = readExtras(draftKey);
    return mention ? { ...kept, picked: [...kept.picked.filter(([n]) => n !== mentionText), [mentionText, mention]] } : kept;
  });
  const keep = useCallback((next: (before: Extras) => Extras) => setExtras((before) => {
    const after = next(before);
    if (!edit) {
      try {
        localStorage.setItem(extrasKey(draftKey), JSON.stringify(after));
      } catch {
        // Then they're only there until the page is left.
      }
    }
    return after;
  }), [draftKey, edit]);
  const reset = useCallback(() => {
    setExtras(NOTHING);
    try {
      localStorage.removeItem(extrasKey(draftKey));
    } catch {
      // There's nothing to remove.
    }
  }, [draftKey]);

  const names = useRef(extras.picked);
  names.current = extras.picked;
  const pick = useCallback((name: string, uri: string): string => {
    const taken = new Map(names.current).get(`@${name}`);
    // Two people of one name in a post each need a text of their own.
    const text = taken && taken !== uri ? `@${name} (${uri.slice(-4)})` : `@${name}`;
    keep((e) => ({ ...e, picked: [...e.picked.filter(([n]) => n !== text), [text, uri]] }));
    return text;
  }, [keep]);

  const keepMedia = useCallback((body: MediaBody): string => {
    keep((e) => ({ ...e, media: [...e.media.filter(([url]) => url !== body.url), [body.url, body]] }));
    return body.url;
  }, [keep]);
  const large = config.imageQuality !== 'compressed';
  const attachPicture = useCallback(
    async (file: File, onStage: (stage: AttachmentStage) => void) => keepMedia(await attach(file, { large, onStage })),
    [attach, keepMedia, large],
  );
  const attachPicked = useCallback(async (url: string) => keepMedia(await attachCopy(url)), [attachCopy, keepMedia]);

  const isPreviewable = useCallback((content: string): boolean => {
    const { text, media } = takeMedia(content, extras.media);
    return media.length > 0 || Array.isArray(postBody({ text, picked: new Map(extras.picked) }).facets);
  }, [extras]);
  const renderPreview = useCallback((content: string) => {
    const { text, media } = takeMedia(content, extras.media);
    return (
      <>
        <AnkhText body={postBody({ text, picked: new Map(extras.picked) })} className="text-foreground" />
        {media.length > 0 && <AnkhMedia media={media} />}
      </>
    );
  }, [extras]);

  /** The page that the text links, as its site describes it, if that's quick to find out. */
  const previewOf = async (text: string): Promise<RefBody | undefined> => {
    const uri = firstLink(text);
    if (!uri) return undefined;
    const page = await fetchLinkPreview(uri, config.linkPreviewUrl, AbortSignal.timeout(PREVIEW_MS)).catch(() => null);
    const title = page?.title?.trim();
    if (!title) return undefined;
    const picture = page?.thumbnail_url
      ? await Promise.race([attachCopy(page.thumbnail_url), new Promise<undefined>((done) => setTimeout(done, PREVIEW_MS))]).catch(() => undefined)
      : undefined;
    const { variant: _variant, ...image } = picture?.variant === 'image' ? picture : { variant: undefined };
    const summary = page?.author_name?.trim();
    return {
      uri,
      title: [...title].slice(0, MAX_TITLE).join(''),
      ...(summary ? { summary: [...summary].slice(0, MAX_SUMMARY).join('') } : {}),
      ...('cid' in image ? { image } : {}),
    };
  };

  /** Custom emoji that the text names, uploaded. One that can't be stays as its name. */
  const emojisIn = async (text: string): Promise<EmojiBody[]> => {
    const used = customEmojis.filter((e) => text.includes(`:${e.shortcode}:`));
    const found = await Promise.allSettled(used.map((e) => customEmoji(e.shortcode, e.url)));
    return found.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []));
  };

  /** Publishes, and says how it went. */
  const run = async (act: () => Promise<{ record: AnkhRecord; title: string; description: string }>): Promise<boolean> => {
    setIsPending(true);
    try {
      const { record, title, description } = await act();
      notificationSuccess();
      toast({
        title,
        description,
        action: (
          <ToastAction altText={intl.formatMessage({ id: 'compose.toast.viewPost', defaultMessage: 'View post' })} asChild>
            <Link to={ankhPath(uriOf(record))!}><FormattedMessage id="compose.toast.view" defaultMessage="View" /></Link>
          </ToastAction>
        ),
      });
      return true;
    } catch (e) {
      toast({ title: describeAnkhError(intl, e), variant: 'destructive' });
      return false;
    } finally {
      setIsPending(false);
    }
  };

  /** Copies what was posted to Nostr. The post is out, so nothing waits for it, but the user hears if it fails. */
  const copyToNostr = (posted: Posted): void => {
    copy(posted).catch((e: unknown) => {
      console.error('Failed to copy a post to Nostr:', e);
      const { description, values } = describePublishError(e);
      toast({
        title: intl.formatMessage({ id: 'ankh.copy.failed', defaultMessage: 'Posted on Ankh, but not on Nostr' }),
        description: intl.formatMessage(description, values),
        variant: 'destructive',
        action: (
          <ToastAction altText={intl.formatMessage({ id: 'ankh.copy.retry', defaultMessage: 'Try again' })} onClick={() => copyToNostr(posted)}>
            <FormattedMessage id="ankh.copy.retry" defaultMessage="Try again" />
          </ToastAction>
        ),
      });
    });
  };

  /** Publishes something new, as an answer or a post of its own. */
  const send = async (written: Written, voice?: VoiceRecording): Promise<AnkhRecord> => {
    const record = await (replyTo ? comment(about(replyTo), written) : post(written));
    if (copies) copyToNostr({ record, written, replyTo, quoted, voice });
    return record;
  };

  const publish: ComposeNetwork['publish'] = ({ content, spoiler }) => run(async () => {
    const { text: raw, media } = takeMedia(content, extras.media);
    const text = config.stripTrackingParams === false ? raw : stripTrackingParamsInText(raw, new Set());
    const [emojis, preview] = await Promise.all([emojisIn(text), media.length === 0 && !quoted && !edit ? previewOf(text) : undefined]);
    const labels = [...(edit ? (asText(edit)?.labels ?? []).filter((l) => l !== 'sensitive') : []), ...(spoiler ? ['sensitive'] : [])];
    const written: Written = {
      text, picked: new Map(extras.picked), media: media as unknown as Body[], emojis, labels, preview,
      ...(quoted ? { quote: about(quoted) } : {}),
    };
    const title = intl.formatMessage({ id: 'compose.toast.posted', defaultMessage: 'Posted!' });

    if (edit) {
      const { mentions, ...body } = postBody(written);
      const rest = Object.fromEntries(Object.entries(edit.body).filter(([name]) => !WRITTEN_FIELDS.includes(name)));
      const all = [...new Set([...(asText(edit)?.mentions ?? []), ...((mentions as string[] | undefined) ?? [])])];
      const record = await change(edit, { ...rest, ...body, ...(all.length > 0 ? { mentions: all } : {}) } as Body);
      return { record, title: intl.formatMessage({ id: 'ankh.compose.saved', defaultMessage: 'Saved!' }), description: intl.formatMessage({ id: 'ankh.compose.savedDescription', defaultMessage: 'Your post has been changed.' }) };
    }
    const record = await send(written);
    if (replyTo && !isRecord(replyTo)) void client.invalidateQueries({ queryKey: ['ankh', 'stats', about(replyTo).uri] });
    return {
      record,
      title,
      description: replyTo
        ? intl.formatMessage({ id: 'compose.toast.replyPublished', defaultMessage: 'Your reply has been published.' })
        : quoted
          ? intl.formatMessage({ id: 'compose.toast.quotePublished', defaultMessage: 'Your quote has been published.' })
          : intl.formatMessage({ id: 'compose.toast.notePublished', defaultMessage: 'Your note has been published.' }),
    };
  });

  const publishPoll: ComposeNetwork['publishPoll'] = ({ question, options, multiple, days }) => run(async () => {
    const { text, media } = takeMedia(question, extras.media);
    const answers = [...new Set(options.map((o) => o.label))];
    const end = days > 0 ? new Date(Date.now() + days * DAY_MS).toISOString() : undefined;
    const record = await poll(text, answers, multiple ? answers.length : 1, end, media as unknown as Body[]);
    return {
      record,
      title: intl.formatMessage({ id: 'compose.toast.pollPublished', defaultMessage: 'Poll published!' }),
      description: copies ? intl.formatMessage({ id: 'ankh.copy.noPolls', defaultMessage: "It's only on Ankh: polls aren't copied to Nostr." }) : '',
    };
  });

  const publishVoice = (voice: VoiceRecording) => run(async () => {
    const { blob, mimeType, duration } = voice;
    const type = mimeType.split(';')[0];
    const sound = await attach(new File([blob], 'voice', { type }));
    // A recording's own header often doesn't say how long it is, but the recorder knows.
    const body = { ...sound, durationMs: Math.max(1, Math.round(duration * 1000)) };
    if (sound.variant === 'file') {
      const { name: _name, ...file } = sound;
      Object.assign(body, { ...file, variant: 'audio', name: undefined });
      delete (body as { name?: string }).name;
    }
    const record = await send({ text: '', media: [body as unknown as Body] }, voice);
    return {
      record,
      title: intl.formatMessage({ id: 'compose.voiceSent', defaultMessage: 'Voice message sent!' }),
      description: intl.formatMessage({ id: 'compose.voiceSentDescription', defaultMessage: 'Your voice message has been published.' }),
    };
  });

  const avatar = useMemo(() => me && (
    <Link to={personPath(me)} className="relative shrink-0 mt-0.5"><AnkhAvatar identity={me} className="size-12" /></Link>
  ), [me]);

  return (
    <ComposeView
      {...layout}
      {...(edit ? { initialContent: contentOf(edit) } : mention ? { initialContent: `${mentionText} ` } : {})}
      network={{
        canPost: !!me,
        avatar,
        draftKey,
        maxChars: edit ? Math.max(MAX_CHARS, contentOf(edit).length) : MAX_CHARS,
        canPoll: !replyTo && !quoted && !edit,
        // Nostr can't answer or quote what's on Ankh.
        canSwitch: !!user && !edit && !isRecord(quoted),
        initialSpoiler: !!edit && !!asText(edit)?.labels?.includes('sensitive'),
        isPending,
        isPollPending: isPending,
        submitLabel: edit ? <FormattedMessage id="common.save" defaultMessage="Save" /> : undefined,
        isPreviewable,
        renderPreview,
        quote: quoted && (isRecord(quoted) ? <AnkhQuote uri={uriOf(quoted)} /> : <EmbeddedPost event={quoted} />),
        renderMentions: (props) => <AnkhMentionAutocomplete {...props} pick={pick} />,
        attach: attachPicture,
        attachPicked,
        describeAttachError: (e) => describeAnkhError(intl, e),
        publish,
        publishPoll,
        publishVoice,
        onReset: reset,
        onSuccess,
      }}
    />
  );
}
