# Tasks

Карточка UI09 PVTI_lAHOBX6bH84BtX3zzhRB1pM на [Social Network Delivery](https://github.com/users/Ilja-Prihach/projects/2), ветка feat/ui-feed-viewer от4666d69. tasks/todo.md — краткий индекс; единственный detailed план здесь. Владелец24.12 согласовал composition/design, реализацию, screenshots и focused commits по группам. Push/PR отдельно. Владелец требует concrete composition/reference-first. До кода согласовать весь design, включая preview grid→column и viewer без собственного mock.

## 1. Feed composition

- [x] 1.1 Оформить HomePage presentation/SCSS: header с существующим PeopleCounter, колонка max640/compactpadding12, responsive skeleton/states и публичные превью одной колонкой. Новые labels только в существующем dictionary6локалей. Проверка: mode/data/query/SSR/observer/pagination/retry/session/URL handlers не изменены, preview не подменён FeedPostCard.
- [x] 1.2 Обновить раздел feed в docs/architecture.md по фактическим consumers/modes. Проверка: описаны различия источников и доступных действий, нет новых tabs/search/recommendations.

## 2. Card and media hierarchy

- [x] 2.1 Перестроить PostCard/FeedPostCard TSX/SCSS: author/menu→description→media→прежние actions/summary/comments/input, edit/save состояния сохранены. Проверка: значения/callbacks/owner/guest/pending/error guards те же, DOM order совпадает с visual, новые fake controls не добавлены.
- [x] 2.2 Обновить только feed variant PostMediaCarousel TSX/SCSS: responsive viewport/current-total отsafeIndex, arrows/dots без нового state; использовать этот variant в публичном PostCard. Проверка: stopPropagation/keyboard не ломают viewer open, compact consumer ProfileDetailsPageClient не изменён.
- [x] 2.3 Обновить docs/DECISIONS.md по reference hierarchy и docs/project-status.md по существующим непокрытым share/save handlers. Проверка: оформление не выдано за реализацию нового backend, прежние controls не скрыты без разрешения.

## 3. Shared viewer

- [x] 3.1 Оформить PostViewerModal TSX/SCSS и HomePostViewer state SCSS по согласованному design: desktop media+sidebar360, compactstack/scroll/close40/media contain. Проверка: переданные props/actions/handlers/effects не меняются, media/description/comments/footer доступны на коротком viewport, profile consumer routing не затронут.
- [x] 3.2 Обновить architecture/DECISIONS и current docs/README по фактическому viewer. Проверка: предложенная композиция отмечена как согласованное решение, не как отсутствующий mock; планы/реализация/приёмка различены.

## 4. Review and integration

- [x] 4.1 Один independent Sol/medium read-only итоговый review полного diff: query/URL/actor guards, edit/comment/media propagation, shared viewer feed/profile, carousel variant isolation. Проверка: findings сpriority/source/fix собраны единым пакетом вместе с checks в verification-history и показаны владельцу до правок.
- [x] 4.2 Один scoped ESLint/Stylelint изменённых TS/TSX/content/SCSS, strict OpenSpec/git diff --check; при изменённой HomePage JSX/selector выполнить существующий web/tests/personal-feed.test.mjs одним targeted прогоном. Проверка: команды/результаты сохранены, нет full/backend/admin suites/новых DOMdeps/отдельного typecheck/зеркальных CSS tests.
- [ ] 4.3 После согласования findings внести только разрешённые fixes, повторить только обесцененные checks и выполнить один web production build. Проверка: успешные результаты неизменённых файлов переиспользованы; нет rebuild/review loops без нового риска.
- [ ] 4.4 Передать актуальный local runtime и ручной checklist: guest/feed/SSR/loading/empty/error/retry/nextpage; card media/menu/edit/like/comment; directpost/comment focus; feed/profile viewer/Back/close/query params/позиция; auth/accountswitch; обе темы360/768/1440/short/RTL/keyboard. Проверка: owner acceptance записана отдельно отsource/build; работающий актуальный процесс не перезапускать, backend/env/keys не менять.
- [ ] 4.5 После явного разрешения получить безопасные screenshots текущей композиции обеих тем/desktop/compact и сравнить с reference. Проверка: конкретные расхождения и непроверенные состояния показаны владельцу; никакого объявления сходства по одному empty screenshot, без blind OS keystrokes/публикации личных данных.

## Workflow follow-up

- Focused commits только с отдельного разрешения; небольшие учебные шаги объясняются до кода, docs/tests по соответствующей группе, без промежуточного повторного lint общего неизменённого файла.
- Push/PR отдельно; карточка «Проверка» после открытия связанного PR.
- Merge владельцем; сообщение не перепроверять. Карточка «Завершено» после merge и подтверждения критериев.
- Archive только после явной приёмки/merge/критериев и разрешения; открытые проверки не отмечать выполненными.

Результат24.12: три implementation commits ea80d84/a776553/9acef60, scoped ESLint5/Stylelint6/OpenSpec/diffcheck и personal-feed21/21 PASS. Один итоговый review: P2 RTL dropdown clipping, пакет в verification-history показан доfix. Build/screens/manual не подтверждены. По отдельному запросу runtime web обновлён PID47693, backend сохранён; UI09 визуальная приёмка этим не заменяется.
