'use client';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary, useLocale } from 'next-intlayer';
import {
  useConversation,
  useMessageContext,
  useForwardMessage,
  useMessageReactions,
  useMessagePins,
  useMessageActions,
  useMessagingRealtime,
  useMessageVisibility,
  PresenceLabel,
  searchAnchor,
} from '@/features/messaging';
import { messagingContent, voiceContent, messagePreviewText, searchContent,groupsContent,conversationName } from '@/entities/message';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { isApiError } from '@/shared/api/types';
import { PeerAvatar } from './PeerAvatar';
import { MessageMenu } from './MessageMenu';
import { MessageAttachments } from './MessageAttachments';
import { VoiceRecorder } from './VoiceRecorder';
import { AttachmentComposer } from './AttachmentComposer';
import { PinnedMessagesPanel } from './PinnedMessagesPanel';
import { ConversationActions } from './ConversationActions';
import { ConversationIndicators } from './ConversationIndicators';
import { MessageSearch } from './MessageSearch';
import { ConversationAvatar } from './ConversationAvatar';
import { GroupDetails } from './GroupDetails';
import { MessageReadersDialog } from './MessageReadersDialog';
import { MessageText } from './MessageText';
import { MessageLinkPreview } from './MessageLinkPreview';
import { createMessageJump } from './messageJump';
import { MessageReactorsDialog } from './MessageReactionsDialog';
import { MessageReactionPicker, type ReactionTarget } from './MessageReactionPicker';
import { QUICK_REACTIONS } from '@/shared/ui/EmojiPicker';
import { ForwardDialog, type ConversationChoices } from './ForwardDialog';
import { showAlert } from '@/shared/ui/Alert';
import styles from './Messenger.module.scss';

