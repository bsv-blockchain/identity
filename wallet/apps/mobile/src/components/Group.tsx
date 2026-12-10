import { Children, Fragment, type ReactNode } from 'react';
import { Text, View } from 'react-native';

/**
 * A titled list of rows in one bordered card, with a hairline between rows (the prototype's
 * divide-y). Rows bring their own horizontal padding. Used by Settings and the document screen.
 */
export function Group({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      {title !== undefined && <Text className="px-4 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</Text>}
      {/* No overflow-hidden: on Android it hides the children of a rounded view (see IdentityCard). */}
      <View className="rounded-2xl border border-border bg-card">
        {Children.toArray(children).map((child, i) => (
          <Fragment key={i}>
            {i > 0 && <View className="ml-4 h-px bg-border" />}
            {child}
          </Fragment>
        ))}
      </View>
      {footer !== undefined && <Text className="px-4 text-[12px] leading-relaxed text-muted-foreground">{footer}</Text>}
    </View>
  );
}
