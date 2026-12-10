import TextRecognition from '@react-native-ml-kit/text-recognition';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import { findMrz } from 'expo-nfc-passport-reader';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Accelerometer } from 'expo-sensors';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Page } from '@/components/Page';
import { Body, Button, Card, Screen, TextButton, Title } from '@/components/ui';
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
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string | undefined>();
  const [message, setMessage] = useState('Fit the document in the frame, about 20 cm away');
  // Which way the guide is turned (the app stays portrait; see guideRotation.ts), and the camera area's size.
  const [rotation, setRotation] = useState<Rotation>(0);
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    Accelerometer.setUpdateInterval(250);
    const sub = Accelerometer.addListener((r) => setRotation((current) => guideRotation(fromSensor(r, Platform.OS), current)));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!ready || !permission?.granted) return;
    let cancelled = false;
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
            if (mrz !== null && mrz.valid && mrz.format === 'TD3') {
              cancelled = true;
              setFlow({ bacKey: mrz.bacKey, read: null, sponsored: null, did: null });
              router.replace('/flow/chip');
              return;
            }
            setMessage(
              mrz === null
                ? 'Looking for the code lines below the photo…'
                : 'Almost there. Hold still and avoid glare.'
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
    };
  }, [ready, permission?.granted]);

  if (permission === null) return null;

  if (!permission.granted) {
    return (
      <Screen>
        <Title>Scan your passport</Title>
        <Body>Assert needs the camera to read the code lines on your document. Nothing is saved.</Body>
        <Button label="Allow camera" onPress={requestPermission} />
        <TextButton label="Enter details manually" onPress={() => router.replace('/flow/manual-entry')} />
        <TextButton label="Cancel" onPress={exitFlow} />
      </Screen>
    );
  }

  return (
    <Page
      scroll={false}
      footer={
        <View className="gap-3 px-4 pb-4 pt-4">
          {/* What can be scanned, as on the prototype's scan screen. Passports only for now. */}
          <Card row>
            <View className="mt-2 size-1.5 rounded-full bg-muted-foreground" />
            <View className="min-w-0 flex-1">
              <Text className="text-[15px] font-medium text-foreground">Passport</Text>
              <Text className="text-[13px] text-muted-foreground">Open at your photo. The two code lines below it are read</Text>
            </View>
          </Card>
          <Text className="text-center text-[16px] font-semibold text-foreground">{ready ? message : 'Starting camera…'}</Text>
          <TextButton label="Enter details manually" onPress={() => router.replace('/flow/manual-entry')} />
          <TextButton label="Cancel" onPress={exitFlow} />
        </View>
      }
    >
      <View style={{ flex: 1, overflow: 'hidden' }} onLayout={(e) => setArea(e.nativeEvent.layout)}>
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          autofocus="off"
          animateShutter={false}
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
                screen; turned a quarter when the phone is on its side, so it keeps the document's shape. */}
            <View style={{ ...guideSize(area, rotation), transform: [{ rotate: `${rotation}deg` }] }}>
              <Corner at="top-left" />
              <Corner at="top-right" />
              <Corner at="bottom-left" />
              <Corner at="bottom-right" />
            </View>
          </View>
        )}
      </View>
    </Page>
  );
}

const CORNER: Record<'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', object> = {
  'top-left': { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 12 },
  'top-right': { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 12 },
  'bottom-left': { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 12 },
  'bottom-right': { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 12 },
};

/** One corner bracket of the scan frame. White on the camera image, whatever the theme. */
function Corner({ at }: { at: keyof typeof CORNER }) {
  return <View style={[{ position: 'absolute', width: 28, height: 28, borderColor: '#ffffff' }, CORNER[at]]} />;
}