export function ConversationPanel({
  actor,
  id,
  profileId,
  onBack,
  choices,
}: {
  actor: string;
  id: string;
  profileId: number;
  onBack: () => void;
  choices: ConversationChoices;
}) {
  const {
    conversation,
    detail,
    history: latestHistory,
    messages: latestMessages,
    validated: latestValidated,
    draft,
    change,
    submit,
    sendError,
    uploads,
    reply,
  } = useConversation(actor, id);
  const [voiceActive,setVoiceActive]=useState(false);
  const [groupDetails,setGroupDetails]=useState(false),[readerMessage,setReaderMessage]=useState<string|null>(null);
  const groupText=useDictionary(groupsContent);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const searchText = useDictionary(searchContent);
  const params = useSearchParams();
  const anchor = searchAnchor(params?.get('messageId') ?? null);
  const anchorRequest = params?.get('jump');
  const context = useMessageContext(actor, id, draft.replyTo?.id);
  const history = context.anchor ? context : latestHistory;
  const messages = context.anchor ? context.items : latestMessages;
  const validated = context.anchor ? !!context.data : latestValidated;
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const messageJump = useRef(createMessageJump());
  const [jumpRequest, setJumpRequest] = useState(0);
  const voiceText = useDictionary(voiceContent);
  const text = useDictionary(messagingContent),
    { locale } = useLocale();
  const viewport = useRef<HTMLDivElement>(null);
  const realtime = useMessagingRealtime();
  const actions = useMessageActions(actor, id);
  const forward = useForwardMessage(actor);
  const reaction = useMessageReactions(actor, id);
  const pins = useMessagePins(actor, id);
  const [reactionTarget, setReactionTarget] = useState<ReactionTarget | null>(null);
  const closeReactionPicker = useCallback(() => {
    reactionTarget?.restoreFocus();
    setReactionTarget(null);
  }, [reactionTarget]);
  const [reactorsTarget, setReactorsTarget] = useState<{
    messageId: string;
    emoji?: string;
  } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const deadlines = messages
      .filter((message) => message.authorProfileId === profileId && !message.deletedAt)
      .map((message) => new Date(message.createdAt).getTime() + 4 * 60 * 60 * 1000)
      .filter((deadline) => deadline > now);
    if (!deadlines.length) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(1, Math.min(...deadlines) - Date.now() + 1),
    );
    return () => clearTimeout(timer);
  }, [messages, profileId, now]);
  const actionCode = isApiError<{ error?: { code?: string } }>(actions.error)
    ? actions.error.data?.error?.code
    : null;
  const actionErrorText =
    actionCode === 'MESSAGE_VERSION_CONFLICT'
      ? text.editConflict.value
      : actionCode === 'MESSAGE_EDIT_EXPIRED'
        ? text.editExpired.value
        : text.actionFailed.value;
  const [historyNode, setHistoryNode] = useState<HTMLDivElement | null>(null);
  const mountHistory = useCallback((node: HTMLDivElement | null) => {
    viewport.current = node;
    setHistoryNode(node);
  }, []);
  useMessageVisibility(actor, id, profileId, messages, historyNode);
  const { setActiveConversation, setTyping } = realtime;
  const typingSentAt = useRef(0);
  useEffect(() => {
    setActiveConversation(id);
    const stop = () => setTyping(id, false);
    const visibility = () => {
      if (document.visibilityState !== 'visible') stop();
    };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      stop();
      setActiveConversation(null);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [id, setActiveConversation, setTyping]);
  useEffect(() => {
    if (draft.pending || !draft.text.trim()) setTyping(id, false);
  }, [draft.pending, draft.text, id, setTyping]);
  const changeText = (value: string) => {
    change(value);
    if (!value.trim()) {
      setTyping(id, false);
      typingSentAt.current = 0;
    } else if (Date.now() - typingSentAt.current >= 3000) {
      typingSentAt.current = Date.now();
      setTyping(id, true);
    }
  };
  const olderAnchor = useRef<{ height: number; top: number } | null>(null);
  const initialized = useRef(false),
    lastSeen = useRef<string | null>(null);
  const first = messages[0]?.id,
    last = messages.at(-1)?.id;
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node || !validated) return;
    if (olderAnchor.current && history.isFetchingNextPage) return;
    if (olderAnchor.current) {
      node.scrollTop = olderAnchor.current.top + node.scrollHeight - olderAnchor.current.height;
      olderAnchor.current = null;
    } else if (
      !context.anchor &&
      (!initialized.current ||
        (lastSeen.current !== last && messages.at(-1)?.authorProfileId === profileId))
    ) {
      node.scrollTop = node.scrollHeight;
    }
    initialized.current = true;
    lastSeen.current = last ?? null;
  }, [
    first,
    last,
    messages.length,
    validated,
    profileId,
    messages,
    history.isFetchingNextPage,
    context.anchor,
  ]);
  useEffect(() => {
    if (historyNode) messageJump.current.flush(historyNode);
  }, [jumpRequest, messages, historyNode]);
  useEffect(() => {
    if (!highlighted) return;
    const timer = setTimeout(() => setHighlighted(null), 2500);
    return () => clearTimeout(timer);
  }, [highlighted]);
  const jump = (messageId: string) => {
    messageJump.current.request(messageId);
    setJumpRequest((request) => request + 1);
    if (messages.some((message) => message.id === messageId)) setHighlighted(messageId);
    else {
      setHighlighted(null);
      context.open(messageId);
    }
  };
  const openContext = context.open;
  useEffect(() => {
    if (!anchor) return;
    // URL navigation is external state. Schedule its context/jump after commit;
    // cleanup prevents an older navigation from opening after a newer one.
    const timer = setTimeout(() => {
      messageJump.current.request(anchor);
      setJumpRequest(request => request + 1);
      openContext(anchor);
    }, 0);
    return () => clearTimeout(timer);
  }, [anchor, anchorRequest, openContext]);
  const loadOlder = async () => {
    if (history.isFetchingNextPage) return;
    const node = viewport.current;
    if (node) olderAnchor.current = { height: node.scrollHeight, top: node.scrollTop };
    const result = await history.fetchNextPage();
    if (result.isError) olderAnchor.current = null;
  };
  const reload = () => {
    void detail.refetch();
    void history.refetch();
  };
  const count = Array.from(draft.text).length;
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const date = (value: string) => new Date(value.replace(/(\.\d{3})\d+Z$/, '$1Z'));
  const sendErrorText =
    isApiError(sendError) && sendError.status === 429
      ? text.rate.value
      : draft.attempt
        ? text.sendFailed.value
        : text.invalid.value;

  return (
    <section
      className={styles.thread}
      aria-label={conversation?conversationName(conversation):text.direct.value}
    >
      {forward.source && (
        <ForwardDialog
          actor={actor}
          source={
            messages.find((message) => message.id === forward.source!.id) ??
            latestMessages.find((message) => message.id === forward.source!.id) ??
            null
          }
          choices={choices}
          pending={forward.pending}
          error={forward.error}
          attemptTarget={forward.attempt?.conversationId}
          onClose={forward.close}
          onChoose={(conversationId) => {
            void forward.send(conversationId).then((ok) => {
              if (ok) showAlert(text.forwarded.value, 'success');
            });
          }}
        />
      )}
      {reactionTarget && (
        <MessageReactionPicker
          message={
            messages.find((message) => message.id === reactionTarget.messageId) ??
            latestMessages.find((message) => message.id === reactionTarget.messageId) ??
            null
          }
          target={reactionTarget}
          pending={reaction.pendingId !== null}
          error={reaction.error}
          onClose={closeReactionPicker}
          onSelect={(emoji) => {
            void reaction.set(reactionTarget.messageId, emoji).then((ok) => {
              if (ok) closeReactionPicker();
            });
          }}
        />
      )}
      {reactorsTarget && (
        <MessageReactorsDialog
          actor={actor}
          conversation={id}
          messageId={reactorsTarget.messageId}
          emoji={reactorsTarget.emoji}
          onClose={() => setReactorsTarget(null)}
        />
      )}
      {groupDetails&&conversation?.kind==='group'&&<GroupDetails actor={actor} conversation={conversation} onClose={()=>setGroupDetails(false)} onLeft={onBack}/>}
      {readerMessage&&conversation&&<MessageReadersDialog actor={actor} id={id} message={readerMessage} onClose={()=>setReaderMessage(null)}/>}
      <header className={styles.thread_header}>
        <button
          className={`${styles.icon_button} ${styles.back}`}
          type="button"
          onClick={onBack}
          aria-label={text.back.value}
        >
          <Icon iconId="arrow-back-outline" />
        </button>
        {conversation ? (
          <>
            <ConversationAvatar actor={actor} conversation={conversation} />
            <div className={styles.peer_heading}>
              {conversation.kind==='direct'?<Link href={getLocalizedUrl(`/profile/${conversation.peer.profileId}`,locale)}>{conversation.peer.userName}</Link>:<button type="button" className={styles.refresh} onClick={()=>setGroupDetails(true)}>{conversation.group.title}</button>}
              {realtime.typing[id]?.typing ? (
                <span className={styles.typing}>{text.peerTyping.value}</span>
              ) : (
                conversation.kind==='direct'?<PresenceLabel profileId={conversation.peer.profileId}/>:<span>{groupText.members.value}: {conversation.group.memberCount}</span>
              )}
            </div>
          </>
        ) : (
          <span className={styles.peer_heading}>{text.direct.value}</span>
        )}
        {conversation && <ConversationIndicators settings={conversation.settings} />}
        {conversation && <ConversationActions actor={actor} conversation={conversation} />}
        {conversation && <button type="button" className={styles.refresh} aria-label={searchText.local.value} title={searchText.local.value} aria-expanded={searchOpen} onClick={() => setSearchOpen(open => !open)}><Icon iconId="search-outline" width="20" height="20" /></button>}
        <button
          type="button"
          className={styles.refresh}
          onClick={reload}
          disabled={detail.isFetching || history.isFetching}
        >
          {text.refresh.value}
        </button>
      </header>
      {searchOpen && <MessageSearch actor={actor} value={search} onChange={setSearch} conversationId={id} onClose={() => setSearchOpen(false)} onSelect={hit => { jump(hit.messageId); setSearchOpen(false); }} />}
      {validated && <PinnedMessagesPanel pins={pins} onJump={jump} />}
      {detail.isError ? (
        <div className={styles.centered} role="alert">
          <p>
            {isApiError(detail.error) && detail.error.status === 404
              ? text.unavailable.value
              : text.failed.value}
          </p>
          <Button variant="outline" onClick={reload}>
            {text.retry.value}
          </Button>
        </div>
      ) : !conversation ? (
        <div className={styles.centered} role="status">
          {text.loading.value}
        </div>
      ) : (
        <>
          {context.anchor && (
            <div className={styles.context_toolbar}>
              <span>{text.originalContext.value}</span>
              {context.hasPreviousPage && (
                <button
                  className={styles.message_action}
                  type="button"
                  disabled={context.isFetching}
                  onClick={() => void context.fetchPreviousPage()}
                >
                  {text.newerMessages.value}
                </button>
              )}
              <button
                className={styles.message_action}
                type="button"
                onClick={() => {
                  messageJump.current.cancel();
                  context.close();
                }}
              >
                {text.returnLatest.value}
              </button>
            </div>
          )}
          <div
            className={styles.history}
            ref={mountHistory}
            tabIndex={0}
            aria-label={text.direct.value}
          >
            {!validated && history.isFetching ? (
              <div className={styles.centered} role="status">
                {text.loading.value}
              </div>
            ) : (
              <>
                {history.isError && (
                  <div className={styles.inline_error} role="alert">
                    <span>{text.failed.value}</span>
                    <button
                      className={styles.error_retry}
                      type="button"
                      onClick={() =>
                        history.isFetchNextPageError ? void loadOlder() : void history.refetch()
                      }
                    >
                      {text.retry.value}
                    </button>
                  </div>
                )}
                {validated && history.hasNextPage && (
                  <div className={styles.history_start}>
                    <button
                      type="button"
                      disabled={history.isFetchingNextPage}
                      onClick={() => void loadOlder()}
                    >
                      {history.isFetchingNextPage ? text.loading.value : text.older.value}
                    </button>
                  </div>
                )}
                {validated && !history.hasNextPage && messages.length > 0 && (
                  <p className={styles.history_start}>{text.beginning.value}</p>
                )}
                {validated && !history.isError && messages.length === 0 && (
                  <div className={styles.centered}>
                    <span className={styles.empty_mark}>
                      <Icon iconId="message-circle-outline" width="32" height="32" />
                    </span>
                    <h2>{text.empty.value}</h2>
                    <p>{text.emptyHint.value}</p>
                  </div>
                )}
                {messages.map((message, index) => {
                  const label = day.format(date(message.createdAt));
                  const previous = messages[index - 1];
                  const separator = !previous || day.format(date(previous.createdAt)) !== label;
                  const own = message.authorProfileId === profileId;
                  return (
                    <Fragment key={message.id}>
                      {separator && (
                        <div className={styles.day}>
                          <span>{label}</span>
                        </div>
                      )}
                      <div
                        className={`${styles.message_row} ${own ? styles.own : ''} ${message.id === (highlighted ?? context.anchor) ? styles.highlighted : ''}`}
                        data-message-row={message.id}
                        data-message-id={own || message.deletedAt ? undefined : message.id}
                      >
                        <div className={styles.bubble}>
                          {conversation.kind==='group'&&!own&&<div className={styles.group_author}><PeerAvatar name={message.author.userName} src={message.author.avatarUrl}/><strong>{message.author.userName}</strong></div>}
                          {message.forwardedFrom && !message.deletedAt && (
                            <Link
                              className={styles.forward_author}
                              href={getLocalizedUrl(
                                `/profile/${message.forwardedFrom.profileId}`,
                                locale,
                              )}
                            >
                              {text.forwardedFrom.value} {message.forwardedFrom.userName}
                            </Link>
                          )}

                          {message.replyTo && (
                            <button
                              className={styles.reply_quote}
                              type="button"
                              disabled={message.replyTo.state !== 'available'}
                              onClick={() => jump(message.replyTo!.id)}
                            >
                              <strong>
                                {message.replyTo.author?.userName ?? text.originalUnavailable.value}
                              </strong>
                              <span dir="auto">
                                {message.replyTo.state === 'available'
                                  ? message.replyTo.attachmentKind === 'voice' ? voiceText.message.value : message.replyTo.text
                                  : message.replyTo.state === 'deleted'
                                    ? text.deleted.value
                                    : text.originalUnavailable.value}
                              </span>
                            </button>
                          )}
                          <MessageAttachments actor={actor} message={message} />
                          {actions.editing?.id === message.id && !message.deletedAt ? (
                            <form
                              className={styles.edit_form}
                              onSubmit={(event) => {
                                event.preventDefault();
                                void actions.save();
                              }}
                            >
                              <label htmlFor={`edit-${message.id}`}>{text.editLabel.value}</label>
                              <textarea
                                id={`edit-${message.id}`}
                                rows={3}
                                value={actions.editing.text}
                                disabled={actions.pending}
                                onChange={(event) => actions.changeEdit(event.target.value)}
                              />
                              {!!actions.error && <p role="alert">{actionErrorText}</p>}
                              {actionCode === 'MESSAGE_VERSION_CONFLICT' && (
                                <div className={styles.edit_conflict}>
                                  <span>{text.serverVersion.value}</span>
                                  <blockquote dir="auto">{messagePreviewText(message, voiceText.message.value)}</blockquote>
                                  <button
                                    className={styles.message_action}
                                    type="button"
                                    disabled={
                                      actions.pending || message.version === actions.editing.version
                                    }
                                    onClick={() => actions.rebase(message)}
                                  >
                                    {text.useCurrentVersion.value}
                                  </button>
                                </div>
                              )}
                              <div className={styles.action_buttons}>
                                <button
                                  className={styles.message_action}
                                  type="submit"
                                  disabled={
                                    actions.pending ||
                                    (!actions.editing.text.trim() &&
                                      !message.attachments?.length) ||
                                    Array.from(actions.editing.text).length > 10000 ||
                                    actionCode === 'MESSAGE_VERSION_CONFLICT'
                                  }
                                >
                                  {text.saveEdit.value}
                                </button>
                                <button
                                  className={styles.message_action}
                                  type="button"
                                  disabled={actions.pending}
                                  onClick={actions.cancel}
                                >
                                  {text.cancelAction.value}
                                </button>
                              </div>
                            </form>
                          ) : (
                            <p
                              dir="auto"
                              className={message.deletedAt ? styles.deleted : undefined}
                            >
                              {message.deletedAt ? text.deleted.value : <MessageText text={message.text ?? ''} />}
                            </p>
                          )}
                          {actions.removing?.id === message.id && (
                            <div
                              className={styles.delete_confirmation}
                              role="group"
                              aria-label={text.messageActions.value}
                            >
                              <p>
                                {actions.removing.scope === 'self'
                                  ? text.confirmSelf.value
                                  : text.confirmEveryone.value}
                              </p>
                              {!!actions.error && <p role="alert">{actionErrorText}</p>}
                              <div className={styles.action_buttons}>
                                <button
                                  className={`${styles.message_action} ${styles.destructive}`}
                                  type="button"
                                  disabled={actions.pending}
                                  onClick={() => void actions.confirmDelete()}
                                >
                                  {actions.removing.scope === 'self'
                                    ? text.deleteSelf.value
                                    : text.deleteEveryone.value}
                                </button>
                                <button
                                  className={styles.message_action}
                                  type="button"
                                  disabled={actions.pending}
                                  onClick={actions.cancel}
                                >
                                  {text.cancelAction.value}
                                </button>
                              </div>
                            </div>
                          )}
                          {!message.deletedAt && /https?:\/\//i.test(message.text ?? '') && <MessageLinkPreview key={`${actor}:${message.id}:${message.version}`} actor={actor} conversation={id} message={message.id} version={message.version} />}
                          <div className={styles.bubble_meta}>
                            {message.editedAt && !message.deletedAt && (
                              <span title={date(message.editedAt).toLocaleString(locale)}>
                                {text.edited.value}
                              </span>
                            )}
                            <time
                              dateTime={message.createdAt}
                              title={date(message.createdAt).toLocaleString(locale)}
                            >
                              {time.format(date(message.createdAt))}
                            </time>
                            {conversation.kind==='group'&&!message.deletedAt&&<button type="button" className={styles.message_action} onClick={()=>setReaderMessage(message.id)}>{groupText.read.value}: {message.readCount}</button>}
                            {own && conversation.kind==='direct' && !message.deletedAt && (
                              <span
                                role="img"
                                className={`${styles.receipt} ${message.readAt ? styles.receipt_read : ''}`}
                                aria-label={
                                  message.readAt
                                    ? text.read.value
                                    : message.deliveredAt
                                      ? text.delivered.value
                                      : text.sent.value
                                }
                                title={
                                  message.readAt
                                    ? text.read.value
                                    : message.deliveredAt
                                      ? text.delivered.value
                                      : text.sent.value
                                }
                              >
                                {message.deliveredAt ? '✓✓' : '✓'}
                              </span>
                            )}
                          </div>
                          <div className={styles.message_edge}>
                            {!message.deletedAt && (message.reactions ?? []).length > 0 && (
                              <div
                                className={styles.message_reactions}
                                role="group"
                                aria-label={text.reactionsLabel.value}
                              >
                                {(message.reactions ?? []).map((item) => (
                                  <span className={styles.reaction_badge} key={item.emoji}>
                                    <button
                                      className={styles.reaction_badge_button}
                                      type="button"
                                      disabled={reaction.pendingId !== null}
                                      aria-pressed={message.myReaction === item.emoji}
                                      aria-label={`${item.emoji} ${item.count}`}
                                      onClick={() => {
                                        void reaction
                                          .set(
                                            message.id,
                                            message.myReaction === item.emoji
                                              ? undefined
                                              : item.emoji,
                                          )
                                          .then((ok) => {
                                            if (!ok) showAlert(text.reactionFailed.value, 'error');
                                          });
                                      }}
                                    >
                                      <span className={styles.reaction_emoji}>{item.emoji}</span>
                                    </button>
                                    {item.count > 1 && <button
                                      className={`${styles.reaction_badge_button} ${styles.reaction_details}`}
                                      type="button"
                                      aria-label={`${text.reactors.value} ${item.emoji}`}
                                      title={text.reactors.value}
                                      onClick={() =>
                                        setReactorsTarget({
                                          messageId: message.id,
                                          emoji: item.emoji,
                                        })
                                      }
                                    >
                                      <span className={styles.reaction_count}>{item.count}</span>
                                    </button>}
                                  </span>
                                ))}
                              </div>
                            )}
                            <MessageMenu
                              label={text.messageActions.value}
                              header={
                                !message.deletedAt
                                  ? (close, restoreFocus) => (
                                      <div
                                        className={styles.quick_reactions}
                                        role="group"
                                        aria-label={text.chooseReaction.value}
                                      >
                                        {QUICK_REACTIONS.map((emoji) => (
                                          <button
                                            key={emoji}
                                            type="button"
                                            className={styles.quick_reaction}
                                            aria-label={emoji}
                                            aria-pressed={message.myReaction === emoji}
                                            disabled={reaction.pendingId !== null}
                                            onClick={() => {
                                              close();
                                              restoreFocus();
                                              void reaction
                                                .set(
                                                  message.id,
                                                  message.myReaction === emoji ? undefined : emoji,
                                                )
                                                .then((ok) => {
                                                  if (!ok)
                                                    showAlert(text.reactionFailed.value, 'error');
                                                });
                                            }}
                                          >
                                            {emoji}
                                          </button>
                                        ))}
                                        <button
                                          type="button"
                                          className={styles.quick_reaction}
                                          aria-label={text.chooseReaction.value}
                                          disabled={reaction.pendingId !== null}
                                          onClick={(event) => {
                                            const rect =
                                              event.currentTarget.getBoundingClientRect();
                                            const rtl =
                                              getComputedStyle(event.currentTarget).direction ===
                                              'rtl';
                                            reaction.clearError();
                                            close();
                                            setReactionTarget({
                                              messageId: message.id,
                                              anchor: {
                                                left: rect.left,
                                                right: rect.right,
                                                top: rect.top,
                                                bottom: rect.bottom,
                                              },
                                              rtl,
                                              restoreFocus,
                                            });
                                          }}
                                        >
                                          +
                                        </button>
                                      </div>
                                    )
                                  : undefined
                              }
                            >
                              {!message.deletedAt && (conversation.kind==='direct'||conversation.group.myRole==='owner') && (
                                <button
                                  className={styles.message_action}
                                  type="button"
                                  disabled={pins.pendingId !== null}
                                  onClick={() => {
                                    void pins.set(message.id, !message.isPinned).then((ok) => {
                                      if (!ok) showAlert(text.actionFailed.value, 'error');
                                    });
                                  }}
                                >
                                  {message.isPinned
                                    ? text.unpinMessage.value
                                    : text.pinMessage.value}
                                </button>
                              )}
                              {!message.deletedAt && (message.reactions ?? []).length > 0 && (
                                <button
                                  className={styles.message_action}
                                  type="button"
                                  onClick={() => setReactorsTarget({ messageId: message.id })}
                                >
                                  {text.reactors.value}
                                </button>
                              )}
                              {!message.deletedAt && (
                                <button
                                  className={styles.message_action}
                                  type="button"
                                  onClick={() => forward.start(message)}
                                >
                                  {text.forwardMessage.value}
                                </button>
                              )}
                              {!message.deletedAt && (
                                <button
                                  className={styles.message_action}
                                  type="button"
                                  onClick={() => reply(message)}
                                >
                                  {text.replyMessage.value}
                                </button>
                              )}
                              {!message.deletedAt && (
                                <button
                                  className={styles.message_action}
                                  type="button"
                                  onClick={() => {
                                    void (async () => {
                                      try {
                                        await navigator.clipboard.writeText(
                                          messagePreviewText(message, voiceText.message.value),
                                        );
                                        showAlert(text.copied.value, 'success');
                                      } catch {
                                        showAlert(text.copyFailed.value, 'error');
                                      }
                                    })();
                                  }}
                                >
                                  {text.copyMessage.value}
                                </button>
                              )}
                              {own &&
                                !message.deletedAt &&
                                now - date(message.createdAt).getTime() < 4 * 60 * 60 * 1000 && (
                                  <button
                                    className={styles.message_action}
                                    type="button"
                                    disabled={actions.pending}
                                    onClick={() => {
                                      actions.beginEdit(message);
                                    }}
                                  >
                                    {text.editMessage.value}
                                  </button>
                                )}
                              <button
                                className={styles.message_action}
                                type="button"
                                disabled={actions.pending}
                                onClick={() => {
                                  actions.askDelete(message.id, 'self');
                                }}
                              >
                                {text.deleteSelf.value}
                              </button>
                              {(own||(conversation.kind==='group'&&conversation.group.myRole==='owner')) && !message.deletedAt && (
                                <button
                                  className={`${styles.message_action} ${styles.destructive}`}
                                  type="button"
                                  disabled={actions.pending}
                                  onClick={() => {
                                    actions.askDelete(message.id, 'everyone');
                                  }}
                                >
                                  {text.deleteEveryone.value}
                                </button>
                              )}
                            </MessageMenu>
                          </div>
                        </div>
                      </div>
                    </Fragment>
                  );
                })}
              </>
            )}
          </div>
          <form
            className={`${styles.composer} ${voiceActive?styles.voice_mode:''}`}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes('Files')) event.preventDefault();
            }}
            onDrop={(event) => {
              if (event.dataTransfer.files.length) {
                event.preventDefault();
                uploads.add(Array.from(event.dataTransfer.files));
              }
            }}
            onPaste={(event) => {
              if (event.clipboardData.files.length) {
                event.preventDefault();
                uploads.add(Array.from(event.clipboardData.files));
              }
            }}
            onSubmit={(event) => {
              event.preventDefault();
              if(!voiceActive)void submit();
            }}
          >
            {draft.replyTo && (
              <div className={styles.reply_selection}>
                <div>
                  <strong>
                    {text.replyingTo.value}{' '}
                    {draft.replyTo.authorProfileId === profileId
                      ? text.you.value
                      : context.replySource?.author.userName??conversationName(conversation)}
                  </strong>
                  <p dir="auto">
                    {context.preview.isFetching && !context.replySource
                      ? text.loading.value
                      : context.replySource && !context.replySource.deletedAt
                        ? messagePreviewText(context.replySource, voiceText.message.value)
                        : text.originalUnavailable.value}
                  </p>
                </div>
                <button
                  className={styles.message_action}
                  type="button"
                  onClick={() => reply(null)}
                  aria-label={text.cancelReply.value}
                >
                  ×
                </button>
              </div>
            )}
            {draft.failed && (
              <div className={styles.send_error} role="alert">
                <p>{sendErrorText}</p>
                {draft.attempt && (
                  <>
                    <blockquote dir="auto">{draft.attempt.text.slice(0, 160)}</blockquote>
                    <button
                      className={styles.error_retry}
                      type="button"
                      disabled={draft.pending}
                      onClick={() => void submit()}
                    >
                      {text.retry.value}
                    </button>
                  </>
                )}
              </div>
            )}
            <div className={styles.composer_input}>
              <AttachmentComposer
                queue={uploads}
                lockedIds={draft.attempt?.attachmentIds}
                attempt={!!draft.attempt}
              />
              <label className={styles.sr_only} htmlFor={`message-${id}`}>
                {text.placeholder.value}
              </label>
              <textarea
                id={`message-${id}`}
                hidden={voiceActive}
                disabled={voiceActive}
                rows={1}
                placeholder={text.placeholder.value}
                value={draft.text}
                onChange={(event) => changeText(event.target.value)}
                aria-invalid={count > 10_000}
                aria-describedby={`limit-${id}`}
                dir="auto"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (!draft.attempt) void submit();
                  }
                }}
              />
              <VoiceRecorder actor={actor} conversation={id} disabled={draft.pending||!!draft.attempt}
                replyToId={draft.replyTo?.id} onActiveChange={setVoiceActive}
                onSent={(replyToId)=>{if(draft.replyTo?.id===replyToId)reply(null);}} />
              <button
                type="submit"
                className={`${styles.send_button} ${voiceActive?styles.voice_hidden:''}`}
                disabled={
                  draft.pending ||
                  !!draft.attempt ||
                  !uploads.ready ||
                  (!draft.text.trim() && !uploads.items.length) ||
                  count > 10_000
                }
                aria-label={text.send.value}
                title={text.send.value}
              >
                <Icon iconId="paper-plane-outline" />
              </button>
            </div>
            <div className={styles.composer_meta}>
              <span aria-live="polite">{draft.pending ? text.sending.value : text.hint.value}</span>
              <span
                id={`limit-${id}`}
                className={count > 10_000 ? styles.over_limit : ''}
                title={text.limit.value}
              >
                {count.toLocaleString(locale)} / 10 000
              </span>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
