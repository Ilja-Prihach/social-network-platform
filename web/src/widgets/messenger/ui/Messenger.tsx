'use client';
import { useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import { useConversationList, useMessagingRealtime } from '@/features/messaging';
import { useMe } from '@/features/auth/model/useMe';
import { messagingContent, voiceContent, groupsContent,conversationName } from '@/entities/message';
import { Icon } from '@/shared/ui/Icon';
import { Button } from '@/shared/ui/Button';
import { ConversationAvatar } from './ConversationAvatar';
import { GroupCreateDialog } from './GroupCreateDialog';
import { ConversationPanel } from './ConversationPanel';
import { ConversationActions } from './ConversationActions';
import { ConversationIndicators } from './ConversationIndicators';
import { MessageSearch } from './MessageSearch';
import styles from './Messenger.module.scss';

function AuthenticatedMessenger({ actor, profileId }: { actor: string; profileId: number }) {
  const voice = useDictionary(voiceContent),groups=useDictionary(groupsContent);
  const [creating,setCreating]=useState(false);
  const text = useDictionary(messagingContent),
    { locale } = useLocale();
  const params = useSearchParams(),
    router = useRouter();
  const id = params?.get('conversationId') ?? null;
  const folder = params?.get('folder') === 'hidden' ? 'hidden' : 'main';
  const list = useConversationList(actor, folder);
  const [search, setSearch] = useState('');
  const switchFolder = () => {
    const next = new URLSearchParams(params?.toString());
    if (folder === 'main') next.set('folder', 'hidden');
    else next.delete('folder');
    router.replace(getLocalizedUrl(`/messenger?${next.toString()}`, locale));
  };
  const stamp = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
  return (
    <div className={`${styles.shell} ${id ? styles.selected : ''}`}>
      <aside className={styles.sidebar} aria-label={text.title.value}>
        <div className={styles.list_toolbar}>
          <button type="button" className={styles.create_button} aria-label={groups.create.value} title={groups.create.value} onClick={()=>setCreating(true)}>
            <Icon iconId="edit-2-outline" width="20" height="20" />
          </button>
          <MessageSearch actor={actor} value={search} onChange={setSearch} onSelect={hit => router.push(getLocalizedUrl(`/messenger?conversationId=${hit.conversationId}&messageId=${hit.messageId}&jump=${crypto.randomUUID()}`, locale))} />
        </div>
        <div className={styles.list_heading}>
          <h2>{folder === 'hidden' ? text.hiddenChats.value : text.direct.value}</h2>
          <div className={styles.list_actions}>
            <button
              type="button"
              className={styles.refresh}
              onClick={() => {
                const next = new URLSearchParams(params?.toString());
                if (folder === 'main') next.set('folder', 'hidden');
                else next.delete('folder');
                router.replace(getLocalizedUrl(`/messenger?${next.toString()}`, locale));
              }}
            >
              {folder === 'hidden' ? text.mainChats.value : text.hiddenChats.value}
            </button>
            <button
              className={styles.refresh}
              type="button"
              onClick={() => void list.refetch()}
              disabled={list.isFetching}
            >
              {text.refresh.value}
            </button>
          </div>
        </div>
        {!search.trim() && <nav className={styles.list} aria-label={text.direct.value}>
          {!list.validated && list.isFetching && (
            <div className={styles.skeletons} role="status" aria-label={text.loading.value}>
              {[0, 1, 2, 3].map((key) => (
                <div key={key} className={styles.skeleton} />
              ))}
            </div>
          )}
          {list.isError && (
            <div className={styles.list_status} role="alert">
              <p>{text.failed.value}</p>
              <Button
                variant="outline"
                onClick={() =>
                  list.isFetchNextPageError ? void list.fetchNextPage() : void list.refetch()
                }
              >
                {text.retry.value}
              </Button>
            </div>
          )}
          {list.validated && !list.isError && !list.items.length && (
            <div className={styles.list_status}>
              <Icon iconId="message-circle-outline" width="32" height="32" />
              <h3>{text.noChats.value}</h3>
              <p>{text.startHint.value}</p>
            </div>
          )}
          {list.items.map((item) => (
            <div className={styles.chat_item} key={item.id}>
              <Link
                className={`${styles.chat_row} ${item.id === id ? styles.active : ''}`}
                href={getLocalizedUrl(
                  `/messenger?conversationId=${encodeURIComponent(item.id)}${folder === 'hidden' ? '&folder=hidden' : ''}`,
                  locale,
                )}
                aria-current={item.id === id ? 'page' : undefined}
              >
                <ConversationAvatar actor={actor} conversation={item} />
                <span className={styles.chat_copy}>
                  <span className={styles.chat_title}>
                    <strong>{conversationName(item)}</strong>
                    <ConversationIndicators settings={item.settings} />
                    {item.lastMessage && (
                      <time dateTime={item.lastMessage.createdAt}>
                        {stamp.format(new Date(item.lastMessage.createdAt))}
                      </time>
                    )}
                    {item.unreadCount > 0 && (
                      <span
                        className={styles.chat_unread}
                        aria-label={`${text.unread.value}: ${item.unreadCount}`}
                      >
                        {item.unreadCount > 99 ? '99+' : item.unreadCount}
                      </span>
                    )}
                  </span>
                  <span className={styles.preview} dir="auto">
                    {item.lastMessage
                      ? `${item.lastMessage.isOwn ? `${text.you.value}: ` : ''}${item.lastMessage.deletedAt ? text.deleted.value : item.lastMessage.attachmentKind === 'voice' ? voice.message.value : item.lastMessage.text}`
                      : text.emptyHint.value}
                  </span>
                </span>
              </Link>
              <div className={styles.chat_actions}>
                <ConversationActions actor={actor} conversation={item} />
              </div>
            </div>
          ))}
          {list.validated && list.hasNextPage && (
            <button
              type="button"
              className={styles.more}
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              {list.isFetchingNextPage ? text.loading.value : text.more.value}
            </button>
          )}
        </nav>}
      </aside>
      {creating&&<GroupCreateDialog actor={actor} contacts={{
        items:list.items.flatMap(item=>item.kind==='direct'?[item.peer]:[]),
        pending:list.isFetching,hasMore:!!list.hasNextPage,failed:list.isError,
        loadMore:()=>void list.fetchNextPage(),retry:()=>void list.refetch(),
      }} onClose={()=>setCreating(false)} onCreated={group=>{setCreating(false);router.push(getLocalizedUrl(`/messenger?conversationId=${group}`,locale));}}/>}
      {id ? (
        <ConversationPanel
          key={`${actor}:${id}`}
          actor={actor}
          profileId={profileId}
          id={id}
          onBack={() =>
            router.push(
              getLocalizedUrl(
                folder === 'hidden' ? '/messenger?folder=hidden' : '/messenger',
                locale,
              ),
            )
          }

          choices={{
            folder,
            switchFolder,
            items: list.items,
            hasNextPage: !!list.hasNextPage,
            loading: list.isFetching,
            error: list.isError,
            more: () => {
              void list.fetchNextPage();
            },
            retry: () => {
              void list.refetch();
            },
          }}
        />
      ) : (
        <div className={styles.welcome}>
          <span className={styles.welcome_mark}>
            <Icon iconId="message-circle-outline" width="44" height="44" />
          </span>
          <h2>{text.choose.value}</h2>
          <p>{text.chooseHint.value}</p>
          <span className={styles.welcome_line} />
        </div>
      )}
    </div>
  );
}

export function Messenger() {
  const me = useMe(),
    text = useDictionary(messagingContent);
  const realtime = useMessagingRealtime();
  return (
    <section className={styles.page}>
      <header className={styles.page_heading}>
        <span className={styles.heading_icon}>
          <Icon iconId="message-circle-outline" />
        </span>
        <div>
          <h1>{text.title.value}</h1>
          <p>{text.subtitle.value}</p>
        </div>
      </header>
      {me.data && realtime.actor === me.data.userId && realtime.state !== 'connected' && (
        <div className={styles.connection_state} role="status">
          <span>
            {realtime.state === 'connecting'
              ? text.connecting.value
              : realtime.state === 'recovering'
                ? text.recovering.value
                : text.realtimeOffline.value}
          </span>
          <button className={styles.connection_retry} type="button" onClick={realtime.retry}>
            {text.retry.value}
          </button>
        </div>
      )}
      {!me.isFetchedAfterMount || me.isPending ? (
        <div className={styles.gate} role="status">
          {text.loading.value}
        </div>
      ) : me.isError ? (
        <div className={styles.gate} role="alert">
          <p>{text.failed.value}</p>
          <Button variant="outline" onClick={() => void me.refetch()}>
            {text.retry.value}
          </Button>
        </div>
      ) : !me.data ? (
        <div className={styles.gate}>
          <h2>{text.signIn.value}</h2>
          <Button href="/sign-in">{text.login.value}</Button>
        </div>
      ) : (
        <AuthenticatedMessenger
          key={me.data.userId}
          actor={me.data.userId}
          profileId={me.data.profileId}
        />
      )}
    </section>
  );
}
