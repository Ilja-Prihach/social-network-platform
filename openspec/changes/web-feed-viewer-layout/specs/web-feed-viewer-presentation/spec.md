# Spec Delta

## Purpose

Восстановить полную рабочую композицию feed из reference: вкладки, поиск, рекомендации, теги, карточки и viewer с реальными серверными данными и сохранённой приватностью.

## ADDED Requirements

### Requirement: Complete reference layout
Desktop SHALL показывать header/search, tabs, карточки main и sidebar recommendations/tags. Compact SHALL сохранять доступ к этим блокам, без помещения sidebar после бесконечного списка. Real data/actions SHALL не подменяться mock controls.

#### Scenario: Feed controls return on reverse scrolling
- **WHEN** пользователь начинает листать вверх в глубине ленты
- **THEN** title/search/tabs возвращаются под global header без возвращения к началу; при скролле вниз панель скрывается без jitter, при focus поиска остаётся видимой, desktop sidebar учитывает её actualheight и не перекрывается

#### Scenario: Persistent desktop discovery access
- **WHEN** пользователь прокручивает посты при ширине больше1100px
- **THEN** sidebar рекомендаций/тегов остаётся под шапкой; при коротком viewport его внутренний scroll сохраняет доступ ко всем контролам, не перекрывая шапку и main

#### Scenario: Desktop and compact
- **WHEN** пользователь открывает feed на1440 либо360/768 в light/dark/RTL
- **THEN** все блоки reference доступны, source/state guards сохранены, layout не расширяет viewport и focus виден

### Requirement: Functional feed tabs
Для вошедшего for-you SHALL сохранять own+followed newest, guest — public newest. Following SHALL требовать сессию и показывать followed authors. Popular SHALL показывать visible posts последних7дней по likesCount DESC/createdAt DESC/id DESC. Все фильтры SHALL выполняться сервером до пагинации.

#### Scenario: Switch tabs
- **WHEN** пользователь выбирает вкладку либо tag filter
- **THEN** URL/query/cache scope меняется согласованно, запрашивается правильная серверная страница, данные одной загруженной страницы не имитируют другой tab

### Requirement: Seven-day real tags
Теги SHALL извлекаться из descriptions существующих visible posts, сравниваться case-insensitive, учитывать Unicode ru/he и считаться один раз на пост за7дней. Click SHALL открывать реальную серверную filtered feed.

#### Scenario: Repeated and hidden tags
- **WHEN** один тег повторён в посте или встречается у blocked/unverified автора
- **THEN** повтор не увеличивает count, невидимые данные не входят в list/count/results

### Requirement: Real profile recommendations
Recommendations SHALL выдавать visible public profiles, исключать actor/self/already-followed, иметь действующий follow и cursor «Показать ещё». DTO SHALL не включать private fields.

#### Scenario: Follow recommendation
- **WHEN** actor подписывается на предложенный profile
- **THEN** существующая защищённая follow mutation сохраняется, pending блокирует дубль и actor-scoped recommendations/following/for-you обновляются без чужого кеша

### Requirement: Functional search
Search SHALL находить visible posts, public usernames и tags через серверные bounded paginated queries. Query/abort/actor isolation SHALL подавлять поздние результаты. Existing SearchPage SHALL показывать реальные результаты вместо stub.

#### Scenario: Search changes quickly
- **WHEN** строка либо аккаунт меняются во время запроса
- **THEN** старый ответ не подменяет новый, links кpost/profile/tag работают, empty/error/loading различимы

### Requirement: Existing post and saved actions
Карточки SHALL сохранять owner/guest/menu/edit/like/comments API и errors. Share SHALL давать реальную ссылку/системное действие. Save SHALL хранить owner-only membership в БД, переживать reload и отображаться в FavoritesPage; guest SHALL не получать private saved state.

#### Scenario: Explicit total likes
- **WHEN** пользователь видит действия карточки или открытого поста
- **THEN** под ними отдельной жирной строкой отображается полный likesCount в стиле Instagram с корректной локализацией, включая0; общее число не спрятано в формулировке «имя и ещёN» и обновляется прежним like flow

#### Scenario: Save and remove
- **WHEN** actor сохраняет пост, перезагружает страницу и затем удаляет из избранного
- **THEN** membership корректен и idempotent, private выдача принадлежит только actor, удаление поста не оставляет broken references

### Requirement: Shared viewer and media navigation
Общий viewer SHALL сохранять feed/profile consumers, URL postId/commentId, Back/close/Escape, edit confirmation, media и comment focus. Card media counter SHALL использовать existing index, compact profile variant SHALL не меняться без причины.

#### Scenario: Navigate and return
- **WHEN** пост открыт из feed/profile либо direct/comment link и закрыт
- **THEN** история/query/позиция и существующие права сохраняются, RTL actions/короткий viewport доступны без clipping

### Requirement: Data privacy and truthful verification
Все новые readers/mutations SHALL применять существующие visibility/session/Origin/CSRF/Expected-Viewer правила. Новые fields/DTO SHALL обновляться вместе со всеми consumers/assertions. Screenshot/manual evidence SHALL отличаться от source/lint/build.

#### Scenario: Actor change and unavailable backend
- **WHEN** actor сменился либо новая выдача недоступна
- **THEN** old/private data не показываются, error не заменяется fake results и непроверенный UI не объявляется совпавшим с reference
