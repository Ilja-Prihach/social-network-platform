# Tasks

Единственные design/spec: [design.md](design.md), [author-statistics](specs/author-statistics/spec.md). Продуктовый V1, API/композиция и Git-разрешения (main update, отдельная ветка, небольшие commits) согласованы владельцем26.12 («делай»); push/PR отдельно. Работа координатором, без формальной цепочки агентов; один итоговый independent review privacy/actor scope по готовому diff. Учебные объяснения до кода сохраняются.

## 1. Согласование и подготовка

- [x] 1.1 Подтвердить расчёты/API/UI-композицию; получить отдельное разрешение обновить main, создать `feat/author-statistics` от актуального origin/main и делать focused commits. Проверка: ответ владельца и карточка «В работе» до реализации. Merge PR55 уже подтверждён владельцем, повторно не проверять. Сохранить чужие AGENTS изменения.
- [x] 1.2 Перед кодом сверить web/AGENTS.md, FSD/frontend conventions, BFF.md, источник DTO consumers и релевантные lessons. Зафиксировать минимальные проверки из шагов ниже в текущей задаче. Проверка: scope файлов и commands известен, нет новых зависимостей/schema/env/infra и незапрошенных UI-controls.

## 2. Независимые небольшие backend-коммиты

- [x] 2.1 `StatisticsService.getForAuthor(accountId): Promise<AuthorStatistics>` и DTO4поля в `backend/src/modules/statistics/`; один SQL snapshot с отдельными aggregates. TDD в `backend/tests/statistics-query.integration.test.ts`: zero, два своих поста/чужой, пример2×3, hidden follower/comment author, own/stored likes, unlike, soft-delete/reply, delete-post cascade. Проверка: targeted compile → реальный RED → GREEN; документировать точные определения в feature guide. Первый кодовый commit — только query/DTO и связанные тесты/описание, без HTTP/web.
- [x] 2.2 `StatisticsController`, регистрация providers/controller в AppModule, session-http/expected viewer и запрет query. TDD в `backend/tests/statistics-http.integration.test.ts`: гость/отозванный/blocked/unverified, собственные нули/итоги, два actor,401/409/400, no-store/nosniff/error, exact-shape4numbers/noPII. Проверка: узкий HTTP/DB RED→GREEN; BFF.md/API inventory обновлены по факту. Второй кодовый commit — законченный приватный endpoint, без web.

## 3. Небольшие web-коммиты

- [x] 3.1 Entity `web/src/entities/statistics/api/statisticsApi.ts` + тип/публичный index: `getAuthorStatistics(viewerId,signal):Promise<AuthorStatistics>` через same-origin GET, expected-viewer, отмена и validation четырёх чисел. Проверка: узкие tests payload/headers/abort/malformed/null/negative/no-zero-fallback в `web/tests/author-statistics.test.mjs`; обновить consumer mapping. Отдельный API-adapter commit.
- [x] 3.2 Чистый `StatisticsSummary` в существующей page-layer с4подписями/числами и SCSS grid4→2→1, tokens/light/dark/RTL и6локалями `statistics.content.ts`. Проверка: meaningful render zero/units/locale и scoped Stylelint/ESLint изменённых файлов; описание согласованной композиции в feature guide. Отдельный UI commit, без async/session state и декоративных графиков.
- [x] 3.3 Подключить StatisticsPage к useMe и actor-scoped query, loading/guest/zero/error/retry/refresh/pending, cancellation/removal при logout/account swap, безопасные401/409 и transient me failure. Обновить metadata текущего маршрута без stub. Проверка: tests identity loading/error, success0, refresh/error retry, A→B/guest с late response и cookie actor mismatch; scoped lint. Отдельный integration commit со своими тестами и current-state docs, не весь frontend разом.

## 4. Итоговый review и приёмка

- [x] 4.1 Один independent review готового diff по правильности totals/приватности/actor lifecycle. Собрать все findings проверок и review в один список с приоритетом/источником/fix и показать владельцу до правок. Проверка: единый report; согласованный fix-пакет отдельным маленьким commit, повторять только затронутые/упавшие проверки, не создавать review/fix цикл.
- [x] 4.2 Минимальный итоговый проход по фактическому diff: переиспользовать успешные SQL/HTTP/web проверки; scoped lint/style, strict OpenSpec/diffcheck. Affected production backend/web builds один раз после review по необходимости runtime/типов, без отдельного эквивалентного typecheck/full suites/CI duplicate. Проверка: результаты и пропуски в verification-history; команды тестов не запускать, если предшествующая compile закончилась ошибкой.
- [x] 4.3 Подготовить актуальный локальный runtime для ручной приёмки: проверить версию/ready, перезапустить только устаревшие процессы по разрешению. Проверка: HTTP route и private endpoint доступны; без browser automation. DB migrations/backup не нужны. При реальной ошибке Next generated cache сначала адресная диагностика, не слепое очищение/пересборки.
- [x] 4.4 Владелец принимает цифры своего аккаунта, guest/смену аккаунта, нули/error/retry, desktop/mobile/themes/RTL. Проверка: фактический ответ с ограничениями, OpenSpec и current-state документы соответствуют результату; push/PR отдельно по явному разрешению, карточка «Проверка» при PR.

## Workflow follow-up

- Один PR на полный сценарий; завершать карточку после merge владельцем и подтверждения критериев. Archive — отдельно после явного разрешения.
- Ориентир commit —100–200 рукописных изменённых строк, когда он сохраняет законченный проверяемый шаг; generated/локализацию отмечать отдельно. Не дробить ради числа commits и не копить несколько ответственностей. Документы — в соответствующем source commit, без отдельных status-only commits; успешные проверки не дублировать.

Приёмка26.12: владелец ответил «да все окей открывай пр». Общая приёмка подтверждена; отдельные устройства/themes/RTL не перечислены как отдельно проверенные. Push/PR разрешены; merge/archive отдельно.
