# Design

## Context

Мотивация и scope — proposal.md. Проверено на origin/main d577f38, после merge PR44; новая ветка feat/messaging-push-notifications.
- append в messaging.service.ts и forward в messaging-forward.service.ts создают message notices внутри транзакции после mute/hidden checks; NotificationEventsService.changed вызывается после commit, обслуживает только открытые SSE connections и не является устойчивой очередью.
- notifications уже содержит recipient/message/readAt. MessagingAccessService/reads проверяют живой root/current membership; message_receipts — actual delivery/read. Эти контракты сохраняются.
- SessionsService.activeSession возвращает sessionId/userId и проверяет revoke/expiry/block. Используем эту проверку; новые токены входа и изменение session cookie не нужны.
- SettingsTabsLayout имеет4 вкладки; tabs.slice(2) возвращает существующую заглушку. Новая notifications-вкладка должна быть исключена из этого условия адресно, без переписывания остальных экранов.
- Service worker/PushManager/web-push dependency сейчас отсутствуют. Existing same-origin /api/v1 rewrite сохраняется.

## Goals / Non-Goals

**Goals:** закрытый сайт получает приватные системные уведомления на согласованных браузерах, очередь переживает restart, учтены сессии и изменение доступа.
**Non-Goals:** новый messenger transport, offline messages/cache, Redis/broker, native apps, звонки, реакции/Premium, редизайн всего settings, iOS/iPadOS/PWA. После PR10 — UI backlog, не новый функциональный этап чата.

## Decisions

### 1. Web Push transport and browser scope

Предлагается backend web-push (после отдельного package approval, версию/типы проверяем перед установкой), штатные PushManager/Service Worker/Notifications браузера. Прямые протокольные crypto/VAPID реализации не писать. SSE/WS не подходят для закрытой вкладки; коммерческий SDK/Redis избыточны для одного backend.
Матрица подтверждена владельцем: актуальные desktop Chrome/Edge/Firefox, Android Chrome, macOS Safari; feature detection и честные unsupported/denied/disabled states. Запрос permission только по клику, не при входе/загрузке. Отдельная карточка для iOS/PWA.
Web Push требует secure context; localhost годится для разработки, реальная приёмка требует настроенного HTTPS origin и действующих VAPID keys. Закрытая вкладка поддерживается, доставка при остановленных процессах/OS и ограничениях батареи не гарантируется.
Источники: [MDN Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API), [MDN push event](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/push_event), [Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers).

### 2. Data and ownership

Предлагаемые таблицы в schema.ts/следующей миграции:
- push_preferences: account PK, show_preview=false; version/updatedAt для защиты устаревших сохранений.
- push_subscriptions: UUID, account/session FK, unique endpoint hash, endpoint+keys, locale, enabled/revoked/created timestamps. Ограничение количества active subscriptions на actor/session. Endpoint/keys не выдавать через списки, не логировать.
- push_deliveries: UUID, notice/subscription FK, unique(notice,subscription), status/attempts/nextAttempt/lease/expiry. Никакого сохранённого message text/attachment body. Queue retention bounded.
Браузерское включение — текущая session/device subscription, не автоматическое включение на всех устройствах. Preview — account preference. Для shared browser один endpoint не может одновременно принадлежать двум аккаунтам: новая явная привязка атомарно отзывает прежнюю. Session revoke/expiry сразу делает dispatch/resolve недоступными через existing session predicate, без зависимости от cleanup/logout hook.

### 3. Atomic enqueue and worker

В существующую транзакцию append/forward, рядом с INSERT message notice, добавить enqueue для eligible subscriptions. Один shared enqueue helper с поддержкой существующих tx/client, без рефакторинга sender pipeline. Direct/group и canonical retries используют notice/subscription uniqueness. Rollback сообщения откатывает очередь; push network failure не ломает отправку сообщения.
Nest lifecycle provider забирает bounded batches из PostgreSQL с SKIP LOCKED/lease, без сетевого вызова под DB locks. Restart восстанавливает просроченную lease. Предложенные значения: payload TTL5min,3 попытки с bounded backoff/Retry-After, network timeout5s, максимум4 concurrent sends и20jobs/batch; уточнить константы при реализации, не делать публичными настройками.
Перед каждой отправкой повторно проверить enabled subscription, session active, unread message receipt, nonhidden/nondeleted message/chat, mute expiry, active membership и group liveness. Старые уже прочитанные notices не отправлять; bell read не заменяет actual message.read. 404/410 transport отзывают subscription,429/5xx/timeouts ограниченно повторяются, прочие permanent4xx завершают job. Не сканировать всю notification history при старте/включении push.

