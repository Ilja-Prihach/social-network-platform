# Tasks

Карточка UI-06: Social Network Delivery, item339807922. Ветка `feat/ui-create-post`, база `3fde77d`. Локальный индекс — `tasks/todo.md`; требования и решения — соседние spec/design. Владелец18.12 разрешил реализацию плана, focused commits и сравнение скриншотов с референсом. Push/PR требуют отдельного разрешения. Перед каждым учебным шагом объяснить цель, файлы и поток данных. Пять групп реализации задают учебные шаги; изменения общего SCSS собираются в один focused presentation commit, геопоиск с props/словарём — в отдельный, документы/change — в отдельный, чтобы не повторять проверку одного файла на промежуточных версиях.

## 1. Route frame and header

- [x] 1.1 Подключить локальную геометрию UI-03, адаптивную карточку и безопасную прокрутку в CreatePostFlowWidget.module.scss; сохранить article/backdrop/busy guards. Проверка: diff сохраняет handlers/inert, размеры соответствуют design, отсутствуют старые фиксированные высоты контейнера564/620.
- [x] 1.2 Оформить прежний Header со sticky surface, переносом заголовка и доступными back/close/next/publish targets; обновить раздел create в docs/architecture.md. Проверка: прежние callbacks/disabled conditions и route semantics сохранены, документация описывает фактическую рамку.

## 2. Upload and draft entry

- [x] 2.1 Оформить UploadStep, настоящий file picker и кнопку черновика для узкого/широкого экрана; сохранить validation/accept/multiple, draft gate и busy/error presentation. Проверка: diff не добавляет DnD affordance/видео/аудиторию, существующие обработчики и ошибки достижимы.
- [x] 2.2 Зафиксировать сохранение upload/draft поведения в существующем create-разделе docs/architecture.md. Проверка: текст различает настоящий выбор файла, отсутствие drop handlers и account-scoped draft; без копии этого плана.

## 3. Preview, crop and filters

- [x] 3.1 Перестроить PreviewColumn/EditorContent/ControlsColumn и SCSS: crop с активными overlays; filters/publish — две колонки либо preview перед controls. Проверка: container-type:size, inline frameRatio/cqw/cqh, relative parents, data-original и render mappings сохранены, dormant crop controls не продублированы.
- [x] 3.2 Оформить существующие gallery/add/remove/ratio/zoom/filter controls и показать существующие thumbnails filters/publish, сохранив prev/next/dots. Проверка: исходные callbacks/catalog/selected states доступны; нет подмены stage картинкой или изменения upload/render API.
- [x] 3.3 Обновить docs/DECISIONS.md решением о геометрии preview и сохранении алгоритма редактирования. Проверка: документ соответствует source diff и не заявляет ручную приёмку.

## 4. Publish and location feedback

- [x] 4.1 Оформить PublishPanel, сохранить описание500/profile query и заменить mock avatar отсутствующего профиля нейтральным shared person-outline Icon. Проверка: реальный src/unoptimized36 и query/invalidation keys неизменны, fallback не изображает чужого человека.
- [x] 4.2 Добавить query-bound isError в useLocationSuggestions; guard отменённых завершений, loading в debounce, сброс для disabled/короткой/новой строки. Проверка: source review всех success/catch/finally paths различает network/non2xx/parse failure, empty success и abort; параметры провайдера и350ms сохранены.
- [x] 4.3 Провести isLocationError по Widget→EditorContent→ControlsColumn→PublishPanel и добавить locationSearchError во все6локалей. Показать status вместо noLocationsFound, связать с полем; pin фокусирует существующий input и открывает подсказки. Проверка: все Props/callers обновлены, manual text/canPublish не блокируются, нет GPS/нового API/Retry action; ключ присутствует во всех локалях.
- [x] 4.4 Обновить docs/architecture.md и docs/DECISIONS.md по geo flow и ограничению автоматической проверки. Проверка: документы описывают локальную ошибку подсказок, ручной ввод и неизменный publish contract; нет заявления о выполненном behavioral test.

## 5. Dialogs and current state

