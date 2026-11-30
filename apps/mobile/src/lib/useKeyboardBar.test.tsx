import { describe, expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { timeBar } from './timeBar';
import { useKeyboardBar } from './useKeyboardBar';

describe('useKeyboardBar', () => {
  it('"Siguiente" runs the next field of the focus order; the last field closes the keyboard', async () => {
    const next = jest.fn();
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const kg = await renderHook(() => useKeyboardBar(next));
    const reps = await renderHook(() => useKeyboardBar());

    await act(() => kg.result.current.onFocus());
    expect(timeBar.get()).toBe(kg.result.current.actions);
    await act(() => timeBar.get()?.next());
    expect(next).toHaveBeenCalledTimes(1);

    await act(() => {
      kg.result.current.onBlur();
      reps.result.current.onFocus();
    });
    await act(() => timeBar.get()?.next());
    expect(dismiss).toHaveBeenCalledTimes(1);
    await act(() => timeBar.get()?.done());
    expect(dismiss).toHaveBeenCalledTimes(2);

    await act(() => reps.result.current.onBlur());
    expect(timeBar.get()).toBeNull();
    dismiss.mockRestore();
  });

  it('a late blur of the previous field does not clear the next one', async () => {
    const kg = await renderHook(() => useKeyboardBar());
    const reps = await renderHook(() => useKeyboardBar());
    await act(() => {
      kg.result.current.onFocus();
      reps.result.current.onFocus();
      kg.result.current.onBlur();
    });
    expect(timeBar.get()).toBe(reps.result.current.actions);
    await act(() => reps.result.current.onBlur());
  });
});
