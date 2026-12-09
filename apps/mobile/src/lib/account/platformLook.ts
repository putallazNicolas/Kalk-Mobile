import { Platform } from 'react-native';

import { PREVIEW_ANDROID } from './previewParams';

/** The Android variants of design/S11: the real Android, or the web preview with `?android=1`. */
export const androidLook: boolean = Platform.OS === 'android' || PREVIEW_ANDROID;
