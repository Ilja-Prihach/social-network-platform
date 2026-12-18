# Tasks

Карточка: [UI-05 — Мессенджер](https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807920), «В работе» (подготовка). Ветка `feat/ui-messenger`, база `origin/main b94327a`; краткий индекс — `tasks/todo.md`. Это единственный подробный план. 18.12 владелец согласовал план, все пять шагов реализации и focused commits; push/PR отдельно.

**Goal:** привести существующий мессенджер к профильному референсу, сохранив полные текущие сценарии.
**Architecture:** локальная presentation-правка widgets/messenger, существующих CSS modules и при необходимости нейтральных обёрток. Props/hooks/handlers/refs/keys/providers и API/cache не меняются.
**Tech Stack:** текущие Next.js/React/TypeScript, SCSS modules, Intlayer; новых библиотек нет.
**Spec:** [requirements](specs/web-messenger-presentation/spec.md), [design](design.md).
**Execution:** координатор выполняет шаги сам через openspec-apply-change и superpowers:executing-plans; один read-only reviewer Sol/medium для итогового риска layout/scroll/compatibility, без дочернего делегирования. Перед каждым небольшим шагом — цель, файлы и причина. Пять implementation commits только после явного Git-разрешения; проверки не запускать на каждый commit (обязательные hooks сохраняются).

## Global Constraints

Сохранять текущие group/voice/actions, auth/actor gates, folder/messageId/jump и split Socket.IO/SSE; без звонков/новых filters/tabs/fake data. Палитра и nested overrides UI-01 переиспользуются. Root/locale/config, admin/packages, API/DTO/backend, hooks/controllers/cache, .env/infra/deps вне scope. Чужие AGENTS.md и web/AGENTS.md не stage. Геометрия — Decisions1–3 design; при необходимом поведенческом/архитектурном расширении остановить затронутую работу и согласовать изменение этого плана. Не создавать дополнительные планы/workspace/ledger или копии проекта.

## Review Focus

1. Width360/768/1440 и короткий viewport с queue/voice/reply/error: все controls достижимы, история и ввод не перекрыты UI-03; шаги1/4 + ручная проверка.
2. Hidden folder, повторный jump и message вне первой страницы: прежняя навигация/refs/context/scroll остаются; шаги1/2 + source review/ручная проверка.
3. Group/voice/media/reaction/menu consumers общего SCSS: callbacks/gestures/focus не сломаны overflow/containing block; шаги3/4 + source review/ручная проверка.
4. Исходящие вложенные элементы, длинный текст/файл/URL, RTL и фокус в обеих темах: читаемость и границы панели; шаги2–4 + ручная проверка.
5. Account change/reconnect/theme switch: не меняются cache keys, gates и provider mounts, не теряется draft; шаг5 + source review/ручная проверка.

Для этих presentation рисков не добавлять зеркальные unit tests/DOM infrastructure; автоматический минимум и оставшиеся ручные сценарии зафиксированы ниже.

## 1. Commit: Available space and panel layout

**Files:** `web/src/widgets/messenger/ui/Messenger.module.scss`, `docs/architecture.md`; Messenger.tsx только для необходимой нейтральной обёртки.

- [x] 1.1 Применить Decisions1 design: page доступной высоты с header/bottom occupied UI-03, shell заполняет остаток, desktop sidebar280–320 и container≤800 single-panel; normal history/nav scroll и доступный short-screen fallback. Критерий: нет вычитаний138/134/max980, сохраняются selected/back rules, history DOM/ref и расположение composer, скрытая папка не теряется. Shell минимум320/small thread history96 соответствуют design, без двойного bottom reserve.
- [x] 1.2 Обновить раздел UI-05 в docs/architecture.md по фактической рамке/scroll. Критерий: описание не заявляет смену providers/auth/API или выполненную browser acceptance.

## 2. Commit: Conversation list and search

**Files:** Messenger.tsx, Messenger.module.scss, MessageSearch.module.scss; MessageSearch.tsx только для presentation wrappers; `docs/DECISIONS.md`.

- [x] 2.1 Перестроить heading/actions, rows/selected/unread/settings и доступный поиск по Decisions2. Критерий: все существующие controls и props/callbacks/disabled/aria-current сохранены, нет новых filters, длинные labels не перекрываются. Проверить оба consumers MessageSearch — sidebar и локальный поиск; query/onSelect/messageId/jump/crypto.randomUUID не менять.
- [x] 2.2 Зафиксировать preservation decision и границу mock vs существующие группы в docs/DECISIONS.md. Критерий: UI-05 не подменяет messaging changes и не сообщает приёмку.

