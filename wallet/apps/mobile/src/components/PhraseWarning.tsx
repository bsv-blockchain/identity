import { Text, View } from 'react-native';
import { TriangleAlert } from './icons';

/**
 * Next to the recovery phrase: the one rule that stops the common scam, after itsme's and
 * Smart-ID's safety advice. Assert never asks for the words anywhere but its own screens.
 */
export function PhraseWarning({ restoring = false }: { restoring?: boolean }) {
  return (
    <View className="flex-row items-start gap-3 rounded-2xl bg-warning/15 p-4">
      <TriangleAlert className="text-foreground" size={18} />
      <Text textBreakStrategy="balanced" className="min-w-0 flex-1 text-footnote text-foreground">
        {restoring
          ? 'Only type your recovery phrase here, in the Assert app. Assert never asks for it on a website, by email or on the phone.'
          : "Assert never asks for these words. Don't type them into a website or tell them to anyone, even someone who says they're from Assert."}
      </Text>
    </View>
  );
}
