'use client';
import { useState, type CSSProperties } from 'react';
import EmojiPicker, {
  Categories,
  EmojiStyle,
  SkinTones,
  Theme,
  type PickerLabels,
} from 'emoji-picker-react';
import { useDictionary, useLocale } from 'next-intlayer';
import content from './emoji-picker.content';
import { QUICK_REACTIONS } from './emojis';
import { useTheme } from '@/shared/lib/theme/useTheme';
const datasets = {
  ru: () => import('emoji-picker-react/data/emojis-ru'),
  en: () => import('emoji-picker-react/data/emojis-en'),
  fr: () => import('emoji-picker-react/data/emojis-fr'),
  es: () => import('emoji-picker-react/data/emojis-es'),
  it: () => import('emoji-picker-react/data/emojis-it'),
};
export default function FullEmojiPickerClient({ onSelect }: { onSelect: (emoji: string) => void }) {
  const text = useDictionary(content);
  const { resolvedTheme } = useTheme();
  const { locale } = useLocale();
  const [skinTone, setSkinTone] = useState<SkinTones>(SkinTones.NEUTRAL);
  const labels: PickerLabels = {
    searchPlaceholder: text.searchPlaceholder.value,
    searchLabel: text.searchPlaceholder.value,
    searchClear: text.searchClear.value,
    searchResultsNone: text.searchResultsNone.value,
    searchResultsOne: text.searchResultsOne.value,
    searchResultsMany: text.searchResultsMany.value,
    categoryNavigation: text.categoryNavigation.value,
    reactions: text.label.value,
    expandReactions: text.expandReactions.value,
    loading: text.loading.value,
    loadingError: text.loadingError.value,
    retryLoading: text.retryLoading.value,
    skinToneNeutral: text.skinToneNeutral.value,
    skinToneLight: text.skinToneLight.value,
    skinToneMediumLight: text.skinToneMediumLight.value,
    skinToneMedium: text.skinToneMedium.value,
    skinToneMediumDark: text.skinToneMediumDark.value,
    skinToneDark: text.skinToneDark.value,
  };
  const categories = [
    { category: Categories.SUGGESTED, name: text.suggested.value },
    { category: Categories.SMILEYS_PEOPLE, name: text.smileysPeople.value },
    { category: Categories.ANIMALS_NATURE, name: text.animalsNature.value },
    { category: Categories.FOOD_DRINK, name: text.foodDrink.value },
    { category: Categories.TRAVEL_PLACES, name: text.travelPlaces.value },
    { category: Categories.ACTIVITIES, name: text.activities.value },
    { category: Categories.OBJECTS, name: text.objects.value },
    { category: Categories.SYMBOLS, name: text.symbols.value },
    { category: Categories.FLAGS, name: text.flags.value },
  ];
  const loadData = datasets[locale as keyof typeof datasets] ?? datasets.en;
  return (
    <EmojiPicker
      key={locale}
      emojiStyle={EmojiStyle.NATIVE}
      theme={resolvedTheme === 'dark' ? Theme.DARK : Theme.LIGHT}
      style={
        {
          '--epr-bg-color': 'var(--web-surface)',
          '--epr-category-label-bg-color': 'var(--web-surface)',
          '--epr-search-input-bg-color': 'var(--web-input-bg)',
          '--epr-search-input-text-color': 'var(--web-text)',
          '--epr-text-color': 'var(--web-text)',
          '--epr-highlight-color': 'var(--web-accent-text)',
          '--epr-picker-border-color': 'transparent',
          '--epr-emoji-size': '28px',
        } as CSSProperties
      }
      emojiVersion="16.0"
      emojiData={loadData}
      labels={labels}
      categories={categories}
      suggestedEmojis={[...QUICK_REACTIONS]}
      skinTone={skinTone}
      onSkinToneChange={setSkinTone}
      previewConfig={{ showPreview: false }}
      width="100%"
      height="100%"
      onEmojiClick={(data) => onSelect(data.emoji)}
    />
  );
}
