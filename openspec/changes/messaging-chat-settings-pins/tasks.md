# Tasks

Карточка PVTI_lAHOBX6bH84BtX3zzhPOJq8; текущий шаг — tasks/todo.md. Ветка feat/messaging-chat-settings-pins от fa47859. Owner разрешил реализацию/коммиты без новых апрувов; push/PR/runtime отдельно. План согласован в чате, Telegram UI ориентир.

## 1. Hidden backend — commit1
- [x] 1.1 Preference schema0020, strict authenticated PATCH hidden, ConversationDTO.settings, folder pagination/global unread; exact-shape assertions и BFF.md. Tests: peer isolation/hidden incoming/not read/cursor/membership.

## 2. Hidden UI — commit2
- [x] 2.1 Entities/types, actor mutation, hidden section/menu/restore, six locales, same profile URL does not unhide. Сохранить forward choices без competing observers.

## 3. Mute backend — commit3
- [x] 3.1 Strict duration/deadline/forever/clear, recipient lock, send/forward notice policy без потери WS delivery; tests deadline/duplicate/CSRF/concurrency.

## 4. Mute UI — commit4
- [x] 4.1 Telegram-like duration dialog, status/expiry/unmute, readable errors and draft preservation; six locales.

## 5. Personal chat pins — commit5
- [x] 5.1 Account-serialized limit3, idempotency, fixed top block/cursor and UI state/menu; race4/pagination/actor tests, docs.

## 6. Shared message pins backend — commit6
- [x] 6.1 SQL0021/schema/service/controller/list cursor, PUT/DELETE membership/live visibility/locks; global deletion cleanup, edits/self-hide behavior and focused tests.

## 7. Message pins UI — commit7
- [x] 7.1 Bounded shared pin panel/list and message menu, existing context jump/cache/WS and six locales, manual checklist.

## 8. Final validation
- [x] 8.1 Один адресный набор изменённых integration/contracts/client cases и lint/style; один необходимый полный review всего готового diff без generated JSON. Собрать весь список findings, показать владельцу; его текущим разрешением fixes не требуют нового апрува. Исправить пакетом и повторить только затронутое. Production build после review, без отдельного дублирующего typecheck.
- [x] 8.2 Обновить current-state/API/results docs, записать реальные PASS/ограничения. Не запускать рабочую миграцию/backup/restart автоматически.

## 9. Owner and publication
- [x] 9.1 Owner browser QA keyboard/mobile/RTL/two accounts и отдельный runtime upgrade по явному разрешению; не считать tests приёмкой.
- [ ] 9.2 Push/PR только по отдельному разрешению, карточка Проверка и URL; merge владельцем, полное messenger parent не закрывать.

Результаты2026-12-09: seven functional commits; full review findings shown and fixed under owner current approval. Backend37/37 + targeted15/15, client21/21 +2new regressions, lint/style/backend+web builds PASS; подробности/точные логи/пропуски в docs/verification-history.md. Owner QA/runtime/push/PR не подтверждены.

Runtime follow-up: по отдельному запросу владельца backup archive verification → migrations0019–0021 → один backend restart → HTTP/WS smoke и cleanup PASS. Шаг9.1 остаётся открытым, пока владелец не подтвердит browser QA. Tests/build/review не повторялись.

Owner подтвердил ручную проверку («все ок») и разрешил push/PR05. Публикация выполняется последней операцией; URL и фактический статус — в карточке и tasks/todo.md. Archive/merge этим разрешением не выполняются.
