'use client';

import type { ReactNode } from 'react';
import { useDictionary, useLocale } from 'next-intlayer';
import { useMe } from '@/features/auth/model/useMe';
import { Button } from '@/shared/ui/Button';
import { useAuthorStatistics } from '../model/useAuthorStatistics';
import content from '../statistics.content';
import { StatisticsSummary } from './StatisticsSummary';
import styles from './StatisticsPage.module.scss';

export function StatisticsPage() {
  const identity = useMe();
  const text = useDictionary(content);
  if (!identity.isError && identity.data)
    return <StatisticsResults key={identity.data.userId} viewerId={identity.data.userId} />;

  return (
    <PageFrame>
      {identity.isError ? (
        <div className={styles.state} role="alert">
          <p>{text.identityFailed.value}</p>
          <Button
            type="button"
            variant="secondary"
            disabled={identity.isFetching}
            onClick={() => void identity.refetch()}
          >
            {text.retry.value}
          </Button>
        </div>
      ) : identity.data === undefined ? (
        <p className={styles.state} role="status">
          {text.loading.value}
        </p>
      ) : (
        <div className={styles.state}>
          <p>{text.signInRequired.value}</p>
          <Button href="/sign-in">{text.signIn.value}</Button>
        </div>
      )}
    </PageFrame>
  );
}

function StatisticsResults({ viewerId }: { viewerId: string }) {
  const query = useAuthorStatistics(viewerId);
  const text = useDictionary(content);
  const { locale } = useLocale();
  return (
    <PageFrame
      action={
        <Button
          type="button"
          variant="secondary"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          {query.isFetching
            ? text.refreshing.value
            : query.isError
              ? text.retry.value
              : text.refresh.value}
        </Button>
      }
    >
      <div aria-busy={query.isFetching}>
        {query.isError ? (
          <p className={styles.state} role="alert">
            {text.failed.value}
          </p>
        ) : query.data ? (
          <StatisticsSummary
            statistics={query.data}
            locale={locale}
            labels={{
              postsCount: text.postsCount.value,
              followersCount: text.followersCount.value,
              likesCount: text.likesCount.value,
              commentsCount: text.commentsCount.value,
            }}
          />
        ) : (
          <p className={styles.state} role="status">
            {text.loading.value}
          </p>
        )}
      </div>
    </PageFrame>
  );
}

function PageFrame({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const text = useDictionary(content);
  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{text.title.value}</h1>
          <p className={styles.description}>{text.intro.value}</p>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
