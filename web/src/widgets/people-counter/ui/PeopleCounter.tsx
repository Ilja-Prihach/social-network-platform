'use client';
import { useDictionary, useLocale } from 'next-intlayer';
import Counter from '@/shared/ui/Counter';
import { usePeopleCount } from '@/features/people-counter';
import content from '../people-counter.content';
import styles from './PeopleCounter.module.scss';

type PeopleCounterProps = { initialCount?: number | null; compact?: boolean };
export default function PeopleCounter({ initialCount, compact = false }: PeopleCounterProps) {
  const { data, isLoading, error, refetch } = usePeopleCount(initialCount);
  const text = useDictionary(content);
  const { locale } = useLocale();
  const value = isLoading ? <span role="status">{text.loading.value}</span>
    : error ? <button className={styles.retry} type="button" onClick={() => void refetch()}>{text.retry.value}</button>
      : compact ? <strong>{new Intl.NumberFormat(locale).format(data ?? 0)}</strong> : <Counter value={data ?? 0} />;
  if (compact) return <span className={styles.compact}><span>{text.label.value}:</span>{value}</span>;
  return <div className={styles.counter_people}><span className={styles.label}>{text.label.value}:</span>{value}</div>;
}
