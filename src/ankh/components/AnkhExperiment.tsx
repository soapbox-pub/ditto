import { FormattedMessage } from 'react-intl';

/** Marks what's of Ankh as an experiment, wherever someone is about to join it. */
export function AnkhExperiment() {
  return <span className="whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"><FormattedMessage id="ankh.experiment" defaultMessage="Experimental" /></span>;
}
