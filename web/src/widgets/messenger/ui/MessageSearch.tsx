'use client';
import { useDictionary, useLocale } from 'next-intlayer';
import { useMessageSearch } from '@/features/messaging';
import { searchContent, type SearchHit } from '@/entities/message';
import { Icon } from '@/shared/ui/Icon';
import styles from './MessageSearch.module.scss';

export function MessageSearch({ actor, value, onChange, conversationId, onSelect, onClose }: {
  actor: string; value: string; onChange: (value: string) => void; conversationId?: string;
  onSelect: (hit: SearchHit) => void; onClose?: () => void;
}) {
  const text = useDictionary(searchContent);
  const { locale } = useLocale();
  const query = useMessageSearch(actor, value, conversationId);
  const stamp = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <section className={styles.search} aria-label={conversationId ? text.local.value : text.title.value}>
      <div className={styles.field}>
        <Icon iconId="search-outline" width="19" height="19" />
        <input type="search" value={value} maxLength={400} placeholder={text.placeholder.value}
          aria-label={conversationId ? text.local.value : text.title.value}
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape') { onChange(''); onClose?.(); } }} />
        {(value || onClose) && <button type="button" aria-label={text.close.value} onClick={() => { onChange(''); onClose?.(); }}>×</button>}
      </div>
      {(value || conversationId) && <div className={styles.results}>
        {!query.valid ? <p role="status">{text.hint.value}</p> : query.waiting && !query.items.length ? <p role="status">{text.loading.value}</p> : query.isError ? (
          <div role="alert"><p>{text.failed.value}</p><button type="button" onClick={() => void query.refetch()}>{text.retry.value}</button></div>
        ) : !query.items.length ? <p role="status">{text.empty.value}</p> : query.items.map(hit => (
          <button type="button" className={styles.result} key={hit.messageId} onClick={() => onSelect(hit)}>
            <span className={styles.heading}><strong>{hit.peer.userName}</strong><time dateTime={hit.createdAt}>{stamp.format(new Date(hit.createdAt))}</time></span>
            <span className={styles.author}>{hit.authorProfileId === hit.peer.profileId ? hit.peer.userName : text.you.value}</span>
            <span className={styles.snippet} dir="auto"><SearchHighlight value={hit.text} query={value.trim()} /></span>
          </button>
        ))}
        {query.hasNextPage && query.items.length > 0 && <button className={styles.more} type="button" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? text.loading.value : text.more.value}</button>}
      </div>}
    </section>
  );
}

function SearchHighlight({ value, query }: { value: string; query: string }) {
  const index = value.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return value;
  return <>{value.slice(0, index)}<mark>{value.slice(index, index + query.length)}</mark>{value.slice(index + query.length)}</>;
}
