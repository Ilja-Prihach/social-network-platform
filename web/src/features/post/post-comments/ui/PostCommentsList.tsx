'use client';

import { useEffect, useRef } from 'react';
import { useDictionary, useLocale } from 'next-intlayer';
import { isApiError } from '@/shared/api/types';
import { Button } from '@/shared/ui/Button';
import type { usePostComments } from '../model/usePostComments';
import content from '../post-comments.content';
import styles from './PostCommentsList.module.scss';
import { PostCommentThread } from './PostCommentThread';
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
  const focusedRef = useRef<HTMLLIElement>(null);
  const focused = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      comments.focusId === undefined ||
      focused.current === comments.context.data?.focusToken ||
      !focusedRef.current
    )
      return;
    focusedRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    focused.current = comments.context.data?.focusToken;
  }, [comments.focusId, comments.context.data, comments.items]);
  const contextUnavailable =
    comments.context.isError &&
    isApiError(comments.context.error) &&
    [400, 404].includes(comments.context.error.status);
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
      {comments.focusId !== undefined && (
        <>
          {comments.context.isPending && <p role="status">{text.loading.value}</p>}
          {(contextUnavailable ||
            (comments.context.isSuccess &&
              !comments.context.data.comment &&
              comments.context.data.root?.id !== comments.focusId)) && (
            <p role="status">{text.unavailableComment.value}</p>
          )}
          {comments.context.isError && !contextUnavailable && (
            <div role="alert">
              <p>{text.loadFailed.value}</p>
              <Button
                type="button"
                variant="text"
                disabled={comments.context.isFetching}
                onClick={() => void comments.context.refetch()}
              >
                {text.retry.value}
              </Button>
            </div>
          )}
        </>
      )}
      {query.isPending && <p role="status">{text.loading.value}</p>}
      {query.isSuccess && comments.count === 0 && comments.items.length === 0 && (
        <p role="status">{text.empty.value}</p>
      )}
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
            id={`post-comment-${item.id}`}
            className={item.id === comments.focusId ? styles.focused : undefined}
            ref={
              item.id === comments.focusId
                ? focusedRef
                : item.id === comments.submittedId
                  ? submittedRef
                  : undefined
            }
          >
            <PostCommentThread
              key={viewer?.userId ?? 'guest'}
              root={item}
              postId={postId}
              postOwnerId={postOwnerId}
              viewer={viewer}
              date={date}
              onReply={comments.chooseReply}
              submittedReply={comments.submittedReply}
              focusToken={comments.context.data?.focusToken}
              focusId={comments.context.data?.root?.id === item.id ? comments.focusId : undefined}
              focusComment={
                comments.context.data?.root?.id === item.id ? comments.context.data.comment : null
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
