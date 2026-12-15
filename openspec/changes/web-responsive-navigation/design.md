# Design

## Context

Срез806210a, ветка feat/ui-navigation. UI-01/02 merged по сообщению владельца; source/components повторно целиком не исследовались. Просмотрены два профильных референса UI-03, actual AppShell/Header/Sidebar, три shared shells, LanguageSelect, notifications и геометрические consumers. Старый before-03 — исторический mock, не актуальная runtime-проверка.

AppFrame различает sidebar/sidebarFallback и знает hasSidebar, desktop padding280px, bottom slot86px+safe при≤760px. SidebarShell имеет3 semantic ul: primary5, tools2, logout1. Admin использует те же shells, собственные globals/header/sidebar. LanguageSelect уже принимает className, но общий Select trigger/list внутренние; язык требует CSS compact adaptation, не замены компонента. Header имеет authResolved/resolvedMe и отдельные auth skeleton/actions. MyProfilePage делает redirect на /profile/<свой profileId>. Messenger mobile использует header-h и жёсткое220px; ProfileDetails/ProfileFollows имеют viewport-height scrollers.

## Goals / Non-Goals

**Goals:** оболочка по референсам; все существующие действия доступны без horizontal nav scroll, правильные selected/focus и RTL; единая геометрия header/nav/content; admin сохраняется.
**Non-Goals:** новые search/avatar/dropdowns продукта, новый mobile navigation flow, изменение auth/провайдеров/сессий/API/route cache, палитры/контролов UI-01/02, компоновки UI-04—UI-08, dependency/config/root/locale изменений. Modal/Alert не перестраивать.

## Decisions

### 1. Web-only presentation boundary

В AppShellContent внутри существующего MessagingRealtimeProvider добавить нейтральный div data-web-shell со SCSS display:contents вокруг прежних Alert/SvgSprite/ModalWindow/AppFrame. Provider tree, hooks, keys и me resolution остаются прежними. Маркер распространяет только layout vars; он не задаёт тему (тема уже на html). AppShell выставляет data-sidebar по showSidebar/showSidebarSkeleton для occupied bottom metrics.

Общие AppFrame/HeaderShell/SidebarShell SCSS сохраняют все исходные ветки для admin. Новое оформление находится только в selectors `[data-web-shell] ...`, без :global hacks и новых TSX props. То же правило для shared i18n language/select CSS с дополнительным header-language marker. Admin не имеет web marker, его nodes/vars остаются прежними. Из-за изменения общих CSS обязательны один admin build и owner sanity header/menu.

### 2. Единые метрики

AppShell.module.scss — единственный владелец metrics, без дублирующего globals/layout файла:
- --header-h72px; mobile reserved guest actions row124px при marker data-header-auth-layout=true. Этот marker рассчитывает существующий Header из resolvedMe/authResolved/hideAuthActions, не копия auth logic в AppShell. CSS :has реагирует на marker и обновляет весь offset, даже когда guest query ещё pending и row пуст.
- --web-sidebar-width240px desktop; Header/slot/sidebar skeleton используют те же значения.
- ≤760px: --web-bottom-nav-height144px только при sidebar/skeleton; --web-safe-bottom=env(safe-area-inset-bottom); --web-bottom-nav-occupied=sum. Guest без nav получает0.
- Shared AppFrame web branch: sidebar на inline-start, content padding-inline-start240px desktop; mobile sidebar bottom height=occupied, content bottom padding=occupied+16px и inline offset0. Header top padding берётся из header-h. Height uses100dvh там, где нужен viewport. Safe-area учитывается как часть фактической панели, не добавляется повторно к occupied.

Механические height consumers: Messenger.module.scss mobile заменяет220px на occupied+134px для heading/page allowance, с минимумом240px и доступным вертикальным scroll на низкой высоте; ProfileDetailsPage.module.scss/ProfileFollowsPage.module.scss вычитают occupied из viewport scroller. Это необходимая интеграция shell, не редизайн профиля/чата. В нормальном потоке Settings Save доступен через AppFrame bottom reserve. Не добавлять page-specific повторные padding nav height.

### 3. Header и utilities

Сохранить HeaderShell slots и handlers. Brand: маленький existing message icon на accent surface + SocialNetwork-AI, без новой ссылки/action. На desktop header surface/border и compact spacing по референсу; длинные auth labels не раздвигают viewport.

При≤760px нейтральные controls divs становятся display:contents для grid шапки: brand и utilities в первой строке, существующие guest actions/skeleton — во второй. Mobile wordmark14px, util target40px/44px coarse; header72/124px следует общим metrics. Не скрывать auth действия или переключатели. При761—1024px compact language уменьшает нагрузку до перехода на bottom nav. Не менять текущую auth/error policy ради оформления.

