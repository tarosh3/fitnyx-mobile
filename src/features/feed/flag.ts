import { useFeatureFlag } from '@/src/features/appConfig/store';

/**
 * Posts + feed are behind the remote flag `social_feed`: off in store builds
 * until the backend with /feed is deployed (an older one 404s), on in dev.
 */
export function useSocialFeed(): boolean {
  return useFeatureFlag('social_feed', __DEV__);
}
