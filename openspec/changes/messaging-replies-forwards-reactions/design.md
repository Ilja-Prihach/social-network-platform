# Design

## Context

См. proposal.md. Ветка feat/messaging-replies-forwards-reactions от origin/main85f5174, PR37 merged по сообщению владельца; merge/старый CI не перепроверяются. Messaging уже имеет actor-scoped HTTP, private WS hints, lifecycle version/lock/receipts, menu portal и copy. Comments имеют отдельный6emoji allowlist и shared EmojiPicker с callback string; messaging получает отдельный полный каталог без изменения comments.

## Goals / Non-Goals

**Goals:** три сквозных сценария карточки, bounded reads, отсутствие доступа к исходному приватному диалогу через пересылку, сохранение PR03 lifecycle/idempotency и7 небольших commits.

**Non-Goals:** новые пакеты по умолчанию, группы, медиа, premium, глобальный поиск пользователей, новые bell kinds, дублирующий Next BFF/socket протокол, архивирование prior changes. Future media не моделируется заранее.

## Decisions

### Модель и запись

Одна0019 migration: messages.reply_to_id self-FK, внутренний forward_source_id self-FK, nullable forward_author_profile_id/forward_author_name; CHECK согласует пару attribution fields. Message reactions — отдельная relation PK(message_id,account_id), emoji text с bounded length, timestamps и indexes для summaries/reactors. Storage comments не меняется. Existing text fingerprint дополняется неизменяемым исходным контекстом попытки: одинаковый clientMessageId с иным reply/source/target конфликтует.

Existing send получает optional replyToId только в том же диалоге. Новый send проверяет доступность anchor, retry сначала проверяет уже записанную попытку: последующее удаление/скрытие original не создаёт дубликат и не меняет текущий canonical result. Reply anchor при обычном редактировании собственного текста сохраняется.

Forward endpoint принимает только source messageId и clientMessageId, не клиентские text/author. В транзакции проверяется участие в target и доступ к живому, не скрытому source; source row lock не позволяет удалить содержимое во время копирования. Создаётся самостоятельное сообщение с копией текущего текста, первоначальным публичным автором (сохраняется по цепочке), новым sender/time/receipt/обычным message notice. Retry исходной forward попытки возвращает уже принадлежащую actor canonical copy, даже если original позже стал недоступен. Повтор в hidden/deleted target не восстанавливает текст.

Предлагаемая политика: удаление/изменение оригинала не меняет ранее отправленные копии. Редактирование пересланного текста снимает публичную attribution, чтобы не приписывать новые слова исходному автору; внутренний source fingerprint остаётся для retry. При пересылке reply сообщения его приватная quote/anchor не копируется в другой диалог, только текущий текст и public author.

### HTTP/read contracts и поток данных

Widget actions → entities/message API → features actor guard/cache → existing MessagingController auth/expected-viewer/Origin/CSRF/limiter → messaging context/reaction services/transaction → existing reads canonical DTO → post-commit hints. Новые сервисы подключаются через app.module.ts, Next proxy/infra/env не меняются.

Message добавляет replyTo:null|{id,author:null|{profileId,userName},text:string|null,state:'available'|'deleted'|'unavailable'}, forwardedFrom:null|{profileId,userName}, reactions:{emoji,count}[],myReaction:string|null. Internal source IDs/account IDs не выдаются. Полная форма вводится согласованно во всех reads/send/edit DTO и exact consumers/assertions; реакция не увеличивает text edit version. Quotes читаются из актуального source по actor visibility; исходный текст не хранится в quote snapshots. Deleted/hidden источники возвращают безопасную пометку, не старое содержимое. Tombstone своего сообщения не выдаёт quote/attribution/reactions.

Endpoints:

- existing POST messages: {clientMessageId,text,replyToId?}, exact known keys;
- POST conversations/:id/forward: {messageId,clientMessageId} →200 canonical Message; shared send actor limit30/min;
- GET conversations/:id/messages/:messageId/context: bounded окно вокруг доступного original, older/newer cursors; дополнительная direction/cursor пагинация привязана к этому диалогу и anchor;
- PUT conversations/:id/messages/:messageId/reaction: {emoji}, DELETE того же reaction без emoji →canonical {messageId,reactions,myReaction}; participant only, живой и не скрытый target;
- GET conversations/:id/messages/:messageId/reactions: optional emoji filter и scoped cursor,20 публичных профилей, counts/list исключают blocked/unverified одинаково.

