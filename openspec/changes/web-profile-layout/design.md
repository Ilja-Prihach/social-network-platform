# Design

## Context

Срез origin/main d9487a2, ветка feat/ui-profile. UI-01—03 merged по сообщениям владельца, их проверки/merge не повторялись. Просмотрены dark-profile.png и profile-light.png; theme-screens.png уже известен из UI-03. Cover concept не просматривался заново: карточка прямо исключает обложку.

Подтверждённая цепочка: /my-profile → MyProfilePage server redirect; /profile/[id] → ProfileDetailsPage валидирует id/me/чужой profile/принадлежность initial post → OwnProfile разрешает смену actor/own vs public → ProfileDetailsPageClient с actor-scoped queries и прежним viewer. ProfileHeader → Avatar/Meta → useFollow, PresenceLabel, StartConversationButton и followers/following links. useGeneralInformationController после avatar update обновляет avatars и инвалидирует прежние profile/post caches; этот путь не меняется.

Факты исходников:
- Header flex gap38/margin48, avatar204/136, Meta max730 и ручные nth-child margins56/44. Username/about не имеют overflow policy для непрерывных строк.
- Main — отдельный scrollContainerRef; его height уже учитывает header-h/bottom occupied UI-03. Grid4×234px/228px, затем3/2/1 по viewport, content972px.
- Сетка использует общий PostMediaCarousel, который останавливает click на arrows/dots. Parent tile keydown не проверяет target и не вызывает preventDefault: Enter/Space от дочерней кнопки открывает viewer; Space на tile может прокрутить страницу. Это адресная compatibility correction, не новая функция.
- Open/close изменяют postId и служебный from через прежние router.replace; from=home возвращает домой. Другие query entries копируются через URLSearchParams. Pending refs/initialPost merge и owner checks не переписывать.
- Copy link всё ещё без handler в usePostViewerActions; HeaderActions вызывает только item.onClick?. Это известное ограничение, не часть UI-04. Не добавлять handler и не удалять существующий пункт.

## Goals / Non-Goals

**Goals:** карточка и gallery по профильным референсам, нормальная информация профиля в первом экране, стабильная avatar/media геометрия, обе темы/360/768/1440/RTL, сохранённые действия и URL/scroll flows.
**Non-Goals:** cover/new tabs/verified badge/share/search, новый follow/chat/viewer/cache/backend/API/DTO, изменение own/public/guest gates, UI-03 shell/admin, .env/config/infra/deps. MyProfilePage redirect и общий Carousel/Viewer не переделывать ради стиля.

## Decisions

### 1. Карточка профиля

ProfileHeader/Avatar/Meta сохраняют существующие props, данные и условные действия. Карточка surface/border/radius12, desktop padding24/gap24, стабильный avatar176px; compact padding12—16/gap8—12 и avatar88px. Значения — предлагаемый geometry baseline по референсу, не измерение runtime.

На широком контейнере avatar слева, Meta справа: username+actions, presence, counters, about. Compact layout при available width≤640px: avatar/username/presence сверху, прежние actions и три counters ниже на полную ширину; описание целиком. Для этого допустим display:contents только на нейтральных Meta/row divs и отдельный presentation wrapper PresenceLabel; не на semantic lists. Никаких новых запросов/hooks/remount keys или public props для раскладки.

Meta min-width0; username overflow-wrap:anywhere, about white-space:pre-wrap/overflow-wrap:anywhere, без ellipsis/line clamp/Show more. Обычные данные компактны в первом экране; произвольно длинная bio увеличивает vertical scroll вместо скрытия информации. Settings/follow/message actions используют текущие UI-02 Button, wraps и logical alignment; pending/unknown follow остаётся заблокированным по прежней логике.

Counters —3 равные колонки, раздельные inline borders и выравнивание чисел/подписей. Сохранить formatCount/undefined→em dash и реальные metadata, не заменять отсутствующие counts нулём/макетом. Followers/following — прежние локализованные Links, publications — прежний текст. PresenceLabel остаётся единственным источником online, не добавлять декоративную онлайн-точку без данных.

Avatar image/fallback имеют одинаковый square box/circle и явные размеры. Сохранить private-avatar unoptimized правило, alt/userName и src. Placeholder — существующий person/icon, без fake photo и новой загрузочной логики.

### 2. Сетка и scroll frame

ProfileDetailsPage.module.scss: content max1160px/width100%, logical main padding24 desktop/16 compact; сохранить main ref/overflow и UI-03 occupied-height. Не переводить pagination на window scroll, не добавлять второй bottom reserve.

