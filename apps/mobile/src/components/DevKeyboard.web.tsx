import { StyleSheet, View } from 'react-native';

import { DEV_KEYBOARD_HEIGHT } from '../lib/devKeyboard';
import { colors } from '../theme';

/** Web preview with `?kb=<height>`: a grey block where the iOS keyboard would be. */
export function DevKeyboard() {
  if (DEV_KEYBOARD_HEIGHT === null) return null;
  return <View pointerEvents="none" style={[styles.block, { height: DEV_KEYBOARD_HEIGHT }]} />;
}

const styles = StyleSheet.create({
  block: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.border },
});
