# Proposal

## Why

После merge UI-03/PR48 по сообщению владельца начинаем UI-04 на origin/main d9487a2. Профиль уже использует свои API и общую оболочку, но header остаётся разнесённым flex-блоком, счётчики имеют ручные отступы, desktop grid содержит фиксированные234px, а mobile показывает одну широкую колонку. Требуется оформление по dark-profile.png/profile-light.png с сохранением существующих gates и действий.

## What Changes

- Карточка профиля: стабильный круглый avatar/placeholder, username/presence, настоящие counters, описание и прежние own/public actions. Длинные имя/описание переносятся целиком, без новых expand controls или вымышленных данных.
- Предлагаемая сетка:4колонки desktop,3 intermediate,2 на360px; квадратные thumbnails, одинаковые интервалы/радиусы в обеих темах. Сохраняются существующие carousel и viewer.
- Узкая защита keyboard tile activation: Enter/Space от дочерних carousel controls не должны открывать viewer; Enter/Space на самой карточке открывают пост без прокрутки страницы. Accessible label карточки локализуется вместо hardcoded English.
- Оформление loading/error/empty/pagination states в существующих условиях, без новой validation/retry/API логики.
- SSR own/public/guest/404 gates, actor-scoped cache, profile/post mappings, follow/chat, URL postId/from и scroll-container lifecycle остаются прежними.

## Capabilities

### New Capabilities

- `web-profile-presentation`: responsive profile card/gallery и сохранение действующих состояний/взаимодействий.

### Modified Capabilities

Опубликованных specs нет; темы, контролы и shell UI-01—UI-03 сохраняются. Предыдущие changes автоматически не архивируются.

## Impact

ProfileHeader/Avatar/Meta JSX/SCSS и profile-id page/client SCSS/presentation, существующий profile-details.content.ts. ProfileDetailsPage/OwnProfile изменяются только при необходимости presentation wrappers; их gates/запросы не переписываются. Общий PostMediaCarousel, PostViewerModal/hooks, API/query/cache/controllers и backend — регрессионные consumers, не цель изменений.

Референсы не разрешают cover, verified badge, новые tabs/избранное/share/search/actions. Copy link по текущим sources по-прежнему без handler; не добавлять/не скрывать в рамках UI-04 и не объявлять готовым. Admin, shared packages, root/locale layouts, .env/infra/deps вне scope.

Карточка UI-04: https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807919. Ветка feat/ui-profile от origin/main d9487a2. Это планирование, не разрешение на реализацию/публикацию.
