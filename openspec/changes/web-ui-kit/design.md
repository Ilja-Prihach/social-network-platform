# Design

## Context

Проверяемый срез — origin/main876bc19, ветка feat/ui-kit. PR46 merged по сообщению владельца; повторно merge/проверки UI-01 не проверялись. Карточка UI-02 была «Готово к работе», теперь «В работе» (планирование); UI-01 отмечена завершённой. Источники внешнего вида: docs/design/ui-backlog-v2/references/design/theme-system.png (уже просмотрен на UI-01) и references/new/settings-profile-light-dark.png (просмотрен адресно сейчас).

Подтверждённое состояние:
- Button уже имеет5 variants и локализованные Next links; disabled link вызывает внешний onClick после preventDefault. Native button type передаётся существующими props, не менять его default глобально.
- Input связывает label через id из label, что допускает повторные id; error span не связан с полем. Правые icon-only buttons без accessible name используются в InputPassword и DateOfBirthField. Других фактических left/right icon consumers поиск не выявил.
- Textarea имеет useId/aria-invalid/describedby, но fixed min-height120, !important cascade и English Error: в CSS; сохранить controlled/native props и helper semantics.
- Web Select и packages/i18n-ui/select — разные реализации. Настройки используют web Select; LanguageSelect используется также admin. Не объединять их и не трогать shared package в UI-02. Web Select не связывает label/listbox ids, не показывает active/selected независимо от цвета; первое ArrowDown может пропустить первый option.
- DatePicker уже содержит range/single, controlled open, renderTrigger=false, границы дат, presets и keyboard navigation. DateOfBirthField использует отдельный Input + скрытый trigger DatePicker; формат/возраст/сохранение живут в page model и остаются прежними.
- Tab экспортирует Tab/TabsContainer, но живых импортов нет. TSX использует styles.tabsContainer, SCSS — tabs_container. Настройки используют Next Link, включая новую пятую вкладку notifications. Владелец согласовал отсутствие искусственного runtime-потребителя Tab и явное ограничение ручной приёмки.
- ModalWindow смонтирован в AppShell, showModal API показывает div. Выход, удаление аватара, password reset и удаление комментария вызывают API. Confirm вызывает onConfirm, кнопка Cancel — onCancel; крестик только закрывает. Alert существует4сек и имеет success/error/notification; AvatarUploadModal также импортирует его SCSS.

## Goals / Non-Goals

**Goals:** единый внешний вид примитивов по профильному референсу, различимые состояния обеих тем, доступные label/error/icon actions, безопасная keyboard activation и модальная семантика при сохранении callers.
**Non-Goals:** повтор темы/палитры UI-01, редизайн shell/настроек/профиля/мессенджера/редактора, новые страницы/showcase, новые продуктовые действия, backend/API/DTO/auth/cache, dependencies, инфраструктура, root/locale layouts, admin/shared packages. Не переписывать Icon/SvgSprite и весь shared/ui каталог.

## Decisions

### 1. Визуальный контракт на согласование

Добавить небольшой web/src/shared/styles/tokens/controls.scss с web-only geometry vars и импортировать из существующего globals.scss. Это часть нынешней системы, без второй библиотеки или theme provider. Предлагаемые размеры — интерпретация референса, не заявление об измеренном runtime:

| Элемент | Предлагаемый baseline |
|---|---|
| Filled/outline buttons, Input, Select, DatePicker trigger | min-height40px; radius8px; border1px; текст16/24 |
| Поля | inline padding12px; label/help14/20; gap8px |
| Filled/outline buttons | inline padding16px; icon20px/gap8px; длинная подпись переносится |
| Icon button в поле/диалоге/Alert | видимая иконка20px, целевой размер36—40px; при coarse pointer44px и согласованная высота поля |
| Textarea | radius8px, padding12px; min-height120px, без навязанной fixed height |
| Глобальный диалог | radius12px; max-width420px и viewport minus32px; header/body/actions16—24px |
| Dropdown/calendar/Alert | radius8—12px по роли, max-width viewport minus32px; длинный текст переносится |
| Tab | underline2px и начертание selected; focus ring не убирает selected underline |

Text/sidebar Button сохраняют компактное использование и внешние className overrides; не увеличивать все навигационные/иконные ссылки до размеров filled формы. FSD, Inter и цвета/контрастные коррекции UI-01 сохраняются. Новые geometry vars не определяются в admin.

### 2. Совместимость и доступность контролов

Button сохраняет5variants, href/getLocalizedUrl, native props и обработчики. Disabled href не навигирует и не вызывает consumer callback; получает aria-disabled и исключается из keyboard activation. Native disabled остаётся native. Убрать только отладочный BTN log из затронутого компонента; прочие debug/refactors вне scope.

Input сохраняет value/onChange(value), readonly, id, ReactNode error, dir и иконки. Generated id сделать уникальным и стабильным, explicit id имеет приоритет; aria-invalid/describedby связывают существующую ошибку. Единственный необходимый optional public prop — rightIconLabel, потому что пароль и календарь сейчас icon-only без имени. Передать конкретные названия в InputPassword/DateOfBirthField, новые строки —6locales в colocated *.content.ts либо существующем DatePicker/general-information словаре. Не добавлять leftIconLabel или универсальный native props adapter про запас. Неинтерактивная иконка не должна становиться лишней кнопкой.

Textarea переиспользует существующие native attrs/useId/error/helper; убрать несогласованные цветовые overrides и hardcoded English prefix, оставив написанное сообщение ошибки и невербальный marker при необходимости. Контролы не валидируют профиль сами и не меняют age/date/country/city логику. Порядок focus/invalid/disabled выбирается явно: focus виден и при ошибке, ошибку подтверждает текст, disabled не активируется.

