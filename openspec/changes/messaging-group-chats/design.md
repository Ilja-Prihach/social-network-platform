# Design

## Context

См. proposal.md и specs/. Проверено на1d06415: `direct_conversations` хранит ordered pair; messages, message_uploads, preferences и pins ссылаются на неё. Message receipts уже имеют PK(message_id,recipient_id), но чтения JOIN receipts без recipient scope, append/forward/notices/WS typing рассчитаны на одного peer. Group — сквозное изменение, а не только новый экран.
Затрагиваются11 messaging services с pair queries, gateway, notification message target, web Conversation.peer и direct receipt controls. Общая история/context/jump/attachments/voice/search/preview уже существуют и должны переиспользоваться. Generated Drizzle snapshots не читались.

## Goals / Non-Goals

**Goals:** согласованные правила группы и полнота существующих действий; сериализация membership races; сохранение UUID/history/direct semantics. Интерфейс по общему принципу Telegram, с прежним стилем приложения.

**Non-Goals:** несколько администраторов/роли про запас, invite links/approval, публичные группы/каналы, push PR10, system-message timeline, stickers/E2EE, отдельный storage/service/зависимости. Нельзя обещать отзыв уже скачанной копии файла.

## Decisions

### Shared conversation root, preserving direct pairs

Предлагается `conversations(id,kind,created_at,deleted_at,version,title,owner_account_id,avatar_upload_id)` и `conversation_members(conversation_id,account_id,joined_at,left_at,epoch)` с composite PK. Root kind direct/group; check shape direct metadata null/group nonblank title+owner; owner references existing membership через deferred composite FK, активность владельца проверяется транзакционно. Direct pair table остаётся subtype с тем же UUID, unique ordered pair и FK к root; оба direct member backfill. Новые direct создают root/pair/members атомарно, concurrent pair retry возвращает canonical существующий ID без orphan root. Membership direct неизменяем, group действия проверяют kind.

Перенаправить FK messages/uploads/preferences/pins на root, сохранив значения/политику delete. Личные сообщения/receipts/hides/forward/reply IDs не меняются. Текущие memberships — один row на account/group: повторное добавление увеличивает epoch, обновляет joined_at и left_at=null. Личные hides/preferences сохраняются, но повторное прямое добавление снимает hiddenAt, чтобы группа снова появилась; mute сохраняется. При rejoin старый pinnedAt сбрасывается, чтобы повторное добавление не создало четвёртый active pinned chat; участник может закрепить группу заново в пределах общего cap3. Max100 active с владельцем.

Для group create хранить immutable created_by_account_id/client_group_id/original_create_hash с unique creator+attempt; hash исходного title и отсортированного набора selected profile IDs. Смена владельца не меняет retry identity. Повтор create после отзыва доступа не раскрывает группу и возвращает404; delete не оживляется retry. Direct metadata/attempt fields null, их pair uniqueness остаётся прежней.

Альтернативы: отдельная group messaging stack дублирует каждый consumer; хранение фиктивной пары для группы нарушает модель доступа; переименование всех legacy таблиц не требуется. Новый root — целевая общая сущность, direct pair — существующее ограничение уникальности.

### Authorization, locking and revocation

Новый `messaging-access.service.ts` даёт require(actor,id,client?,mode) → kind/owner/version/active recipients; writes используют транзакционный root lock (единый порядок root→membership→message→upload). Изменение состава/owner/delete блокирует root FOR UPDATE; send/forward/ACK под совместимым root lock повторно проверяют membership. Лимит, transfer active target и запрет выхода owner проверяются после lock. Не держать root locks во время сетевого preview fetch.

Reads/history/context/quotes/pins/search/media/notices в самих data SQL проверяют живой root+active membership до LIMIT. Нельзя заменить это одним ранним `require` и затем выдавать cached/async данные без повторной проверки. Private avatar/preview recheck перед выдачей; запрос после удаления получает404, owner-only действие обычного участника403, stale expectedVersion409. Отозванные pending uploads не финализируются и не отправляются; cleanup корректно сохраняет ещё используемые файлы. Удаление группы — tombstone root, clear/suppress notices и fanout бывшим активным участникам после commit для очистки UI; пересланные ранее независимые копии в других доступных чатах остаются по прежнему контракту.

