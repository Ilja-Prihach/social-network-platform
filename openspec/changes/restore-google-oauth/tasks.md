# Tasks

Единственный план: [design.md](design.md), [google-authentication](specs/google-authentication/spec.md). Карточка `PVTI_lAHOBX6bH84BtX3zzhMNO3I`. Google-only/GitHub UI removal и небольшие commits выбраны владельцем27.12; Architecture, main update/feat/google-oauth и google-auth-library согласованы владельцем27.12 («приступай»); base mainbea4a4c. Push/PR отдельно. tasks/todo.md — только ссылка, текущий шаг и итог.

## 1. Согласование

- [x] 1.1 Утвердить design: Google-only, auto username, password-confirmed link существующего verified аккаунта, recovery первого пароля, fixed callback и2additive tables. Получить разрешение main update/feat/google-oauth и одной dependency google-auth-library; commits уже явно разрешены. Проверка: фактический ответ владельца; сохранить чужие AGENTS edits, merge PR57 повторно не проверять. Actual .env/CI/infra вне scope.
- [x] 1.2 Перед кодом сверить web/AGENTS.md/локальные Next guides, BFF.md/consumers/DTO assertions и профильные lessons. Проверка: точные legacy Google/GitHub callers найдены, текущие session/recovery contracts известны, минимальные проверки каждого шага ниже выбраны до кода.

## 2. Независимые небольшие foundation commits

- [x] 2.1 После разрешения добавить только google-auth-library в backend/lockfile и optional Google config/DI: all-or-nothing keys, trusted callback, safe missing-config behavior. Проверка: targeted config tests valid/missing/partial/no secret echo + scoped ESLint, backend README keys/setup. Отдельный config/dependency commit, без OAuth service/route реализации.
- [x] 2.2 Добавить2таблицы schema + additive SQL/Drizzle migration и нужные existing schema assertions. Проверка: изолированная PostgreSQL fixture, FK/unique subject/account/browser/state/TTL constraints; прежние данные не меняются. Generated snapshot сохранить, но не читать/не включать в обычный AI-review; обычные проверки schema.ts/SQL. Schema/migration commit без применения к рабочей БД.
- [x] 2.3 Реализовать узкий GoogleProvider official-library adapter: auth URL/PKCE exchange/ID-token verification + application nonce/email_verified/sub/azp checks, безопасные errors/timeouts. Проверка: focused tests library-boundary options/invalid token/claims/provider failure/no secret response/logs, RED→GREEN/scoped compile+ESLint; docs provider contract в том же commit.
- [x] 2.4 Реализовать Google intent store, одноразовый atomic consume/browser binding/expiry/link continuation/password attempts/cleanup. Проверка: PG TDD missing/wrong browser, expiry/replay/concurrent consume, supersede старого flow, bounded cleanup без active-row удаления; scoped compile→Node только при успехе/ESLint. Отдельный state-store commit.
- [x] 2.5 Узко выделить shared session issuance для password и Google без изменения login/renew/revoke contracts. Проверка: затронутый existing sessions integration suite (один файл) и focused issuer tests, metadata/previous-session-only replacement, scoped lint; документы с причиной extraction. Отдельный session commit, без общего auth refactor.

## 3. Небольшие backend scenario commits

- [x] 3.1 Google sign-in resolution по verified subject: returning identity и atomic new account/profile/identity/session, авто username, canonical-email/unique-conflict races. Проверка: PG TDD existing/new/changed provider email/no duplicate/block/unverified rollback, bounded username collision, credential отсутствует у Google-only; новый feature guide с реальными правилами. Самостоятельный sign-in service commit.
- [x] 3.2 Explicit password-confirmed link: browser-bound pending challenge, password proof вне locks, recheck hash/account/intent/binding и atomic link/session, max attempts. Проверка: PG TDD correct/wrong password, no duplicate/current profile unchanged, expiry/blocked/pending account/races/password changed during verification; scoped lint и link contract docs. Отдельный link commit.
- [x] 3.3 Подключить4Nest endpoints start/callback/link GET+POST, trusted Origin/CSRF для POST, cookies/public headers/fixed redirects и safe errors. Проверка: focused HTTP tests missing config/no writes, Origin/duplicate params/state/cookie/nonce/denial/replay, no secrets in URL/JSON/logs, own session/meta/callback result; BFF/API inventory вместе с controller commit. Не создавать Next handler.
- [x] 3.4 Recovery compatibility для Google-only: eligibility request + atomic first credential insert/update после token proof, прежний all-session/WS/SSE revoke. Проверка: focused recovery tests Google-only first password/replay/concurrency/block и затронутые existing reset cases, scoped compile/lint; без изменения neutral204/captcha/cooldown/TTL/DTO. Отдельный compatibility commit.

## 4. Небольшие web commits

