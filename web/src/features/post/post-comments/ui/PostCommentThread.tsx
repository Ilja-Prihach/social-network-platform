'use client';

import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useDictionary } from 'next-intlayer';
import {
  getCommentReplies,
  type PostComment,
  type PostCommentEntry,
  type PostCommentPage,
} from '@/entities/post';
import type { MeResponse } from '@/entities/user/api/me';
import { Button } from '@/shared/ui/Button';
import { replyKey } from '../model/commentCache';
import content from '../post-comments.content';
import styles from './PostCommentsList.module.scss';
import { PostCommentItem } from './PostCommentItem';

export function PostCommentThread({
  root,
  postId,
  postOwnerId,
  viewer,
  date,
  onReply,
  submittedReply,
  focusId,
  focusComment,
  focusToken,
}: {
  root: PostCommentEntry;
  postId: string;
  postOwnerId?: number;
  viewer?: Pick<MeResponse, 'userId' | 'profileId'> | null;
  date: Intl.DateTimeFormat;
  onReply: (comment: PostComment) => void;
  submittedReply?: { id: number; rootId: number };
  focusId?: number;
  focusToken?: string;
  focusComment?: PostComment | null;
}) {
  const text = useDictionary(content);
  const client = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [seenSubmission, setSeenSubmission] = useState<number | null>(null);
  const submittedId = submittedReply?.rootId === root.id ? submittedReply.id : null;
  const [seenFocus, setSeenFocus] = useState<string | undefined>(undefined);
  const focusOpensThread =
    focusId !== undefined &&
    focusToken !== seenFocus &&
    (focusId !== root.id || 'unavailable' in root);
  const open =
    expanded || (submittedId !== null && submittedId !== seenSubmission) || focusOpensThread;
  const focusedRef = useRef<HTMLLIElement>(null);
  const scrolledFocus = useRef<string | undefined>(undefined);
  const submittedRef = useRef<HTMLLIElement>(null);
  const scrolled = useRef<number | null>(null);
  const actor = viewer?.userId ?? 'guest';
  const query = useInfiniteQuery({
    queryKey: replyKey(postId, viewer?.userId, root.id),
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam, signal }) => {
      const sameActor = () =>
        (client.getQueryData<MeResponse | null>(['me'])?.userId ?? 'guest') === actor;
      if (!sameActor()) throw { status: 409, data: null };
      const page = await getCommentReplies(postId, root.id, pageParam, signal);
      if (!sameActor()) throw { status: 409, data: null };
      return page;
    },
    getNextPageParam: (page) => page.nextCursor,
    enabled: open && root.repliesCount > 0 && viewer !== undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (!submittedId || scrolled.current === submittedId || !submittedRef.current) return;
    submittedRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    scrolled.current = submittedId;
  }, [submittedId, query.data]);
  const items = [
    ...new Map(
      query.data?.pages.flatMap((page) => page.items).map((item) => [item.id, item]),
    ).values(),
  ].reverse();
  if (focusId !== undefined && focusComment === null) {
    const index = items.findIndex((item) => item.id === focusId);
    if (index >= 0) items.splice(index, 1);
  }
  if (focusComment?.rootId === root.id) {
    const index = items.findIndex((item) => item.id === focusComment.id);
    if (index >= 0) items[index] = focusComment;
    else {
      items.push(focusComment);
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
    }
  }
  useEffect(() => {
    if (focusId === undefined || scrolledFocus.current === focusToken || !focusedRef.current)
      return;
    focusedRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    scrolledFocus.current = focusToken;
  }, [focusId, focusToken, focusComment, query.data, open]);
  const emptyReread = useRef<string | null>(null);
  const scope = `${actor}:${postId}:${root.id}`;
  const { isSuccess, isFetching, hasNextPage, fetchNextPage, refetch } = query;
  useEffect(() => {
    if (items.length || root.repliesCount === 0) {
      emptyReread.current = null;
      return;
    }
    if (!open || !isSuccess || isFetching) return;
    if (hasNextPage) {
      void fetchNextPage({ cancelRefetch: false });
      return;
    }
    if (emptyReread.current === scope) return;
    emptyReread.current = scope;
    client.setQueryData<InfiniteData<PostCommentPage>>(
      replyKey(postId, viewer?.userId, root.id),
      (cached) =>
        cached && {
          ...cached,
          pages: cached.pages.slice(0, 1),
          pageParams: cached.pageParams.slice(0, 1),
        },
    );
    void refetch({ cancelRefetch: false });
  }, [
    items.length,
    root.repliesCount,
    root.id,
    open,
    isSuccess,
    isFetching,
    hasNextPage,
    fetchNextPage,
    refetch,
    scope,
    client,
    postId,
    viewer?.userId,
  ]);
  return (
    <>
      <div className={styles.row}>
        {'unavailable' in root ? (
          <p className={styles.unavailable}>{text.unavailableComment.value}</p>
        ) : (
          <PostCommentItem
            comment={root}
            postId={postId}
            postOwnerId={postOwnerId}
            viewer={viewer}
            dateLabel={date.format(new Date(root.createdAt))}
            onReply={onReply}
          />
        )}
      </div>
      {root.repliesCount > 0 && (
        <div className={styles.thread}>
          <Button
            type="button"
            variant="text"
            aria-expanded={open}
            onClick={() => {
              setSeenSubmission(submittedId);
              setSeenFocus(focusToken);
              setExpanded(!open);
            }}
          >
            {open ? text.hideReplies.value : `${text.replies.value} · ${root.repliesCount}`}
          </Button>
          {open && (
            <>
              {query.isPending && <p role="status">{text.loading.value}</p>}
              {query.isError && (
                <div role="alert">
                  <p>{text.loadFailed.value}</p>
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
                {items.map((item) =>
                  'unavailable' in item ? null : (
                    <li
                      key={item.id}
                      id={`post-comment-${item.id}`}
                      className={`${styles.row} ${item.id === focusId ? styles.focused : ''}`}
                      ref={
                        item.id === focusId
                          ? focusedRef
                          : item.id === submittedId
                            ? submittedRef
                            : undefined
                      }
                    >
                      <PostCommentItem
                        comment={item}
                        postId={postId}
                        postOwnerId={postOwnerId}
                        viewer={viewer}
                        dateLabel={date.format(new Date(item.createdAt))}
                        onReply={onReply}
                      />
                    </li>
                  ),
                )}
              </ul>
            </>
          )}
        </div>
      )}
    </>
  );
}
