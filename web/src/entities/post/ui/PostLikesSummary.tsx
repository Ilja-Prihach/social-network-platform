'use client';

import { useDictionary, useLocale } from 'next-intlayer';
import content from './post-likes-summary.content';

type PostLikesSummaryProps = {
  count: number;
  userName?: string | null;
};

export const PostLikesSummary = ({ count, userName }: PostLikesSummaryProps) => {
  const text = useDictionary(content);
  const { locale } = useLocale();
  const hasName = Boolean(userName) && count > 0;
  const remaining = hasName ? count - 1 : count;
  const category = new Intl.PluralRules(locale).select(remaining);
  const form = category === 'one' ? 'One' : category === 'few' ? 'Few' : 'Other';
  const template =
    hasName && remaining === 0
      ? text.named.value
      : text[`${hasName ? 'named' : 'count'}${form}`].value;
  const formattedCount = new Intl.NumberFormat(locale).format(remaining);

  return template.split(/(\{name\}|\{count\})/).map((part, index) => {
    if (part === '{name}') return <strong key={index}>{userName}</strong>;
    if (part === '{count}') return <strong key={index}>{formattedCount}</strong>;
    return part;
  });
};
