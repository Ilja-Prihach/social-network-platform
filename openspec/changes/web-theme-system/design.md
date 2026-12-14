# Design

## Context

Scope и согласования — proposal.md/карточка UI-01. Актуальная ревизия5cf0ae3, ветка feat/ui-themes. Существующее исследование1d06415 не повторялось целиком.
- web/app/layout.tsx содержит html/body; locale layout импортирует globals.scss, подключает Intlayer/AppShell/SSR me. Эти auth/locale цепочки и кеширование сохраняются.
- colors.scss — сырая palette, globals body тёмный. Первичная адресная инвентаризация:62web+6shared CSS consumers; inline styles/third-party theme props учитывать дополнительно.
- Header/Header.tsx имеет controls slot с LanguageSelect; Shared HeaderShell содержит общие размеры/gap. Admin имеет собственные globals/--admin-* и использует общие layout/i18n/auth CSS.
- Messenger portals монтируются в document.body; body/container-only theme недостаточна. FullEmojiPickerClient задаёт Theme.DARK и --epr-* через старую палитру. Messenger SCSS содержит отдельный color-scheme:dark.
- Новые после аудита group/push settings и элементы мессенджера включены в миграцию. Backend/runtime code56abf61 с прежними VAPID keys менять ради темы не нужно.

## Goals / Non-Goals

**Goals:** работоспособные две схемы всего существующего web с доступным выбором и корректным first paint; наследование portals/native и независимая admin.
**Non-Goals:** новые макетные действия, большая перестройка шапки/сайдбара/профиля, API/auth/DTO/session cookies, backend, dependencies, migrations, .env/CI/infra. UI-02—UI-09 сохраняют свои границы визуального рефакторинга.

## Decisions

### 1. Scope and semantic roles

Добавить отдельный web/src/shared/styles/tokens/themes.scss, импортируемый только web globals. Сохранить colors.scss/legacy palette с исходными значениями, не инвертировать --dark/--light глобально: одинаковый palette token использован и как поверхность, и как текст. Consumers переводятся семантическими парами, не массовым replace любого HEX.
Web-only namespace --web-* предотвращает столкновение с admin. Общие6CSS consumers используют var(--web-role, прежнее значение/chain), не импортируют themes.scss. Ни общая palette, ни admin globals не меняются.
Визуальный источник истины — theme-system.png и профильные изображения карточки UI-01. По уточнению владельца оформление должно соответствовать референсу, а не произвольной интерпретации темы. Ниже исходная палитра референса; отклонения ради контраста требуют согласования до реализации. Отдельные технические роли, которых нет в макете, наследуют его визуальный язык и не подменяют показанные цвета.

| Role (--web- prefix) | Dark | Light |
|---|---|---|
| page-bg | #0D1117 | #F8FAFC |
| surface | #161B22 | #FFFFFF |
| surface-raised | #1E2630 | #F1F5F9 |
| input-bg | #0D1117 | #FFFFFF |
| text | #F8FAFC | #0F172A |
| text-secondary | #94A3B8 | #64748B |
| border (декоративная) | #2B3542 | #E2E8F0 |
| control-border | #64748B | #64748B |
| accent (исходный primary) | #3B82F6 | #2563EB |
| on-accent | #FFFFFF | #FFFFFF |
| success (исходный) | #22C55E | #16A34A |
| error (исходный) | #EF4444 | #DC2626 |
| media-bg/on-media | #000000/#FFFFFF | #000000/#FFFFFF |

Hover/active/disabled/shadow/overlay/skeleton/own-vs-peer bubble roles определяются по потребителю в этом же словаре и contrast fixture, не возвращаются к произвольному HEX. Fixed black для медиа/затемнения допускается с объяснением роли, сами пользовательские изображения/видео/emoji не фильтруются и не инвертируются.
Плановая arithmetic check показала white/#3B82F6=3.68:1 (не годится для обычного текста), white/#2563EB=5.17; secondary#64748B/#F1F5F9=4.34. Это проверка чисел, не измерение всего UI. Ранее предложенные замены accent-fill/text-secondary и самостоятельные success/error оттенки НЕ согласованы: не применять автоматически. Сначала показать владельцу конкретные конфликтующие пары и минимальную коррекцию, сохраняя внешний вид референса. При реализации один semantic pair fixture проверяет согласованные пары, alpha layers композитятся; критерии карточки — текст≥4.5:1, крупный/значимые control indicators≥3:1. Decorative separators не объявлять interactive border.

### 2. Preference and first frame

Согласованы system/light/dark. Храним только не секретное предпочтение web в namespaced localStorage key social-network:web-theme; отсутствие/неизвестное значение = system. Ручной выбор имеет приоритет; выбор system удаляет override. Изменения OS влияют только на system, same-origin storage event синхронизирует web tabs. Denied storage не ломает приложение: текущий выбор действует в документе, после reload без хранения остаётся системный fallback.
HTML marker data-web-theme живёт на document.documentElement, распространяется на body portals и native dialogs, не привязан к me/locale. Тематический singleton/shared model + hook не оборачивает и не re-key-ит AppShell/ReactQuery/WS/SSE/Push lifecycle. Для third-party picker нужен resolved light/dark, включая matchMedia changes при system; для обычного CSS работает root marker/@media.
Предлагаемая чувствительная правка только web/app/layout.tsx: статический html marker и короткий синхронный static script в head, читающий только валидированное предпочтение до paint; try/catch при blocked storage. suppressHydrationWarning только на управляемом html attribute, не на дереве приложения. Пример соответствует установленной Next16.4 документации node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md, Themes. До кода подтвердить это конкретное изменение с владельцем.
Не использовать cookies()/request headers для темы, не менять render/cache mode/root lang/locale/auth. Server snapshot контрола стабильный, client-only preference обновляется без hydration mismatch. Early bootstrap и shared model используют единый enum/key/source, проверяются controlled DOM/storage/media tests.

