import TextRecognition from '@react-native-ml-kit/text-recognition';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import { findMrz } from 'expo-nfc-passport-reader';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Screen, TextButton, Title, useTheme } from '@/components/ui';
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
 */
export default function Scan() {
  const t = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('Lay your passport flat, photo page up, about 20 cm away.');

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
                ? 'Looking for the two code lines at the bottom of the photo page…'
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
        <Body>Assert needs the camera to read the code lines on your passport photo page. Nothing is saved.</Body>
        <Button label="Allow camera" onPress={requestPermission} />
        <TextButton label="Enter details manually" onPress={() => router.replace('/flow/manual-entry')} />
        <TextButton label="Cancel" onPress={exitFlow} />
      </Screen>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.neutral }}>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          autofocus="on"
          animateShutter={false}
          onCameraReady={() => setReady(true)}
        />
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 16 }]}
        >
          <View style={{ width: '94%', aspectRatio: 1.42, borderWidth: 2, borderColor: '#ffffff', borderRadius: 8 }} />
        </View>
      </View>
      <View style={{ padding: 24, gap: 12 }}>
        <Body>{ready ? message : 'Starting camera…'}</Body>
        <TextButton label="Enter details manually" onPress={() => router.replace('/flow/manual-entry')} />
        <TextButton label="Cancel" onPress={exitFlow} />
      </View>
    </SafeAreaView>
  );
}
