import { useRef, useState } from 'react';
import {
  StyleSheet,
  TextInput,
  type TextInputKeyPressEvent,
  type TextInputProps,
} from 'react-native';

import { colors, inputType, radii } from '../../theme';

/** What the grid needs from a field: to put the cursor in it. */
export interface FocusHandle {
  focus: () => void;
}

interface Selectable {
  setSelection?: (start: number, end: number) => void;
}

export interface CellKey {
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  key?: string;
  altKey?: boolean;
  preventDefault: () => void;
}

/**
 * One editable cell of the grid (design/W4): sets, reps or kg. The text is a draft until it is
 * committed (Enter, Tab or leaving the cell); a rejected value keeps the focus and shows red.
 */
export function BuilderCell({
  label,
  value,
  width,
  placeholder,
  focused,
  error,
  lit,
  inputRef,
  onFocus,
  validate,
  onCommit,
  onKey,
}: {
  label: string;
  value: string;
  width: number;
  placeholder?: string;
  focused: boolean;
  error: boolean;
  lit: boolean;
  inputRef: (input: FocusHandle | null) => void;
  onFocus: () => void;
  /** Sync check of a draft: Tab and Enter move on at once when it is fine (the save runs behind). */
  validate?: (text: string) => string | null;
  /** Resolves to an error text when the value was refused (the draft stays). */
  onCommit: (text: string) => Promise<string | null>;
  onKey: (e: CellKey) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  // A save in flight: leaving the cell right after Tab must not save the same draft twice.
  const input = useRef<Selectable | null>(null);
  const typed = useRef(false);
  const saving = useRef<Promise<boolean> | null>(null);

  function commit(): Promise<boolean> {
    if (saving.current) return saving.current;
    if (draft === null) return Promise.resolve(true);
    const text = draft;
    if (text.trim() === value.trim()) {
      setDraft(null);
      return Promise.resolve(true);
    }
    const run = onCommit(text).then((refused) => {
      saving.current = null;
      if (refused === null) setDraft(null);
      return refused === null;
    });
    saving.current = run;
    return run;
  }

  async function keyPress(e: TextInputKeyPressEvent) {
    const ev = e.nativeEvent as unknown as Omit<CellKey, 'preventDefault'>;
    const key = ev.key ?? '';
    const ours = key === 'Tab' || key === 'Enter' || key === 'Escape' || ev.ctrlKey || ev.metaKey;
    if (!ours) return;
    const prevent = () => (e as unknown as { preventDefault?: () => void }).preventDefault?.();
    if (key === 'Escape') {
      setDraft(null);
      return;
    }
    // Tab / Enter save the cell first; a refused value stays put.
    if (key === 'Tab' || key === 'Enter') {
      prevent();
      if (draft !== null && validate && validate(draft) === null) {
        // Fine: the cursor moves now (typing right after Tab must land in the next cell) and the
        // save runs behind; blurring joins that same save.
        void commit();
      } else if (!(await commit())) {
        return;
      }
    }
    // Copied field by field: on the web these are getters of the DOM event, which a spread drops.
    await onKey({
      key,
      ctrlKey: ev.ctrlKey === true,
      metaKey: ev.metaKey === true,
      shiftKey: ev.shiftKey === true,
      altKey: ev.altKey === true,
      preventDefault: prevent,
    });
  }

  const props: TextInputProps = {
    accessibilityLabel: label,
    value: draft ?? value,
    placeholder,
    placeholderTextColor: colors.textTertiary,
    selectionColor: colors.accent,
    selectTextOnFocus: true,
    onFocus: () => {
      onFocus();
      // The whole value is selected on arriving, also when the cursor was moved by code: the next
      // thing typed replaces it (selectTextOnFocus alone is lost when the grid redraws).
      const all = () => input.current?.setSelection?.(0, (draft ?? value).length);
      typed.current = false;
      all();
      setTimeout(() => {
        if (!typed.current) all();
      }, 0);
    },
    onChangeText: (t) => {
      typed.current = true;
      setDraft(t);
    },
    onBlur: () => void commit(),
    onKeyPress: (e) => void keyPress(e),
    // Tab and Enter are handled in onKeyPress; this keeps Enter from also submitting on its own.
    submitBehavior: 'submit',
  };
  return (
    <TextInput
      ref={(el) => {
        input.current = el as unknown as Selectable | null;
        inputRef(el as unknown as FocusHandle | null);
      }}
      {...props}
      style={[
        styles.cell,
        { width },
        lit && styles.lit,
        error && styles.error,
        focused && styles.focused,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  cell: {
    ...inputType.repsSetTextInput,
    height: 44,
    paddingHorizontal: 2,
    textAlign: 'center',
    color: colors.textPrimary,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lit: { backgroundColor: colors.accentHighlight, borderColor: colors.accentBorder },
  focused: { borderWidth: 2, borderColor: colors.accent },
  error: { borderWidth: 2, borderColor: colors.danger },
});