WS использует actor-scoped invalidation без message content. Перед typing fanout/ACK брать актуальных участников; при removal/leave/delete завершать typing и отсылать control invalidation исключённому, затем не рассылать ему будущие group hints. Presence публичный по прежним правилам, заголовок группы показывает число участников, а не online одного peer. HTTP/WS sessions, Origin/CSRF/expected-viewer прежние. Разорванное право на группу не означает logout из всего приложения.

### API and contracts

Все group routes в Nest `/api/v1/messaging`, same-origin proxy прежний. Предлагаемые endpoints:

- POST `/groups` `{clientGroupId,title,memberProfileIds}` →Conversation; повтор неизменного clientGroupId creator-bound canonical, изменённый payload409. Создание с1..99 другими участниками; уже существующая группа может уменьшиться до одного owner.
- PATCH `/conversations/:id/group` `{expectedVersion,title?,avatarUploadId?}`; null avatar удаляет фото. Title trim1..100 Unicode code points; description не добавляем.
- GET `/conversations/:id/members?cursor=...` →Page<Member>,20/page; Member публичные profileId/userName/avatarUrl/role/online (без account IDs). Готового backend profile search нет (проверено при реализации): добавить GET `/groups/candidates?q=...&cursor=...` для selection,20/page, public username-only fields, active verified accounts кроме себя, literal substring2..100 и actor/query-bound cursor. Общую страницу user search не восстанавливать в этом PR.
- POST `/conversations/:id/members` `{profileIds}` и DELETE `/conversations/:id/members/:profileId`; batch add атомарный, дубликаты no-op, превышение100409; self owner removal запрещён.
- POST `/conversations/:id/ownership` `{profileId,expectedVersion}`, POST `/conversations/:id/leave` `{}`; former owner выходит отдельным действием после успешного transfer. DELETE `/conversations/:id/group` `{expectedVersion}` — только owner, с явным подтверждением в UI.
- GET `/conversations/:id/messages/:messageId/readers?cursor=...` →Page<{profileId,userName,avatarUrl}>. GET `/conversations/:id/avatar` — private binary, membership/expected-viewer/no-store; UI читает Blob через стандартный actor guard.

Новый Conversation — discriminated union: общие id/createdAt/settings/unreadCount/lastMessage; direct `{kind:'direct',peer}`; group `{kind:'group',group:{title,avatarUrl,ownerProfileId,memberCount,myRole,version}}`. Message сохраняет payload/actions и получает readCount,author public summary; direct delivery/read поля прежние, group singleton deliveredAt/readAt=null. SearchHit/forward choices/notices получают discriminated conversation summary вместо обязательного peer; optional fields/nullability описать exact shapes в BFF.md. Старые DTO consumers обновить все, не делать fake peer для группы. Независимые старые frontend/API не мигрировать.

### Avatar reuse

Фото ставится после создания группы: existing private upload reservation/upload/validation → owner PATCH avatarUploadId. Использовать `message_uploads` ready image, bound group/owner/unclaimed, атомарно claim и ссылку root.avatar_upload_id. Группа не публикует фото через профильный public endpoint. Re-encode существующим sharp в bounded raster при чтении/claim по существующему image pattern; PNG/JPEG/WebP, без SVG/animation, размер не выше существующего image upload limit, результат<=512px. Замена/удаление фото учитывается в cleanup reference checks вместе с message_attachments; не удалять shared/forwarded blob по одному source событию. Новых env/directories/dependencies нет.

### Messages, fanout and read state

Append/forward вставляют сообщение и ordered attachments один раз на author+clientMessageId; в одной транзакции создают receipts для всех active recipients кроме автора и bell notices с учётом каждого mute/hidden. Список recipients фиксируется под root lock; account locks для notices брать в сортированном порядке, избегая deadlocks. Membership add не создаёт старые notices/receipts пачкой. История возвращает одну строку на message, без multiplication по receipts; group readCount — число фактических read receipts, включая бывших участников, автор исключён.

ACK старого сообщения от нового участника проверяет current active membership/live/nonhidden message и UPSERT его receipt; обычный ACK только для себя, монотонный, batched<=100. Групповой unread учитывает сообщения после текущего joined_at (и обычные hides/deleted), direct unread прежний. При leave/remove убрать или обезвредить личные group notices и unread; rejoin не оживляет старые bell события. Reader list проверяет доступ к сообщению, stable cursor, считает тех же людей, что readCount; public profile fields только. Доставки сохраняются внутри для синхронизации, UI списка доставки не добавляет.

