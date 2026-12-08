# Design

## Context

См. proposal.md. Ветка feat/messaging-edit-delete от origin/main fee6816; PR36 merged по сообщению владельца. Текущие messages содержат неизменяемые text/createdAt и author-scoped clientMessageId; receipts и message notice создаются атомарно. Reads вычисляют preview/unread, WS сообщает hints без текста, web перечитывает actor-scoped HTTP. Новых транспортов/пакетов не нужно.

## Goals / Non-Goals

**Goals:** один message lifecycle, одинаковые права во всех API, корректные история/preview/unread/notice при скрытии и удалении; небольшие commits и минимальные проверки.

**Non-Goals:** история правок, восстановление, массовые операции, права модератора, группы и следующие карточки. Архивирование prior changes не входит.

## Decisions

### Хранение и повтор отправки

Предлагается одна0018 migration: messages.text nullable, edited_at/deleted_at, version integer; message_hides(message_id,account_id) с PK/FK и account index. CHECK отличает живой валидный текст от tombstone без текста. Текст при удалении для всех становится NULL; id/author/createdAt/receipts сохраняются. Физическое удаление строки нарушило бы ссылки/маркеры, сохранение исходного текста противоречило бы удалению содержимого.

Для сохранения идемпотентности отправки после изменения текста добавить внутренний SHA-256 fingerprint первоначального текста, backfill существующего текста. Никогда не выдавать его в DTO. Retry прежнего clientMessageId сравнивается с исходным fingerprint и conversation, возвращает текущее каноническое состояние; иной body конфликтует. Персонально скрытая запись не восстанавливается от retry. История первоначального текста не хранится.

### HTTP и конкурентность

Поток: widgets/message actions → entities/message API → existing MessagingController auth/expected-viewer/Origin/CSRF → message lifecycle service/transaction → existing reads DTO → post-commit MessagingEventsService/NotificationEventsService. Изменяем backend messaging service/reads/types/validation/controller и app providers, schema, notification target queries; новый Next handler не нужен.

PATCH /api/v1/messaging/conversations/:conversationId/messages/:messageId принимает только {text,expectedVersion}. Участие/авторство проверяются до записи, row lock и DB clock после ожидания lock задают срок createdAt+4h (граница исключена). Версия предотвращает затирку правки из другой вкладки;409 MESSAGE_VERSION_CONFLICT сохраняет draft и предлагает перечитать. Позднее редактирование409 MESSAGE_EDIT_EXPIRED; чужое/отсутствующее/скрытое для actor — одинаковое404. Те же Unicode/blank/10000 ограничения, что send. Одинаковый текст — no-op без нового editedAt; реальная правка увеличивает version.

DELETE по тому же message URL принимает только {scope:'self'|'everyone'}: self возвращает204, everyone —200 с каноническим tombstone DTO, чтобы клиент очищал history/preview даже при сбое следующего GET. Self разрешён участнику для любого своего видимого сообщения; вставка hide идемпотентна. Everyone разрешён только автору без срока, очищает text/устанавливает deletedAt/увеличивает version один раз; повтор успешен без восстановления. Edit против delete сериализуются, удалённое не редактируется. Actor rate limits переиспользуют существующий limiter, без новой инфраструктуры.

### DTO, история и связанные представления

Message добавляет editedAt/deletedAt:string|null, version:number; text:string|null. LastMessage добавляет deletedAt и nullable text. Контракты browser/API и exact-shape assertions меняются вместе, включая общие consumers. Остальные поля/receipt timestamps неизменны. Hide применяется до LIMIT в истории, preview и undelivered; курсор остаётся основанным на createdAt/id. Global tombstone сохраняет место в истории; edit/delete не имитируют новую отправку. Preview — последняя видимая actor запись; при all-hidden диалог остаётся, lastMessage:null.

Скрытые/удалённые исключаются из unread/undelivered без фиктивного readAt: скрыть не значит прочитать. При hide соответствующий actor notice dismiss/read, при global delete notice recipient dismiss/read; target возвращается null для скрытого/удалённого. Не создавать новых notices от edit/delete. Поздний receipt ACK остаётся допустимым только для настоящего recipient, не возвращая содержимое и не оживляя unread.

### UI и realtime

Existing features/messaging hosts мутации/actor guard/cache, entities — contracts/API/dictionary, widgets/messenger — представление. Доступное клавиатурой меню сообщения: edit только своё живое до4ч, delete у себя для любого, для всех — только своё. Delete требует понятного подтверждения scope; без скрытых hover-only действий на mobile. Inline edit имеет отдельный draft/save/cancel и не теряет compose draft; server time/permissions окончательны. Deleted bubble показывает локализованный tombstone, без прежнего текста/редактирования. Существующие шесть локалей/RTL сохраняются.

Existing messaging.changed отправляется после commit: edit/global delete обоим участникам, hide только actor (все его вкладки). Protected refetch обновляет history/list/unread; notification.changed обновляет bell. Успешная мутация снимает старое содержимое из actor cache, поздний HTTP ответ не восстанавливает его; версия служит для согласованности edit, actor guards сохраняются. Никаких polling/новых socket frames/хранилища в браузере.

### Меню и копирование

По ручному сообщению владельца absolute меню внутри overflow-y:auto истории обрезается. Локальный MessageMenu выводит dropdown через React portal в document.body, fixed позиция рассчитывается по trigger/visual viewport и ограничивается краями экрана; outside click/Escape/scroll закрывают меню, keyboard focus сохраняется. Новых пакетов нет. Clipboard API копирует живой текст своих/чужих сообщений с existing showAlert success/error; удалённый текст недоступен. Пересылка по уточнению владельца остаётся PR04, её controls/API/schema не добавляются.

## Risks / Trade-offs

- Nullable text затрагивает history/preview и старые contract suites → сначала точечный поиск consumers, вместе обновить mappings/assertions.
- Старый send retry после edit/delete → сравнение исходного fingerprint, canonical response, без дублирования/возврата текста.
- Hide меняет состав страниц/unread → фильтр до pagination и regression по границе cursor; не скрывать сам диалог (PR05).
- Вкладка/сеть между edit и delete → row lock/version, reload без потери draft, post-commit hints и existing reconnect sync.
- Новая модель не поддерживается прежним backend → deploy migration и совместимый backend/web вместе; старые сборки не запускать поверх nullable tombstones.

## Migration Plan

Аддитивная0018 с backfill/version0/NULL lifecycle timestamps, constraints и fingerprint; preserving messages/receipts/notices. Проверка upgrade/прав на изолированной БД. Локально только после разрешения применения: private verified backup → migrate → restart актуального backend → узкий маршрут/realtime check. Удалённый текст обратной миграцией не восстанавливается; при необходимости восстановления использовать backup по отдельному разрешению. Новые env/CI/infra/пакеты не нужны.
