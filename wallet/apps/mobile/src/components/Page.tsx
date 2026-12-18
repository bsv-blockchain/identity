import type { ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

/**
 * The shared page container for every screen: safe area, the page background, and one vertical
 * scroll area, optionally between a fixed header and footer (the welcome flow's back arrow and
 * buttons). `Screen` in ./ui.tsx is this with the older screens' padding. `scroll={false}` is for
 * the camera viewfinder, which must not move: the middle is then a plain flex area.
 *
 * Overscroll is on: iOS bounces and Android stretches past the ends even when the content fits.
 * The scroll view and its content carry bg-background, so whatever shows past an edge is the
 * page colour, never the window behind it.
 */
export function Page({
  children,
  header,
  footer,
  edges,
  className,
  contentContainerClassName,
  contentContainerStyle,
  scroll = true,
  dark = false,
}: {
  children: ReactNode;
  /** Fixed above the scroll area. */
  header?: ReactNode;
  /** Fixed below the scroll area. */
  footer?: ReactNode;
  /** Safe-area edges to pad; all by default. Tab screens pass ['top'], the tab bar handles the bottom. */
  edges?: Edge[];
  /** Layout of the column holding header, scroll area and footer (padding, gap). */
  className?: string;
  contentContainerClassName?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** false: no scroll view, the children fill the space between header and footer. */
  scroll?: boolean;
  /** A black page whatever the theme (the camera), safe areas included. */
  dark?: boolean;
}) {
  return (
    <SafeAreaView edges={edges} className={dark ? 'flex-1 bg-black' : 'flex-1 bg-background'}>
      <View className={className === undefined ? 'flex-1' : `flex-1 ${className}`}>
        {header}
        {scroll ? (
          <ScrollView
            className="flex-1 bg-background"
            overScrollMode="always"
            alwaysBounceVertical
            keyboardShouldPersistTaps="handled"
            contentContainerClassName={contentContainerClassName === undefined ? 'bg-background' : `bg-background ${contentContainerClassName}`}
            contentContainerStyle={contentContainerStyle}
          >
            {children}
          </ScrollView>
        ) : (
          <View className={dark ? 'flex-1 bg-black' : 'flex-1 bg-background'}>{children}</View>
        )}
        {footer}
      </View>
    </SafeAreaView>
  );
}
