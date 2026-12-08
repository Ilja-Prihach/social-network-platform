# Tasks

Карточка PR03: PVTI_lAHOBX6bH84BtX3zzhPOJkc, «Редактирование и удаление», В работе. Ветка feat/messaging-edit-delete от main fee6816 создана по разрешению владельца. Согласованные функции — карточка/proposal; предлагаемые детали — design.md, План и реализация/4 commits одобрены владельцем 2026-12-08. Краткий текущий шаг — tasks/todo.md. По умолчанию координатор реализует сам, без implementation/research субагентов. Планируем4 функциональных commits; Commit разрешены вместе с планом; push/PR только после отдельного апрува владельца.

## 1. Хранение lifecycle и безопасный retry — commit1

- [x] 1.1 Перед schema/DTO изменениями адресно найти consumers и exact-shape assertions; добавить0018 migration/schema с nullable tombstone/editedAt/deletedAt/version, original fingerprint и personal hides. Проверка: upgrade сохраняет старые messages/receipts/notices, NULL/length/FK constraints работают; inventory обновлён только по новому объекту.
- [x] 1.2 Реализовать transactional edit/delete/hide и append retry по первоначальному fingerprint. Узкий TDD только сложной логики:4h boundary/DB clock после lock, author/participant, stale version/edit-delete race, повтор delete/hide/send и rollback без hints. Проверка — один адресный lifecycle suite на изолированной БД и проектном Node24; результаты сохранить, не повторять в финале без изменений.

## 2. HTTP/связанные представления — commit2

- [x] 2.1 Добавить PATCH/DELETE в existing controller с session/expected-viewer/Origin/CSRF/validation/limiter; обновить Message/preview DTO, BFF.md и affected assertions. Проверка — адресный messaging HTTP/contract suite: доступ/ошибки/nullable tombstone/version/invalid fields/foreign IDs без утечки.
- [x] 2.2 Применить hide/delete к history/preview/unread/undelivered до LIMIT; notices dismiss и target:null без фиктивного receipt readAt, post-commit hints правильным actor/peer. Проверка — targeted lifecycle/notification cases: hidden cursor/all-hidden/late recipient ACK, отсутствие исходного текста/новой notice; старые successful PR02 suites не перезапускать без конкретного изменения их контракта.

## 3. Клиентские API/cache/actions — commit3

- [x] 3.1 Обновить entities/message contracts/API и features/messaging edit/delete state, version conflict recovery, actor guards и protected refresh; reuse existing realtime без новых frames/polling. Проверка — targeted client tests stale response/account swap/retry/conflict/hide и сохранения compose draft; авторские timestamps/права не доверять клиенту. Не писать тесты, зеркалящие тривиальные JSX/поля.

## 4. UI и сценарий владельца — commit4

- [x] 4.1 Подключить keyboard/mobile menu, отдельный edit draft/save/cancel, ясное подтверждение delete scope, tombstone/edited marker и6locale тексты; корректные preview/RTL. Обновить docs/features/messaging.md manual checklist и затронутые current-state/DECISIONS сведения. Проверка — адресные lint/stylelint изменённых файлов; реальную геометрию/меню/клавиатуру проверяет владелец, без browser automation.

## 5. Одна итоговая проверка и запуск

- [x] 5.1 Один независимый review только lifecycle access/privacy/concurrency и nullable contracts, без повторного исследования всего проекта/проверок; исправить findings пакетом и проверить только затронутое. Повторный reviewer не обязателен. Проверка — конкретные findings закрыты доказательствами, ограничения названы.
- [x] 5.2 Один финальный минимальный проход после review: переиспользовать successful suites выше; добавить только ещё не проверенные изменённые consumers. Build backend нужен для локального runtime; web build/typecheck не дублировать, CI вручную не повторять. Проверка — записанные команды/runtime/revision/уникальные логи; одна ошибка не перезапускает весь набор.
- [x] 5.3 В рамках одобренного владельцем плана применения к локальной БД: verified private backup→0018→restart→ready и один targeted HTTP/WS lifecycle smoke. Не читать/печатать секреты и не менять env/infra. Проверка — реальный запущенный backend обслуживает новый маршрут, временные fixtures очищены; это не manual acceptance.

## 6. Приёмка и публикация

- [ ] 6.1 Владелец проверяет два аккаунта/вкладки: edit/4h/конфликт, self vs everyone delete, preview/unread/bell/receipt, offline/reconnect, mobile/RTL/draft. Проверка — явное подтверждение, не факт сборки.
- [ ] 6.2 После разрешённых commits и отдельного апрува владельца push/PR, карточка Проверка и URL; проверка — реально созданный PR. Не отправлять заранее.
- [ ] 6.3 Merge выполняет владелец; проверка — его сообщение, без повторной проверки merge/CI. Родитель полного messenger остаётся открытым.

## Workflow follow-up

- Archive только по отдельному разрешению после приёмки/merge/подтверждения критериев. Старые changes и main specs этой задачей не архивируются.


## Реализовано и проверено

2026-12-08: один независимый review lifecycle; finding stale cache после DELETE исправлен canonical tombstone200 и атомарным patch history/list/detail. Первичный backend run55/57; два сбоя fixtures (FORCE cleanup и last-migration assumption) исправлены, адресный повтор только lifecycle/receipts15/15 PASS. Остальные successful HTTP/schema/notification/storage suites не повторяли. Client13/13, после finding новый cache regression5/5, menu geometry3/3 PASS; backend build/ESLint, scoped web ESLint/Stylelint и TypeScript PASS. Production web compilation прошла, её TypeScript stage выявила2 unknown JSX conditions; исправлены и подтверждены отдельным tsc, полный build/prerender локально не повторяли (оставлено CI).

Владелец сообщил clipping меню и попросил copy; portal/fixed viewport-clamped menu и Clipboard/Alert добавлены. Пересылку он затем оставил PR04: пробный red test удалён, forwarding API/schema/UI отсутствуют. Local0018 applied после verified private backup, backend ready. Runtime probe через web сначала дал PATCH404 при direct backend401; после восстановления Next dev authenticated send/edit/global-delete/self-hide и WS hints PASS, временные fixtures очищены. Общих повторов после этого не было. Ручная приёмка/публикация остаются6.1–6.3.
