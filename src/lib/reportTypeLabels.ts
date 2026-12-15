import { defineMessages, type MessageDescriptor } from 'react-intl';

import type { ReportType } from '@/lib/report';

/** Localized labels for the NIP-56 report types. */
export const REPORT_TYPE_LABELS: Record<ReportType, MessageDescriptor> = defineMessages({
  nudity: { id: 'reportContent.type.nudity', defaultMessage: 'Nudity' },
  malware: { id: 'reportContent.type.malware', defaultMessage: 'Malware' },
  profanity: { id: 'reportContent.type.profanity', defaultMessage: 'Hateful speech' },
  illegal: { id: 'reportContent.type.illegal', defaultMessage: 'Illegal content' },
  spam: { id: 'reportContent.type.spam', defaultMessage: 'Spam' },
  impersonation: { id: 'reportContent.type.impersonation', defaultMessage: 'Impersonation' },
  other: { id: 'reportContent.type.other', defaultMessage: 'Other' },
});
