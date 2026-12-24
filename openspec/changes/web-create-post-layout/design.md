# Design

## Context

База `3fde77d`, `feat/ui-create-post`; merge UI-05/PR50 принят по сообщению владельца без повторной проверки. Сверены актуальная UI-06 карточка/task06/DEPENDENCIES, центральная колонка theme-screens.png и create/mobile части design-overview-mobile-desktop.png. Это mock-референсы; upload→описание и аудитория/видео на них не определяют продуктовый flow. Владелец отдельно выбрал включить явную ошибку геопоиска с ручным вводом. См. proposal/spec для мотивации и требований.

Текущий поток: `/create` → CreatePage → CreatePostFlowWidget → UploadStep либо Header/EditorContent → PreviewColumn/ControlsColumn → CropOverlays/FiltersPanel/PublishPanel. Widget владеет account/operation/pending-navigation refs, upload/render/publish и draft lifecycle. Article inert/aria-busy во время операций; внешний click запускает прежнее close confirmation. После publish инвалидируются home-posts/profile-posts, очищается черновик и меняется route.

Подтверждённые особенности исходников:
- Основной SCSS: page рассчитывает header60, modal564/620, filters/publish columns490 и preview503, publish controls503; mobile всё ещё использует100vh−60/40. Это не соответствует динамическим метрикам UI-03.
- UploadStep имеет настоящий file picker и кнопку черновика, но не onDrop/onDrag. Цветовые роли уже введены UI-01, их миграцию не повторять.
- PreviewColumn задаёт inline frameRatio/cqw/cqh, zoom/filter и original ratio. `.preview` — container-type:size. Crop controls представлены активными overlays; dormant ControlsColumn для crop скрыта, не создавать её дубликат ради desktop-макета.
- useLocationSuggestions хранит suggestions/loading, debounce350ms/min2, abort и запрос Nominatim с limit10/accept-language en; nonabort failure превращается в [] и PublishPanel показывает noLocationsFound. Hook используется только Widget; гео props проходят Widget→EditorContent→ControlsColumn→PublishPanel.
- Pin button в PublishPanel не имеет handler. При отсутствии avatar используется `/mock/Avatar1.jpg`. Это локальные UI проблемы, предложены решения ниже, не заявленные существующей реализацией.

## Goals / Non-Goals

Цель — цельная композиция каждого шага и один согласованный geo error flow. Сохраняются текущие callbacks/refs/state/query keys, route semantics, validation/file limits, upload/render/publish и account draft. Кроме гео error и pin focus, controllers не меняются.

Без новых API/DTO/схем/миграций, store/draftStorage рефакторинга, upload drag-and-drop, видео/аудитории, GPS/нового провайдера, native-dialog migration или новой библиотеки. Root/locale/auth/config, admin/packages, env/infra/deps вне scope. Если потребуется расширить поведение, остановить затронутую работу и пересогласовать этот план.

## Decisions

### 1. Route frame and composition

Предлагаемые geometry values по профильному референсу: page padding24 desktop/12 compact, высота `100dvh - header-h - web-bottom-nav-occupied`, вертикальная прокрутка с безопасным выравниванием, без скрытия верхних controls на коротком экране. Карточка surface/border/radius12; upload max520px, crop max560px, filters/publish max1040px, без фиксированной высоты564/620 и max-height, обрезающей controls.

Header остаётся внутри прежнего article, sticky сверху page scroller с surface/background и локальным z-index; min-height56, back/close/action targets не меньше40, title min-width0/перенос. Labels/callbacks/busy/inert/aria-busy и внешний backdrop click сохраняются. Альтернатива превратить маршрут в настоящий modal отвергнута: она меняет навигацию и жизненный цикл.

Upload — icon/neutral media area и две настоящие кнопки без drop hint/hover-drag affordance. Body padding32/20 и gap16, buttons до320px/100% доступной ширины. Существующий disabled draft при отсутствии черновика сохраняется. Новых onboarding/instruction строк ради макета нет.

Filters/publish: при доступной ширине карточки>760px preview слева и controls справа (minmax(0,1fr)/minmax(280px,360px)); при≤760px — preview, затем controls. Локальный container query задаёт раскладку, не глобальный layout. Crop сохраняет отдельную композицию preview+активные overlays. Страница/шапка/UI-03 доступны прокруткой; не добавлять второй нижний reserve.

### 2. Media geometry and editing controls

Preview получает definite width100%/block-size clamp(240px,55dvh,520px) и сохраняет container-type:size, inline frameRatio/cqw/cqh и data-original. Не заменять crop stage статичной картинкой, не менять zoom/filter/formData/render mappings. Оригинальные, портретные и широкие фото сохраняют пропорции; black/media area допустима вокруг отображаемого frame. Удаляются только фиксированные layout размеры490/503, сохраняется фактический crop алгоритм.

Filters/publish thumbnails доступны как существующие photo buttons; prev/next/dots не удаляются. Crop gallery/add/remove/ratio/zoom overlays остаются в прежнем relative parent, не внутри нового overflow clip. ControlsColumn для crop не включать дополнительно. Filter tile/selected/focus и scrolling используют текущие callbacks/data-active и UI-01 roles; не менять filter catalog.

