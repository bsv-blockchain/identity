import { Image, Text, View } from 'react-native';

const APP_ICON = require('../../../assets/images/icon.png');

export function AssertLogo() {
  return (
    <View className="flex-row items-center gap-2.5">
      <Image source={APP_ICON} accessible={false} resizeMethod="resize" className="size-8 rounded-lg" />
      <Text allowFontScaling={false} className="font-heading text-[19px] uppercase tracking-[3px] text-foreground">Assert</Text>
    </View>
  );
}
