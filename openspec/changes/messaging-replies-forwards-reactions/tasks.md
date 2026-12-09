# Tasks

PR04: PVTI_lAHOBX6bH84BtX3zzhPOJm4, «Ответы, пересылка и реакции», В работе. Ветка feat/messaging-replies-forwards-reactions от origin/main85f5174 создана по разрешению владельца. Текущий шаг в tasks/todo.md ссылается сюда; detailed plan один. Владелец одобрил design/реализацию/7 focused commits. По его уточнению никаких промежуточных tests/lint/build/review: сначала весь код, затем отдельная проверка ветки. По умолчанию root реализует сам, без research/implementation агентов; один итоговый independent review access/privacy/concurrency. Push/PR только после отдельного апрува владельца.

Статусы1–7 ниже обозначают готовность кода и написанных сценариев, а не успешное выполнение проверок. По прямому уточнению владельца все перечисленные там проверки отложены в8.2;8–9 остаются невыполненными. В процессе выполнялись только штатные Git hooks при разрешённых commits, ручных tests/lint/build/review не было.

## 1. Generated files и согласованный план — commit1

- [x] 1.1 Зафиксировать уже принятые `.gitattributes`/AGENTS/workflow изменения исключения Drizzle snapshots и этот plan. Проверка — existing git check-attr result: snapshot generated=true, SQL unspecified; OpenSpec strict validate. Не читать JSON/не запускать app checks для этих файлов, user web/AGENTS.md не включать.

## 2. Schema и reply backend — commit2

- [x] 2.1 Адресно найти всех Message/send/exact-shape consumers, добавить0019 context/forward metadata/reactions schema, preserving existing text/hash/version/receipts/notices. Обновить inventory/FK constraints и canonical DTO batch projections целиком, без N+1. Проверка — targeted upgrade/constraints и DTO assertions; generated snapshot содержимое не загружать в review.
- [x] 2.2 Реализовать reply send validation/idempotency и bounded actor-visible context endpoint с older/newer cursor scopes. Обновить BFF.md. Узкий TDD privacy/idempotency: same-conversation доступный anchor, foreign/hidden/deleted source, retry после изменения source, context cursor/no fake read. Авторить tests с кодом; общий contract suite запускать один раз после backend пакета, не на каждый commit.

## 3. Forward backend — commit3

- [x] 3.1 Транзакционная server-owned copy/attribution, участие source/target, source lock, original author по цепочке, target scoped retry и обычные receipt/notice/hints. Edit copy снимает public attribution, internal retry identity остаётся. Обновить API/DECISIONS. Проверка — focused forward cases: A/B/C privacy, chain, delete/hide/edit/retry/race/rollback, отсутствие source private links и лишних notices. Новые поля/контракты уже введены согласованно в2.1.

## 4. Reaction backend — commit4

- [x] 4.1 Native Node24 Unicode single emoji validator, идемпотентные PUT/DELETE participant reaction, batch summaries и paginated public reactors. Global deletion атомарно снимает reactions; self-hide не меняет peer state. Обновить API/docs и touched exact assertions. Проверка — modifiers/ZWJ/flags/keycaps/variation и negative strings/multiple/length; one actor PK, replacement/retry, auth/CSRF/expected-viewer, counts/list visibility/cursor, no extra notice и rollback без hint. Comments allowlist не расширять.

## 5. Reply UI/navigation — commit5

- [x] 5.1 Entity API/types, reply selection bar/draft attempt, quote/tombstones, loaded-source scroll/highlight и bounded context-window mode с older/newer/return-to-latest. Обновить six locales/manual checklist. Проверка — targeted client state/cache cases reply retry context/actor swap/compose preservation; visibility hook не читает данные от самого fetch. Keyboard/mobile/RTL owner QA, без browser automation.

## 6. Forward UI — commit6

- [x] 6.1 Выбор существующего чата с pagination/confirm, stable attempt/source/target при unknown result, public author card/ссылка и chain display. Reuse list state без competing mount tokens одного query key. Обновить feature docs/locales. Проверка — targeted selection/retry/late response/cache privacy cases, без потери composer и без private origin URL; actual keyboard/layout owner QA.

