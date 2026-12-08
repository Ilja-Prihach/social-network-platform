# Tasks

PR02: PVTI_lAHOBX6bH84BtX3zzhPOJhs, feat/messaging-realtime-statuses от main3d00716. Spec/design рядом. Владелец разрешил весь scope, нужные пакеты, связанные тесты и небольшие commits без промежуточного апрува; push/PR только после ручной проверки и его разрешения. Подробный план единственный; tasks/todo.md — ссылка/текущий шаг. Независимые backend области реализуют два worker6.1-sol/medium, без дальнейшего делегирования; root owns frontend/app/deps/docs. Один writer/file.

## 1. WebSocket foundation — отдельный commit

- [x] 1.1 Зафиксировать spec/design, согласованные semantics и добавить backend WS runtime/dev client packages совместимых Nest12.6.3/Socket.IO4 версий. Проверить package/lock diff без побочных обновлений, validate change; не повторять старые app checks ради документов.

## 2. Хранение статусов — отдельный commit

- [x] 2.1 Добавить receipts/nullable message notification FK/checks/indexes, backfill неизвестных старых статусов и одну добавочную миграцию. Обновить общий identity-schema inventory. Проверить upgrade/preservation/FK/монотонность на изолированной БД, включая прежние exact table lists.

## 3. Доставка и unread HTTP — отдельный commit

- [x] 3.1 Реализовать атомарную запись message+receipt, guarded undelivered/unread и добавленные deliveredAt/readAt/unreadCount DTO. Тесты RED→GREEN: retry/rollback, bounded batch, exact DTO, foreign/session/expected-viewer, old statuses NULL. Обновить API/current-state часть документации этого шага.

## 4. Gateway и Origin/session — отдельный commit

- [x] 4.1 Подключить единые events/presence/gateway/receipts providers, websocket-only path и middleware до private dispatch. Реальные WS tests: Origin/cookie/expected-viewer, frame до auth, revoke/cleanup/caps, sanitized ACK. HTTP bootstrap/сессии остаются рабочими.

## 5. Прочтение и receipt ACK — отдельный commit

- [x] 5.1 Подключить recipient-only delivered/read frames с транзакционным batch и post-commit hints. Проверить чужие/свои/unknown IDs, mixed batch без partial write, read implies delivered, повтор/несколько устройств/монотонность.

## 6. Онлайн и typing backend — отдельный commit

- [x] 6.1 Presence watch доступных профилей, multi-tab online и bounded heartbeat; typing только peer,5sTTL и disconnect/stop cleanup. Проверить fake clock/real socket, unknown/blocked profile, foreign conversation и никакого текста в событиях.

## 7. Клиентский realtime lifecycle — отдельный commit

- [x] 7.1 Глобальный actor-scoped provider/client, один socket/tab, bounded reconnect и guarded HTTP sync pending messages/list/history/unread. Тесты: ready/дубли/потерянный event/ACK, late actor/mount callbacks, сигнал во время initial GET, disconnect cleanup; существующие PR01 regressions проходят.

## 8. Видимость и UI статусов — отдельный commit

- [x] 8.1 Receipt hook подтверждает только конкретные входящие IDs,50% видимости1сек+focus/visible document. Тесты hidden/tab blur/chat switch/unmount/retry. UI исходящих статусов, online в чате/профиле, typing, unread list/sidebar и recovery, six locales без нарушения FSD/потери черновика/scroll.

## 9. Колокольчик — отдельный commit

- [x] 9.1 Atomic one notice/message, new target branch и existing SSE, optional expected-viewer browser protection. Проверить все consumers/exact shapes и legacy behavior; notice-read не читает message, message-read читает связанный notice. Web formatter/href/toast/routing открывают нужный диалог, без ложного popup при уже показанном сообщении. Прогнать затронутые notifications suites.

## 10. Итог и рабочий runtime

- [x] 10.1 Одно независимое итоговое review доступа/приватности/reconnect и всех контрактов на 6.1-sol/medium; findings исправить пакетом, подтверждая узкими regressions, без повторного полного review.
- [x] 10.2 Один финальный набор связанных backend suites (messaging/storage/http/receipts/ws, schema, notifications/затронутые consumers, session/bootstrap), client realtime/visibility/PR01 tests, workspace lint, modified stylelint и build web/backend после fixes. Успешные неизменённые проверки переиспользовать, CI руками не дублировать. Обновить current-state/API/decisions/verification и manual checklist.
- [x] 10.3 Проверенный private backup → миграция локальной БД → restart актуального backend → readiness и WS через текущий web-proxy. Без .env/CI/infra/credentials output. Сообщить владельцу готовность к ручной проверке, не объявлять её выполненной.

## 11. Приёмка и публикация

- [ ] 11.1 Владелец вручную проверяет два аккаунта/несколько вкладок: сообщение/доставка вне чата/прочтение реально видимого/online/typing/unread/bell, offline/reconnect/reload/аккаунт swap, mobile/RTL. Отмечать только по его подтверждению.
- [ ] 11.2 Только после отдельного апрува владельца push/PR, карточка Проверка и URL; ранее не публиковать.
- [ ] 11.3 Merge владельцем; не выполнять самому и не перепроверять сообщённый merge.

## Workflow follow-up

- Archive только после приёмки, merge и подтверждения критериев. Родитель полного messenger остаётся открытым.


## Итог автоматической проверки PR02

2026-12-08: независимый review выполнен один раз; исправлены mount history-before-detail и stale send response, откатывавший receipts. Frontend43/43, web lint/stylelint/typecheck/build и backend lint/build PASS ранее; неизменённое не перезапускали. Итоговый backend набор дал118/121: post-comments требовал message_id:null в upgrade assertion; прежний cookie max-age сбой не воспроизвёлся без изменения session code. После единственного исправления повторены только post-comments/sessions:40/40 PASS на Node24. Причина единичного старого сбоя cookie не установлена.

Private backup проверен через pg_restore --list,0017 применена, backend перезапущен, ready200. Реальный WS через Next выявил308 trailing-slash redirect: client/gateway теперь addTrailingSlash:false, protocol fixture согласован. После этой адресной правки пересобран/перезапущен только backend, authenticated WS ready/presence ACK через localhost:3000 PASS; временная session удалена. Общий прогон/build web/review не повторяли. Logs и результаты — docs/verification-history.md. Ручная приёмка/публикация остаются11.1–11.3.
