import Animated, { useReducedMotion, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import { findMrz } from 'expo-nfc-passport-reader';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Accelerometer } from 'expo-sensors';
import { AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Illustration } from '@/components/welcome/slides';
import { FlowSteps } from '@/components/flow/FlowSteps';
import { Flashlight, FlashlightOff, ScanLine } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { Page } from '@/components/Page';
import { Sheet } from '@/components/Sheet';
import { Body, Button, TextButton } from '@/components/ui';
import { usePalette } from '@/components/welcome/motion';
import { haptic } from '@/platform/haptics';
import { chooseCaptureSize } from '@/flow/captureSize';
import { fromSensor, guideRotation, guideSize, type Rotation } from '@/flow/guideRotation';
import { exitFlow } from '@/flow/exitFlow';
import { setFlow } from '@/flow/useFlowStore';

/** The capture holds the photo page: delete it as soon as OCR is done. */
function discard(uri: string | undefined): void {
  if (uri === undefined) return;
  try {
    new File(uri).delete();
  } catch {
    // Already gone. Nothing else to do.
  }
}

/**
 * Camera + ML Kit OCR + `findMrz`, after the reader's example/MrzScanner.tsx:
 * capture the whole page from a comfortable distance in a loop until the MRZ
 * check digits verify. No crop: `findMrz` locates the rows in the full text.
 * Neither the image nor the recognised text is kept or logged.
 *
 * Focus and distance, from tester reports (it wouldn't focus, hard to fit the page in the frame):
 * - `autofocus="off"` is expo-camera's continuous autofocus on iOS; `"on"` focuses once and locks,
 *   so a page brought in after the camera opened stayed blurred. Android focuses continuously anyway.
 * - The guide covers ~80% of the width, not the whole screen: phone cameras can't focus closer than
 *   about 10cm, and a guide that has to be filled pulls the page too close.
 * - Captures use a modest size (captureSize.ts) instead of the full sensor, so the loop keeps up.
 */
