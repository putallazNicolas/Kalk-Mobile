import type { CoachClient } from '@gym/core';

import { previewCoachClient } from './preview';
import { useCoach } from './CoachProvider';

/**
 * The coach client of the app (the one of `CoachProvider`, which tests inject). The web demo of the
 * assign screens (`?coachdemo=`) answers with its own fake instead.
 */
export function useCoachClient(): CoachClient {
  const { client } = useCoach();
  return previewCoachClient ?? client;
}
