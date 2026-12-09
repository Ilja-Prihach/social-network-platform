# Design

## Context

Messenger.tsx содержит список, ConversationPanel — меню/историю и bounded jump PR04. Actor-scoped TanStack queries обновляются существующими WS changed hints. direct_conversations хранит ordered pair без preferences. append/forward сейчас связывают WS hint с наличием bell notice: это необходимо разъединить для mute/hide.

## Goals / Non-Goals

**Goals:** семь небольших коммитов, Telegram-подобные меню, полные hide/mute/pin сценарии без потери доставки и текста.

**Non-Goals:** группы, медиа, reorder drag-and-drop, новые зависимости/env/infra, автоматический runtime upgrade/backup/restart.

## Decisions

- conversation_preferences PK(account,conversation) с hidden_at/mute_until/muted_forever/pinned_at; defaults отражаются в ConversationDTO.settings. Новый SQL0020, generated snapshot сохранить, не читать в AI context. FK cascade; membership проверяется сервером. Пин-лимит3 проверяется под account row lock, общий для обоих разделов; hide сохраняет остальные настройки, включая pin. Очерёдность pin — последний закреплённый сверху, остальные чаты по активности.
- GET conversations получает folder=hidden; scope cursor раздельный для main/hidden. Закрепления идут первым блоком первой страницы, не входят в chronological cursor и не дублируются в следующих страницах. После actor WS hint invalidation перечитывает обе папки. GET detail доступен участнику даже при hidden; прямой URL/кнопка профиля не раскрывают чат автоматически. Global unread excludes hidden, muted unread сохраняется; hidden список показывает свой unread, никаких read receipts от hide/mute.
- PATCH preferences strict partial body hidden/mute/pinned; mute=null выключает, forever либо future ISO instant. Короткие1h/24h передаются duration и считаются сервером. Для новых notice решения принимаются в send/forward transaction после recipient account lock, тем же lock сериализуется изменение preferences. Создание сообщения/receipt и WS actor hints происходят независимо от bell. Существующая история bell не удаляется. После mute expiry eligibility использует server clock; UI обновляет знак на deadline и refresh/focus, polling не добавляется.
- conversation_message_pins PK(message), FK message/conversation/account, pinned_at. PUT/DELETE идемпотентны, оба direct participant могут менять общие pins. При pin/unpin row lock сообщения, проверка membership/live/not self-hidden; private quote не раскрывается. GET list bounded cursor newest-first, скрытые у читателя и globally deleted pins не выдаются. Global delete атомарно убирает pin; self-hide не снимает общую pin для peer. UI panel использует существующий context jump. Изменение текста отражается из MessageDTO; отдельные bell notices для pins не вводятся.
- UI: кнопка скрытых в sidebar, меню каждой строки и в заголовке; status icons, duration dialog с datetime-local, максимум3 pin warning. Меню портальное, keyboard/Escape/outside/RTL, без nested buttons в Link. Несколько message pins в компактной панели со списком/пагинацией. Все labels six locales и actor-isolated mutations. Не расширять ForwardDialog новым вторым list observer с тем же query key.

## Risks / Trade-offs

Прежние DTO exact-shape assertions обновлять вместе с types/docs. Mute нельзя выключить WS hints вместе с bell. Последовательность locks должна исключать deadlocks; tests concurrent pin4 и mute/send. Cursor не смешивает hidden/main и не пропускает обычные страницы из-за pin. Один финальный адресный verification + необходимый полный review; все findings одним списком, текущим явным разрешением владелец разрешил исправления без новых апрувов. Узкий TDD только для сложных invariants; никаких full-suite/build loops. Owner browser QA и runtime отдельно.
