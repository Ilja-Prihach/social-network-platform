# Proposal

## Why

После merged PR01/PR02 личные сообщения можно отправлять и читать в realtime, но нельзя исправить ошибку или удалить сообщение. Следующая готовая карточка PR03 требует редактирования первых4ч и двух вариантов удаления, сохраняя права участников и синхронизацию.

## What Changes

- По уточнению владельца: меню сообщения не обрезается историей, «Скопировать» доступно для живых своих/чужих сообщений. Пересылка остаётся PR04.
- Автор редактирует своё неудалённое сообщение строго до4ч от отправки; видна пометка «изменено», истории версий нет.
- Автор удаляет своё для всех без лимита времени: текст убирается, остаётся «Сообщение удалено».
- Участник скрывает любое сообщение только у себя; другой участник сохраняет своё представление.
- Backend контролирует сроки, участие и конкурентные изменения; existing HTTP/session/CSRF и WS hints переиспользуются.
- **BREAKING** Message DTO допускает text:null для tombstone, добавляет editedAt/deletedAt/version; preview получает deletedAt и nullable text. Все consumers/strict assertions обновляются вместе.
- Скрытые/удалённые сообщения не увеличивают unread; уведомления и preview не раскрывают удалённый текст и не возвращают скрытый контент.

## Capabilities

### New Capabilities

- `message-lifecycle`: редактирование, удаление для всех, персональное скрытие и согласованность связанных представлений личной переписки.

### Modified Capabilities

Нет: main specs inventory пока пуст; prior changes personal-messaging и messaging-realtime-statuses — контекст реализации, не новые дельты этого PR.

## Impact

Backend messaging storage/reads/controller/receipts, notification targets/read state, одна добавочная миграция, frontend entity contracts/actions/composer и six locales. Existing realtime provider и proxy сохраняются. Нужны current-state/API docs и адресные contract/lifecycle tests. Без новых пакетов, env/CI/infra, групп, вложений, replies/reactions, массового удаления, восстановления скрытого или архивации прежних changes. Карточка PVTI_lAHOBX6bH84BtX3zzhPOJkc.