LanguageSelect остаётся прежним: в header compact≤1024px виден flag, выбранная подпись визуально скрыта accessible clip, title/keyboard choice сохранены; menu180px с logical end anchoring, все language options по-прежнему полные. Только web/header scoped CSS в packages/i18n-ui/{language-select,select}; никакого переноса UI-02 web Select logic в package.
ThemeSwitcher использует shell control-size var с прежним fallback36px; поведение/preferences неизменны. HeaderNotifications сохраняет query/mutations/unread/SSE/WS/targets/error/retry: CSS logical inline-end вместо magic right offsets, mobile fixed panel inset12px/top header-h+8px/max-height available viewport; decorative arrow на mobile убирается. Кнопка/список остаются доступными.

### 4. Sidebar 5+3

Desktop shared shell web branch использует всю ширину240px с16px padding, normal/hover/selected/focus по референсу, footer остаётся внизу, при коротком экране доступен vertical scroll.
Mobile root nav — grid2fr/1fr, areas `primary primary` / `tools footer`. Существующие primary ul5columns, tools ul2columns, logout ul1column. Semantic lists остаются в DOM; не использовать display:contents на ul и не создавать drawer/More menu. Высота144px+safe, две строки, labels10/12px до двух строк по реальным локализациям; min-width0 и wrapping вместо60px nowrap. Все8пунктов видны на360px. Unread99+ не толкает label. Focus не стирает selected: aria-current, selected icon/weight/marker и ring независимы.

### 5. Route state

Небольшой pure helper widgets/sidebar/model/navigation.ts нормализует только активную locale prefix и trailing slash. Exact-or-segment-child matching не путает /messenger с /messenger-other. Feed также представляет существующую домашнюю ленту /; My profile включает /my-profile/settings и /profile/<свой id> (включая его follows), но не чужой профиль. Sidebar получает optional profileId из уже resolvedMe AppShell; новый запрос/хук не нужен. Button сохраняет getLocalizedUrl для реального перехода. Добавить aria-current только активной ссылке. Helper тестируется node:test для locale/default/nested/boundaries/own-vs-other cases, без новой test infrastructure.

### 6. Skeleton и ограничения

AppShell desktop skeleton и mobile5+3 skeleton используют те же размеры/areas, aria-hidden; не показывать реальные protected ссылки гостю/loading. Header skeleton повторяет util/auth target sizes. Existing SSR initialMe/cache и realtime не менять и не переинициализировать. CSS :has/display:contents нейтрального div проверяются вручную в целевых браузерах; не заявлять broad browser acceptance по исходникам. Header/notification/language overlays остаются в shell DOM, body theme portals продолжают наследовать html тему.

## Risks / Trade-offs

- Общие CSS → mandatory admin build и owner sanity без web marker. Исходные shared rules не переписывать.
- Единый header-h и более высокая nav → проверить759/760/761,360/768/1440, bottom safe-area, composer и Save; дублирующие page offsets не добавлять.
- Route matching → unit cases с segment boundary/locale/own id; карточка фиксирует найденное расхождение, не массовый router refactor.
- Compact language/notifications → label остаётся доступным, popup не выходит за viewport в RTL; actions не скрывать из-за нехватки места.
- Full browser/keyboard/virtual keyboard/iOS safe-area не доказываются build или HTTP probe; ручная приёмка владельцем. На физически низком viewport допустим vertical scroll, horizontal nav scroll запрещён.

## Verification

План7focused commits, реализация разрешена владельцем сразу после плана. Координатор сам; один final read-only reviewer для common layout isolation/auth presentation/geometry. Единый findings packet до fixes. Один финальный scoped ESLint/Stylelint и новый route suite; успешные UI-01/02 проверки не дублировать. После review/согласованных fixes — один web и один admin build из-за общих CSS, сразу с разрешённой эскалацией по уроку UI-02. Без full suites/typecheck/browser automation/screenshots/DB/backup. Проверить локальный runtime перед owner manual acceptance, актуальный dev не перезапускать. PR отдельно после апрува.

15.12 владелец согласовал пакет5 Stylelint corrections. Shorthand/not syntax исправлены без изменения geometry; route/ESLint/другие успешные checks переиспользованы. Web build PASS; admin compile/TypeScript PASS, prerender blocked legacy API env. Владелец указал будущий REST для admin, временный GraphQL URL не устанавливался. Это ограничение текущей приёмки, не успешный полный admin build и не изменение API scope UI-03.
