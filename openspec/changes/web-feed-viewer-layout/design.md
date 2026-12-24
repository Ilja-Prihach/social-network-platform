# Design

## Context

База4666d69, feat/ui-feed-viewer. PR53 merged по сообщению владельца без перепроверки. Сверены актуальная UI09card, design-overview-mobile-desktop.png (верхний левый feed, нижний mobilefeed), реальные routes/HomePage/HomePostViewer/PostCard/FeedPostCard/carousel и общий viewer потребитель ProfileDetailsPageClient. Отдельного утверждённого viewer mock нет; ниже предложена композиция для согласования до кода.

Routes главная→HomeFeedRoutePage(mode preview), /feed→тот же mode feed; SSR getHomePageInitialData→HomePage, HomeQueryBridge и account/session query. Сейчас preview grid4×234, feed list491, карточка feed header→media→actions→description→comment input. PostMediaCarousel compact используется и профилем, feed variant — FeedPostCard. PostCard используется только HomePage. Viewer feed URL-state и profile handlers различаются; общий modal вызывает переданные close/actions. Existing web/tests/personal-feed.test.mjs покрывает data boundaries, не визуальную геометрию.

## Goals / Non-Goals

Goals: конкретная reference hierarchy, общая колонка превью/постов, responsive card/media/viewer/states. Non-goals: API/auth/cache/SSR/router rewrite, Stories/recommendations/tags/search/reposts/newtabs, глобальная навигация/палитра, backend/infra/env/deps. Source review не заменяет screenshot/manual. Owner требует сначала показать композицию, только потом код.

## Decisions

1. Предлагаемая лента: page padding24 desktop/12 compact, content max640 (без общей смены sidebar/header), h1 «Лента» и прежний PeopleCounter компактной строкой; единственная колонка card gap20. Preview перестаёт быть4-column grid, но сохраняет PostCard/readonly-набор действий и свой источник; FeedPostCard сохраняет полный набор. Один responsive skeleton соответствует реальной card width; исходные loading/empty/error/retry/loadmore и observer не переписываются.
2. Reference card: surface/border/radius16, padding14, header avatar/author/time слева и прежнее меню справа; описание под header до медиа; media full width/radius12, landscape либо исходный ratio в пределах разумного maxheight520, без изменения crop/media данных. Нижний ряд — прежние actions и counts; существующий likes summary/comments link/comment form остаются отдельными компактными строками, не исчезают ради mock. PostText expansion и edit textarea/save остаются; DOM порядок обновляется вместе с visual без CSS order-прыжков.
3. PostMediaCarousel: добавить видимый current/total только feed variant, использовать existing safeIndex/items, не дублировать state; arrows/dots handlers/stopPropagation сохраняются. Feed variant можно использовать PostCard на preview-колонке. Compact profile carousel не меняется. Не расширять shared UI-kit; responsive width100%/aspect geometry локальны entity media styles с защитой variant.
4. Viewer на согласование: desktop max1040, media minmax(0,1fr) + sidebar360, radius16, overlaypadding24, close40 внутри верхнего края. Media contain в viewport с definite доступной высотой, не cover обрезка. ≤900: media сверху (height clamp240–50dvh–520), ниже author/description/comments/actions; окно прокручивается по доступной высоте, sticky close остаётся достижимым. Existing comment scrolling/reply focus/footers сохраняются, чужие feature styles не переписывать без доказанной необходимости. Это предложение, не выданный за утверждённый reference макет.
5. Read-only boundaries: HomeFeedRoutePage/SSR, HomeQueryBridge, HomePostViewer effects/query/close, ProfileDetailsPageClient state/URL/close, queries/mappers/API/useMe/postactions/postcomments/caches. HomePostViewer допускает только state overlay SCSS; modal TSX только presentation/labels, без изменения callbacks/effects. Персональная/gостевая pagination/session boundary suite переиспользуется: один targeted personal-feed test перед публикацией при HomePage JSX/selector diff, без backend/full suites.
6. Existing FeedPostCard share/save buttons уже безhandlers; UI09 не подключает их и не добавляет новые подобные controls. Существующие кнопки не удаляются/не отключаются этим change без отдельного согласия. Их наличие не означает восстановления соответствующего backend сценария; зафиксировать ограничение в current-state docs, новые actions внеscope.
7. Документы architecture/DECISIONS/project-status/README/verification-history обновляются с фактическим результатом. BFF не менять без API diff. Один independent итоговый review: query/URL/actor guards, shared viewer feed/profile, carousel variant isolation. Единый пакет findings/checks владельцу до fixes. Scoped lint/stylelint, targeted personal-feed suite (по описанному триггеру), один web build после review/согласованных fixes; admin/full/typecheck отдельно не запускать.

## Risks / Trade-offs

- Публичная grid→column — предлагаемое изменение presentation, требует утверждения всего плана; не подменять preview полноценным authenticated FeedPostCard.
- Перестановка описания/actions/edit может менять tab/click propagation: preserve handlers, проверка меню/carousel/keyboard.
- Shared viewer и carousel имеют consumers в профиле: не менять compact variant либо profile routing state, отдельная ручная приёмка feed→post→profile→back.
- Viewer mock отсутствует: утвердить предложенную композицию до кода, не называть её точной копией reference.
- Screenshot безопасный: тестовые/обезличенные данные, обе темы/3607681440, точный window capture без blind keys. Не заявлять все состояния по одному снимку. Получение screenshots требует отдельного разрешения.
