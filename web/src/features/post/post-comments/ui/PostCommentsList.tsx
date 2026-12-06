'use client';

import { useEffect, useRef } from 'react';
import { useDictionary, useLocale } from 'next-intlayer';
import { Button } from '@/shared/ui/Button';
import type { usePostComments } from '../model/usePostComments';
import content from '../post-comments.content';
import styles from './PostCommentsList.module.scss';
import { PostCommentItem } from './PostCommentItem';
import type { MeResponse } from '@/entities/user/api/me';

export function PostCommentsList({
  comments,
  postId,
  postOwnerId,
  viewer,
}: {
  comments: ReturnType<typeof usePostComments>;
  postId: string;
  postOwnerId?: number;
  viewer?: Pick<MeResponse, 'userId' | 'profileId'> | null;
}) {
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
      {query.isSuccess && comments.count === 0 && <p role="status">{text.empty.value}</p>}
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
            <PostCommentItem
              key={viewer?.userId ?? 'guest'}
              comment={item}
              postId={postId}
              postOwnerId={postOwnerId}
              viewer={viewer}
              dateLabel={date.format(new Date(item.createdAt))}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
