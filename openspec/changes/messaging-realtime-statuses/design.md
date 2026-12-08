# Design

## Context

PR35 вмержен по подтверждению владельца. Основа PR01: HTTP session/expected-viewer, idempotent append, browser-only actor cache и protected initial reads. Сейчас notifications имеют отдельный SSE registry с session recheck; он сохраняется. Web уже содержит socket.io-client4.8.x, backend Nest12.6.3. Installed Next proxy-request поддерживает WS upgrade внешних rewrites; middleware исключает api. Владелец разрешил всю реализацию/коммиты/связанные тесты без промежуточных вопросов; push/PR — только после его апрува.

## Goals / Non-Goals

**Goals:** полный PR02 по spec, небольшие проверяемые коммиты, готовый локальный runtime для ручной проверки.
**Non-Goals:** группы, вложения, действия PR03+, push закрытого сайта, звуки, last-seen/скрытие онлайн, E2EE и новая инфраструктура нескольких backend instances.

## Decisions

### Transport

Владелец выбрал WebSocket вместо предложенного SSE+HTTP. Socket.IO через Nest gateway, transport только websocket, path `/api/v1/messaging/socket` на существующем same-origin proxy. Клиент уже установлен; backend получает @nestjs/websockets/@nestjs/platform-socket.io12.6.3, socket.io4.x, тестовый socket.io-client4.x. Альтернатива native WsAdapter потребовала бы собственного reconnect/ack протокола при неиспользуемом установленном клиенте. Бизнес-истина остаётся в PostgreSQL, HTTP send/history не заменяются.

### Auth, events и ограничения

Новые messaging.gateway/events/presence.service; root AppModule регистрирует единые providers. Gateway afterInit устанавливает connection-level auth middleware: exact Origin, HttpOnly cookie через SessionsService, handshake.auth.expectedViewer. Async handleConnection не является auth gate (подтверждено Nest docs). Изменяющие frames заново проверяют сессию; периодическая проверка закрывает revoked/expired. Не использовать секреты в URL/localStorage и не логировать cookies/payload.

Один socket на actor/tab из глобального MessagingRealtimeProvider в AppShell. Server events: `messaging.ready {profileId}`, `messaging.changed {conversationId?}`, `presence.changed {profileId,online}`, `typing.changed {conversationId,profileId,typing,expiresAt}`. Message content получают защищённым HTTP с expected-viewer после lightweight hint: это сохраняет защиту от смены HttpOnly cookie в другой вкладке. Frames: message.delivered/read `{ids:UUID[]}`, presence.watch `{profileIds:number[]}`, typing.set `{conversationId,typing}`. ACK `{ok:true,...}` или sanitized `{ok:false,error:{code,message}}`.

Предельные параметры: 1000 sockets/10 на actor, payload16KiB, receipt batch100, watch100, frame rate ограничен. Typing refresh не чаще3сек, TTL5сек; ping15сек/timeout10сек. Онлайн — любой авторизованный живой клиент, даже вне чата; status unknown не рисуется как offline. Списки watchers/timers освобождаются при disconnect/shutdown. Redis/broker не добавляются: как прежний registry, пока один backend process; reconnect восстанавливает долговременное состояние.

### Долговременные статусы

Одна добавочная миграция: message_receipts с PK(message_id,recipient_id), delivered_at/read_at, FK/indexes и read>=delivered. Backfill старой истории — recipient из direct pair и NULL timestamps, без ретро-уведомлений. Не угадываем старую прочитанность: эта история первоначально не отмечена read. Новая отправка атомарно создаёт message+receipt+notice; retry не дублирует их; changed только после commit.

Message DTO добавляет deliveredAt/readAt, Conversation — unreadCount. GET /messaging/undelivered отдаёт до30 полноценных pending сообщений oldest-first; клиент обрабатывает batch, ACK доставку, повторяет при полном batch. Потерянный ACK безопасно повторяется, reconnect снова дренирует pending. GET /messaging/unread → `{count}`. Доставка/чтение не принимают client timestamps. Только получатель меняет входящие rows; все IDs batch проверяются до write, ошибка foreign/missing/self одинаковая. Read конкретных IDs задаёт delivered при необходимости и помечает соответствующий notice; reverse notice→message read запрещён.

### Видимость и UI

IntersectionObserver: конкретное входящее сообщение видно минимум50% сообщения (или50% viewport для длинного сообщения) одну секунду, document.visible и document.hasFocus; cleanup при blur, смене actor/чата, unmount. Отдельные receipts не подразумевают прочтение всей старой истории. Исходящие показывают отправлено/доставлено/прочитано, доступные текстовые aria labels и локализация шести языков. Онлайн в шапке чата и профиле, typing в текущем чате, unread в списке/общей навигации. Показ старых страниц и черновики PR01 сохраняются.

Глобальный client lifecycle coalesces hints, делает actor-guarded sync, не отменяет новый initial GET. Если сигнал пришёл во время начального read, дождаться его и выполнить свежую синхронизацию, чтобы ранний snapshot не скрыл commit. Статусы могут только продвигаться; ready/reconnect сверяет историю/list/unread. Отключённый socket показывает состояние восстановления, не ложный offline/успех. Receipt pending IDs хранятся только в памяти actor; reconnect опирается на DB.

### Уведомления и контракты

Notifications добавляет nullable message_id FK и kind:message. target нового kind `{conversationId}`, прежний post target не меняется. Один notice/message/recipient; текст generic без содержимого сообщения, клик открывает диалог. Existing SSE bell сохраняется, sounds/push не добавляются. При отображённом открытом чате нет лишнего popup, исторический notice всё равно сохраняется. NotificationsGuard поддерживает optional expected-viewer для browser callers, старые HTTP consumers без заголовка совместимы. Обновляются types/mappers/formatter/href и exact assertions для Message/Conversation/Notification, включая чужие suites и общий schema inventory.

## Files and request flow

- backend schema/migrations; messaging service/reads/types/validation/controller и new receipts service; notifications service/guard.
- new messaging gateway/events/presence; app/app.module.ts providers.
- web entities/message API/DTO/словари, features/messaging realtime provider/client/visibility hooks, AppShell, messenger/profile/sidebar, notification model/API/formatter/href/header.
- HTTP append tx → DB receipt/notice → commit → WS hint + existing SSE notice → protected HTTP sync → client delivery/read ACK → tx → status/unread hint.

## Risks / Trade-offs

- Lost in-memory event → DB catchup на ready/reconnect, без заявлений о гарантии socket-доставки.
- Stale actor/mount callbacks → current actor checks, no private text in hints, expected-viewer HTTP, прежний regression остаётся.
- Unknown notification consumers/schema inventory → rg exact-shape assertions до DTO changes, обновление вместе, затронутые suites до push.
- Shared provider/новые зависимости → scoped diff/lockfile, реальные WS и HTTP auth tests, один итоговый independent review и сборки после исправлений.

## Migration Plan

Сначала код/изолированные тесты. Перед ручной проверкой private pg_dump+pg_restore list, добавочная миграция без потери записей, restart существующего backend launcher без вывода секретов, readiness/actual websocket upgrade через web. Рабочий процесс должен соответствовать коду. Без .env/CI/infra изменений. Ручная приёмка владельцем; PR не открывать до явного апрува.
