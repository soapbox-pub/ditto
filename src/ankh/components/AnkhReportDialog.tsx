// Tells those who run the relays, who alone get to see it, what's wrong with a
// record, a person, or something of another protocol.

import { useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';

import { ReportView, type ReportReason } from '@/components/ReportDialog';
import { toast } from '@/hooks/useToast';

import { AnkhEngineError } from '../engine';
import { useAnkhActions } from '../hooks/useAnkhActions';
import { describeAnkhError } from '../lib/errors';

const messages = defineMessages({
  spam: { id: 'reportDialog.type.spam.label', defaultMessage: 'Spam' },
  spamDescription: { id: 'reportDialog.type.spam.description', defaultMessage: 'Unsolicited or repetitive content' },
  harassment: { id: 'ankh.report.harassment', defaultMessage: 'Harassment or threats' },
  harassmentDescription: { id: 'ankh.report.harassment.description', defaultMessage: 'Abuse, threats, or going after someone' },
  illegal: { id: 'reportDialog.type.illegal.label', defaultMessage: 'Illegal content' },
  illegalDescription: { id: 'reportDialog.type.illegal.description', defaultMessage: 'Content that may be illegal in some jurisdictions' },
  scam: { id: 'ankh.report.scam', defaultMessage: 'Scam' },
  scamDescription: { id: 'ankh.report.scam.description', defaultMessage: 'Tries to get at money, keys or passwords' },
  hate: { id: 'ankh.report.hate', defaultMessage: 'Hate' },
  hateDescription: { id: 'ankh.report.hate.description', defaultMessage: 'Attacks people for what they are, such as their race, religion or sex' },
  violence: { id: 'ankh.report.violence', defaultMessage: 'Violence' },
  violenceDescription: { id: 'ankh.report.violence.description', defaultMessage: 'Threatens or calls for violence' },
  selfHarm: { id: 'ankh.report.selfHarm', defaultMessage: 'Suicide or self-harm' },
  selfHarmDescription: { id: 'ankh.report.selfHarm.description', defaultMessage: 'Encourages it, or shows that someone is at risk' },
  unlabeled: { id: 'ankh.report.unlabeled', defaultMessage: 'Missing a warning' },
  unlabeledDescription: { id: 'ankh.report.unlabeled.description', defaultMessage: 'Shows nudity, sex or injuries without saying so first' },
  sexualMinors: { id: 'ankh.report.sexualMinors', defaultMessage: 'Sexualizes minors' },
  sexualMinorsDescription: { id: 'ankh.report.sexualMinors.description', defaultMessage: 'Any sexual content that involves a child' },
  nonConsensual: { id: 'ankh.report.nonConsensual', defaultMessage: 'Intimate pictures without consent' },
  nonConsensualDescription: { id: 'ankh.report.nonConsensual.description', defaultMessage: "Shows someone naked or in a sexual act who didn't agree to it" },
  malware: { id: 'ankh.report.malware', defaultMessage: 'Malware' },
  malwareDescription: { id: 'ankh.report.malware.description', defaultMessage: 'Is or leads to software that does harm' },
  impersonation: { id: 'reportDialog.type.impersonation.label', defaultMessage: 'Impersonation' },
  impersonationDescription: { id: 'reportDialog.type.impersonation.description', defaultMessage: 'Pretending to be someone else' },
  other: { id: 'reportDialog.type.other.label', defaultMessage: 'Other' },
  otherDescription: { id: 'reportDialog.type.other.description', defaultMessage: 'Something else not listed above' },
});

/** The reasons that Ankh's reports can give (upstream's kinds/report.md). */
const REASONS: ReportReason<string>[] = [
  { value: 'spam', label: messages.spam, description: messages.spamDescription },
  { value: 'scam', label: messages.scam, description: messages.scamDescription },
  { value: 'harassment', label: messages.harassment, description: messages.harassmentDescription },
  { value: 'hate', label: messages.hate, description: messages.hateDescription },
  { value: 'violence', label: messages.violence, description: messages.violenceDescription },
  { value: 'self-harm', label: messages.selfHarm, description: messages.selfHarmDescription },
  { value: 'unlabeled', label: messages.unlabeled, description: messages.unlabeledDescription },
  { value: 'sexual-minors', label: messages.sexualMinors, description: messages.sexualMinorsDescription },
  { value: 'non-consensual', label: messages.nonConsensual, description: messages.nonConsensualDescription },
  { value: 'impersonation', label: messages.impersonation, description: messages.impersonationDescription },
  { value: 'malware', label: messages.malware, description: messages.malwareDescription },
  { value: 'illegal', label: messages.illegal, description: messages.illegalDescription },
  { value: 'other', label: messages.other, description: messages.otherDescription },
];

interface AnkhReportDialogProps {
  /** Its URI. */
  subject: string;
  /** The version of the record that's reported. */
  id?: string;
  isPerson?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called when the dialog closes because it finished, not because it was dismissed. */
  onDone?: () => void;
}

export function AnkhReportDialog({ subject, id, isPerson = false, open, onOpenChange, onDone }: AnkhReportDialogProps) {
  const intl = useIntl();
  const { report } = useAnkhActions();
  const [busy, setBusy] = useState(false);

  const send = async (reason: string, details: string) => {
    setBusy(true);
    try {
      await report(subject, id, reason, details);
      toast({ title: intl.formatMessage({ id: 'reportDialog.submitted', defaultMessage: 'Report submitted' }) });
      onDone?.();
      onOpenChange(false);
    } catch (e) {
      const nobody = e instanceof AnkhEngineError && e.code === 'no-operator';
      toast({
        title: nobody ? intl.formatMessage({ id: 'ankh.report.failed', defaultMessage: 'Your relays have nobody to report this to. You can mute them instead.' }) : describeAnkhError(intl, e),
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  return <ReportView isProfileReport={isPerson} reasons={REASONS} isPending={busy} onSubmit={(reason, details) => void send(reason, details)} open={open} onOpenChange={onOpenChange} />;
}