### 3. Publish and dialogs

Описание500, место, profile query и validation остаются прежними. Publish avatar36px/round с реальным src/unoptimized; при отсутствии src — shared person-outline Icon с тем же размером вместо mock-фото. Никаких новых avatar queries/invalidation keys; UI-07 регрессия через существующее обновление create-post query.

Close/validation overlays остаются существующими CreatePostDialogs с теми же callbacks и guards. Surface/border/radius12, ширина до480px, высота ограничена viewport с overflow-auto, close actions wrap/одна колонка на узком экране, visible focus. Не мигрировать их на другой modal engine и не заявлять новую focus-trap/history семантику. Клавиатурный сценарий и возврат после действий проверяет владелец.

### 4. Explicit location search error

Возврат `useLocationSuggestions({enabled,query})` дополняется `isError:boolean`, прежние suggestions/isLoading и LocationSuggestion не меняются. Внутренний результат привязан к memoized enabled/normalized-query поколению; отсутствие результата текущего поколения означает loading, завершение содержит success/error; отменённый controller не коммитит поздние result/error/loading. При query mismatch наружу не выдаются прежние suggestions/error; disabled/min-length<2 возвращают []/false/false. Ожидание debounce относится к loading текущего query, не к успешной пустой выдаче. Успех, новая строка и новый request сбрасывают error. Не вводить request helper/state machine абстракцию только ради теста.

Сохраняются URL/параметры/350ms/min2/limit10/accept-language и текущая network модель. В catch network/non2xx/parse/mapping failure — локальный error только активного запроса; AbortError/cleanup не показывают ошибку. Raw provider exception/status не выводится пользователю.

Widget принимает isError как `is_location_error`, передаёт `isLocationError:boolean` через EditorContent/ControlsColumn/PublishPanel с обновлением всех Props/destructuring/callers. Новый dictionary key `locationSearchError` в6локалях, смысл ru: «Не удалось загрузить подсказки. Укажите место вручную». Ошибка показана вместо noLocationsFound для текущего поиска, имеет доступное status сообщение и связь с полем; input не становится aria-invalid, manual text и canPublish не блокируются. Самостоятельной Retry кнопки нет: продолжение ручного ввода использует прежний поиск.

Pin button использует имеющийся locationWrapRef для focus input и `setShowLocationSuggestions(true)`, без GPS prompt, нового hook или API. Входит в план, согласованный владельцем18.12.

### 5. Ownership and documentation

Основная запись — `widgets/create-post-flow/ui/CreatePostFlowWidget.module.scss` и необходимый presentation JSX внутри upload/header/editor/preview/controls/dialog/publish компонентов. Hook geo и props цепочка меняются только в шаге4. Record<string,string> CreatePostStyles и FSD imports сохраняются. Остальные части Widget/store/draft/storage/API/retry/render/submit — read-only compatibility boundaries; без массового форматирования/перемещения общего SCSS.

Current-state документы в тех же шагах: architecture — рамка и поток props, DECISIONS — preservation/geo decision, project-status/README — фактический итог; проверки в verification-history. BFF/API docs не переписываются без API diff. Контрактные/backend suites не нужны при read-only backend; новые DOM test dependencies/зеркальные tests для CSS и прямого UI error state не добавляются. Geo cases покрываются source review и ручной сетевой проверкой владельца, это ограничение явно сообщается.

## Risks / Trade-offs

- Definite preview/container units → сохранить container-type:size и inline geometry, проверить original/portrait/landscape/crop/filter против финального render.
- Sticky header/shortscreen/overlays → один page scroller и исходные relative parents, ручная360/768/1440/короткий viewport/RTL/focus.
- Geo async/abort/stale query → query-bound result и signal guard во всех completion paths, source review + owner network error/empty/abort проверка; автоматический поведенческий тест отсутствует.
- Store/draft/operation refs → read-only boundaries и независимый итоговый review compatibility; наличие UI не доказывает manual acceptance.
- Декоративные данные макета → без video/audience/drag hints/fake avatar; реальное состояние и действия имеют приоритет.

## Approved composition correction23.12

Владелец подтвердил единый композер по референсу: title/close, профиль и описание, выбор фото, миниатюры с edit/remove/add, место и нижние cancel/publish действия. Upload/publish — состояния одного основного экрана; crop/filters — редактор выбранного фото, crop back возвращает в композер, filters next («Готово») возвращает туда же. Выбор файлов не открывает crop автоматически. Старые Step значения/черновики совместимы: crop/filters восстанавливают редактор, upload/publish — композер. Сохраняются существующие общие crop/filter настройки и render pipeline, без обещания индивидуальных параметров каждого фото. Композер max560px, padding16, gap16, radius12; нет overlay-затемнения основного route. Геопоиск/описание доступны до выбора фото, publish gate прежний. Ранее описанная двухколоночная publish композиция заменена этим решением; две колонки допустимы только внутри filters editor.
