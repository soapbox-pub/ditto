import { lazy, Suspense, useState, useRef, useCallback, useMemo, useEffect, type ReactNode, type RefObject } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Paperclip, Smile, AlertTriangle, X, Loader2, Mic, Square, Sticker, BarChart3, Plus, ChevronLeft } from 'lucide-react';

import { NetworkSwitch } from '@/ankh/components/NetworkSwitch';
import { AttachmentProgress, type AttachmentStage } from '@/components/AttachmentProgress';
import { EmojiShortcodeAutocomplete } from '@/components/EmojiShortcodeAutocomplete';
import { GifPicker } from '@/components/GifPicker';
import { StickerPicker } from '@/components/StickerPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useCustomEmojis } from '@/hooks/useCustomEmojis';
import { useFeedSettings } from '@/hooks/useFeedSettings';
import { useInsertText } from '@/hooks/useInsertText';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useToast } from '@/hooks/useToast';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { formatTime } from '@/lib/formatTime';
import { describeUploadError, UPLOAD_ERROR_TOAST_MS } from '@/lib/uploadError';
import { cn } from '@/lib/utils';

/** Lazy-loaded EmojiPicker — keeps emoji-mart + its data out of the main bundle. */
const LazyEmojiPicker = lazy(() => import('@/components/EmojiPicker').then(m => ({ default: m.EmojiPicker })));

export const MAX_CHARS = 5000;

export type VoiceRecording = NonNullable<Awaited<ReturnType<ReturnType<typeof useVoiceRecorder>['stopRecording']>>>;

/** What was being written, for the composer that takes over when the user switches networks. */
export interface ComposeCarry {
  content?: string;
  expanded?: boolean;
  mode?: 'post' | 'poll';
}

/** What whoever renders a composer decides about it. */
export interface ComposeLayoutProps {
  placeholder?: string;
  compact?: boolean;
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
  /** Kept up to date with what's written, and started from if it has anything. */
  carry: RefObject<ComposeCarry>;
}

/** What a protocol's composer does with what's written. */
export interface ComposeNetwork {
  /** Whether someone is logged in to post as. */
  canPost: boolean;
  avatar?: ReactNode;
  /** Where the unfinished text is kept. Each target has its own. */
  draftKey: string;
  maxChars?: number;
  /** Not for replies. */
  canPoll: boolean;
  /** Not when changing a post. */
  canAttach?: boolean;
  /** Whether it could go to the other network as well. */
  canSwitch: boolean;
  /** Whether a spoiler can say what it's about. */
  spoilerReason?: boolean;
  initialSpoiler?: boolean;
  isPending: boolean;
  isPollPending: boolean;
  /** Overrides "Post!". */
  submitLabel?: ReactNode;
  /** Whether a preview would show more than the text does. */
  isPreviewable: (content: string) => boolean;
  renderPreview: (content: string) => ReactNode;
  /** The quoted post, below the text. */
  quote?: ReactNode;
  renderMentions: (props: { textareaRef: RefObject<HTMLTextAreaElement | null>; content: string; onInsertMention: (params: { start: number; end: number; replacement: string }) => void }) => ReactNode;
  /** Uploads a file, and gives the URL that stands for it in the text. */
  attach: (file: File, onStage: (stage: AttachmentStage) => void) => Promise<string>;
  /** Takes a GIF or sticker that was picked, and gives the URL that stands for it. The text shows it as picked if this is left out. */
  attachPicked?: (url: string) => Promise<string>;
  /** Why a file couldn't be attached, if the reasons aren't those of a Blossom server. */
  describeAttachError?: (error: unknown) => string;
  /** Each publishes, says how it went, and settles with whether it did. */
  publish: (post: { content: string; spoiler: boolean; spoilerText: string }) => Promise<boolean>;
  publishPoll: (poll: { question: string; options: { id: string; label: string }[]; multiple: boolean; days: number }) => Promise<boolean>;
  publishVoice: (recording: VoiceRecording) => Promise<boolean>;
  /** Everything was sent, so nothing of it is needed anymore. */
  onReset?: () => void;
  onSuccess?: () => void;
}