export default function Scan() {
  const [permission, requestPermission, refreshPermission] = useCameraPermissions();
  const [cameraError, setCameraError] = useState(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refreshPermission().catch(() => setCameraError(true));
    });
    return () => sub.remove();
  }, [refreshPermission]);
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string | undefined>();
  const [message, setMessage] = useState('Fit the whole photo page in the frame');
  // The intro comes first each time: what to have ready, before the camera opens.
  const [started, setStarted] = useState(false);
  const [torch, setTorch] = useState(false);
  // After a while without a lock: offer tips and manual entry ("Having trouble?").
  const [struggling, setStruggling] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [detected, setDetected] = useState(false);
  const still = useReducedMotion();
  const corners = useAnimatedStyle(() => ({ transform: [{ scale: withTiming(detected ? 0.96 : 1, { duration: still ? 0 : 180 }) }] }));
  const [locked, setLocked] = useState(false);
  const { positive } = usePalette();

  useEffect(() => {
    if (!started || !ready) return;
    const t = setTimeout(() => setStruggling(true), 20000);
    return () => clearTimeout(t);
  }, [started, ready]);
  // Which way the guide is turned (the app stays portrait; see guideRotation.ts), and the camera area's size.
  const [rotation, setRotation] = useState<Rotation>(0);
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    Accelerometer.setUpdateInterval(250);
    const sub = Accelerometer.addListener((r) => setRotation((current) => guideRotation(fromSensor(r, Platform.OS), current)));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!started || !ready || !permission?.granted) return;
    let cancelled = false;
    let advance: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      while (!cancelled) {
        let uri: string | undefined;
        try {
          // No skipProcessing: the processed image is sharper, which OCR-B needs.
          const photo = await camera.current?.takePictureAsync({ quality: 0.7, shutterSound: false });
          uri = photo?.uri;
          if (uri !== undefined && !cancelled) {
            const { text } = await TextRecognition.recognize(uri);
            const mrz = findMrz(text);
            if (cancelled) return;
            setDetected(mrz !== null);
            if (mrz !== null && mrz.valid && mrz.format === 'TD3') {
              cancelled = true;
              setFlow({ bacKey: mrz.bacKey, read: null, sponsored: null, did: null });
              // A beat on the green frame, so the lock is seen and felt before the next step.
              setLocked(true);
              setMessage('Got it');
              void haptic.success();
              advance = setTimeout(() => router.replace('/flow/chip'), 550);
              return;
            }
            setMessage(
              mrz === null
                ? 'Looking for the code lines at the bottom'
                : 'Hold still and avoid glare'
            );
          }
        } catch {
          if (!cancelled) setMessage('The camera had a problem. Hold still, it will try again.');
        } finally {
          discard(uri);
        }
        await new Promise(resolve => setTimeout(resolve, 150));
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(advance);
    };
  }, [started, ready, permission?.granted]);

  if (permission === null) return null;

  if (!started || !permission.granted) {
    const blocked = !permission.granted && !permission.canAskAgain;
    const denied = !permission.granted && (started || blocked);
    return (
      <OnboardingStep
        icon={ScanLine}
        art={<Illustration scene="read" compact />}
        progress={<FlowSteps current={0} />}
        title={denied ? 'Allow camera access' : 'Scan your passport'}
        body={denied
          ? blocked ? 'In your phone settings, allow Assert to use the camera. You can also type the details yourself.'
            : 'Assert needs the camera to read the two lines below your photo. You can type the details instead.'
          : 'Open the photo page. Fit the whole page in the frame and keep the two lines at the bottom clear.'}
        info={{ title: 'Tips for scanning', body: 'Use a passport with a chip. Lay it flat in good light, about 20 cm from the camera. Tilt it slightly to avoid glare.\n\nAfter the scan, you’ll hold your phone against the passport to read the chip.' }}
        primary={{
          label: blocked ? 'Open settings' : denied ? 'Allow camera' : 'Start scanning',
          onPress: async () => {
            setCameraError(false);
            if (permission.granted) return setStarted(true);
            try {
              if (blocked) await Linking.openSettings();
              else await requestPermission();
              setStarted(true);
            } catch { setCameraError(true); }
          },
        }}
        secondary={{ label: 'Enter details manually', onPress: () => router.replace('/flow/manual-entry') }}
      >
        <Text className="text-center text-footnote text-muted-foreground">Scan images stay on this phone and are deleted after reading.</Text>
        {cameraError && <Body tone="error">Check camera access in your phone settings or enter the details manually.</Body>}
      </OnboardingStep>
    );
  }

  return (
    // The capture surface is dark whatever the theme, so the page and the guide stand out.
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Page
        scroll={false}
        dark
        footer={
          <View className="gap-1 px-4 pb-4 pt-3">
            {struggling && !locked && (
              <Pressable accessibilityRole="button" onPress={() => setHelpOpen(true)} className="h-11 items-center justify-center self-center rounded-full bg-white/15 px-5">
                <Text textBreakStrategy="balanced" className="text-callout font-semibold text-white">Having trouble?</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" onPress={() => router.replace('/flow/manual-entry')} className="h-11 items-center justify-center self-center px-4">
              <Text textBreakStrategy="balanced" className="text-callout font-medium text-white/80">Enter details manually</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={exitFlow} className="h-11 items-center justify-center self-center px-4">
              <Text textBreakStrategy="balanced" className="text-callout font-medium text-white/60">Cancel</Text>
            </Pressable>
          </View>
        }
      >
        <View style={{ flex: 1, overflow: 'hidden', backgroundColor: '#000' }} onLayout={(e) => setArea(e.nativeEvent.layout)}>
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing="back"
            autofocus="off"
            animateShutter={false}
            enableTorch={torch}
            pictureSize={pictureSize}
            onCameraReady={async () => {
              try {
                setPictureSize(chooseCaptureSize((await camera.current?.getAvailablePictureSizesAsync()) ?? []));
              } catch {
                // The device default: slower frames, still works.
              }
              setReady(true);
            }}
          />
          {area !== null && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              {/* Corner brackets in the document's shape (TD3, 125 x 88 mm), after the prototype's scan
                  screen; turned a quarter when the phone is on its side, so it keeps the document's shape.
                  The band at the foot marks where the code lines go. Green once they are read. */}
              <View style={{ ...guideSize(area, rotation), transform: [{ rotate: `${rotation}deg` }] }}>
                <View
                  style={{
                    position: 'absolute',
                    left: 10,
                    right: 10,
                    bottom: 10,
                    height: '18%',
                    borderRadius: 8,
                    borderWidth: 1.5,
                    borderStyle: 'dashed',
                    borderColor: locked ? positive : 'rgba(255,255,255,0.55)',
                    backgroundColor: locked ? 'rgba(66,203,128,0.18)' : 'rgba(255,255,255,0.06)',
                  }}
                />
                <Animated.View style={[StyleSheet.absoluteFill, corners]}>
                <Corner at="top-left" color={locked ? positive : '#ffffff'} />
                <Corner at="top-right" color={locked ? positive : '#ffffff'} />
                <Corner at="bottom-left" color={locked ? positive : '#ffffff'} />
                <Corner at="bottom-right" color={locked ? positive : '#ffffff'} />
                </Animated.View>
              </View>
            </View>
          )}
          {/* What to do now, over the image, where the eyes already are. */}
          <View pointerEvents="none" style={{ position: 'absolute', top: 16, left: 16, right: 16, alignItems: 'center' }}>
            <View accessibilityLiveRegion="polite" className="rounded-full bg-black/60 px-4 py-2">
              <Text textBreakStrategy="balanced" maxFontSizeMultiplier={1.4} className="text-center text-body font-semibold text-white">
                {ready ? message : 'Starting camera…'}
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel="Torch"
            accessibilityState={{ checked: torch }}
            onPress={() => {
              void haptic.select();
              setTorch((t) => !t);
            }}
            hitSlop={8}
            className={torch ? 'absolute bottom-4 right-4 size-12 items-center justify-center rounded-full bg-white' : 'absolute bottom-4 right-4 size-12 items-center justify-center rounded-full bg-black/60'}
          >
            {torch ? <FlashlightOff color="#000000" size={20} /> : <Flashlight color="#ffffff" size={20} />}
          </Pressable>
        </View>
      </Page>
      <Sheet
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Tips for scanning"
        body="Lay the passport flat in good light, open at the photo page, about 20 cm from the phone. Tilt it a little if the light reflects off the page, and keep your fingers off the two code lines. The torch can help in a dark room, but can also cause glare."
      >
        <Button size="lg" label="Keep scanning" onPress={() => setHelpOpen(false)} />
        <TextButton tone="quiet" label="Enter details manually" onPress={() => router.replace('/flow/manual-entry')} />
      </Sheet>
    </View>
  );
}

const CORNER: Record<'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', object> = {
  'top-left': { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 12 },
  'top-right': { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 12 },
  'bottom-left': { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 12 },
  'bottom-right': { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 12 },
};

/** One corner bracket of the scan frame. White on the camera image, whatever the theme; green once read. */
function Corner({ at, color }: { at: keyof typeof CORNER; color: string }) {
  return <View style={[{ position: 'absolute', width: 28, height: 28, borderColor: color }, CORNER[at]]} />;
}
