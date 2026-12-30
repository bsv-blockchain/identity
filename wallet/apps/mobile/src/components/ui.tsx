import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, I18nManager, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View, useColorScheme, useWindowDimensions, type TextInputProps } from 'react-native';
import { dark, light, type ThemeTokens } from '@/theme/tokens';
import { ChevronLeft } from './icons';
import { haptic } from '@/platform/haptics';
import { Page } from './Page';
import { useAndroidKeyboardInset } from './layout';

/**
 * The shared building blocks every screen is made of, in the style the prototype ports set
 * (Settings, Certifier): Chillax headings, system-font body text, muted
 * secondary text, rounded-full buttons in bolt blue, bordered cards. Use these rather than
 * styling text or buttons inline, so the screens stay alike.
 */

export function useTheme(): ThemeTokens {
  return useColorScheme() === 'dark' ? dark : light;
}

/**
 * Standard task and detail screen. The navigation row and actions stay in place.
 * The heading starts at the same inset regardless of list length, artwork or loading state.
 * Keep it in the scroll area so long titles leave room for the task on small screens.
 */
export function Screen({ back, toolbar, title, body, art, children, footer }: {
  back?: boolean | (() => void);
  toolbar?: ReactNode;
  title?: string;
  body?: ReactNode;
  art?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const { height, fontScale } = useWindowDimensions();
  const keyboard = useAndroidKeyboardInset();
  const compact = height < 720 || fontScale > 1.25;
  const navigation = !!back || !!toolbar;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingBottom: keyboard }}>
      <Page
        className={compact ? 'px-5 py-2' : 'px-5 pb-5 pt-4'}
        header={navigation ? (
          <View className="min-h-11 flex-row items-center justify-between gap-3">
            {back && <BackButton onPress={typeof back === 'function' ? back : undefined} />}
            {toolbar}
          </View>
        ) : undefined}
        contentContainerStyle={{
          paddingTop: navigation ? (compact ? 8 : 16) : 0,
          paddingBottom: footer ? 16 : 28,
          gap: compact ? 16 : 20,
        }}
        footer={footer ? <View className="gap-1 pt-2">{footer}</View> : undefined}
      >
        {title !== undefined && (
          <View className="gap-2" accessibilityLiveRegion="polite">
            <Title>{title}</Title>
            {body != null && <Body tone="muted">{body}</Body>}
          </View>
        )}
        {art}
        {children}
      </Page>
    </KeyboardAvoidingView>
  );
}

export function BackButton({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
      onPress={onPress ?? (() => router.back())}
      className="size-9 items-center justify-center rounded-full bg-secondary/80"
    >
      <ChevronLeft style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }} className="text-foreground" size={18} />
    </Pressable>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" textBreakStrategy="balanced" className="font-heading text-display font-semibold text-foreground">{children}</Text>;
}

export type Tone = 'default' | 'muted' | 'error';

const TONE: Record<Tone, string> = {
  default: 'text-foreground',
  muted: 'text-muted-foreground',
  error: 'text-destructive',
};

/** A paragraph. `muted` for explanations, `error` for a failure that isn't in a status card. */
export function Body({ children, tone = 'default' }: { children: ReactNode; tone?: Tone }) {
  return <Text textBreakStrategy="balanced" className={`text-body ${TONE[tone]}`}>{children}</Text>;
}

/** The small uppercase label above a value or a card's contents (TYPE, YOUR DID, WHAT HAPPENS NEXT). */
export function Label({ children }: { children: ReactNode }) {
  return <Text className="text-caption font-medium uppercase tracking-wider text-muted-foreground">{children}</Text>;
}

/** A value the user may want to copy (a DID, a serial number). */
export function Value({ children, small }: { children: ReactNode; small?: boolean }) {
  return (
    <Text textBreakStrategy="balanced" selectable className={small ? 'text-caption text-muted-foreground' : 'text-callout text-foreground'}>
      {children}
    </Text>
  );
}

/** Inline link text, e.g. a transaction on the block explorer. */
export function Link({ children, onPress }: { children: ReactNode; onPress: () => void }) {
  return (
    <Text textBreakStrategy="balanced" accessibilityRole="link" onPress={onPress} className="text-callout font-medium text-bolt">
      {children}
    </Text>
  );
}

const BUTTON: Record<'primary' | 'secondary' | 'destructive', { box: string; text: string }> = {
  primary: { box: 'bg-[#0644ff]', text: 'text-white' },
  secondary: { box: 'bg-secondary', text: 'text-foreground' },
  destructive: { box: 'bg-destructive', text: 'text-white' },
};

