import { useState } from 'react';
import { defineMessages, FormattedMessage, useIntl, type MessageDescriptor } from 'react-intl';
import { AnkhReportDialog } from '@/ankh/components/AnkhReportDialog';
import { useAnkhUser } from '@/ankh/hooks/useAnkh';
import { nostrPersonUri, uriOfEvent } from '@/ankh/lib/subject';
import { AdaptiveDialog, AdaptiveDialogContent, AdaptiveDialogDescription, AdaptiveDialogTitle } from '@/components/AdaptiveDialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useQueryClient } from '@tanstack/react-query';
import { useNostrPublish } from '@/hooks/useNostrPublish';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { addReportedEvent } from '@/hooks/useReportedEvents';
import { toast } from '@/hooks/useToast';
import { REPORT_KIND, type ReportType } from '@/lib/report';
import type { NostrEvent } from '@nostrify/nostrify';

/** The menu sheet's close (vaul's 0.5s), which the post outlives. */
const HIDE_AFTER_CLOSE_MS = 500;

interface ReportEventProps {
  /** Report a specific post. */
  event: NostrEvent;
  pubkey?: never;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called when the dialog closes because it finished, not because it was dismissed. */
  onDone?: () => void;
}

interface ReportProfileProps {
  /** Report a user profile. */
  pubkey: string;
  event?: never;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called when the dialog closes because it finished, not because it was dismissed. */
  onDone?: () => void;
}

type ReportDialogProps = ReportEventProps | ReportProfileProps;

const messages = defineMessages({
  spamLabel: { id: 'reportDialog.type.spam.label', defaultMessage: 'Spam' },
  spamDescription: { id: 'reportDialog.type.spam.description', defaultMessage: 'Unsolicited or repetitive content' },
  nudityLabel: { id: 'reportDialog.type.nudity.label', defaultMessage: 'Nudity or sexual content' },
  nudityDescription: { id: 'reportDialog.type.nudity.description', defaultMessage: 'Depictions of nudity or pornography' },
  impersonationLabel: { id: 'reportDialog.type.impersonation.label', defaultMessage: 'Impersonation' },
  impersonationDescription: { id: 'reportDialog.type.impersonation.description', defaultMessage: 'Pretending to be someone else' },
  profanityLabel: { id: 'reportDialog.type.profanity.label', defaultMessage: 'Hateful speech' },
  profanityDescription: { id: 'reportDialog.type.profanity.description', defaultMessage: 'Profanity, hateful or abusive speech' },
  illegalLabel: { id: 'reportDialog.type.illegal.label', defaultMessage: 'Illegal content' },
  illegalDescription: { id: 'reportDialog.type.illegal.description', defaultMessage: 'Content that may be illegal in some jurisdictions' },
  malwareLabel: { id: 'reportDialog.type.malware.label', defaultMessage: 'Malware' },
  malwareDescription: { id: 'reportDialog.type.malware.description', defaultMessage: 'Virus, trojan horse, spyware, or ransomware' },
  otherLabel: { id: 'reportDialog.type.other.label', defaultMessage: 'Other' },
  otherDescription: { id: 'reportDialog.type.other.description', defaultMessage: 'Something else not listed above' },
});

const REPORT_TYPES: ReportReason<ReportType>[] = [
  { value: 'spam', label: messages.spamLabel, description: messages.spamDescription },
  { value: 'nudity', label: messages.nudityLabel, description: messages.nudityDescription },
  { value: 'impersonation', label: messages.impersonationLabel, description: messages.impersonationDescription },
  { value: 'profanity', label: messages.profanityLabel, description: messages.profanityDescription },
  { value: 'illegal', label: messages.illegalLabel, description: messages.illegalDescription },
  { value: 'malware', label: messages.malwareLabel, description: messages.malwareDescription },
  { value: 'other', label: messages.otherLabel, description: messages.otherDescription },
];

/** Reports to Nostr's relays, or to those who run Ankh's for someone who's only on Ankh. */
export function ReportDialog(props: ReportDialogProps) {
  const { user } = useCurrentUser();
  const { me } = useAnkhUser();
  if (user || !me) return <NostrReportDialog {...props} />;
  const uri = props.event ? uriOfEvent(props.event) : nostrPersonUri(props.pubkey);
  return <AnkhReportDialog subject={uri} isPerson={!props.event} open={props.open} onOpenChange={props.onOpenChange} onDone={props.onDone} />;
}

