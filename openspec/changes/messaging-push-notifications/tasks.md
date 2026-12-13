# Messaging Web Push Implementation Plan

> **For agentic workers:** использовать superpowers:executing-plans, координатор выполняет шаги сам; субагенты только для необходимого независимого итогового review.

**Goal:** PR10 — приватные push для закрытой вкладки и настройки уведомлений; затем перейти к UI backlog.
**Architecture:** PostgreSQL outbox в существующей транзакции message notice → bounded Nest worker/Web Push → same-origin service worker → authenticated resolve → OS notification.
**Tech Stack:** Nest/PostgreSQL/Drizzle, Next/React/Intlayer, Service Worker/Push API; предлагается web-push после явного package approval.
**Spec:** [requirements](specs/messaging-web-push/spec.md), [design](design.md).
**Board:** PR10 PVTI_lAHOBX6bH84BtX3zzhPOJ4A, ссылка/шаг в tasks/todo.md. Ветка feat/messaging-push-notifications от origin/main d577f38.

## Global Constraints

- Владелец ответом «делай» согласовал реализацию плана, web-push dependency и config implementation; .env*/production/инфраструктура и реальные секреты не разрешены. Browser matrix подтверждена: desktop Chrome/Edge/Firefox, Android Chrome, macOS Safari; iOS/iPadOS/PWA отдельно.
- 12 основных небольших commits, обычно100–250 строк ручной реализации плюс tests; если шаг существенно больше — разделить по работающей ответственности. Не копить backend/UI до одного коммита, не делать status-only commits.
- Новые tests/docs принадлежат своему шагу и попадают в тот же commit. Проверяемость шага ниже не означает запуск всех команд после каждого commit. Один финальный scoped pass; во время разработки только необходимый узкий RED→GREEN сложной логики. Существующий CI не воспроизводить локально.
- До backend кода: кратко объяснить цель/файлы/поток данных. Сохранять утверждённые решения, успешные результаты и точечный контекст, без ledger/копий/snapshot-reading.
- Новая SQL-миграция, generated snapshot сохранить и исключить из AI-review. Никаких .env*/infra/CI изменений или записи секретов без отдельного разрешения.

## Review Focus

- Shared browser/старое событие после logout или remote revoke: нельзя отдать имя/текст другому аккаунту; отдельный тест resolve и worker generation в шагах8–11.
- Mute/hide/read/remove между commit/lease/send/resolve: повторные проверки без трактовки bell read как message.read; cases шаги5–8.
- Внешний endpoint/redirect/DNS к внутренней сети: validation и transport tests шаги1/3/7, без произвольного сетевого proxy.
- Accepted transport + timeout/restart lease: bounded retries/устойчивая идентичность/tag; controlled cases шаги7/9, exactly-once не обещать.
- Service worker update/denied/unsupported/много вкладок/длинные Unicode имена: targeted lifecycle cases шаги9–12 и ручная браузерная матрица.

## 1. Commit: configure Web Push transport

Files: backend/package.json, package-lock.json (только согласованные записи), src/config/{env,config} по фактическому имени, новый modules/push/push-transport.ts, config tests, backend/README.md.
- [x] 1.1 После явного package approval адресно проверить текущие web-push API/Node compatibility через Context7, предложить точную версию/типы и установить один раз; VAPID adapter с timeout/TTL/provider error classification и disabled state. Verification: config/default/missing-key/permanent-vs-retryable tests; никаких реальных push secrets/сетевых тестов без разрешённого окружения. Документировать env names, не значения. Focused commit.

## 2. Commit: store subscriptions and delivery jobs

Files: backend/src/infrastructure/database/schema.ts, следующая migrations SQL/meta, push schema integration tests, docs/architecture.md.
- [x] 2.1 Account prefs, session-bound subscriptions, unique endpoint hash, unique notice/subscription jobs с lease/attempt/expiry; defaults выключены, никаких backlog inserts. Verification: clean+upgrade preservation и uniqueness/FK/constraints в одном schema test scope. Snapshot не читать. Focused commit.

## 3. Commit: manage device subscriptions