## 3. Commit: Message hierarchy and metadata

**Files:** Messenger.module.scss, MessageLinkPreview.module.scss; ConversationPanel.tsx только для необходимой presentation-обёртки.

- [x] 3.1 Применить Decisions3 к bubble/text/time/receipts/day/reply/reaction/forward/pin и link preview; logical direction, переносы, accessible focus. Критерий: все актуальные nested overrides UI-01 и состояния pending/read/selected/voice progress сохраняются, длинные URL/filename в available width, menus/dialog portals не получают новый clipping ancestor. Существующие обработчики, message keys и menu semantics не менять.

## 4. Commit: Composer and media bounds

**Files:** Messenger.module.scss; ConversationPanel.tsx/AttachmentComposer.tsx только для neutral wrappers. VoiceRecorder.tsx/VoicePlayer.tsx/MessageAttachments.tsx и hooks — read-only compatibility consumers.

- [x] 4.1 Применить Decisions3 к composer/queue/media/player bounds и краткому viewport: queue max min(180px,25dvh), textarea max120, controls min40, available width/min-width0; сохранить recorder layout/gestures/tooltips. Критерий: input/send/attach/record/cancel/retry доступны, нет overflow-auto на composer, обрезающего сообщения recorder; history ref не переносится. Enter/IME/submit/caption/reply/attempt/upload/voice handlers и private URLs не меняются.

## 5. Commit: States and current-state documentation

**Files:** Messenger.module.scss, MessageSearch.module.scss; Messenger.tsx/ConversationPanel.tsx только presentation при необходимости; `docs/features/messaging.md`, `docs/project-status.md`, `docs/README.md`.

- [x] 5.1 Оформить прежние welcome/gate/loading/error/empty/retry/reconnect/search состояния без изменения условий/hooks/actor keys. Критерий: тексты и действия сохраняются, нет fake данных, без remount из-за темы; любые необходимые новые labels сначала показать владельцу и локализовать в текущих словарях6языков.
- [x] 5.2 Обновить current-state и messaging presentation/manual checklist, сверить архитектуру/решения. Критерий: реализованное отделено от планов, source checks и ручная приёмка различаются; API/BFF docs не меняются без API diff.

## 6. Final review and verification

- [x] 6.1 Один полный independent read-only review всего согласованного diff на Sol/medium с пятью Review Focus, требованиями и соседними consumers; без делегирования/проверок самим reviewer. Собрать все findings с приоритетом, source:line и исправлением и показать владельцу до правок. Без review/fix циклов и дублирования подробностей в карточке.
- [x] 6.2 Один scoped `npx eslint --config web/eslint.config.mjs <changed TS/TSX/content>` и `npx stylelint --config web/stylelint.config.js <changed SCSS>`, один diff check; ожидается exit0. Фактический список файлов и результаты — docs/verification-history.md. Если только SCSS, TS lint не запускать. Без full suites/typecheck/admin/backend build/browser automation; existing state/contract suites не нужны при read-only логике. Неожиданное изменение логики пересогласовать до выбора новых checks.
- [x] 6.3 После согласования исправить findings одним пакетом, повторить только упавшие/непосредственно затронутые проверки с причиной. Затем один `npm run build` вне sandbox по известному ограничению среды; ожидается compile/TypeScript/prerender PASS. Чистый review не требует согласования пустого fixes-пакета. Успешные checks не повторять; при build failure сначала причина и адресное действие.
- [x] 6.4 Проверить готовность runtime перед ручной приёмкой: существующий backend /ready200 и web /api/v1/auth/me401 без cookie; при новой SSR-проблеме адресный dummy-session redirect probe. Не считать HTTP200 гостевого экрана проверкой auth. Сохранить API_URL, прежние mail/VAPID и storage; актуальные процессы не перезапускать. Обновлять runtime только при доказанной необходимости, без копий/миграций ради UI.
- [x] 6.5 Передать владельцу checklist на `/ru/messenger`, `?folder=hidden`, реальные `conversationId/messageId/jump`: обе темы/RTL/keyboard,360/768/1440/короткий viewport; пустой/selected/unread/group/loading/error/search; hidden return, один hit дважды/вне первой страницы/ранняя история; текст/retry/reply/reaction/forward/pin, media/upload/cancel/voice hold-lock-pause-preview, reconnect/theme switch/account change. Критерий: всё непроверенное перечислено, manual acceptance не заявлена.

## 7. Approved visual correction after screenshot