Предлагается container-type:inline-size у content (viewport width не равна доступной ширине из-за sidebar). Gallery4колонки при container>960px,3 при600—960px,2 при≤600px, gap16/12px. Явные repeat columns, не auto-fit по числу posts, чтобы одиночная публикация не растягивалась. Compact header тоже ориентируется на container, поэтому на768px с sidebar не получает desktop overflow. Общий viewer расположен вне content/container и не должен стать confined fixed overlay.

Tiles aspect-ratio1, radius12/border role, min-width0; current carousel wrappers получают available width/height через прежние scoped rules. Image object-fit:cover — кадрирование без искажения; общий компонент/его feed variant не менять. Сохранить всё media содержимое и arrows/dots, не заменять карусель первым фото. Небольшой non-interactive heading «Публикации» допустим как section label, без имитации вкладок Favorites/Tagged.

### 3. Keyboard и query/scroll compatibility

В текущем tile onKeyDown допустить activation только если target===currentTarget и key Enter/Space; preventDefault на tile, при повторе удержания не выполнять лишние router replacements. Дочерние carousel buttons сохраняют native keyboard activation и прежний stopPropagation click. Не превращать wrapper в native button с вложенными buttons.

Accessible label вместо hardcoded Open username post — через существующий profile-details.content.ts,6locales. Весь open/close URL code, pending refs, mapping и PostViewerModal API сохраняются; не добавлять scroll:false или менять from=home без отдельной доказанной причины. Ручная регрессия: прямой свой/чужой/неверный postId, несколько media, unrelated query, from=home, close/back и возврат в ту же позицию сетки.

### 4. Состояния и avatar cache

Существующие loading/error/empty/pagination conditions и тексты сохраняются, только presentation wrappers/spacing. При необходимости ProfileDetailsPage server/OwnProfile/public client error returns получают такой же frame; сами guards и statuses не переписываются.

Допустим отдельный ProfileHeaderSkeleton внутри widget с общей геометрией и aria-hidden, рядом остаётся прежний role=status с текстом. Не показывать fake username/counts/buttons с реальными действиями. Initial grid loading может резервировать несколько квадратных placeholders; loading more сохраняет текущие posts и прежний индикатор, без очистки/замены списка. Нет новых Retry controls, если их не было. Skeleton — продуктовый loading UI, не context snapshot.

После изменения аватара в уже существующих настройках возвращение на свой профиль должно показать новое фото; query keys/invalidation не менять. Same sizes для image/empty avatar и tiles исключают resize при загрузке медиа. Нет новых useMe/profile subscriptions ради стиля.

## Files and Ownership

Координатор — единственный writer. ProfileHeader/Avatar/Meta TSX/SCSS; возможно ProfileHeaderSkeleton.tsx/index export; ProfileDetailsPageClient/SCSS/profile-details.content.ts; OwnProfile/ProfileDetailsPage только presentation wrappers при необходимости. Docs/current-state обновляются с соответствующим шагом. PostMediaCarousel, usePostViewer/usePostViewerActions/PostViewerModal, mapProfilePostToViewerPost, query/controller/API/server logic — read-only compatibility boundaries. Source scope не расширять до settings/admin/shared packages.

## Risks / Trade-offs

- Compact card/long bio → wrapping вместо скрытия, first-fold не обещается для неограниченного пользовательского текста.
- Container queries/display:contents → ручной runtime/RTL/viewport; viewer остаётся вне containing block.
- Internal main scroll и pagination → сохраняются ref/node hierarchy и query behavior; не сбрасывать список при loading-more.
- Keyboard tile vs carousel → один guard и native activation, без двойного открытия/Space scroll.
- Own/public/actor data → текущие SSR/queries/gates/mappings не меняются; source review проверяет это отдельно, не новый набор backend tests.
- Copy link остаётся известным незавершённым действием вне UI-04 и не выдаётся за реализованное.

## Verification and Approval

Этот этап — только план; UI-04 implementation начинается после согласования. Пять focused commits; проверки не запускать на каждый commit. Один final review с единым findings packet до fixes; при необходимости один read-only reviewer для gates/viewer/keyboard compatibility. Один scoped ESLint/Stylelint; не добавлять зеркальные tests или DOM infrastructure ради CSS/простого event guard. Existing suites только если их логика реально меняется (не планируется). Один web build после review/согласованных fixes для изменённой TSX presentation, сразу с эскалацией по UI-02 lesson; без admin/backend builds/typecheck/full suites/browser automation/backup. HTTP/runtime readiness не означает owner visual acceptance. PR отдельно после апрува.