Files: modules/push/{push-subscriptions.service,push-subscriptions.controller,push-http-access,push.validation}.ts, app.module.ts, push HTTP integration, BFF.md.
- [x] 3.1 Идемпотентные bind/status/delete, caps, endpoint/key validation, vendor allowlist/SSRF policy, cookie/expectedViewer/Origin/CSRF для всех mutations. Shared endpoint rebind отзывает прежний actor/session; GET не раскрывает endpoints/keys. Verification: exact DTO/errors, forged viewer, foreign subscription, duplicate/rebind, revoke/expiry и denied endpoint cases. Focused commit.

## 4. Commit: save notification preferences

Files: modules/push/push-preferences.{service,controller}.ts и validation, push contract tests, BFF.md.
- [x] 4.1 GET/PUT account showPreview/version + public configuration для browser support; defaults false, stale write409, локальное устройство отдельно от account preference. Verification: default/repeat/stale/update/account isolation и missing-config DTO. Не заменять прежние preference/notification DTO. Focused commit.

## 5. Commit: enqueue pushes for new messages

Files: modules/push/push-enqueue.ts, messaging.service.ts, push outbox integration tests и affected messaging/notification fixture consumers, docs/DECISIONS.md.
- [x] 5.1 Shared tx-bound enqueue рядом с notice INSERT в append; только active subscribed recipients, уникальность и no backlog. Verification: message+notice+job rollback atomicity, canonical retry, muted/hidden, group members и unsubscribed recipients; при сложной atomic logic один необходимый RED→GREEN, сохранить результат. Focused commit.

## 6. Commit: enqueue forwarded messages

Files: messaging-forward.service.ts, push enqueue/client adapter при необходимости, affected forward integration tests, BFF.md.
- [x] 6.1 Подключить тот же enqueue к PoolClient forward transaction без дублирования политики и влияния на saved copy/source visibility. Verification: forward retry/rollback/direct+group target и одна job/device. Existing lifecycle consumers и exact-shape assertions учесть до DTO-правок. Focused commit.

## 7. Commit: dispatch durable push jobs

Files: modules/push/{push-dispatcher,push-eligibility,push-queue}.ts, app lifecycle registration, queue integration/unit tests, docs/architecture.md.
- [x] 7.1 Bounded lease/SKIP LOCKED, provider timeout/retry/Retry-After/permanent failure, expiry/cleanup; root/member/session/message/mute/read проверять перед отправкой, network без DB locks. Verification: controlled restart/competing workers/retry/410/mute/read/remove cases, отдельный узкий TDD lease logic если необходим; не тестировать задержки настоящим ожиданием минут. Focused commit.

## 8. Commit: resolve private notification details

Files: modules/push/{push-deliveries.controller,push-display.service}.ts, push privacy HTTP integration, BFF.md.
- [x] 8.1 Opaque delivery id не bearer; текущая та же session/account/membership, actual unread/mute/hides повторно проверяются. Sender-only default, current-text snippet≤120codepoints по account opt-in, no attachment contents. Verification: uniform missing/foreign/revoked/expired, stale text/preview-off и removed group; no read side effects. Focused commit.

## 9. Commit: receive browser push safely

Files: web/public/push-sw.js, узкие pure worker state helpers при необходимости, web/tests/push-worker.test.mjs.
- [x] 9.1 Versioned push handler waitUntil, authorized same-origin resolve, generic fallback при невозможности fresh auth, stable notification tag и bounded dedup. Никакого fetch/offline cache interception/private message storage. Verification: duplicate/invalid payload/resolve denied/offline/worker update; mocks не объявлять доказательством реального OS delivery. Focused commit.

## 10. Commit: handle notification clicks and cleanup

Files: тот же worker последовательно, worker tests, существующие notificationTargetHref consumers только при необходимости.
- [x] 10.1 Click закрывает карточку и открывает/focuses только same-origin locale messenger после fresh authorization; actor generation/reset messages закрывают старые cards. Verification: crafted external URL, stale group access, multi-tab focus и отсутствие synthetic read ACK. Focused commit.

## 11. Commit: connect permission and account lifecycle