/** Short random ID for poll options. */
function pollOptionId(): string {
  return Math.random().toString(36).slice(2, 8);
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


/**
 * Ditto's composer: the text, its tools and its pickers. It's the same for
 * every protocol; `network` says what becomes of what's written.
 */
export function ComposeView({
  network,
  placeholder,
  compact = false,
  forceExpanded = false,
  hideAvatar = false,
  hideBorder = false,
  previewMode: controlledPreviewMode,
  onHasPreviewableContentChange,
  initialContent = '',
  initialFiles,
  initialMode = 'post',
  carry,
}: ComposeLayoutProps & { network: ComposeNetwork }) {
  const { canPost, avatar, draftKey, maxChars = MAX_CHARS, canPoll, spoilerReason, isPending, isPollPending, quote, onReset, onSuccess } = network;
  const canAttachNow = canPost && network.canAttach !== false;
  /** Files picked but not attached yet, in the order they were picked. */
  const [attaching, setAttaching] = useState<Map<string, { file: File; stage: AttachmentStage }>>(new Map());
  const { feedSettings } = useFeedSettings();
  const customEmojisEnabled = feedSettings.showCustomEmojis !== false;
  const { emojis: allCustomEmojis } = useCustomEmojis();
  const customEmojis = useMemo(() => customEmojisEnabled ? allCustomEmojis : [], [customEmojisEnabled, allCustomEmojis]);
  const { toast } = useToast();
  const intl = useIntl();
  const isMobile = useIsMobile();

  const [content, setContent] = useState(() => {
    if (carry.current.content !== undefined) return carry.current.content;
    if (initialContent) return initialContent;
    try {
      return localStorage.getItem(draftKey) ?? '';
    } catch {
      return '';
    }
  });
  const [expanded, setExpanded] = useState(carry.current.expanded ?? false);
  const [cwEnabled, setCwEnabled] = useState(network.initialSpoiler ?? false);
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
  const [mode, setMode] = useState<'post' | 'poll'>(carry.current.mode ?? initialMode);
  const [pollOptions, setPollOptions] = useState([
    { id: pollOptionId(), label: '' },
    { id: pollOptionId(), label: '' },
  ]);
  const [pollType, setPollType] = useState<'singlechoice' | 'multiplechoice'>('singlechoice');
  const [pollDuration, setPollDuration] = useState<7 | 3 | 1 | 0>(7);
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
    onReset?.();
    // Clear the auto-saved draft
    try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
  }, [initialMode, draftKey, onReset]);

  // Use controlled preview mode if provided, otherwise use internal state
  const previewMode = controlledPreviewMode !== undefined ? controlledPreviewMode : internalPreviewMode;

  // Auto-expand when a quote is provided or draft is restored
  useEffect(() => {
    if (quote || content) {
      setExpanded(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!quote]); // Only run on mount / quote change, not on every content change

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
  const remaining = maxChars - charCount;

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

  // What the other network's composer starts from, if the user switches to it.
  carry.current = { content, expanded, mode };

  const { isPreviewable } = network;
  const hasPreviewableContent = useMemo(() => !!content && isPreviewable(content), [content, isPreviewable]);

  // Notify parent of previewable content changes
  useEffect(() => {
    if (onHasPreviewableContentChange) {
      onHasPreviewableContentChange(hasPreviewableContent);
    }
  }, [hasPreviewableContent, onHasPreviewableContentChange]);

  const insertEmoji = useCallback((emoji: string) => {
    insertEmojiAtCursor(emoji);
    expand();
  }, [insertEmojiAtCursor, expand]);

  const describeRef = useRef(network.describeAttachError);
  describeRef.current = network.describeAttachError;
  /** Runs an upload with its progress shown, and puts its URL in the text. */
  const attachAs = useCallback(async (file: File, upload: (onStage: (stage: AttachmentStage) => void) => Promise<string>) => {
    const job = crypto.randomUUID();
    const setStage = (stage: AttachmentStage) => setAttaching((prev) => new Map(prev).set(job, { file, stage }));
    setStage({ step: 'uploading' });
    // Its progress shows in the expanded box.
    expand();
    try {
      const url = await upload(setStage);
      setContent((prev) => (prev ? prev + '\n' + url : url));
    } catch (error) {
      console.error('Failed to upload file:', error);
      toast({
        title: intl.formatMessage({ id: 'compose.uploadFailed', defaultMessage: 'Upload failed' }),
        description: describeRef.current?.(error) ?? describeUploadError(intl, error) ?? intl.formatMessage({ id: 'compose.uploadFailedDescription', defaultMessage: 'Could not upload file.' }),
        duration: UPLOAD_ERROR_TOAST_MS,
        variant: 'destructive',
      });
    } finally {
      setAttaching((prev) => {
        const next = new Map(prev);
        next.delete(job);
        return next;
      });
    }
  }, [expand, toast, intl]);

  const { attach, attachPicked } = network;
  const handleFileUpload = useCallback((file: File) => attachAs(file, (onStage) => attach(file, onStage)), [attachAs, attach]);

  /** Adds a GIF or sticker that was picked. */
  const handlePicked = (url: string) => {
    if (attachPicked) void attachAs(new File([], url.split(/[?#]/)[0].split('/').pop() || 'gif', { type: 'image/gif' }), () => attachPicked(url));
    else setContent((prev) => (prev ? prev + '\n' + url : url));
    setPickerOpen(false);
    expand();
    // Within the tap gesture, so iOS raises the keyboard again.
    textareaRef.current?.focus();
  };

  // Attach files handed in by the caller (e.g. a share into the PWA) once.
  const uploadedInitialFilesRef = useRef<File[] | undefined>(undefined);
  useEffect(() => {
    if (!canPost || !initialFiles?.length || uploadedInitialFilesRef.current === initialFiles) return;
    uploadedInitialFilesRef.current = initialFiles;
    for (const file of initialFiles) void handleFileUpload(file);
  }, [canPost, initialFiles, handleFileUpload]);

  const handlePaste = useCallback(async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    // Pasted files of any type upload as attachments; plain text pastes as usual.
    const files = Array.from(items)
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((file): file is File => !!file);
    if (files.length === 0 || !canAttachNow) return;
    e.preventDefault();
    await Promise.all(files.map((file) => handleFileUpload(file)));
  }, [canAttachNow, handleFileUpload]);

  /** Only react to drags carrying files, so dragging selected text around the textarea still works. */
  const isFileDrag = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');

  const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!canAttachNow || !isFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  }, [canAttachNow]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!canAttachNow || !isFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, [canAttachNow]);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!canAttachNow || !isFileDrag(e)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFile(false);
  }, [canAttachNow]);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (!canAttachNow || !isFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);

    Array.from(e.dataTransfer.files).forEach((file) => handleFileUpload(file));
  }, [canAttachNow, handleFileUpload]);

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

  /** Stop recording and send it as it is. */
  const handleStopAndPublishVoice = async () => {
    if (!canPost) return;
    setIsPublishingVoice(true);
    try {
      const recording = await voiceRecorder.stopRecording();
      if (recording && await network.publishVoice(recording)) onSuccess?.();
    } catch (error) {
      console.error('Failed to record voice message:', error);
      toast({
        title: intl.formatMessage({ id: 'compose.uploadFailed', defaultMessage: 'Upload failed' }),
        description: intl.formatMessage({ id: 'compose.voiceUploadFailedDescription', defaultMessage: 'Could not upload your voice message.' }),
        variant: 'destructive',
      });
    } finally {
      setIsPublishingVoice(false);
    }
  };

  const handleSubmit = async () => {
    // Posting now would leave out whatever is still uploading.
    if (!content.trim() || !canPost || isPending || charCount > maxChars || attaching.size > 0) return;
    if (!await network.publish({ content: content.trim(), spoiler: cwEnabled, spoilerText: cwText })) return;
    resetComposeState();
    onSuccess?.();
  };

  const handlePollSubmit = async () => {
    if (!isPollValid || !canPost || isPollPending) return;
    const options = pollOptions.filter((o) => o.label.trim()).map((o) => ({ ...o, label: o.label.trim() }));
    if (!await network.publishPoll({ question: content.trim(), options, multiple: pollType === 'multiplechoice', days: pollDuration })) return;
    resetComposeState();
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
  if (!canPost && compact) return null;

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
        {!hideAvatar && canPost && avatar}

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
              disabled={!canPost}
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
            {network.renderMentions({ textareaRef, content, onInsertMention: insertAtCursor })}
            <EmojiShortcodeAutocomplete
              textareaRef={textareaRef}
              content={content}
              onInsertEmoji={insertAtCursor}
            />
          </div>
        ) : (
          /* Preview mode - Show how post will look */
          !!content && (
            <div className="pt-2.5 pb-2 min-h-[100px] overflow-hidden motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
              <div className="text-lg opacity-85">{network.renderPreview(content)}</div>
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
            {spoilerReason ? (
              <Input
                value={cwText}
                onChange={(e) => setCwText(e.target.value)}
                placeholder={intl.formatMessage({ id: 'compose.cwPlaceholder', defaultMessage: 'Content warning reason (optional)' })}
                className="h-8 text-base md:text-sm bg-secondary/50 border-0 rounded-lg"
              />
            ) : (
              <span className="flex-1 text-sm text-muted-foreground"><FormattedMessage id="compose.spoilerOn" defaultMessage="Hidden until someone asks to see it" /></span>
            )}
            <button
              onClick={() => { setCwEnabled(false); setCwText(''); }}
              className="p-1 rounded-full text-muted-foreground hover:text-foreground transition-colors shrink-0"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* Quoted post preview */}
        {quote && <div className="mt-4 mb-3 overflow-hidden">{quote}</div>}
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
            <>
            {attaching.size > 0 && (
              <div className={cn('mt-3 space-y-2', forceExpanded && 'shrink-0')}>
                {[...attaching].map(([job, { file, stage }]) => (
                  <AttachmentProgress key={job} file={file} stage={stage} />
                ))}
              </div>
            )}
            <div className={cn("flex flex-wrap items-center justify-between gap-y-2 mt-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150", forceExpanded && "shrink-0")}>
              {/* Left: action icons */}
              <div className="flex items-center gap-1">
                {/* File upload */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={attaching.size > 0 || !canAttachNow}
                      className="p-2 rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all motion-safe:active:scale-90 disabled:opacity-40"
                    >
                      <Paperclip className="size-[18px]" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent><FormattedMessage id="compose.attachFile" defaultMessage="Attach file" /></TooltipContent>
                </Tooltip>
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
                {voiceRecorder.isSupported && network.canAttach !== false && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={handleStartRecording}
                        disabled={!canAttachNow}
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
                       disabled={!canPost}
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
                          disabled={!canPost}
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
                      {canPoll && (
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
              <div className="ml-auto flex items-center gap-2 sm:gap-3">
                {mode === 'post' && charCount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <CharRing count={charCount} max={maxChars} />
                    <span className={cn(
                      'text-xs tabular-nums',
                      remaining < 0 ? 'text-destructive font-semibold' : remaining < 500 ? 'text-amber-500' : 'text-muted-foreground max-sm:hidden',
                    )}>
                      {remaining}
                    </span>
                  </div>
                )}

                {network.canSwitch && <NetworkSwitch />}

                {mode === 'poll' ? (
                  <Button
                    onClick={handlePollSubmit}
                    disabled={!isPollValid || attaching.size > 0 || isPollPending || !canPost}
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
                    disabled={!content.trim() || attaching.size > 0 || isPending || !canPost || charCount > maxChars}
                    className="rounded-full px-5 font-bold transition-all motion-safe:active:scale-95"
                    size="sm"
                  >
                    {isPending
                      ? <FormattedMessage id="compose.posting" defaultMessage="Posting..." />
                      : network.submitLabel ?? <FormattedMessage id="compose.post" defaultMessage="Post!" />}
                  </Button>
                )}
              </div>
            </div>
            </>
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
                  onSelect={(emoji) => handlePicked(emoji.url)}
                />
              ) : (
                <GifPicker
                  autoFocus={!isMobile}
                  onSearchActiveChange={setGifSearchActive}
                  onSelect={(gif) => handlePicked(gif.url)}
                />
              )}
              </div>{/* end keyed tab content */}
            </div>{/* end viewport-capped height */}
        </div>
      )}

    </div>
  );
}