Reads получают quote/author/summary batch, без N+1. История/unread/receipt/notice сохраняют текущую приватность, hidden filters до LIMIT. Foreign/missing/unavailable source/target не раскрываются разными ошибками. Новые mutations используют existing bounded actor limiter. Reply/forward создают один обычный message notice; reactions дают WS hints, без дополнительного bell kind в этой карточке.

### Переход к ответу и UI

Reply action показывает отдельную preview bar над composer, с cancel; состав original и draft фиксируется в попытке send/retry. Click quote выделяет загруженный original и прокручивает к нему. Для старого original используется bounded context window с явными older/newer controls и «К новым сообщениям», не цикл догрузки всей истории. Обычная latest history/cache/draft сохраняются; context fetch не подтверждает read сам по себе, действуют существующие visibility rules. Недоступный anchor показывает причину, а не бесконечную загрузку.

Forward открывает диалог выбора существующего чата с пагинацией и подтверждением. Использует текущий list observer/данные или отдельный query scope: второй useConversationList с другим mount-token на том же cache key не добавлять. Неизвестный результат сохраняет clientMessageId и выбранный source/target, чтобы retry не дублировал. Автор отображается отдельной строкой/ссылкой на public profile; ссылка на original private conversation не создаётся. Compose draft не стирается от reply navigation/forward/react.

### Произвольные emoji и reactions UI

Messaging picker: быстрые реакции над меню сообщения; «+» открывает привязанный к меню полный каталог emoji-picker-react@5.1.4 с поиском, категориями и оттенками кожи. Пакет явно одобрен владельцем 2026-12-09, загружается лениво, native Unicode без CDN; emojiVersion16.0 согласован с backend Node24. Статические suggestions и временный skin tone исключают историю в localStorage. UI labels локализованы на шесть языков; he использует английские имена поиска при переведённых категориях. Ручной ввод убран, comments сохраняют прежний picker. Escape/outside/scroll закрывают popover, фокус возвращается к меню, позиция учитывает visualViewport/RTL.

PUT задаёт выбранное состояние идемпотентно, смена заменяет прежнюю row, DELETE снимает; UI toggle не превращается в server toggle. Message badges содержат counts/own selection, click меню позволяет поставить/сменить/снять, отдельное действие открывает paginated reactors. Buttons/picker/modal поддерживают keyboard/mobile/RTL и six locales. Premium3 не реализуется. Personal hide не снимает reaction для peer; global delete удаляет reactions атомарно и закрывает доступ к reactors.

### Realtime/cache и экономия

Все три сценария используют existing messaging.changed после commit: новые сообщения/контекст/reactions обоим участникам, personal hide по прежнему actor only. Кэш actor-bound, mutation patch сохраняет более свежие lifecycle/receipt поля, затем защищённый sync; reconnect восстанавливает серверное состояние. Lost ACK/late HTTP и account swap не возвращают старые private fragments. Reaction result не должен перезаписать текст/его version.

Координатор реализует сам, один независимый итоговый review только access/privacy/concurrency и new contracts. Snapshot JSON исключён из чтения/rg/review, сверяем schema/SQL/journal. Tests пишутся с соответствующим кодом, исполняются адресно пакетами; успешный suite не повторяется ради очередного commit. Generated snapshot не дробим искусственно и не считаем ручной сложностью.

## Risks / Trade-offs

- Quote раскрывает hidden/deleted text → dynamic actor visibility вместо сохранённого фрагмента, отдельные privacy assertions.
- Forward копирует приватный source третьему участнику → только явное действие участника source, server-owned attribution и отсутствие private origin ссылок; старые копии самостоятельны.
- Anchor вне loaded pages → bounded context endpoint и явный window mode, не полный history scan.
- Любая emoji вне allowlist → строгие Unicode sequence/length cases, comments default unchanged; без обещания поддержки emoji новее Unicode runtime.
- Три функции расширяют DTO → один inventory consumers/exact shapes и согласованная форма, без повторных контрактных прогонов по каждой добавленной кнопке.

## Migration Plan

0019 добавочная, старые сообщения получают null context/attribution и пустые reactions, текст/версии/receipts/notices сохраняются. Проверка upgrade/constraints на disposable PostgreSQL Node24. В рамках одобренной реализации локально verified private backup→migrate→restart актуального backend→один context/forward/react API+WS smoke с cleanup. Никаких env/CI/infra/credentials output. Ручная приёмка владельца, push/PR отдельно; rollback к несовместимому backend требует отдельного решения, уже пересланный текст не отзывается удалением original.
