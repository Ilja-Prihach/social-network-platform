# Design

## Context

База a3d8812, feat/ui-settings-profile. PR51 merged по сообщению владельца без перепроверки. Сверены актуальная UI07 карточка, task07, профильный settings-profile-light-dark.png, SettingsTabsLayout, MyProfileSettingsPage, AvatarSection/UploadModal и geo/avatar controller consumers. Существуют5 route links (референс показывает4), account/payments недоступны; notifications сохраняется. Form component key=me.userId, controller/query владеют полями, сохранением и actor isolation.

Поток: localized settings route → server layout owner gate → SettingsTabsLayout → MyProfileSettingsPage → keyed form/controller → useGeneralInfoSave/profile mutation → GET/PUT users/profile. AvatarSection/UploadModal → useAvatarCrop/useProfileAvatarController → avatar POST/DELETE; controller invalidates scoped profile, home-posts, profile-posts, my-profile-create-post и router.refresh. При сохранении полей обновляются profile/me и editor cache. Всё это read-only compatibility boundary.

## Goals / Non-Goals

Goals: композиция референса, доступность всех прежних controls, обе темы/RTL/compact, общий каркас для UI08. Non-goals: новые поля, backend/API/DTO/schema, auth/root/config, общая palette/UI-kit переработка, новые вкладки/их функциональность, изменение crop algorithm, dependencies/env/infra. Нельзя скрывать существующие кнопки или менять file/date limits ради mock.

## Decisions

1. SettingsTabsLayout: сохранить5 ссылок и pathname/localizedHref, добавить nav с локализованным именем и aria-current=page; overflow-x tabs, focus-visible и safe min-width. Не вводить Tab engine. Shared frame max1040, padding24 desktop/16 compact; UI03 bottom reserve не дублировать. Без новой декоративной шапки над tabs, которой нет в референсе.
2. General information: grid avatar192 + minmax(0,1fr), gap32, form без margin-left20. В правой колонке локализованные heading «Личные данные» и короткое пояснение из reference; username full, first/last2columns, date full, country/city2columns, about full, save снизу справа. ≤760px: avatar над form, парные поля одной колонкой; save100%. DOM соответствует визуальному порядку. Новые строки6локалей, без mock names/avatars.
3. Ошибки country/city перенести к своему Select wrapper, сохранив исходные условия и контент. Проверить доступные shared Select/Input props до выбора aria-describedby; shared API не расширять ради локального изменения. Loading/error/guest/save-refresh messages остаются различимыми; model/query не переписывать.
4. Avatar: round160/outline/focus, прежние выбрать/удалить доступны, существующий JPEG/PNG≤10MiB можно показать локализованной подсказкой. aria labels вместо текущих hardcoded English — существующий general-information dictionary. Не добавлять mock camera action без собственного handler; не удалять delete ради референса.
5. Avatar modal: radius12, surface/border, close target40, safe outer spacing/vertical scroll, title wraps. Crop input316→output512 сохраняются: локальная оболочка viewport360 обязана вместить существующую stage332 без scale/remap, при необходимости уменьшить только outer padding. Не менять useAvatarCrop/cropSize ради CSS. Date popup сохраняет обработчики/format/limits, локальный z-index/width/focus без global DatePicker redesign.
6. Документы: architecture/DECISIONS/project-status/README и verification-history обновляются по факту в том же PR. BFF не меняется без API diff. Один independent итоговый review общего settings frame и avatar geometry/cache boundaries; один пакет findings владельцу до fixes.

## Risks / Trade-offs

- Пятая вкладка длиннее mock: scroll/focus/RTL вместо удаления notifications.
- Avatar geometry: stage332 и crop316 должны помещаться при360; изменение изображения/CSS transform может сломать preview→output, поэтому mappings сохраняются и проверяются вручную.
- Save success/refetch failure и cross-cache avatar: model read-only; ручная проверка не заменяется lint/build.
- Screenshot UI06 был ненадёжен: source review не доказывает сходство, новые screenshots только после явного разрешения, без blind OS keystrokes/повторяющихся попыток.
- Архитектурных/API миграций не требуется. Если решение потребует новый shared API или изменение поведения, остановить затронутую работу и пересогласовать этот единственный change.

## Approved reference correction24.12

Владелец отклонил первоначальное заявление о визуальном совпадении и согласовал более точную композицию: рабочая область max680px (padding24, inner632), avatar160 + gap32 + form440, вместо растянутой формы. Heading22, labels/fields14, локальный control height40/radius10, textarea около100px; поверхности с мягким градиентом из существующих semantic tokens. Все5 route links остаются горизонтально прокручиваемыми. Person/calendar/geo icons и check на save соответствуют reference, не вводят fake handlers. Camera shortcut у нижнего края avatar вызывает прежний file picker; delete остаётся отдельной небольшой кнопкой, выбрать/изменить фото — нижняя outline-кнопка. На≤1024px одна колонка для исправления согласованного P2 календаря; разбиение paired fields также становится одноколоночным. Общие UI-kit API/palette не меняются, local wrappers/styles и существующий leftIcon Input переиспользуются.

## Owner steering24.12 — fields, not narrow frame

Владелец отменил сужение всей рабочей области: поля перестали помещаться. Возвращаются frame1040/avatar-column192 и доступная широкая форма; reference appearance применяется именно к controls (surface/border/radius/icons), не к ширине всего экрана. Red delete cross убран, удаление доступно нейтральной текстовой кнопкой под фото. Camera shortcut сохраняет прежний picker handler. One-column≤1024 для календаря сохраняется. Это последнее указание заменяет max680/form440 из предыдущей visual correction.
