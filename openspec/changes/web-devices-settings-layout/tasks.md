# Tasks

Карточка UI-08 [Social Network Delivery](https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807925), item339807925. Ветка feat/ui-settings-devices отf221f51. tasks/todo.md — краткий индекс, единственный detailed план здесь. Владелец24.12 разрешил реализацию, focused commits и screenshots для сравнения. Push/PR отдельно. Перед каждым шагом объяснить цель/файлы/поток; ожидаются небольшие законченные группы, без копий плана.

## 1. Header and session groups

- [x] 1.1 Оформить DevicesSettingsPage.tsx header/intro/bulk, current section с текстовым badge, others section с фактическим count; новые строки в devices-settings.content.ts6локалей. Проверка: существующий success/current guard, filtered sessions_view, keys/callbacks/disabled и keyed userId сохранены, нет terminate текущей.
- [x] 1.2 Обновить раздел devices в docs/architecture.md по фактическому flow и read-only hook/API boundaries. Проверка: документация различает presentation и реализованные session endpoints; BFF/API не меняются.

## 2. Cards and states

- [x] 2.1 Перестроить DevicesSettingsPage.module.scss: реальные title/IP/date, local responsive grid, current accent, radius12, wrapping/RTL/focus и wrap-safe actions. Проверка: нет сужения shared settings frame/новых данных/мнимых меню; существующая кнопка одной сессии доступна без изменения семантики.
- [x] 2.2 Добавить success-only empty others6локалей, status/alert semantics, сохранив loading/listError/mutationError и accuracy сообщения. Проверка: error/pending не превращены в empty, bulk disabled при0others и прежние pending/error gates совпадают с baseline.
- [x] 2.3 Обновить docs/DECISIONS.md по честным данным и композиции, docs/project-status.md/docs/README.md по фактическому состоянию. Проверка: geo/distance/online mock не заявляются реализованными, операции/API/cache не переписаны.

## 3. Review and verification

- [x] 3.1 Один итоговый independent Sol/medium read-only review полного diff без дочерних агентов: current filtering/no-current-terminate, callbacks/pending/account gates, success/error/empty guards, responsive/RTL. Проверка: все findings с priority/source/fix собраны единым пакетом в docs/verification-history.md и показаны владельцу до правок.
- [x] 3.2 Один scoped ESLint изменённых TSX/content и Stylelint SCSS, strict OpenSpec/git diff --check; сохранить результаты в verification-history. Проверка: нет full/backend/admin suites/отдельного typecheck/новых зеркальных tests/DOMdeps; успешные checks неизменённых файлов переиспользуются.
- [x] 3.3 После согласования findings внести только разрешённые fixes, повторить только затронутые проверки и выполнить один web production build. Проверка: результат/ограничения записаны, production build после review без rebuild loops.
- [ ] 3.4 Передать владельцу актуальный local runtime и ручной checklist: load/error/0others/several/unknown long data/IPv6; current безterminate; one/bulk сохраняютcurrent и обновляютlist; pending/401/409/failure/accountswitch; light/dark360/768/1440/short/RTL/keyboard. Проверка: владелец подтверждает приёмку отдельно, HTTP200 не считается auth/visual proof; актуальный процесс не перезапускать, env/keys/backend не менять ради UI.
- [ ] 3.5 После явного разрешения получить безопасные screenshots обеих тем с обезличенными IP/данными устройств и сравнить с reference. Проверка: показан текущий source, нет публикации реальных IP/чужих устройств, failure не заменён утверждением о сходстве, без blind OS keystrokes.

## Workflow follow-up

- Focused commits только после явного разрешения; grouping header/groups и cards/states можно собрать в один presentation commit при общем файле, docs/OpenSpec — отдельно, без повторных lint промежуточного общего файла.
- Push/PR отдельно; карточка «Проверка» после открытия связанного PR.
- Merge выполняет владелец, сообщение о merge не перепроверяется. Карточка «Завершено» после merge и подтверждения критериев.
- OpenSpec archive только после явной приёмки/merge/критериев и разрешения; частично проверенные критерии не отмечать выполненными.

Результат24.12: один review без находок, ESLint2/Stylelint1/OpenSpec/diffcheck и один web build PASS. Светлый desktop/current+empty screenshot сопоставлен по композиции;3.4manual и3.5safeboth-theme screenshots ещё не подтверждены. Результаты/ограничения в docs/verification-history.md.

Owner steering24.12: initial visual rejected, identity/OS/card icons refined; по явному запросу activityAccuracy удалён. Финальный TSX/SCSS lint PASS. «Окей открывай пр» разрешает публикацию текущей версии;3.4 детальные edge cases/3.5both-theme обезличенные screenshots не отмечаются без подтверждения.
