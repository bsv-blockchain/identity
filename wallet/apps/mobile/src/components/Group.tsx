import { Children, Fragment, type ReactNode } from 'react';
import { Text, View } from 'react-native';

/**
 * A titled list of rows: a soft filled section without a border, with a hairline between rows
 * that starts where the row text starts (rows with an icon) or at the row's edge. Rows bring
 * their own padding. Used by Settings and the document screen.
 */
export function Group({ title, footer, children, inset = 52 }: { title?: string; footer?: string; children: ReactNode; inset?: number }) {
  return (
    <View className="gap-2">
      {title !== undefined && <Text className="px-1 text-footnote font-semibold text-muted-foreground">{title}</Text>}
      {/* No overflow-hidden: on Android it hides the children of a rounded view (see IdentityCard). */}
      <View className="rounded-3xl bg-card">
        {Children.toArray(children).map((child, i) => (
          <Fragment key={i}>
            {i > 0 && <View className="h-px bg-border" style={{ marginLeft: inset }} />}
            {child}
          </Fragment>
        ))}
      </View>
      {footer !== undefined && (
        <Text textBreakStrategy="balanced" className="px-1 text-footnote text-muted-foreground">
          {footer}
        </Text>
      )}
    </View>
  );
}