Moderation owner разрешает delete everyone чужого сообщения; edit по-прежнему только author4h; personal hide доступен участнику. Pins group только owner, direct прежние. Reply/forward источники проверяются по активному membership, но ранее сохранённая копия независима от удаления исходника. Реакция одна, existing counters/privacy unchanged. Мьют/hidden и общий cap3 pinned chats общие для direct+group.

### UI and cache lifecycle

Создание группы из списка диалогов: название, поиск/выбор участников, optional фото после create, bounded loading/errors/retry с clientGroupId. Group header открывает карточку группы с фото/названием/числом участников и списком; owner видит add/remove/rename/photo/transfer/delete, остальные leave. Отдельные подтверждения remove/transfer/delete, последнее предупреждает всех участников об утрате доступа к группе.

Общий Messenger/ConversationPanel сохраняется. Для группы bubble показывает public author/avatar, readCount и modal reader list по существующему MessageDialog pattern, без одного peer online/delivery checkmark. ForwardDialog/search/notice navigation отображают group title/avatar; voice/player/reactions/reply/context/preview/mute/hidden не заменяются заглушками. Все controls6 локалей, mobile/keyboard/RTL.

На membership invalidation сперва revalidate detail, при404 отменить запросы и убрать conversation-specific history/context/preview/media/reader/member caches и BlobURLs, selected group показать недоступной. Смена роли обновляет controls без долгого stale owner UI. На transfer/delete/send responses actor/mount tokens прежние; старые async completion не очищают новый group draft. После removal уже видимые старые данные в соседней вкладке убираются по control hint, revalidation также на reconnect.

### Ownership of files and tests

Новые backend group controller/service/validation, access service и readers service/controller под `backend/src/modules/messaging/`; adapters в существующих reads/service/receipts/gateway/forward/reactions/pins/preferences/uploads/media/search/preview/cleanup, notification message projection. `backend/src/infrastructure/database/schema.ts` + следующая migration SQL/journal; exact inventories в `backend/tests/identity-schema.integration.test.ts` и migration fixtures. Web `entities/message/{model/types.ts,api/*,*.content.ts}`, `features/messaging/model/*`, `widgets/messenger/ui/{Messenger,ConversationPanel,ForwardDialog,PeerAvatar,...}` и новые GroupCreateDialog/GroupDetails/GroupMembers/MessageReadersDialog, style modules. Не выполнять массовый косметический refactor старых файлов.

## Risks / Trade-offs

- [Много pair assumptions] → bounded consumer inventory по каждому контракту, один общий access predicate, parametrized direct+group regression matrix.
- [Races add100/remove/send/transfer] → root lock и focused transactional tests с двумя clients; сохранить один owner и единственное сообщение/fanout при retry.
- [История доступна новичку, но не бывшему участнику] → distinct current membership/receipt facts, guards также в private media/preview/notifications/WS.
- [Объём PR09] → ориентир20 небольших коммитов, отдельно схема/access/backend actions/adapters/UI, обычно100..250 строк ручной реализации плюс нужные tests; дробить крупные группы по ответственности.
- [Совместимость миграции] → backfill с исходными UUID и точной FK/receipt проверкой; schema+SQL review без чтения generated snapshot, legacy direct regression.

## Migration Plan

Одна следующая migration после0024: create root/members, backfill существующих direct IDs и двух membership rows, перенаправить4 FK и связать direct pair root, добавить constraints/indexes/avatar reference. Проверить clean+upgrade на disposable DB с messages/media/reply/forward/preferences/receipts. Snapshot сохраняется дляDrizzle, вне обычного чтения/review. Рабочую БД до кода/verification не трогать.

Перед ручной приёмкой по постоянному разрешению владельца: одна проверенная backup непосредственно перед реальной локальной миграцией, migrate один раз, restart только устаревшего backend, узкий ready/authenticated group smoke без browser automation. Актуальный web не перезапускать без конкретной ошибки. Rollback после group data: не запускать pair-only старый backend поверх новых groups; forward-fix либо согласованное восстановление backup с учётом потери новых данных. Автоматического destructive down нет.
