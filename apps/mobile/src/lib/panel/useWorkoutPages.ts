import type { CoachFailure, CoachWorkoutItem, CoachWorkoutsResponse } from '@gym/core';
import { useState } from 'react';

import { useCoach } from '../coach/CoachProvider';
import type { CoachLoad } from '../coach/useCoachLoad';

/** Workouts per page of the panel's list (the phone asks for the same). */
export const PANEL_WORKOUTS_PAGE = 20;

interface Extra {
  /** The first page these belong to: a reload of the first page drops them. */
  base: string;
  items: CoachWorkoutItem[];
  cursor?: string;
  hasMore: boolean;
}

/** The first page (loaded by the profile) plus the pages asked for with «Ver más entrenos». */
export function useWorkoutPages(studentId: string, first: CoachLoad<CoachWorkoutsResponse>) {
  const { client } = useCoach();
  const [extra, setExtra] = useState<Extra | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreFailure, setMoreFailure] = useState<CoachFailure | null>(null);
  const view = first.view;
  const base = view?.fetchedAt ?? '';
  const mine = extra && extra.base === base ? extra : null;
  const items = view ? [...view.data.workouts, ...(mine?.items ?? [])] : [];
  const hasMore = view ? (mine ? mine.hasMore : view.data.hasMore) : false;
  const cursor = mine ? mine.cursor : view?.data.cursor;

  async function loadMore() {
    if (busy || !cursor) return;
    setBusy(true);
    setMoreFailure(null);
    const res = await client.workouts(studentId, { limit: PANEL_WORKOUTS_PAGE, cursor });
    setBusy(false);
    if (!res.ok) return setMoreFailure(res.reason);
    setExtra({
      base,
      items: [...(mine?.items ?? []), ...res.value.workouts],
      ...(res.value.cursor ? { cursor: res.value.cursor } : {}),
      hasMore: res.value.hasMore,
    });
  }
  return { items, hasMore, busy, moreFailure, loadMore };
}