Files: web/src/entities/push-notification/*, features/push-notifications/*, точечные существующие auth/logout/me consumers, web/tests/push-subscription-state.test.mjs.
- [x] 11.1 Явный permission click, ready worker/subscribe/register, cancel/failure/retry/unsubscribe; account swap/logout/remote revoke не сохраняют чужой display context. No automatic rebind на login. Verification: denied/unsupported/pending permission после account swap, missing keys, old subscription, several tabs/rotation. Не менять auth storage/cookies/contracts. Focused commit.

## 12. Commit: add notification settings UI

Files: web/app/[locale]/my-profile/settings/notifications/page.tsx, src/pages/my-profile/settings/notifications/*, SettingsTabsLayout/settings-tabs.content, shared push content6locales, docs/features/messaging.md и current-state docs.
- [x] 12.1 Новая рабочая вкладка, device enable/disable, account preview toggle, visible errors/unsupported/help; адресно не направлять новую вкладку в tabs.slice(2) stub. Сохранить остальные вкладки. Verification: state mapping tests при нетривиальном поведении, scoped ESLint/Stylelint; keyboard/RTL/narrow viewport — checklist владельцу. Это функциональная интеграция, большой UI redesign не включать. Focused commit.

## 13. Final integration, review and delivery

- [x] 13.1 Один необходимый independent full diff review (privacy/session/outbound network/queue/client lifecycle), без snapshots/reviewer test runs/agent chain. Координатор проверяет доказательства, не повторяет работу.
- [x] 13.2 Один scoped backend compile+push suites+непосредственно затронутые existing contracts, client state/worker tests и lint/style только changed files. Успешные TDD результаты переиспользовать; полный CI/отдельный typecheck поверх эквивалентной сборки не запускать. Собрать все findings/check failures в один список с источниками и fixes владельцу ДО правок.
- [x] 13.3 Только после owner approval исправить пакет и повторить affected/failing checks; один production web build если нужен для runtime/нового worker-route риска, не дублировать будущий CI без причины. OpenSpec strict/diff check. Results — docs/verification-history.md; не создавать отдельный status commit.
- [x] 13.4 Local readiness по standing permission: точная process/schema версия, одна verified backup только перед реальной migration, migrate once/restart stale backend; frontend refresh только если нужен. HTTPS/VAPID external smoke — только после разрешения окружения. Без browser automation/screenshots. Выдать manual checklist и честные ограничения.
- [x] 13.5 Владелец проверяет на выбранных browsers: opt-in/deny/off, закрытая вкладка, direct/group, no preview/preview, mute/hide/read/removal, logout/account swap, device revoke, click/locale, недоступная сеть. Пока не проверено — не объявлять real push accepted.
- [ ] 13.6 Push/PR только после owner approval, карточка Проверка; merge владельцем, Done только после подтверждения критериев. Следующий этап — UI-задачи с их собственными зависимостями и ветками.

## Workflow follow-up

- iOS/iPadOS+Home Screen/PWA вынести отдельной карточкой Идеи, не расширять PR10 молча.
- Archive только после explicit acceptance/merge и запроса владельца; прошлые change не архивировать в этой ветке.

Code phase собрана12 небольшими commits до855e1cd. Final scoped pass11/11backend,7/7web, compile/lint/style/strict PASS; transport5unit и atomic append TDD ужеPASS, не повторять. Independent review идёт; generation race уже включена в общий пакет, код по findings не менять до owner approval. Реальные OS delivery/HTTPS/VAPID/runtime и web production build пока не подтверждены.

Final review завершён: P1 worker generation invalidation происходит после await /me; P2 optional disabled config останавливает expiry/retention cleanup при продолжающемся enqueue. Полный пакет владельцу до правок.14/18 tracked tasks complete; fixes/build/runtime/manual/PR не объявлены выполненными.

Owner согласовал оба findings («исправляй»). P1 immediate generation invalidation/close-only lifecycle; controlled RED→GREEN2affectedPASS. P2 producer config guard и independent housekeeping; affected4/4PASS. Compile/scoped lint и первый web production build178pages PASS; дополнительных review/full suites нет.15/18tracked complete; runtime/OS acceptance/PR впереди. Отдельный вопрос owner о local VAPID key generation открыт, ответа ещё нет.

Local VAPID generation отдельно разрешена владельцем («да»); keys внеGit/0600, одна verified backup→0026migration/journal27→один backend restart code9790758, ready200. Proxy auth smoke/settings/worker HTTP PASS, frontend не перезапускался.16/18tracked complete; manual OS acceptance и PR/merge владельцем впереди.

Owner подтвердил «да, все работает открывай пр»: manual acceptance текущего Chrome/macOS после системного notification permission и CSS/SSE fixes. Другие browser/platform проверки не объявлять выполненными.17/18tracked complete; публикация PR разрешена, merge владельцем впереди.
