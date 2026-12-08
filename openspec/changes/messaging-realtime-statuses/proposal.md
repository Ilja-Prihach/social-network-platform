# Proposal

## Why

Личная переписка PR01 уже в main, но новые сообщения видны только после HTTP-перечитывания; нет доставки/прочтения, онлайн, typing и unread. Владелец выбрал WebSocket для следующего этапа и потребовал более мелкие коммиты.

## What Changes

- Авторизованный WebSocket для realtime-сигналов сообщений, статусов, присутствия и набора текста; восстановление через сохранённые данные после reconnect.
- «Отправлено» — запись подтверждена сервером; «доставлено» — сообщение получено хотя бы одним клиентом адресата; «прочитано» — конкретное сообщение показано в активной вкладке открытого чата.
- Онлайн всем вошедшим пользователям в чатах и профилях, typing только участникам; unread по чатам/общий и существующий колокольчик.
- HTTP PR01 сохраняет отправку/историю и защиту от дублей. SSE прежних уведомлений остаётся действующим.

## Capabilities

### New Capabilities

- `messaging-realtime`: живое обновление личных сообщений, доставка/прочтение, присутствие и связанные уведомления.

### Modified Capabilities

Нет canonical specs; базовый сценарий и требования PR01 — `../personal-messaging/specs/direct-messaging/spec.md`, реализованы в main и сохраняются.

## Impact

Карточка PR02 PVTI_lAHOBX6bH84BtX3zzhPOJhs, ветка feat/messaging-realtime-statuses от main3d00716. NestJS messaging/session и существующий notification contract; Drizzle receipts/notification migration, DTO и exact-shape assertions; client messaging lifecycle и AppShell, чат/профиль/header. Нужны backend-зависимости WebSocket, отдельное разрешение до package.json/lockfile. CI/.env/инфраструктура и UI вне согласованного сценария не меняются. Группы, вложения, push закрытого сайта, звуки, E2EE и будущие функции не входят.
