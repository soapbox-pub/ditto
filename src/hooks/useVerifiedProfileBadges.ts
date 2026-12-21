import { useProfileBadges } from '@/hooks/useProfileBadges';
import { useVerifiedBadgeRefs } from '@/hooks/useVerifiedBadgeRefs';

/**
 * A user's profile badges, keeping only those whose kind 8 award was signed
 * by the badge's issuer and names the user (NIP-58). Anyone can list any
 * badge on their own profile badges event, so every place that shows
 * someone's badges goes through this. Badges are withheld until checked.
 */
export function useVerifiedProfileBadges(pubkey: string | undefined) {
  const { refs: listed, isLoading: listLoading } = useProfileBadges(pubkey);
  const { refs, isLoading: awardsLoading } = useVerifiedBadgeRefs(pubkey, listed);
  return { refs, isLoading: listLoading || awardsLoading };
}
