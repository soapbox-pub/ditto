import { AlertCircle, ArrowLeft } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { useGoBack } from '@/hooks/useGoBack';

/** The page of one post, whichever protocol it's of. */
export function PostDetailShell({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) {
  const intl = useIntl();
  const goBack = useGoBack();

  return (
    <main className="">
      <div className="flex items-center gap-4 px-4 pt-4 pb-5">
        <button
          onClick={goBack}
          className="p-1.5 -ml-1.5 rounded-full hover:bg-secondary/60 transition-colors"
          aria-label={intl.formatMessage({ id: 'postDetail.goBack', defaultMessage: 'Go back' })}
        >
          <ArrowLeft className="size-5" />
        </button>
        <h1 className="text-xl font-bold">{title ?? intl.formatMessage({ id: 'postDetail.title.default', defaultMessage: 'Post Details' })}</h1>
      </div>

      {children}
    </main>
  );
}

/**
 * Threaded placeholder for an ancestor that couldn't be fetched, so the chain
 * doesn't silently cut off with no marker. Links to the event's own detail
 * page (which offers the "try another relay" retry) when we can build one.
 */
export function MissingAncestor({ to }: { to?: string }) {
  const body = (
    <div className="px-4 pt-3 pb-0">
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          <div className="inline-flex items-center justify-center size-10 rounded-full bg-muted/60 shrink-0">
            <AlertCircle className="size-5 text-muted-foreground" />
          </div>
          <div className="w-0.5 flex-1 mt-2 bg-foreground/20" />
        </div>
        <div className="flex-1 min-w-0 pb-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            <FormattedMessage
              id="postDetail.missingAncestor"
              defaultMessage="This post couldn't be loaded. It may be on a relay you're not connected to."
            />
            {to && (
              <>
                {" "}
                <span className="text-primary font-medium">
                  <FormattedMessage id="postDetail.viewPost" defaultMessage="View post" />
                </span>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );

  if (to) {
    return (
      <Link to={to} className="block hover:bg-secondary/30 transition-colors">
        {body}
      </Link>
    );
  }
  return body;
}
