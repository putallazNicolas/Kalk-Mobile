import { useCallback } from 'react';

import { useRepositories } from './DataProvider';
import { useFocusAsync } from './useFocusAsync';
import { useSettings } from './useSettings';

export interface AccessoryNames {
  /** Settings.accessoriesEnabled: off, no mark or filter shows anywhere (S9). */
  enabled: boolean;
  /** Names of these ids in accessory `order` (deleted ones included); [] when off. */
  namesOf: (ids: readonly string[] | undefined) => string[];
}

/** What the result screens need to draw an AccessoryMark (design/AC3). */
export function useAccessoryNames(): AccessoryNames {
  const repos = useRepositories();
  const { accessoriesEnabled: enabled } = useSettings();
  const { data } = useFocusAsync(() => repos.accessories.list({ includeDeleted: true }));
  const namesOf = useCallback(
    (ids: readonly string[] | undefined) => {
      if (!enabled || !ids || ids.length === 0 || !data) return [];
      return data.filter((a) => ids.includes(a.id)).map((a) => a.name);
    },
    [enabled, data],
  );
  return { enabled, namesOf };
}
