# Proposal

## Why

После merge PR53, сообщённого владельцем, UI09 продолжает оформление реальной ленты и общего viewer. Сейчас публичный экран — fixed234px grid, персональный —491px вертикальные карточки без общей поверхности, viewer имеет fixed min-width/height и вынесенную наружу close кнопку. Владелец требует конкретную композицию по reference до кода, без самодеятельности.

## What Changes

- Предлагается одна колонка для публичных превью и персональной ленты: автор/меню, описание перед фото, media counter/navigation, существующие действия и ввод комментария в своей группе снизу. Источники данных и набор доступных действий каждого режима сохраняются.
- Локальные surface/border/radius/spacing, responsive skeleton/empty/error/retry/load-more и header с существующим PeopleCounter, без фальшивых tabs/search/recommendations/tags/reposts.
- Отдельно предлагается viewer: desktop media слева/обсуждение справа; compact — вертикально. Общий modal для feed/profile сохраняет URL/Back/close/comment-focus/media/owner actions.
- Подтверждение композиции и последующая screenshot/manual проверка требуются до заявления о визуальном совпадении.

## Capabilities

### New Capabilities

- `web-feed-viewer-presentation`: оформление действующих публичной/персональной лент и общего просмотра поста с сохранением навигации и прав.

### Modified Capabilities

Опубликованных specs пока нет; функциональные changes ленты/комментариев не заменяются и не архивируются.

## Impact

Карточка UI09 PVTI_lAHOBX6bH84BtX3zzhRB1pM, feat/ui-feed-viewer от4666d69. Разрешены подготовка и Git setup; реализация/commits/push/PR/screenshots отдельно. Targets: HomePage presentation, PostCard/FeedPostCard, feed variant PostMediaCarousel, PostViewerModal/HomePostViewer styles, существующие dictionaries6локалей и current-state docs. Routes/SSR/HomeQueryBridge/queries/mappers/controllers/actor caches/API/backend/auth/infra/deps read-only. Чужие AGENTS.md/web/AGENTS.md сохраняются.