function NostrReportDialog({ event, pubkey, open, onOpenChange, onDone }: ReportDialogProps) {
  const intl = useIntl();
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const { mutateAsync: publishEvent, isPending } = useNostrPublish();

  const isProfileReport = !!pubkey;
  const targetPubkey = event?.pubkey ?? pubkey;

  const handleSubmit = async (reportType: ReportType, details: string) => {
    if (!user || !targetPubkey) return;

    try {
      const tags: string[][] = [['p', targetPubkey, reportType]];
      if (event) {
        tags.unshift(['e', event.id, reportType]);
      }

      await publishEvent({
        kind: REPORT_KIND,
        content: details,
        tags,
      });
      toast({
        title: intl.formatMessage({ id: 'reportDialog.submitted', defaultMessage: 'Report submitted' }),
        description: event
          ? intl.formatMessage({ id: 'reportDialog.submittedHidden', defaultMessage: "You won't see this post anymore." })
          : undefined,
      });
      onDone?.();
      onOpenChange(false);
      // A reported post is hidden everywhere. Wait out the sheet's close
      // first: the dialog lives inside the post's card, which goes with it.
      if (event) {
        const { pubkey: reporter } = user;
        const { id } = event;
        setTimeout(() => addReportedEvent(queryClient, reporter, id), HIDE_AFTER_CLOSE_MS);
      }
    } catch {
      toast({
        title: intl.formatMessage({ id: 'reportDialog.submitFailed', defaultMessage: 'Failed to submit report' }),
        variant: 'destructive',
      });
    }
  };

  return <ReportView isProfileReport={isProfileReport} reasons={REPORT_TYPES} isPending={isPending} onSubmit={handleSubmit} open={open} onOpenChange={onOpenChange} />;
}

export interface ReportReason<T extends string> {
  value: T;
  label: MessageDescriptor;
  description: MessageDescriptor;
}

interface ReportViewProps<T extends string> {
  isProfileReport: boolean;
  reasons: readonly ReportReason<T>[];
  isPending: boolean;
  onSubmit: (reason: T, details: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Asks what's wrong with a post or a person. Each protocol has its own reasons, and sends the report itself. */
export function ReportView<T extends string>({ isProfileReport, reasons, isPending, onSubmit, open, onOpenChange }: ReportViewProps<T>) {
  const intl = useIntl();
  const [reason, setReason] = useState<T | ''>('');
  const [details, setDetails] = useState('');

  return (
    <AdaptiveDialog open={open} onOpenChange={onOpenChange}>
      <AdaptiveDialogContent className="max-w-md max-h-[85dvh] rounded-2xl flex flex-col overflow-hidden" sheetClassName="gap-4 px-6 pt-3 pb-4">
        <AdaptiveDialogTitle>
          {isProfileReport ? (
            <FormattedMessage id="reportDialog.titleUser" defaultMessage="Report user" />
          ) : (
            <FormattedMessage id="reportDialog.titlePost" defaultMessage="Report post" />
          )}
        </AdaptiveDialogTitle>
        <AdaptiveDialogDescription className="text-sm text-muted-foreground">
          {isProfileReport ? (
            <FormattedMessage id="reportDialog.descriptionUser" defaultMessage="Select a reason for reporting this user." />
          ) : (
            <FormattedMessage id="reportDialog.descriptionPost" defaultMessage="Select a reason for reporting this post." />
          )}
        </AdaptiveDialogDescription>

        <div className="flex-1 overflow-y-auto min-h-0 -mx-6 px-6">
          {/* Rows bleed into the padding so their radios line up with the title.
              A reason's description shows once it's picked. */}
          <RadioGroup
            value={reason}
            onValueChange={(v) => setReason(v as T)}
            className="-mx-3 gap-0"
          >
            {reasons.map((type) => (
              <label
                key={type.value}
                className="flex items-start gap-3 rounded-lg px-3 py-2.5 cursor-pointer transition-colors can-hover:bg-secondary/60"
              >
                <RadioGroupItem value={type.value} className="mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <span className="text-sm font-medium"><FormattedMessage {...type.label} /></span>
                  {reason === type.value && (
                    <p className="text-xs text-muted-foreground mt-0.5 motion-safe:animate-in motion-safe:fade-in"><FormattedMessage {...type.description} /></p>
                  )}
                </div>
              </label>
            ))}
          </RadioGroup>

          <div className="mt-3 space-y-2 pb-1">
            <Label htmlFor="report-details" className="text-sm font-medium">
              <FormattedMessage id="reportDialog.details" defaultMessage="Additional details" />{' '}
              {reason !== 'other' && (
                <span className="text-muted-foreground font-normal">
                  <FormattedMessage id="reportDialog.optional" defaultMessage="(optional)" />
                </span>
              )}
            </Label>
            <Textarea
              id="report-details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder={intl.formatMessage({ id: 'reportDialog.detailsPlaceholder', defaultMessage: 'Provide additional context...' })}
              className="resize-none"
              rows={2}
            />
          </div>
        </div>

        <div className="flex gap-2 justify-end pt-2 shrink-0 max-sidebar:[&>*]:flex-1">
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            <FormattedMessage id="common.cancel" defaultMessage="Cancel" />
          </Button>
          <Button
            onClick={() => { if (reason) onSubmit(reason, details.trim()); }}
            disabled={!reason || isPending}
            className="bg-destructive text-destructive-foreground can-hover:bg-destructive/90"
          >
            {isPending ? (
              <FormattedMessage id="reportDialog.submitting" defaultMessage="Submitting..." />
            ) : (
              <FormattedMessage id="reportDialog.submit" defaultMessage="Submit Report" />
            )}
          </Button>
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