- [x] 5.1 Оформить существующие close/validation dialogs, scroll/wrap/actions/focus для короткого viewport. Проверка: save/discard/continue/validation callbacks, pending-navigation и operation guards сохранены, modal engine не заменён.
- [x] 5.2 Обновить затронутые current-state разделы docs/project-status.md и docs/README.md, краткий индекс tasks/todo.md и карточку UI-06. Проверка: реализованное отделено от планов и ещё не пройденной ручной приёмки; BFF/API/deps/infra не затронуты.

## 6. Integration review and verification

- [x] 6.1 Выполнить один итоговый independent read-only review полного diff (Sol/medium, без дочерних агентов): preview geometry, geo stale/abort, draft/operation/navigation compatibility и8 требований spec. Проверка: findings собраны вместе с результатами проверок в один список с приоритетом, источниками и предлагаемыми исправлениями; показать владельцу до правок по находкам.
- [x] 6.2 Один раз выполнить scoped ESLint изменённых TS/TSX и Stylelint изменённых SCSS, git diff --check и strict OpenSpec validate; сохранить фактические результаты в docs/verification-history.md. Проверка: команды ограничены UI-06; без full suites, отдельного typecheck, browser automation или зеркальных CSS tests.
- [x] 6.3 После согласования пакета findings внести только разрешённые fixes, повторить только обесцененные проверки и выполнить один web production build после review. Проверка: зафиксированы результат и ограничения; успешные проверки неизменённого кода не дублируются.
- [x] 6.4 Перед ручной приёмкой сверить актуальность локального runtime и при необходимости обновить по постоянному разрешению с сохранением API_URL/mail/VAPID/storage. Проверка: актуальный процесс не перезапускается, без миграций резервная копия не создаётся; backend/admin не перестраиваются ради UI.
- [x] 6.5 Передать владельцу ручной checklist: upload одного/нескольких/невалидных фото; original/portrait/landscape/crop/filter против опубликованного render; описание500 и publish→feed/profile; draft/reload/expired media/account switch; save/discard/continue и busy/errors; geo loading/empty/network/non2xx/abort/pin/manual input; avatar; light/dark/RTL/360/768/1440/короткий viewport/keyboard. Проверка: фактический ответ владельца записан отдельно от source review/build; без подтверждения приёмку не отмечать.

Результат18.12: один review без функциональных findings; ESLint7/OpenSpec/diff check PASS, Stylelint1 FAIL одним P2 specificity (см. docs/verification-history.md). Код по finding не исправлен до апрува. Screenshot comparison подтверждён только для upload; photo steps/compact/theme/RTL/manual cases впереди. Build/commits/push/PR пока не выполнены.

## Workflow follow-up

- После отдельного разрешения — push и PR; проверить результат создания PR и перевести карточку в «Проверка», не расширяя scope.
- Merge выполняет владелец; его сообщение не перепроверять. Карточка «Завершено» только после merge и подтверждения критериев.
- OpenSpec archive — после явной приёмки, merge и подтверждения критериев, отдельным разрешённым действием.

Результат23.12: владелец согласовал P2; порядок селекторов исправлен, Stylelint1 и один фактический production web build PASS. Screenshot/manual ограничения сохраняются; push/PR отдельно.

## 7. Approved reference composition correction23.12

- [x] 7.1 Собрать единый composer и переходы photo→crop→filters→composer, сохранить legacy draft steps и busy guards; проверить source diff/callers.
- [x] 7.2 Обновить локальный SCSS/6локалей и current-state docs; выполнить адресный ESLint/Stylelint и один review нового перехода/черновика, findings показать до fixes.
- [ ] 7.3 Сравнить разрешённый screenshot именно композера с референсом; отметить непроверенные размеры/состояния. Не использовать blind OS keystrokes.

Результат24.12: согласованные4findings исправлены, адресные ESLint/Stylelint/OpenSpec/diffcheck и один новый web build PASS. Актуальный dev запущен. 7.3/ручная приёмка остаются открытыми из-за ненадёжного OS screenshot; визуальное совпадение не заявляется.

Приёмка24.12: владелец сообщил «да, все окей» после a00f237 — ручная приёмка UI-06 подтверждена. Пункт7.3 про сравнение агентом screenshot остаётся невыполненным: приёмка владельца не подменяет этот результат. Push/PR/merge отдельно, archive не выполнялся.
