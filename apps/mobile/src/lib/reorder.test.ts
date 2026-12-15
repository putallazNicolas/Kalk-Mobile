import { describe, expect, it } from '@jest/globals';

import { reorderedIds, splitUnits, unitsOf } from './reorder';

const ex = (id: string, groupId?: string, done = false) => ({
  id,
  groupId,
  sets: [{ completed: done }],
});

describe('reorder by units', () => {
  it('a group is one unit', () => {
    const list = [ex('a'), ex('b', 'g'), ex('c', 'g'), ex('d')];
    expect(unitsOf(list).map((u) => u.map((e) => e.id))).toEqual([['a'], ['b', 'c'], ['d']]);
  });

  it('moves an exercise past a whole group, and a group as a block', () => {
    const list = [ex('a'), ex('b', 'g'), ex('c', 'g'), ex('d')];
    expect(reorderedIds(list, 'a', 1)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderedIds(list, 'c', -1)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderedIds(list, 'b', 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(reorderedIds(list, 'a', -1)).toBeNull();
    expect(reorderedIds(list, 'd', 1)).toBeNull();
  });

  it('a group with one member done is not finished: it never gets split to the top', () => {
    const list = [ex('a'), ex('b', 'g', true), ex('c', 'g')];
    expect(splitUnits(list).finished).toEqual([]);
    expect(reorderedIds(list, 'a', 1)).toEqual(['b', 'c', 'a']);
  });

  it('finished units stay on top', () => {
    const list = [ex('a'), ex('b', undefined, true), ex('c', 'g'), ex('d', 'g')];
    expect(reorderedIds(list, 'a', 1)).toEqual(['b', 'c', 'd', 'a']);
  });
});
