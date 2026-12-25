# Design

## Context

Текущая ветка feat/ui-feed-viewer, база4666d69. Владелец отклонил первоначальное сужение scope до CSS/cards/viewer и потребовал полный feed по reference. Предварительные commits ea80d84/a776553/9acef60/f867027 — только основа, не принятый результат. Прежние запреты на новые tabs/search/recommendations/tags отменены. 24.12 владелец одобрил этот design и разрешил реализацию ленты подробными небольшими коммитами. Backend выполняется небольшими учебными шагами; full-scope приёмка впереди.

Подтверждённые sources: HomeFeedRoutePage preview/feed→getHomePageInitialData→HomePage/useHomePosts; current PostsService.feed даёт own+followed, page — visible public, visible() исключает blocked/unverified. Имеются follows/profile public fields и useFollow. SearchPage/FavoritesPage — заглушки; discovery/popular/tags API нет. Messaging groups/candidates не являются общим API рекомендаций. Post description500 хранит возможные hashtags, likes/comments/follows уже настоящие. Same-origin Nest rewrite/HttpOnly session/Origin/CSRF/Expected-Viewer описаны в BFF.md.

## Goals / Non-Goals

Goals: полная desktop/mobile композиция reference и рабочие реальные tabs/sidebar/search/actions, безопасная пагинация и viewer navigation. Non-goals: Stories/новые сообщения/репост-сервис/ML recommendation/geolocation, изменение общей навигации/инфраструктуры/dependencies, имитация backend. Cover — отдельная карточка с собственной schema/API/owner-flow, не CSS-фон в этом PR.

## Decisions

### 1. Reference composition

Desktop content max1040, padding24, grid minmax(0,640) 280/gap24. Верхняя строка h1+реальный поиск, ниже три URL tabs, main cards слева и две sidebar cards справа. Автор/time/menu→описание→media counter/arrows→действующие actions/comments. Existing PeopleCounter остаётся компактным secondary элементом, не заменяет title/tabs. При недостаточной container-width sidebar переносится в доступный компактный блок до постов: рекомендации прокручиваемыми карточками, теги chips; не помещать их после бесконечной ленты. Compact padding12, main100%, tabs scroll/focus, безопасные переносы/RTL. По уточнению владельца25.12 feed toolbar (title/search/tabs/selectedtag) sticky под global header: вниз скрывается с12pxпорогом, вверх показывается с первого пикселя. Фокус поиска удерживает видимость; ResizeObserver передаёт actualheight для offset правой колонки. Scroll listener passive/RAF, cleanup и reduced-motion обязательны. По запросу владельца25.12 desktop right sidebar при width>1100 закреплён sticky под существующей шапкой с16pxзазором; высота ограничена viewport, лишнее содержимое доступно внутренней прокруткой. Compact blocks сохраняют прежний поток, чтобы не перекрывать посты. Ни новые UI labels, ни порядок блоков не придумываются вместо reference.

Viewer: ранее согласованные media+sidebar360 desktop, compactstack≤900/close40/scroll, без изменения postId/commentId/Back semantics. Общий profile viewer остаётся consumer. Существующий P2 RTL dropdown clipping устраняется в том же согласуемом пакете logical inset-inline-end вместо right; никаких новых menu handlers.

### 2. Feed semantics and read API proposal

Предлагается GET /api/v1/feed?tab=for-you|following|popular&cursor=...&tag=... . Existing /posts/feed и /posts/all consumers сохраняют контракты до полного переключения всех callers, затем только proven-unused cleanup. Для вошедшего for-you сохраняет прежний own+followed newest, guest — public newest. Following требует сессию и выдаёт только followed authors, без собственных постов. Popular доступен по прежней публичной видимости: posts.createdAt в [asOf−7days,asOf], order likesCount DESC/createdAt DESC/id DESC, отражает реальное число лайков. No hidden user/post information в counts.

Новая discovery envelope имеет собственный cursor type, не подменяет numeric legacy cursor: items используют существующий Post DTO/mapping, nextCursor nullable opaque scope-bound tuple с validated tab/tag/asOf/score/time/id. Existing X-Expected-Viewer/auth matching применяется до чтения; cursor не предоставляет прав. Ranking живой, не объявляется историческим snapshot: новые лайки/удаления могут менять позиции, client дедуплицирует IDs и начинает заново после своего like/follow/refetch; invalid scope/cursor возвращает явную ошибку, не mixed pages. Семидневное окно фиксируется asOf на первую страницу и переносится в следующие. SQL/filter/pagination/counts выполняются до LIMIT.

### 3. Recommendations and tags

GET /api/v1/feed/recommendations?cursor=...&limit=... возвращает visible public profiles, для actor исключает self/already-followed, guest получает public candidates и sign-in путь при follow. Начальное правило простое и объяснимое: новые подходящие профили по createdAt/publicId, без фиктивного ML. DTO только public profileId/userName/avatar/isFollowing; без email/dob/session/internal UUID. «Показать ещё» имеет настоящий cursor. Follow переиспользует существующий useFollow/endpoint; invalidate actor-scoped recommendations/following/for-you/search после успеха, pending не даёт дубль.

