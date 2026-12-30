import { CameraView, useCameraPermissions } from 'expo-camera';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { toQR } from 'toqr';
import { CreditCard, ScanLine, UsersRound } from '@/components/icons';
import { Body, Button, Spinner } from '@/components/ui';
import { format } from './practice';

export function SampleCard({ number }: { number?: string }) {
  return (
    <View className="overflow-hidden rounded-3xl bg-bolt p-5" style={{ backgroundColor: '#224CDE' }}>
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            right: -80 - i * 22,
            top: -53 - i * 22,
            borderWidth: 1.5,
            borderColor: '#ffffff30',
            width: 213 + i * 44,
            height: 213 + i * 44,
            borderRadius: 200,
          }}
        />
      ))}
      <View className="flex-row items-center gap-2">
        <CreditCard size={21} color="white" />
        <Text className="flex-1 text-callout font-semibold text-white">Sample recovery card</Text>
        <UsersRound size={23} color="white" />
      </View>
      <Text
        className="mt-8 font-heading text-display font-semibold text-white"
        style={{ letterSpacing: 2 }}
        accessibilityLabel={number ? number.split('').join(' ') : 'Example only'}
      >
        {number ? format(number) : '••••  ••••'}
      </Text>
      <Text className="text-footnote text-white">For practice only</Text>
    </View>
  );
}

export function QR({ value, label = 'Practice QR code' }: { value: string; label?: string }) {
  const { side, path } = useMemo(() => {
    const grid = toQR(value);
    const side = Math.sqrt(grid.length);
    let path = '';
    grid.forEach((v, i) => {
      if (v) path += 'M' + (i % side) + ' ' + Math.floor(i / side) + 'h1v1h-1z';
    });
    return { side, path };
  }, [value]);
  return (
    <View
      accessible
      accessibilityLabel={label}
      className="self-center rounded-3xl bg-white"
      style={{ width: '100%', maxWidth: 260 }}
    >
      <View style={{ aspectRatio: 1 }}>
        <Svg viewBox={[-4, -4, side + 8, side + 8].join(' ')}>
          <Path d={path} fill="#071127" />
        </Svg>
      </View>
    </View>
  );
}

export function PracticeScanner({ onScan }: { onScan: (raw: string) => void }) {
  const [permission, ask, refresh] = useCameraPermissions();
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );
  const scanned = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setActive(state === 'active');
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);
  if (!permission || !active || !focused) return <Spinner />;
  if (!permission.granted || failed)
    return (
      <View className="gap-4 rounded-3xl bg-card p-5">
        <ScanLine size={30} className="text-bolt" />
        <Body>
          {failed
            ? 'The camera couldn’t start. Close other camera apps and try again.'
            : 'Allow camera access to read the other phone’s code. No photos are saved.'}
        </Body>
        <Button
          label={failed ? 'Try again' : permission.canAskAgain ? 'Allow camera' : 'Open settings'}
          onPress={() => {
            if (failed) setFailed(false);
            else if (permission.canAskAgain) void ask().catch(() => setFailed(true));
            else void Linking.openSettings().catch(() => setFailed(true));
          }}
        />
      </View>
    );
  return (
    <View className="self-center overflow-hidden rounded-3xl bg-black" style={{ width: '100%', maxWidth: 320 }}>
      <View style={{ aspectRatio: 1 }}>
        <CameraView
          style={{ flex: 1 }}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onMountError={() => setFailed(true)}
          onBarcodeScanned={({ data }) => {
            if (scanned.current) return;
            scanned.current = true;
            onScan(data);
          }}
        />
      </View>
      <View pointerEvents="none" className="absolute inset-8 rounded-3xl border-2 border-white/80" />
    </View>
  );
}