## 7. Reactions UI — commit7

- [x] 7.1 Переделать messaging picker: быстрые реакции над меню, «+» и lazy полный каталог emoji-picker-react@5.1.4 (явно разрешён 2026-12-09), поиск/категории/оттенки кожи, без ручного ввода. Сохранить badge/count/own choice, change/remove и reactors modal/pagination. Default comments поведение неизменно. Обновить six locales/current-state/manual docs. Проверка — targeted picker mode/state/canonical cache and actor isolation; scoped ESLint/Stylelint изменённых файлов. Не тестировать тривиальный JSX зеркалированием реализации.

## 8. Финальная интеграция и локальный runtime

- [x] 8.1 Один итоговый reviewer получает готовый diff без generated JSON, согласованный scope и имеющиеся результаты; проверяет только new access/privacy/concurrency/contracts, не повторяет tests/research. Сначала собрать все findings и ошибки проверок, показать владельцу; исправлять пакетом только после его согласования, затем только адресные regressions; повторный review не обязателен. Проверка — доказанные findings закрыты, пропуски названы.
- [x] 8.2 Один финальный минимальный набор после fixes, переиспользуя successful targeted tests. Backend build для runtime; web compile/typecheck не дублировать, полный CI не воспроизводить. Окружение сразу Node24/cwd/backend module paths/known permissions; failed preparation останавливает зависимый шаг. Каждому запуску отдельный лог. Проверка — actual results в verification-history, без утверждения owner acceptance.
- [ ] 8.3 Только после отдельного явного разрешения владельца на runtime: один verified private backup→0019→restart актуального backend; один targeted reply/context/forward/react API+WS smoke через web с cleanup временных fixtures. Web restart только при конкретной runtime необходимости с проверкой actual PID/cwd/command, не слепое удаление dev-lock. Проверка — рабочие маршруты/hints без вывода секретов; app/env/CI/infra не менять.

## 9. Приёмка и публикация

- [ ] 9.1 Владелец проверяет два аккаунта/вкладки и третий для пересылки: old quote jump/edit/delete/hide, forward chain/attribution, custom emoji/count/reactors, reconnect/account swap, keyboard/mobile/RTL/draft. Проверка — его явное подтверждение, не факт сборки.
- [ ] 9.2 После отдельного апрува владельца push/PR и карточка Проверка с URL; не публиковать раньше. Проверка — реально созданный PR.
- [ ] 9.3 Merge владельцем; его сообщение не перепроверять. Родитель полного messenger остаётся открытым, пока не выполнен весь объём.

## Workflow follow-up

- Archive только по отдельному разрешению после приёмки/merge/подтверждения критериев; не архивировать prior changes автоматически.

## Передача к отдельной проверке ветки

2026-12-08: реализация reply/context, forward/attribution, one Unicode reaction/counts/reactors, six locales, client cache/retry и optional shared picker mode написана;7 функциональных этапов фиксируются отдельными commits. Новая0019 с generated snapshot подготовлена, SQL/schema/journal source review scope; JSON содержимое в контекст не загружалось. По указанию владельца никаких промежуточных app tests/lint/build/independent review и миграции working DB. Новые tests только написаны; никаких PASS для PR04 не заявляется. Следующий этап8: единый адресный verification, затем local backup/migration/runtime smoke; ручная приёмка и push/PR отдельно.

2026-12-09: согласованный каталог реализован, проверка поведения и сборка отложены до этапа8. Package/lock diff ограничен одобренным пакетом и shipstyles.

2026-12-09: полное source review закончено; единый список P2 scroll/P3 docs показан владельцу и им согласован. Ранний context404 fix проверен, остальные замечания исправлены; последние адресные проверки scroll (3 regression cases, ESLint, web TypeScript) PASS. Backend integration32/32, web state19/19 + context1/1, lint/style и backend/web build PASS сохраняются. Runtime8.3 и ownerQA9.1 остаются открыты; дополнительные reviewer/full suites не нужны.
