import { createContext, useContext } from 'react';

import type { Protocol } from '@/ankh/accounts';

interface OnboardingContextValue {
  /** Signup on the main protocol, with the other one offered. */
  startSignup: () => void;
  /** The same, starting with the protocol that the user picked. */
  startSignupOn: (protocol: Protocol) => void;
  /** Signup for what needs a Nostr account. */
  startNostrSignup: () => void;
  /** Signup or first-run setup is on screen; the app behind it is only preloaded. */
  active: boolean;
}

export const OnboardingContext = createContext<OnboardingContextValue>({
  startSignup: () => {},
  startSignupOn: () => {},
  startNostrSignup: () => {},
  active: false,
});

/** Call `startSignup()` from anywhere to open the full-screen signup onboarding. */
export function useOnboarding() {
  return useContext(OnboardingContext);
}