18.12 владелец согласовал пакет по фактическому screenshot/reference comparison. Первоначальные результаты выше относятся к прежнему source; после коррекции проверяется только новый diff. Это продолжение единственного плана, не второй change и не повторный полный аудит.

- [x] 7.1 Сделать компактные page heading/flush shell и toolbar create/search + heading/folder/refresh в Messenger.tsx/Messenger.module.scss. Критерий: title/subtitle и все прежние controls сохранены, без новых фильтров и изменения global header.
- [x] 7.2 Уплотнить обычные bubbles/inline metadata и доступное menu рядом с bubble; собрать inline attach/textarea rows1/record/send и full-row queue/error в ConversationPanel.tsx/AttachmentComposer.tsx/Messenger.module.scss. Критерий: props/ref/handlers/gestures/queue/voice states не меняются, клавиатурный/touch доступ к menu сохранён; только существующие роли палитры.
- [x] 7.3 Проверить новый diff: один scoped ESLint изменённых3TSX и Stylelint изменённыхSCSS, один diff check; один ограниченный read-only review нового риска DOM move AttachmentComposer/file ref + keyboard/touch menu, без повторного полного review messaging. Все findings владельцу до fixes. Затем один web build: прежний build обесценен изменёнными3TSX/SCSS, остальные успешные checks неизменённых файлов сохраняются.
- [ ] 7.4 **Отложено по просьбе владельца18.12; до нового указания не выполнять.** По явному screenshot-разрешению получить один контрольный снимок того же локального диалога и сравнить с тем же референсом. Не публиковать реальные данные, не подменять их mock-сообщениями; приёмка владельцем. Runtime с API_URL/ключами/storage сохранить без restart актуального процесса.
- [x] 7.5 Обновить affected current-state/verification документы и короткий индекс задачи. Критерий: visual complaint и результат коррекции отражены, ручная приёмка не объявлена, push/PR отдельно.

## 8. Owner-requested dialogue UX refinement

Владелец18.12 попросил реакцию сбоку с нахлёстом по аналогии с Telegram и явно поручил пересмотреть/внести собственные UI/UX замечания. Это согласованный пакет в той же ветке, включая ранее показанный CSS shorthand; screenshot по-прежнему отложен.

- [x] 8.1 Вынести прежние reaction controls и MessageMenu в message_edge, mirror incoming/own, ограничить strip размером пузыря с резервом внешнего menu, сохранить scroll/ref/callbacks и keyboard/touch access. Критерий: strip вне потока bubble, padding/margin не дают пересечь metadata/следующий bubble, множество реакций доступно горизонтально.
- [x] 8.2 Внести точечные UX улучшения: monochrome paperclip, компактный native group read counter, menu hover и эквивалентный inset-inline shorthand. Критерий: действия и handlers сохранены, без новых API/features; прежние source lint results переиспользуются только для неизменённых файлов.
- [x] 8.3 Один scoped ESLint ConversationPanel/AttachmentComposer и Stylelint Messenger.module.scss, source diff review/check и один build после проверок; после последнего мелкого owner-уточнения положения/подложки/count повторяются только затронутые ESLint/Stylelint, без rebuild loop и без заявления актуальности production артефакта. Причина: новые2TSX/SCSS не покрыты прежними результатами. Новые findings — единым пакетом до fixes; новый full review/reviewer, full suites и screenshots не запускать. Обновить affected current-state/verification документы и короткий task index; manual acceptance остаётся владельцу.

## 9. Owner-requested Telegram dialogue styling

- [x] 9.1 Полностью убрать reaction underline; сохранить edge/no-background/no-single1 и aria-pressed, обозначить selected только accent/weight/subtle scale. Привести весь диалог к общей CSS композиции: message rows full-width по краям и центральный composer760, bubble520/radius16 без рамок, peer header64, timestamps11, compact page heading40, circular send и mono attach states; сохранить existing controls/handlers/API и UI03globalheader.
- [x] 9.2 Один scoped Stylelint изменённого Messenger.module.scss и diff review/check. CSS-only: прежние TSX ESLint/build переиспользуются, без нового reviewer/rebuild/screenshots. Обновить affected документы; реальное визуальное сходство и keyboard/touch — ручная приёмка владельца.

## Workflow follow-up

- Ручная приёмка и критерии подтверждаются владельцем, после этого — отдельный апрув push/PR; merge владельцем, карточка «Проверка» при PR и «Завершено» только по правилам приёмки/merge.
- OpenSpec archive — отдельно после явной приёмки/merge/разрешения, не при окончании source tasks.
- Коммиты разрешаются отдельно; наличие `Commit` в заголовке не является Git-разрешением.
