# Proposal

## Why

После UI-04/PR49, вмерженного по сообщению владельца, следующая задача — UI-05 на `origin/main b94327a`. Мессенджер уже работает с собственным backend, группами и полным voice flow; требуется приблизить компоновку к `messenger-desktop-light-dark.png`, сохранив эти сценарии. Исходный backlog устарел в части цветов и мобильного переключения: UI-01 уже ввела роли темы, а выбор диалога/возврат уже реализованы.

## What Changes

- Согласовать ширину панелей, высоту и прокрутку с оболочкой UI-03: на широком контейнере список и диалог, на узком — один активный экран с прежним возвратом.
- Перестроить presentation заголовка списка и существующих действий создания группы/папок/обновления, выбранного и непрочитанного диалога, пустого состояния и сообщений загрузки/ошибок.
- Уточнить размеры сообщений, времени/receipts, поля ввода и поиска, отступы вложений, link preview и voice controls. Использовать текущие semantic roles; не повторять миграцию палитры UI-01.
- Сохранить auth/actor gates, папки, поиск с повторным jump, раннюю историю, draft/retry, группы, вложения/voice/reactions/replies/forward/pins, Socket.IO и отдельный SSE уведомлений.

18.12 после разрешённого скриншота владелец согласовал уточнение композиции: компактная page-heading строка, flush shell, toolbar create/search, inline metadata и меню рядом с bubble, однострочный ввод с inline attach и сохранением rich/queue/voice states. Это корректировка этого change в текущей ветке; новые функции и глобальный header UI-03 не добавляются.

## Capabilities

### New Capabilities

- `web-messenger-presentation`: адаптивная раскладка существующего мессенджера, читаемые состояния и доступные действия в обеих темах.

### Modified Capabilities

Опубликованных specs пока нет (`openspec list --specs`); функциональные messaging changes не заменяются и не архивируются этим change.

## Impact

Основная область — `web/src/widgets/messenger/ui/Messenger.module.scss`, `MessageSearch.module.scss`, `MessageLinkPreview.module.scss`; локальные presentation wrappers в Messenger.tsx/ConversationPanel.tsx/MessageSearch.tsx/AttachmentComposer.tsx только при необходимости. Props, обработчики, refs, hook order, keys и семантика меню/диалогов сохраняются. Общая палитра, API/DTO/backend, controllers/cache/state, recorder/player логика, providers, app/root/locale/config, admin, packages, env/infra/deps вне scope.

Текущие group-действия сохраняются, хотя макет не разрешает добавлять новые группы/фильтры/вкладки. Звонки, видеосвязь, стикеры и декоративные данные не добавляются. При подтверждённой необходимости изменить поведение или архитектуру затронутая работа останавливается для согласования единственного плана.

Карточка: [UI-05](https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807920), «В работе» (подготовка). Ветка `feat/ui-messenger` от `b94327a`; main обновлён fast-forward, чужие AGENTS.md/web/AGENTS.md сохранены. Сейчас разрешена подготовка плана; реализация, commits и push/PR требуют соответствующего разрешения.
