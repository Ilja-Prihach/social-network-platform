# Tasks

Карточка UI-07 item339807923, [Social Network Delivery](https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807923). Ветка feat/ui-settings-profile отa3d8812; tasks/todo.md — краткий индекс. Владелец24.12 разрешил реализацию плана, focused commits и новые screenshots для сравнения. Push/PR отдельно. Перед каждым учебным шагом объяснить цель, файлы и поток; единый план ниже, без дополнительных копий.

## 1. Settings navigation frame

- [x] 1.1 Оформить SettingsTabsLayout.tsx/module.scss:5 существующих links, nav label6локалей, aria-current=page, focus/overflow/RTL и responsive frame. Проверка: diff сохраняет localizedHref/pathname и ProfileUnavailable gates, notifications/devices доступны прежним маршрутом.
- [x] 1.2 Обновить раздел settings в docs/architecture.md. Проверка: описаны действующие routes и общий каркас для UI08, не заявлена реализация account/payments.

## 2. General information composition

- [x] 2.1 Перестроить MyProfileSettingsPage TSX/SCSS: avatar слева, heading/intro, paired name/country-city, about/save; desktop/compact DOM order и поле-ошибка рядом. Новые строки6локалей. Проверка: callbacks/value/disabled/errors/date limits/payload неизменны, key=me.userId и guest/pending/error gates сохранены.
- [x] 2.2 Зафиксировать композицию по референсу в docs/DECISIONS.md. Проверка: source соответствует предлагаемым размерам design, mock данные/новые API не введены.

## 3. Avatar and date presentation

- [x] 3.1 Обновить AvatarSection/UploadModal TSX/SCSS и локальные DateOfBirthField styles: круглый avatar, честный JPEG/PNG≤10MiB hint, labels6локалей, cancel/delete/upload/busy/errors и keyboard targets; modal/stage помещаются360/shortscreen. Проверка: useAvatarCrop316→512/pointer mappings и useProfileAvatarController не меняются, stage332 не деформируется; не добавлены fake controls.
- [x] 3.2 Обновить architecture/DECISIONS по сохранённой cache цепочке avatar→profile/feed/create-post. Проверка: source diff не меняет invalidation keys/router.refresh/profile-me semantics; документация не выдаёт manual за автоматический check.

## 4. Review and integration verification

- [x] 4.1 Обновить docs/project-status.md/docs/README.md по фактическому итоговому scope. Проверка: план/реализация/приёмка различены; текущий change единственный detailed план, BFF/API/deps/infra не затронуты.
- [x] 4.2 Один итоговый independent read-only review Sol/medium без дочерних агентов: settings routing/shared frame, crop316/stage332 geometry, owner/privacy и cache/save boundaries. Проверка: все findings с приоритетом/источником/fix собраны вместе с результатами checks в docs/verification-history.md и показаны владельцу до правок.
- [x] 4.3 Один scoped ESLint изменённых TS/TSX и Stylelint изменённых SCSS, strict OpenSpec и git diff --check; результаты записать в verification-history. Проверка: нет full suites/новых DOMtestdeps/зеркальных CSS tests/отдельного typecheck; controllers/backend read-only, соседние suites не запускать. Только необходимые исправления после согласования владельца, повторять непосредственно затронутые проверки.
- [x] 4.4 Один web production build после review/согласованных fixes. Проверка: сохранён exit/result, неизменённые успешные проверки не дублируются; admin build не нужен при локальном web scope. Если изменится shared API/контракт — остановить scope и пересогласовать проверки до кода.
- [x] 4.5 Передать владельцу актуальный local runtime и ручной checklist: light/dark360/768/1440/short/RTL/keyboard,5tabs/date/select/modal, country→city/date-age/invalid-save, success/409/network/401/refetch-after-success, photo crop/upload/delete/cancel/type-size, avatar→profile/feed/composer и account switch. Проверка: ручная приёмка записана только по ответу владельца, HTTP200 не объявляется auth/visual proof; актуальный процесс не перезапускать, deps/env/keys не менять.
- [ ] 4.6 Получить явное разрешение на новые обезличенные screenshots обеих тем; сравнить с profile-settings reference и зафиксировать реальные расхождения/ограничения. Проверка: снимки показывают текущий source, screenshot failure не подменяется утверждением о сходстве; blind OS keystrokes не использовать.

## Workflow follow-up

- Focused commits только после явного разрешения; группировать frame, form, avatar/date и связанные docs так, чтобы не повторять checks общего файла без изменений.
- Push/PR — отдельное разрешение; после создания связать PR с карточкой и статусом «Проверка».
- Merge выполняет владелец, его сообщение не перепроверять. Карточка «Завершено» после merge и подтверждения критериев.
- OpenSpec archive только после явной приёмки/merge/критериев и разрешения, автоматического archive нет.

Результат24.12: один review, единственный P2 calendar popup при769; предлагается локальный breakpoint1024. Findings в verification-history показаны доfixes. ESLint5/Stylelint5/OpenSpec/diff PASS, build/manual/сравнение обеихтем пока не подтверждены.

## 5. Approved visual correction24.12

- [x] 5.1 Сузить композицию до680/avatar160/form440, обновить локальную плотность/поверхности, существующие иконки и camera/change/delete controls; проверить исходные callbacks и DOM order.
- [x] 5.2 Исправить P2 календаря локальным breakpoint1024, выполнить только затронутые ESLint/Stylelint и один build; сохранить фактический результат.
- [ ] 5.3 Сопоставить новый точный screenshot с референсом, показать реальные расхождения и непроверенные light/compact/modal/RTL, не объявлять source check визуальной приёмкой.

Последнее указание владельца отменяет сужение frame:1040/avatarcolumn192 восстановлены, reference appearance только у controls; avatar delete теперь нейтральный текст. P2calendar≤1024 исправлен. Build до последнего CSS/delete уточнения PASS, последние affected lint PASS. Screenshot5.3/обе темы4.6 и ручная приёмка4.5 впереди.

Приёмка24.12: владелец «отлично открывай пр» — принял текущую версию и разрешил push/PR. 4.6/5.3 полного агентского screenshot comparison остаются открытыми; archive/merge не выполняются агентом.