GET /api/v1/feed/tags возвращает actual hashtags и число distinct visible posts за7days, ограниченный top list по count DESC/tag. Tag parsing единый на сервере: # + Unicode letters/digits/underscore, case-insensitive normalized comparison, повтор тега в одном посте считается один раз. Проверить SQL Unicode/normalization на реальной DB и unit/integration cases до реализации UI. На начальном объёме query по существующему description/time window без отдельной tag-schema; не добавлять store/index про запас. Выбор тега меняет URL/filter и запрашивает серверную страницу для текущего tab. Empty/loading/error честные, а не заполнение mock values.

### 4. Search

GET /api/v1/search?q=...&kind=posts|profiles|tags&cursor=... использует bounded length/limit, параметризованные literal queries и ту же visibility; profiles ищутся только по публичному username. Search field reference на HomePage ведёт к существующему /search?q=...; SearchPage подключается к этому сценарию вместо stub. Kind results/cursors независимы, links к profile/post/tag действуют; guest restrictions сохраняются. Query >=2, debounce/abort и query/actor-bound result suppression, без показа старого ответа после смены строки/аккаунта. Не переиспользовать messaging search либо group candidates с другими разрешениями.

### 5. Existing save/share controls

Чтобы кнопки reference работали: share вызывает navigator.share там, где доступно, иначе копирует каноническую localized post link через clipboard с честным success/failure, без нового share backend. Save требует own persistent membership: предлагаемая user_saved_posts(account_id,post_id,created_at) с composite PK/FK и account/date cursor index; PUT/DELETE /api/v1/posts/:id/saved и GET /api/v1/saved-posts, session/Origin/CSRF/Expected-Viewer как существующие mutations. FavoritesPage подключается к реальной owner-only выдаче вместо stub. Post DTO предлагается дополнить actor-bound isSaved (guest=false); до этого найти всех consumers/exact-shape assertions и обновить privacy/mappings/nested/nullability вместе. Это новая schema migration: до фактической local migration одна проверенная backup, сейчас backup/миграции не выполняются. Удаление поста каскадирует saved references без чужой приватной информации.

### 6. Reuse, privacy and docs

Existing posts visibility/mapping/media ownership, sessions/me, follows mutation, likes/comments/edit/delete и read gates сохраняются. Новые read handlers reuse established session access/Expected-Viewer semantics, cache keys включают actor/tab/tag/q/asOf; stale replies не коммитят чужие данные. SSR учитывает новую query state; персональный snapshot до browser actor-validation не показывается. Никаких Next BFF дубликатов, прямых browser→backend hosts, auth secrets в JS/storage или реальных seed credentials в Git.

Новые DTO/data contracts отдельно согласовываются перед кодом; BFF.md/architecture/DECISIONS/status/README/tests обновляются в тех же этапах. Сложные query/cursor/visibility/save бизнес-сценарии — TDD, one focused step at a time с объяснением request/data flow до кода. Scope сейчас шире старого CSS-only плана, старый review не подтверждает эти новые endpoints. Независимый review нужен в конце по реально изменённому scope (security/data risks), не формальный цикл.

### 7. Local demo data and profile cover

По явному запросу и после проверки storage rollback-risk созданы15 verified demo profiles,45posts(в7днях),60postphotos,285likes,135comments,15взаимных подписок с profile3/profile_check_1796066360. Prefix ui09_demo_*@example.invalid, неизвестные случайные passwords через штатный PasswordHasher, существующие local mock photos. No mail/notification/session mutation. SQL/FK/files preserved, current account content/credentials не менялись. All requested counts verified, existing public posts API200 возвращает demo rows, mediaGET200 JPEG. Если для recommendations не хватает не-followed fixtures, до20demousers можно добавить отдельным таким же явно проверяемым seed; не показывать friends как рекомендации вопреки фильтру.

Cover task PVTI_lAHOBX6bH84BtX3zzhUybiI: owner upload/change/delete/reload + публичный просмотр, отдельные согласованные ratio/position/validation/API/schema/consumers. Это не забыто, но реализация отделена от feed в отдельный PR по правилу проекта.

## Risks / Trade-offs

- Архитектурный scope/API/schema выше одобрен владельцем24.12. Существенные отклонения согласовываются отдельно; одобрение не означает готовность реализации или приёмку.
- Ranking живой; не обещать snapshot и стабильное неизменное число лайков между запросами. Tests на scope cursor/duplicates/mutations/actor.
- Tag Unicode/SQL consistency и visibility counts требуют TDD на ru/he/duplicate tags/blocked authors; no partial client-side filtering.
- Saved DTO extension затрагивает больше consumers: mandatory exact-shape/privacy inventory до правки.
- Следить за current shared viewer/profile/cache и legacy route callers; не удалять obsolete BFF до полного сценария.
- Reference screenshot/manual — отдельное доказательство: обе темы/3607681440, real seeded multi-post states, no claim по одному empty screenshot. OS capture пока не получил правильную feed вкладку; это остаётся открытым, а не заменяется утверждением о сходстве.
