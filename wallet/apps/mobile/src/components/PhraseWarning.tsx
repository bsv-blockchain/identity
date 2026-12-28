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
          ? 'Only type your words here in Assert. Never share them on a website, by email or on a call.'
          : 'Never type these words on a website or tell anyone, even someone who says they work for Assert.'}
      </Text>
    </View>
  );
}
