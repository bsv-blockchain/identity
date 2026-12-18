import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/*
 * Haptic feedback, in five kinds so screens say what happened rather than how hard to buzz.
 * Android's own haptic constants are used there: the impact styles are tuned for iOS's
 * Taptic Engine and feel weak or muddy on most Android motors. Failures are ignored: a phone
 * without a vibrator, or with haptics turned off, just stays quiet.
 */

const quiet = () => undefined;

const android = (type: Haptics.AndroidHaptics) => Haptics.performAndroidHapticsAsync(type).catch(quiet);

export const haptic = {
  /** A button press or a small choice. */
  tap: () => (Platform.OS === 'android' ? android(Haptics.AndroidHaptics.Virtual_Key) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(quiet)),
  /** Moving between options (dots, segments, quiz choices). */
  select: () => (Platform.OS === 'android' ? android(Haptics.AndroidHaptics.Segment_Tick) : Haptics.selectionAsync().catch(quiet)),
  /** Something finished well: a backup confirmed, a certificate issued. */
  success: () => (Platform.OS === 'android' ? android(Haptics.AndroidHaptics.Confirm) : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(quiet)),
  /** A wrong answer or a refused action. */
  error: () => (Platform.OS === 'android' ? android(Haptics.AndroidHaptics.Reject) : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(quiet)),
  /** A long press that has done its job (revealing the phrase). */
  hold: () => (Platform.OS === 'android' ? android(Haptics.AndroidHaptics.Long_Press) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(quiet)),
};
