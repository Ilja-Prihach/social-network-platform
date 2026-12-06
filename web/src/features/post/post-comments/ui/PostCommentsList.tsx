'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import type { usePostComments } from '../model/usePostComments';
import content from '../post-comments.content';
import styles from './PostCommentsList.module.scss';

export function PostCommentsList({ comments }: { comments: ReturnType<typeof usePostComments> }) {
  const text = useDictionary(content);
  const { locale } = useLocale();
  const { query } = comments;
  const submittedRef = useRef<HTMLLIElement>(null);
  const scrolled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (
      !query.isSuccess ||
      !comments.submittedId ||
      scrolled.current === comments.submittedId ||
      !submittedRef.current
    )
      return;
    submittedRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    scrolled.current = comments.submittedId;
  }, [comments.submittedId, comments.items, query.isSuccess]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' });
  return (
    <section className={styles.comments}>
      {comments.count !== undefined && comments.count > 0 && (
        <h3 className={styles.title}>
          {text.title.value} · {comments.count}
        </h3>
      )}
      {query.isPending && <p role="status">{text.loading.value}</p>}
      {query.isSuccess && !comments.items.length && <p role="status">{text.empty.value}</p>}
      {comments.listError && (
        <div role="alert">
          <p>{comments.listError}</p>
          <Button
            type="button"
            variant="text"
            disabled={query.isFetching}
            onClick={() =>
              void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
            }
          >
            {text.retry.value}
          </Button>
        </div>
      )}
      {query.hasNextPage && !query.isError && (
        <Button
          type="button"
          variant="text"
          disabled={query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? text.loading.value : text.previous.value}
        </Button>
      )}
      <ul className={styles.list}>
        {comments.items.map((item) => (
          <li
            key={item.id}
            className={styles.row}
            ref={item.id === comments.submittedId ? submittedRef : undefined}
          >
            <Link
              href={getLocalizedUrl(`/profile/${item.ownerId}`, locale)}
              className={styles.avatar}
              aria-label={item.userName}
            >
              {item.avatarOwner ? (
                <Image unoptimized src={item.avatarOwner} alt="" width={36} height={36} />
              ) : (
                <Icon iconId="person-outline" />
              )}
            </Link>
            <div className={styles.body}>
              <Link
                href={getLocalizedUrl(`/profile/${item.ownerId}`, locale)}
                className={styles.author}
              >
                {item.userName}
              </Link>
              <p className={styles.text}>{item.text}</p>
              <time className={styles.date} dateTime={item.createdAt}>
                {date.format(new Date(item.createdAt))}
              </time>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