### 3. Activation and switch

Новые роли имеют тёмный baseline для поэтапной цветовой миграции; light/system definitions готовы, но root bootstrap/public switch подключаются последним functional commit, когда consumers мигрированы. Не выпускать public toggle отдельно до цветов.
Компактный ThemeSwitcher в features/theme, Header widget рядом с LanguageSelect, доступен без auth; подписи6locales, keyboard/focus/selected state. Сохранить logo/language/notifications/auth actions; не вводить макетные search/avatar/menu. Минимальный web-only controls grouping допускается лишь для размещения нового контрола; новый control не должен перекрывать существующие на узкой ширине. Общая перестройка header/nav, размеры экранов и мобильного menu остаются UI-03. Если конкретный layout diff выходит за это размещение, согласовать его до кода.

### 4. Migration map and ownership

1. shared/styles themes + semantic pair fixture; shared/lib/theme preference/bootstrap + shared hook.
2. packages/layout-ui/{header-shell,sidebar-shell,app-frame}, packages/i18n-ui/select и packages/auth-ui/{auth-page-shell,credentials-form}: только web-role CSS fallback, прежние public props/admin appearance.
3. web shared primitives: Button/Input/Textarea/Select/DatePicker/etc, ModalWindow/Alert/EmojiPicker, типографические color helpers; exact paths — существующие consumers, без переноса файлов.
4. widgets/header/sidebar/notifications и app shell colors; страницы auth/registration/recovery, profile/feed/post viewer/create editor, settings/general/devices/push; entities/features SCSS этих сценариев.
5. Messenger shell/list/bubbles, menu/reactions/group/create/details/readers/search, media/voice/composer states. color-scheme должен наследовать effective root, FullEmojiPickerClient — resolved theme + semantic --epr-*; native media/control black роли сохраняются адресно.
6. root marker/bootstrap + Header switch после цветовой миграции. Каждый файл пишет координатор, пересекающиеся изменения идут последовательно. Один change/tasks, без CSV/ledger/копий референсов.

## Risks / Trade-offs

- 68color consumers/новые inline literals → проверка оставшихся dark/light/HEX с объяснением media/brand/status исключений, не слепое обнуление любого цвета. Конкретный unmigrated blocker исправляется до публичного switch; последующим UI задачам можно оставить layout/styling polish, не нечитабельную тему.
- Shared CSS влияет на admin → web-only roles с legacy fallback, source contract для fallback/public props и manual admin sanity. Если общий TSX/API/импорты действительно меняются, требуется соответствующая admin проверка; один и тот же CSS compile не гонять многократно.
- First-frame script/hydration → root изменение адресно, static source без interpolated user data; VM/SSR source/state checks и owner cold reload, без global warning suppression/CSP/config edits.
- Theme rerender remounts providers/clears composer → root DOM/state, никаких theme keys на application subtree; проверить active messenger draft/socket при переключении.
- Third-party/native/media contrast → picker theme prop + semantic vars, native color-scheme/root; реальные OS widgets/contrast combinations вручную подтверждает владелец, screenshot reference не приёмка.
- В заголовке карточки последнее согласование включает миграцию цветов, legacy paragraph исключает переписывание экранов → применить последнюю границу: цвета/состояния всех существующих экранов, без структурного редизайна.

## Migration Plan

Аддитивные web semantic tokens; legacy palette/fallback до завершения consumers не удалять. Не добавлять theme library. Code/runtime changes отсутствуют на этапе этого плана. После согласования — маленькие commits, один full review с единым findings packet до fixes, один scoped check pass. Без DB/backup/backend restart. Existing local VAPID/session runtime сохраняется. Public toggle и bootstrap — только на полностью мигрированной ветке; при rollback вернуть web theme commit set, без удаления данных/медиа и без Git destructive actions автоматически.

## Approval Before Implementation

Утвердить этот план и палитру/границы. Отдельно подтвердить web/app/layout.tsx marker/static prepaint script и точечный suppressHydrationWarning управляемого html attribute; locale layout/cookies/auth/cache/config менять не требуется. Незавершённые UI-02—UI-09, admin theme и новые макетные функции этим согласием не разрешаются.

## Owner Approval · 13.12.2026

План, root marker/static prepaint script и html-only suppressHydrationWarning согласованы владельцем. Разрешены focused commits по мере выполнения, push/PR отдельно. Согласованы две точечные коррекции: accent-fill #2563EB при белом тексте, light secondary #526177 для читаемости на raised surface. Исходные primary/status цвета референса сохраняются как сигнальные роли.

Дополнительно согласованы читаемые text-status роли при сохранении исходных signal colors: error-text #F87171/#B91C1C, success-text #4ADE80/#15803D (dark/light).

14.12 владелец разрешил пакет исправлений пяти находок review. Light accent-text #1D4ED8 исправляет пару accent-soft; отдельный on-accent-muted #BFDBFE предназначен только для non-text receipt/wave indicators, не мелкого текста. Выбранная реакция получает on-accent text/inset outline; checkbox focus rule переставлен без изменения правил lint.
