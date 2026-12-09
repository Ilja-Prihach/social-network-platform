'use client';
import { lazy, Suspense } from 'react';
import { useDictionary } from 'next-intlayer';
import content from './emoji-picker.content';
const Catalog = lazy(() => import('./FullEmojiPickerClient'));
export function FullEmojiPicker({
  onSelect,
  disabled,
}: {
  onSelect: (emoji: string) => void;
  disabled: boolean;
}) {
  const text = useDictionary(content);
  return (
    <div inert={disabled} aria-busy={disabled} style={{ height: '100%', minHeight: 0 }}>
      <Suspense fallback={<p role="status">{text.loading.value}</p>}>
        <Catalog onSelect={onSelect} />
      </Suspense>
    </div>
  );
}
