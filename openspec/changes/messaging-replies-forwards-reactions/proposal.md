# Proposal

## Why

После merged PR01–PR03 личная переписка поддерживает текст/realtime/lifecycle, но нет контекста ответа, пересылки и реакций. Карточка PR04 готова к работе: нужен переход к оригиналу, авторство пересылки и любая emoji при одной активной реакции пользователя.

## What Changes

- Ответ на конкретное сообщение того же диалога: фрагмент текущего оригинала, переход к нему даже вне загруженной страницы; deleted/hidden источник не раскрывает прежний текст.
- Пересылка доступного текста в выбранный существующий диалог с исходным публичным автором, включая цепочку пересылок. Вложения/голосовые подключаются в соответствующих будущих PR.
- Любой поддерживаемый одиночный emoji: одна реакция/actor/message, установка/смена/снятие, counts и paginated список поставивших. Быстрые6emoji сохраняются как shortcuts, не allowlist сообщений.
- Existing HTTP/session/CSRF/expected-viewer и WS hints; идемпотентность, actor cache и PR03 lifecycle сохраняются.
- **BREAKING** Message DTO добавляет replyTo/forwardedFrom/reactions/myReaction; send допускает optional replyToId. Exact assertions/consumers обновляются вместе.
- Принятые владельцем `.gitattributes` и правила исключения generated snapshots включаются отдельно без удаления истории миграций.

## Capabilities

### New Capabilities

- `message-context`: контекст ответа, доступный переход к оригиналу и безопасная пересылка с публичным авторством.
- `message-reactions`: одна Unicode emoji реакция участника на сообщение, сводки и список участников.

### Modified Capabilities

Нет: main specs inventory пуст, предшествующие changes остаются контекстом реализации и не архивируются автоматически.

## Impact

Messaging schema/services/controller/reads/DTO, одна0019 migration; entity API и FSD messaging models/widgets, быстрые реакции над меню и lazy полный каталог emoji-picker-react, six locales, BFF/current-state docs. Нужны bounded context/reactor endpoints и атомарные reply/forward/reaction writes. Старый comment allowlist/behavior сохраняются. Владелец 2026-12-09 явно разрешил emoji-picker-react@5.1.4 для полного каталога; остальные зависимости не меняются. Без групп, вложений, голосовых, premium3реакций, search/link cards, новых notice kinds, env/CI/infra изменений. Карточка PVTI_lAHOBX6bH84BtX3zzhPOJm4.
