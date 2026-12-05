'use client';

import { useEffect, useId, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { getProfileFollows, type FollowListKind, type FollowViewer } from '@/entities/profile';
import { isApiError } from '@/shared/api/types';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import modalStyles from '@/shared/ui/ModalWindow/ModalWindow.module.scss';
import listContent from '../profile-follow-list.content';
import headerContent from '../profile-header.content';
import styles from './ProfileFollowList.module.scss';

type Props = {
  profileId: number;
  kind: FollowListKind;
  viewer: FollowViewer;
  onClose: () => void;
};

export function ProfileFollowList({ profileId, kind, viewer, onClose }: Props) {
  const text = useDictionary(listContent);
  const header = useDictionary(headerContent);
  const { locale } = useLocale();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const queryKey = ['profile-follows', profileId, viewer.userId, kind];
  const sameAccount = () => {
    const current = queryClient.getQueryData<FollowViewer | null>(['me']);
    return current === undefined || current?.userId === viewer.userId;
  };
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      if (!sameAccount()) throw { status: 409, data: null };
      try {
        const page = await getProfileFollows(profileId, kind, pageParam, signal);
        if (!sameAccount()) throw { status: 409, data: null };
        return page;
      } catch (error) {
        if (isApiError(error) && error.status === 401 && sameAccount())
          void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
        throw error;
      }
    },
    getNextPageParam: (page) => page.nextCursor,
    enabled: sameAccount(),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  // A relation can change while paging; never render the same profile twice.
  const items = [
    ...new Map(
      query.data?.pages.flatMap((page) => page.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const unavailable = isApiError(query.error) && query.error.status === 404;

  return (
    <dialog
      ref={dialogRef}
      className={`${modalStyles.modal} ${styles.dialog}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <div className={modalStyles.title_wrapper}>
          <h2 id={titleId} className={modalStyles.title}>
            {header[kind].value}
          </h2>
          <Button type="button" variant="text" onClick={onClose} aria-label={text.close.value}>
            <Icon iconId="close-outline" />
          </Button>
        </div>
        <div className={styles.body} aria-busy={query.isFetching}>
          <Button
            type="button"
            variant="text"
            disabled={query.isFetching}
            onClick={() => void queryClient.resetQueries({ queryKey, exact: true })}
          >
            {text.reload.value}
          </Button>
          <div role="status">
            {query.isPending && <p>{text.loading.value}</p>}
            {query.isSuccess && !items.length && <p>{text.empty.value}</p>}
          </div>
          <ul className={styles.list}>
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={getLocalizedUrl(`/profile/${item.id}`, locale)}
                  onClick={onClose}
                  className={styles.profile}
                >
                  {item.avatars[0] ? (
                    <Image
                      unoptimized
                      src={item.avatars[0].url}
                      width={40}
                      height={40}
                      alt=""
                      className={styles.avatar}
                    />
                  ) : (
                    <Icon
                      iconId="person-outline"
                      width="40"
                      height="40"
                      className={styles.avatar}
                    />
                  )}
                  <span>{item.userName}</span>
                </Link>
              </li>
            ))}
          </ul>
          {query.isError && (
            <div role="alert">
              <p>{unavailable ? text.unavailable.value : text.failed.value}</p>
              <Button
                type="button"
                variant="secondary"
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
              variant="secondary"
              disabled={query.isFetching}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? text.loading.value : text.more.value}
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
