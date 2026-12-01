import type { ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

/**
 * The shared page container: safe area, the page background, and one vertical scroll area,
 * optionally between a fixed header and footer (the welcome flow's back arrow and buttons).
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
}) {
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-background">
      <View className={className === undefined ? 'flex-1' : `flex-1 ${className}`}>
        {header}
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
        {footer}
      </View>
    </SafeAreaView>
  );
}
