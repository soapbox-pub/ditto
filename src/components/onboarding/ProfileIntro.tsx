import { FormattedMessage } from "react-intl";

import { IntroImage } from "@/components/IntroImage";

/** What signup says above the card that a new profile is filled in on, on either network. */
export function ProfileIntro() {
  return (
    <div className="flex items-center gap-4">
      <IntroImage src="/profile-intro.png" />
      <div className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight">
          <FormattedMessage id="onboarding.profile.title" defaultMessage="Set up your profile" />
        </h2>
        <p className="text-sm text-muted-foreground">
          <FormattedMessage id="onboarding.profile.description" defaultMessage="Tell people a bit about yourself. You can always change this later." />
        </p>
      </div>
    </div>
  );
}
