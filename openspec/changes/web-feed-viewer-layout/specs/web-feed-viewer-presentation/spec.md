# Spec Delta

## Purpose

Оформить действующие ленты и общий просмотр поста по согласованной композиции, сохранив источники данных, действия, авторизацию и навигацию.

## ADDED Requirements

### Requirement: Preserve feed modes and data
Система SHALL сохранять preview/feed источники, SSR initial data, pagination/retry/empty/error/session states и существующий PeopleCounter. Изменение сетки публичных превью на одну колонку SHALL не добавлять им чужие auth actions либо менять API.

#### Scenario: Guest and personalized feed
- **WHEN** гость открывает главную либо вошедший пользователь персональную ленту
- **THEN** сохраняются предусмотренные источники/доступ, текущие состояния и next-page/retry, а карточки показываются согласованной колонкой

### Requirement: Reference card hierarchy
Карточка SHALL показывать автора/существующее меню сверху, описание до медиа, media counter/navigation и прежние доступные действия снизу. Длинные тексты SHALL переноситься, controls SHALL быть доступны на360/768/1440 в light/dark/RTL.

#### Scenario: Multi-photo card
- **WHEN** пользователь просматривает несколько фото и раскрывает длинное описание
- **THEN** навигация и номер активного фото соответствуют существующему index, описание/действия доступны и фото не растянуто

### Requirement: Preserve post actions
Система SHALL сохранять owner/guest/actor gates, меню, edit/save/cancel/close confirmation, like/comment pending/error и текущие handlers. Новые нефункциональные controls SHALL не добавляться ради макета.

#### Scenario: Edit and comment
- **WHEN** автор редактирует свой пост либо вошедший пользователь ставит like/пишет комментарий
- **THEN** прежние mutations/validation/errors/invalidation и запреты остаются, DOM перестановка не меняет адресата действия

### Requirement: Shared viewer composition
Общий viewer SHALL сохранять использование из feed и profile, media/description/comments/actions и предлагаемый desktop two-column/compact stacked layout. Close/Back/Escape и comment-focus SHALL работать прежним способом.

#### Scenario: Open and return
- **WHEN** пост открыт из feed/profile, прямой ссылки либо comment link и затем закрыт
- **THEN** сохраняются postId/commentId, остальные query параметры, история и позиция страницы согласно существующему flow

### Requirement: Responsive and accessible states
Skeleton/loading/unavailable/error/retry/modal SHALL оставаться читаемыми и достижимыми на коротком viewport и клавиатурой. Visual order SHALL соответствовать DOM/tab order; фиксированная ширина SHALL не расширять экран.

#### Scenario: Compact viewer
- **WHEN** пользователь открывает viewer на360px либо коротком экране
- **THEN** close/media/actions/comments доступны прокруткой, focus виден, горизонтального выхода и обрезанных действий нет

### Requirement: Honest reference adaptation
UI SHALL не добавлять Stories/search/recommendations/tags/reposts/new tabs/fake counts/geodata из концепта. Новые тексты SHALL быть локализованы6языками; референс SHALL не подменять реальные данные.

#### Scenario: Missing product features in mock
- **WHEN** reference содержит недоступные в текущем сценарии функции
- **THEN** используются согласованные реальные actions/data без новых API либо поддельных controls
