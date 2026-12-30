import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Keyboard, Platform, useWindowDimensions, type ViewStyle } from 'react-native';

/*
 * Layout on wide screens (tablets, and a phone app window that is wide), after the BSV Wallet
 * app's src/ui/layout.ts and the Assert web prototype's centred column.
 *
 * The rule is width, not device: nothing here asks whether it runs on an iPad. Split View and
 * Stage Manager can give a tablet a 400-point window, which should get the phone layout, and a
 * phone in portrait is never 600 wide, so every change below leaves phones exactly as they are.
 */

/** The reading column: about 70 characters of body text. Pages, headers and pinned buttons share it. */
export const COLUMN_MAX = 560;
/** The introduction, whose art and text sit side by side on a wide screen. */
export const WIDE_COLUMN_MAX = 760;
/** A bottom sheet's widest. */
export const SHEET_MAX = 640;
/** Material's size classes: compact below 600, medium to 840, expanded above. */
export const MEDIUM_AT = 600;

/** A centred column at most `max` wide; on a phone it is simply full width. */
export function column(max: number = COLUMN_MAX): ViewStyle {
  return { width: '100%', maxWidth: max, alignSelf: 'center' };
}

/** 600 or wider: a tablet, or a wide app window. */
export function useRoomy(): boolean {
  return useWindowDimensions().width >= MEDIUM_AT;
}

/**
 * Wide but short: a tablet in landscape, where art above text would push the main button off
 * the screen. Such screens put the art beside the text instead.
 */
export function useShortAndWide(): boolean {
  const { width, height } = useWindowDimensions();
  return width >= MEDIUM_AT && width > height && height < 900;
}

/**
 * Android, edge-to-edge: the window no longer resizes for the keyboard, and KeyboardAvoidingView's
 * padding was left stale after the keyboard closed (the footer's buttons then stopped taking
 * taps). So on Android the step is padded by the keyboard's height from the keyboard events,
 * less the bottom inset the page already keeps clear. iOS keeps KeyboardAvoidingView.
 */
export function useAndroidKeyboardInset(): number {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height === 0 ? 0 : Math.max(0, height - insets.bottom);
}