### 3. Web Select и DatePicker

Web Select сохраняет options/value/onChange(value)/label/placeholder/className/disabled. Использовать текущую схему button+listbox со стабильными ids и связанным названием; фокусируемый listbox сообщает active option через aria-activedescendant. ArrowUp/Down, Enter/Space, Escape и Tab не вызывают лишних callbacks: открытие начинает с текущего/первого option, пустые/изменившиеся options безопасны; после выбора/Escape фокус возвращается trigger. Active и selected визуально различимы, выбранный option имеет marker, не только цвет. Внешний onChange только при выборе. Не переносить это изменение в language select/admin.

DatePicker: прежде всего styles и label/error binding. Сохранить date arithmetic/форматирование/ограничения/first weekday/range/single/presets и текущую keyboard model. Проверить обе формы (native trigger и renderTrigger=false у даты рождения), selected/range/today/focus/disabled не сливаются. Popup ограничен viewport; на узком экране допустим центрированный bounded popup средствами CSS, без новой positioning library. Контракт DateOfBirthField не расширять: доступное имя кнопки календаря взять из локализованного словаря.

Tab сохраняет props/activation, исправляет соответствие имени SCSS класса; type=button не допускает случайного submit. Не добавлять новый panel/router API или экран ради unused компонента. Настройки не выдавать за реального Tab consumer.

### 4. Глобальный диалог и обратная связь

Предложение: native dialog внутри существующего ModalWindow. Сохранить showModal(options), все variants/texts/onConfirm/onCancel и singleton-монтирование в AppShell. Нативный showModal обеспечивает top layer/inert background и focus containment; закрытие через close до удаления DOM возвращает фокус. Confirm вызывает onConfirm ровно один раз, Cancel — onCancel; крестик/Escape закрывают без destructive callback, backdrop click не вводится как новое действие. При отсутствии title — локализованное accessible name. Политика callbacks при закрытии не меняется задним числом. Очистить binding при unmount, не вводить новый modal manager. Существующий messenger MessageDialog и специальные avatar/post editor/viewer overlays не мигрировать.

ModalWindow.module.scss использует surface, border и overlay из UI-01 (native ::backdrop), bounded размеры и перенос actions. Новые default/close labels через colocated modal.content.ts,6locales. У Alert сохранить4сек, showAlert API и three variants; дать именованную close button, role/status и marker, читаемые long text/width360. AvatarUploadModal consumer alertStyles сохраняет прежний error сценарий. Новая очередь уведомлений/timer engine не нужны.

### 5. Поток данных и карта файлов

Настройки/sign-in → прежние shared controls → прежние callbacks → прежние controller/API. UI-kit меняет представление/семантику вокруг этого пути; данные/profile model не переписываются.

Изменяемые группы: shared/styles/{tokens/controls.scss,globals.scss}; shared/ui/{Button,Input,Textarea,Select,DatePicker,Tab,ModalWindow,Alert}; два icon consumers features/auth/input-password/ui/InputPassword.tsx и pages/my-profile/settings/general-information/ui/date-of-birth/DateOfBirthField.tsx плюс их локализация. Icon button styling — в существующих компонентах, без нового публичного IconButton API. Документы — current-state и существующие component README по затронутому поведению; один OpenSpec change, без вторых планов/CSV/контекстных копий.

## Risks / Trade-offs

- Высота/радиусы могут ломать className overrides → проверить header auth actions/sidebar, аватар и настройки без их редизайна. Desktop360/768/1440 и длинные русские подписи — ручная приёмка владельца.
- Modal top layer/focus и async callbacks → контрольные действия sign-out/cancel, avatar delete/cancel, фокус после крестика/Escape; callbacks сохраняются. Это требующий согласования выбор реализации в плане.
- Select keyboard/id changes → empty/dynamic options, disabled while open, repeat labels, selected vs active; не спутать web и package consumers.
- DatePicker trigger=false → поле и calendar кнопку проверять вместе; не потерять прежние format/age validation. Не менять date business logic ради косметики.
- Tab без consumer → согласованное исключение runtime verification, фиксировать честно; не объявлять settings links проверкой Tab.
- Theme tokens уже проверены UI-01 → не повторять старые migration/tests/build; новый build оправдан будущим изменением общей TSX/modal семантики, один раз после review.

## Verification and Approval

Этот этап — только план. До кода согласовать design/геометрию, native dialog и один optional rightIconLabel. Нет миграций/резервных копий/runtime restart/проверок приложения на этапе планирования.
При реализации: координатор сам, небольшие commits только при Git-разрешении; один итоговый review и единый findings packet владельцу до fixes. Один адресный ESLint/Stylelint по diff. Существующие relevant tests только если затронута их логика; не вводить DOM test infrastructure/зависимости и не писать зеркальные тесты ради формальности. Нетривиальную выделенную логику проверять existing node:test; DOM/keyboard/focus вручную владельцем. Один web production build после review/согласованных fixes; без дублирующего typecheck/full suites/admin build при web-only diff. PR отдельно после апрува. Подробные findings не копировать в карточку.

## Owner Approval and Review Corrections

14.12 владелец принял план командой «делай», затем разрешил пакет4 review fixes. Геометрия/native dialog/rightIconLabel реализованы; disabled anchor не содержит href, comment-menu trigger стабилизирует native focus return, selector order исправлен без изменения lint rules, DatePicker button не использует неподдержанный aria-invalid. Итоговые checks и ограничение sandbox build — docs/verification-history.md. Ручная приёмка/PR отдельно.
