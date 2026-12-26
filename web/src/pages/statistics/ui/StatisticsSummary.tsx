import type { AuthorStatistics } from '@/entities/statistics';
import { Icon } from '@/shared/ui/Icon';
import styles from './StatisticsSummary.module.scss';

const metrics = [
  ['postsCount', 'image-outline'],
  ['followersCount', 'person-outline'],
  ['likesCount', 'heart-outline'],
  ['commentsCount', 'message-circle-outline'],
] as const;

interface StatisticsSummaryProps {
  statistics: AuthorStatistics;
  labels: Record<keyof AuthorStatistics, string>;
  locale: string;
}

export function StatisticsSummary({ statistics, labels, locale }: StatisticsSummaryProps) {
  const format = new Intl.NumberFormat(locale);

  return (
    <dl className={styles.summary}>
      {metrics.map(([field, icon]) => (
        <div className={styles.card} key={field}>
          <dt className={styles.label}>
            <span>{labels[field]}</span>
            <span className={styles.icon} aria-hidden="true">
              <Icon iconId={icon} width="20" height="20" />
            </span>
          </dt>
          <dd className={styles.value}>
            <bdi>{format.format(statistics[field])}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