export function Button({
  label,
  onPress,
  disabled,
  variant = 'primary',
  busy,
  size = 'md',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'destructive';
  /** Shows a spinner in place of the label. */
  busy?: boolean;
  /** `lg` for a screen's one main action, pinned at the bottom (the welcome flow's size). */
  size?: 'md' | 'lg';
}) {
  const s = BUTTON[variant];
  const box = size === 'lg' ? 'min-h-[52px] w-full' : 'min-h-11';
  const text = 'text-body';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled === true, busy: busy === true }}
      onPress={() => {
        void haptic.tap();
        onPress();
      }}
      disabled={disabled === true || busy === true}
      accessibilityLabel={label}
      className={`${box} px-4 py-2 items-center justify-center rounded-full active:opacity-90 ${s.box} ${disabled === true ? 'opacity-50' : ''}`}
    >
      {busy === true ? <Spinner light={variant !== 'secondary'} /> : <Text className={`${text} text-center font-semibold ${s.text}`}>{label}</Text>}
    </Pressable>
  );
}

const TEXT_BUTTON: Record<'link' | 'quiet' | 'destructive', string> = {
  link: 'text-body font-semibold text-bolt',
  quiet: 'text-callout font-medium text-muted-foreground',
  destructive: 'text-callout font-medium text-destructive',
};

/**
 * A text-only action. `link` (bolt blue) in a page's body; `quiet` and `destructive` for the
 * alternative under a pinned main button, as the welcome flow's "Skip to wallet setup".
 */
export function TextButton({
  label,
  onPress,
  disabled,
  tone = 'link',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'link' | 'quiet' | 'destructive';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      className={`${tone === 'link' ? 'py-3' : 'min-h-11 justify-center self-center rounded-full px-4'} items-center ${disabled === true ? 'opacity-50' : ''}`}
    >
      <Text className={`text-center ${TEXT_BUTTON[tone]}`}>{label}</Text>
    </Pressable>
  );
}

/** The activity indicator, in the theme's primary colour (or white on a filled button). */
export function Spinner({ light: onFill }: { light?: boolean }) {
  const t = useTheme();
  return <ActivityIndicator color={onFill === true ? '#ffffff' : t.primary} />;
}

/** A pill-shaped choice between two or three options. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** Still pressable (so a caller can explain why), but dimmed and reported as disabled. */
  disabled?: boolean;
}) {
  return (
    <View className={`flex-row rounded-full bg-secondary p-1 ${disabled === true ? 'opacity-60' : ''}`}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="button"
          accessibilityState={{ selected: value === o.value, disabled: disabled === true }}
          onPress={() => onChange(o.value)}
          className={value === o.value ? 'flex-1 items-center rounded-full bg-card py-1.5' : 'flex-1 items-center rounded-full py-1.5'}
        >
          <Text textBreakStrategy="balanced" className={value === o.value ? 'text-footnote font-semibold text-foreground' : 'text-footnote font-medium text-muted-foreground'}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A text input, with an optional label above it. */
export function Field({ label, ...input }: TextInputProps & { label?: string }) {
  const t = useTheme();
  const field = (
    <TextInput
      accessibilityLabel={label}
      placeholderTextColor={t.onSurfaceMuted}
      className="rounded-xl border border-border bg-card px-3 py-2.5 text-body text-foreground"
      {...input}
    />
  );
  if (label === undefined) return field;
  return (
    <View className="gap-2">
      <Text textBreakStrategy="balanced" className="text-footnote font-semibold text-foreground">{label}</Text>
      {field}
    </View>
  );
}

/**
 * A bordered surface grouping related content. `dashed` for something nobody else checked
 * (self-signed); `row` lays the children side by side (a badge or photo beside text).
 */
export function Card({ children, dashed, row }: { children: ReactNode; dashed?: boolean; row?: boolean }) {
  const layout = row === true ? 'flex-row items-start gap-3' : 'gap-3';
  const surface = dashed === true ? 'border-dashed' : 'bg-card';
  return <View className={`${layout} rounded-2xl border border-border p-4 ${surface}`}>{children}</View>;
}

/** Numbered recovery words, with wider cells for compact screens and larger text. */
export function PhraseGrid({ words }: { words: string[] }) {
  const { width, fontScale } = useWindowDimensions();
  const columns = width < 360 || fontScale > 1.15 ? 2 : 3;
  return (
    <View className="gap-2">
      {Array.from({ length: Math.ceil(words.length / columns) }, (_, r) => (
        <View key={r} className="flex-row gap-2">
          {Array.from({ length: columns }, (_, c) => {
            const i = r * columns + c;
            return i < words.length ? (
              <View key={c} className="flex-1 rounded-lg border border-border bg-card px-2.5 py-2">
                {/* Wraps rather than truncates: a cut-off word written down is a lost wallet. */}
                <Text textBreakStrategy="balanced" className="text-body text-foreground">
                  <Text className="text-muted-foreground">{i + 1}. </Text>
                  {words[i]}
                </Text>
              </View>
            ) : (
              <View key={c} className="flex-1" />
            );
          })}
        </View>
      ))}
    </View>
  );
}