### 4. Payload privacy, resolve and endpoint safety

Encrypted push содержит только version и непривилегированный delivery UUID, без текста/имени/сессионного секрета. Worker получает подробности через same-origin authenticated resolve, связанный с subscription.sessionId и текущим actor. Delivery UUID не является bearer-доступом. Resolver повторяет session/membership/mute/read/message checks; query/path allowlists, no-store, одинаковый404 для недоступных IDs. Unsubscribe/preferences mutations требуют session+expectedViewer+Origin/CSRF, rate limits; list/status GET read-only.
Текст формируется при resolve: отправитель/факт по умолчанию; opt-in preview до120 Unicode code points из актуального текста, без содержимого файлов, превью ссылок или внутреннего group/source URL. Worker хранит лишь bounded dedup/actor-generation metadata, не session tokens/сообщения. Перед show/click сверяет generation; logout/account swap отключает старый display context и закрывает доступные старые карточки. Серверный revoke остаётся обязательным даже если logout JS не выполнился.
Subscription endpoint — исходящий сетевой адрес: только HTTPS443, без credentials/fragments, bounded URL/валидные p256dh/auth; явный allowlist официальных push-services выбранных браузеров. Запрет arbitrary URL/localhost/private address, не превращать регистрацию в SSRF proxy. Provider redirect/retry поведение и DNS/IP policy проверить по версии transport перед подключением, не обещать защиту одним regex.
Необратимое ограничение: уже переданную ОС карточку/скачанную подробность нельзя гарантированно отозвать. При отсутствии fresh authorization никакого имени/текста; userVisibleOnly может требовать безопасную общую карточку сайта/системный fallback. Silent push/suppression для активной вкладки не обещать. Это отдельно проверить на Safari/Firefox; не отдавать приватные payload ради обхода.

### 5. HTTP and UI map

Предлагаемый prefix /api/v1/push (Nest, без Next handlers): GET configuration/status/preferences; PUT preferences с expectedVersion; PUT subscription (same browser idempotent bind); DELETE subscription; GET deliveries/:id (authorized details). В реализации зафиксировать exact DTO/ошибки/лимиты в BFF.md и contract tests; secret endpoint/keys в GET не возвращать. Существующий NotificationsGuard проверяет CSRF только для PUT: не переиспользовать его для DELETE без отдельного полного mutation guard.
Web: entities/push-notification — client/contracts/localized content; features/push-notifications — permission/subscription lifecycle и account synchronization; pages/my-profile/settings/notifications + locale route; existing SettingsTabsLayout — только добавление вкладки/точная stub condition. Service worker web/public/push-sw.js с root scope, без fetch/offline cache interception. Scope/key rotation и сохранение действующей подписки при updates проверяются адресно. Нажатие карточки открывает same-origin locale messenger?conversationId=… после fresh resolve; сообщение читает только существующий visibility ACK.

## Risks / Trade-offs

- External delivery at-least-once → durable dedup keys + notification tag на delivery, не обещать exactly-once. Lease loss/timeout после accepted request может дать повторный transport, но не отдельную карточку того же события.
- Missing keys/unsupported browser/permission denial → понятное состояние настроек, основной messenger работает; не менять readiness всего backend из-за optional push config.
- Mute/revoke после передачи провайдеру → queued jobs отменяются, worker не получает fresh private details; уже видимые OS cards вне полной управляемости сайта.
- Offline resolve/HTTP cookie restrictions/userVisibleOnly → безопасный generic fallback без private fields; точная доставка/OS behavior — ручная приёмка, не mocked guarantee.
- Новый outbox и несколько consumers → integration contracts для append+forward+rollback+retry и lifecycle, не только новый push test file.

## Migration Plan

После согласования: новая миграция без переписывания0025; disabled-by-default и старые users без subscriptions, backfill jobs отсутствует. Один verified backup перед реальной local migration, затем stale backend restart по постоянному разрешению. SW обновляется через versioned lifecycle; без проекта-копий/rebuild loops. Реальный smoke по HTTPS только с разрешённым окружением/ключами, не вводить production/env secrets самостоятельно. При rollback выключить push-dispatch/config, сохранить сообщения/очередь для совместимого кода; destructive down migration не выполнять автоматически.

## Approval Before Implementation

Согласовать этот design/план, добавление web-push (и типов при необходимости), VAPID configuration keys и доступное HTTPS окружение. Пример ключей, не значения: PUSH_ENABLED, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT. В рамках планирования .env*/config implementation/deployment не менять. Утверждение плана не считать разрешением на production или произвольную инфраструктуру.