- [x] 4.1 Typed own Google API adapters start/link-read/link-complete и public outcome parsing. Проверка: real baseApi/fakefetch payloads/CSRF/allowlisted URL/error/unknown outcome/no token storage, scoped ESLint включая новый mjs; types/consumer docs в API commit.
- [x] 4.2 Чистая callback outcome/link presentation на существующей поверхности и6locale content, без async/session state. Проверка: meaningful render pending/error/link/accessibility/password-submit/pending disabled в пределах props, scoped lint/style изменённых файлов; отдельный presentation/content commit, без изменения соседнего auth layout.
- [x] 4.3 Подключить Google-only start hook, SignInPage/SignUpPage без GitHub и OAuthGooglePage к новым APIs/me/cache lifecycle. Проверка: focused hook/state tests successful me before auth, transient me retry без logout/re-exchange, link submit/errors/duplicate prevention/late actor response, start pending/cancel/restart6locales; scoped TS/MJS lint. Отдельный integration commit со своими docs; actual flow без fake-working stub.
- [x] 4.4 После tracing удалить obsolete Google BFF и GitHub-only callback/routes/API exports/hooks; общие helpers сохранить. Проверка: production callers старых OAuth URLs/tokens0, остальные payment/translation/BFF consumers прослежены, scoped diffcheck и current-state docs отражают итог. Один bounded removal commit; shared sprite icon не чистить ради косметики.

Task4.3: implementation4c994d9; владелец согласовал review-пакет отдельными commits. Nested errors5470699 и initial actor исправлены, lifecycle11/11/scoped ESLint PASS; оформлениеf3474da и current-state docs исправлены отдельно. Итоговый review завершён, все4findings согласованы до fixes; 5.2builds/strict validation и5.3verified backup/migration/runtime завершены;Google client создан и подключён из локального JSON, start200/cancel302;5.4реальная Google ручная приёмка остаётся открытой.

## 5. Итоговое review и проверка

- [x] 5.1 Один independent security review полного готового diff по state/PKCE/nonce/identity-link/password/session/recovery/privacy/races. Проверка: все findings тестов/lint/review одним списком владельцу до fixes; исправления только после согласования, повторять затронутые проверки, не создавать review/fix циклы.
- [x] 5.2 После review выполнить affected production backend/web builds и strict OpenSpec/diffcheck. Проверка: прежние scoped GREEN reuse; failed/changed checks повторяются только с названной причиной. Без local full suites/CI duplicate/отдельного эквивалентного typecheck/browser automation.
- [x] 5.3 Перед actual local migration сделать одну backup с реальной restore-проверкой, применить только additive migration и обновить устаревшие процессы с сохранением прежних mail/push/storage. Проверка: existing account/password/profile/session/content counts/invariants сохранены, ready и own API HTTP smoke; после ввода владельцем Google keys не объявлять отсутствующую конфигурацию рабочим OAuth. Backup раньше миграции не делать, actual .env не читать/менять без разрешения.
- [ ] 5.4 Владелец создаёт Google test OAuth client с fixed callback, настраивает секреты вне Git и принимает реальные new/returning/password-link/cancel/error/reload/logout/device/recovery-first-password сценарии. Проверка: записать фактический ответ и ограничения, fake provider tests не подменяют Google/manual acceptance. После onboarding уточнения сюда входит выбор username/resume/profile navigation; реальный login подтверждён, остальные сценарии не объявляются проверенными без ответа владельца. Push/PR отдельно.

## 6. Согласованный username onboarding27.12

Владелец «да давай» подтвердил сценарий/архитектуру и поэтапные commits; уточнение supersedes auto username→settings. Текущий план расширен, новый change/branch не создаётся.

- [x] 6.1 Schema0030/defaultfalse + new Google true; PG TDD schema/new profile/existing unaffected, generated snapshot сохранить не читать; focused schema commit.
- [x] 6.2 Username-only own mutation + private me boolean + DTO consumers/exact assertions; PG/HTTP TDD validation/unique/CSRF/actor/replay/concurrency/established and sessions contract, scoped lint; focused backend commit.
- [x] 6.3 Typed web adapter/MeResponse +6locale UsernameSetup hook/presentation + AppShell resume guard; test actor/busy/occupied/transient me retry/navigation/requiredflag, TS/MJS lint/SCSS Stylelint. Небольшие API и UI commits.
- [x] 6.4 Review только onboarding diff, единый findings packet владельцу до fixes, affected builds/strict validation после review, без повторения прежних OAuth suites.
- [x] 6.5 Одна verified backup перед0030, apply + точечно отметить текущий уже созданный Google profile владельца, проверить сохранность данных; обновить stale runtime/сохранитьGoogle keys/mail/push/storage; owner ручная приёмка отдельно.

Onboarding implementation commits:8397864 schema,4417cc8 backend,21f115c web state,e5fc76c UI. Review6.4 завершён с однойP2 shell/callback navigation race;владелец согласовал P2, actor/path-bound fix и delayed-navigation integrationtest выполнены (web8PASS/lint2).6.3закрыта;6.4builds/strict validation и6.5verifiedbackup0030/targetmark/runtime завершены28.12. Ручная приёмка username остаётся в5.4, отдельно от готовности runtime. Источник/предложение — docs/verification-history.md, последняя секция.

## Workflow follow-up

- Предпочтение100–200ручных строк на independently useful commit; source/tests/docs каждого шага вместе, generated snapshot/lockfile учитывать отдельно. Если логичный шаг больше — обосновать, не дробить ради числа commits и не копить несколько подсистем.
- Учебный порядок сохраняется: цель/поток/обоснование до кода → код → узкая проверка → commit при разрешении. Субагенты не нужны для формальных этапов; финальный security review независимый, максимум Sol/medium/fork none, без childagents.
- Карточка «В работе» при реализации, «Проверка» при PR; «Завершено» только по owner merge/приёмке. Archive отдельно после явного разрешения, частичный/configuration-blocked результат не закрывать.
