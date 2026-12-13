# Tasks

**Goal:** PR08 — приватный поиск и карточки ссылок.
**Architecture:** Nest endpoints; существующие session/access/context/jump. Web entities → features → widgets.
**Tech Stack:** PostgreSQL, NestJS, Node24, React, TanStack Query, Intlayer, SCSS modules; существующий sharp.
**Spec:** design.md, specs/message-search/spec.md, specs/message-link-previews/spec.md.
**Execution:** координатор сам, executing-plans при реализации. Карточка PVTI_lAHOBX6bH84BtX3zzhPOJyM; tasks/todo.md — только указатель/текущий шаг. Это план, не разрешение на commit/push/PR.

## Global Constraints

Ветка feat/messaging-search-link-previews от origin/main af27207. План принят; после уточнения владельца выполнять весь согласованный объём непрерывно, объяснения backend давать в progress updates. Ранее данное указание «комиты можно делать сразу по мере выполнения» сохраняется; push/PR отдельно. Ориентир10 небольших implementation commits,100..250 строк ручной реализации плюс нужные тесты на одну ответственность. При росте дробить по рабочей границе, не ради количества. Тесты писать вместе с поведением; во время разработки только необходимый узкий RED→GREEN сложной логики. Остальное — один итоговый scoped проход, успешное без причины не повторять. Review → единый список владельцу → fixes после согласования. Dependencies/env/CI/инфраструктура/архивы/runtime/копии вне scope.

## Review Focus

- Скрытый чат в общем/локальном поиске и hides до LIMIT → backend integration, шаги1–2.
- Edit/delete/actor switch во время search → client state, шаги3–5.
- IPv4-mapped IPv6, metadata ranges, mixed DNS/rebinding → policy/transport, шаги6–7.
- Изображение как обход SSRF или stale authorization → image integration, шаг9.
- Бесконечный/сжатый ответ и поздний callback → bounded fetch + client cancellation, шаги7,10.

## 1. Commit: search query and visibility

Files: backend/src/modules/messaging/messaging-search.{validation,service}.ts; backend/tests/messaging-search.integration.test.ts.
Interface: search(actorId,{q,conversationId?,cursor?}) → Page<SearchHit>; поля/bounds в design.md.

- [x] 1.1 Focused RED→GREEN: чужая история, personal hides, глобально скрытый/локально открытый скрытый чат, deleted, literal `%/_`, одинаковое время, cursor scope. Критерий — только доступные записи до LIMIT и стабильные20+1 страниц.
- [x] 1.2 Реализовать parameterized ILIKE, микросекундную границу и statement timeout. Без новой schema/dependency. Backend compile PASS; два integration cases PASS (пагинация и visibility), см. docs/verification-history.md. HTTP пока не подключён.
- [x] 1.3 Commit query/validation и тестов при наличии разрешения на Git-операцию; чужой web/AGENTS.md не stage.

## 2. Commit: search HTTP contract

Files: backend/src/modules/messaging/messaging-search.controller.ts, существующий messaging module, тот же integration suite, BFF.md.
Interface: GET /api/v1/messaging/search → Page<SearchHit>.

- [x] 2.1 Подключить session/expected-viewer/no-store, query allowlist,404 для чужого scope и limiter30/min. HTTP assertions401/409/400/404/429/200 и exact DTO shape; не расширять тесты на соседние сценарии.
- [x] 2.2 Обновить раздел BFF.md для search и commit; критерий — API/DTO/документация совпадают, прежние Message DTO/routes неизменны.

## 3. Commit: client search state

Files: web/src/entities/message/{model/types.ts,api/messagingApi.ts,index.ts}; web/src/features/messaging/model/{useMessageSearch.ts,searchState.ts}; web/tests/message-search-state.test.mjs.
Interface: searchMessages(actor,q,conversationId?,cursor?,signal?) → Page<SearchHit>; useMessageSearch(actor,query,conversationId?).

- [x] 3.1 Добавить abort/debounce300ms, actor/query/scope keys, gcTime0, pagination без старого placeholderData. Cases late query/actor switch/error/reset — старый ответ не заменяет актуальные результаты.
- [x] 3.2 Подключить invalidation на существующие edit/delete/hide/realtime события без изменения WS; тесты изменённого lifecycle и commit вместе с API/типами.

## 4. Commit: global search interface

Files: web/src/widgets/messenger/ui/{MessageSearch.tsx,Messenger.tsx,Messenger.module.scss}; web/src/entities/message/search.content.ts; docs/features/messaging.md.

- [x] 4.1 Встроить search в sidebar: loading/empty/error/retry/load more, безопасная подсветка, author/peer/date, Escape/keyboard и6 языков. Критерий — пустой ввод возвращает прежний список, folders/actions сохранены.
- [x] 4.2 Добавить owner manual checklist в feature doc и commit UI/локализации; browser automation не запускать.

## 5. Commit: local search and result navigation

Files: web/src/widgets/messenger/ui/{ConversationPanel.tsx,Messenger.tsx,MessageSearch.tsx}; web/src/features/messaging/model/searchState.ts; web/tests/{message-search-state,message-jump}.test.mjs.
Interface: locale URL conversationId+messageId → существующий context/jump, UUID validation.

- [x] 5.1 Добавить icon локального поиска и переход к результату; использовать context/highlight/return-to-latest, без циклической загрузки всей истории. Regression assertions для result outside latest page и недоступного anchor; поиск сам не отправляет read ACK.
- [x] 5.2 Обновить manual checklist local hidden/desktop/mobile/RTL/keyboard и commit; автоматизировать только изменённую pure navigation/state логику.

## 6. Commit: outbound URL and IP policy

Files: backend/src/modules/messaging/link-preview-policy.ts; backend/tests/link-preview-policy.test.ts.
Interface: assertPreviewUrl(input:string):URL; assertPublicAddress(address:string):void.

- [x] 6.1 Table-driven RED→GREEN public/private/reserved IPv4/IPv6/mapped, URL normalization, credentials/ports/schemes/local names/malformed IP. Реализовать fail-closed policy без network/dependency.
- [x] 6.2 Commit policy с тестами; критерий — запрещённые классы не проходят, реальную внутреннюю сеть не запрашиваем.

## 7. Commit: bounded preview transport

Files: backend/src/modules/messaging/link-preview-fetch.ts; backend/tests/link-preview-fetch.test.ts; docs/DECISIONS.md.
Interface: fetchPreviewResource(url,kind:'html'|'image') → {finalUrl,contentType,body:Buffer}; injectable DNS/connector.

- [x] 7.1 Проверка всех DNS records/pinned connection/TLS hostname, ручные redirects<=3,5sec total,512KiB HTML/2MiB image, reject compression, bounded concurrency. Focused RED→GREEN redirect/private,rebinding,mixed DNS,chunk overflow,timeout,abort,no cookies; mocks доказывают отсутствие connect к запрещённому IP.
- [x] 7.2 Записать security boundary/fallback в DECISIONS и commit; не делать реальный сетевой smoke вместо детерминированных fixtures.

## 8. Commit: metadata and authorized preview API

Files: backend/src/modules/messaging/{link-preview-metadata.ts,messaging-link-previews.service.ts,messaging-link-previews.controller.ts}; messaging module; backend/tests/{link-preview-metadata.test.ts,messaging-link-previews.integration.test.ts}; BFF.md.
Interface: GET message link-preview → {version,url,title,imagePath}|null; цель берётся из текущего текста.

- [x] 8.1 Ограниченное извлечение первой ссылки и HTML metadata: quotes/comments/entities/relative image URL/no script execution. Fixtures malformed/title/no metadata; fallback при неоднозначности. При росте объёма extractor — отдельный commit.
- [x] 8.2 Membership/live/hides/version до и после fetch, bounded actor cache/negative cache/in-flight, limiter. Integration foreign/hidden/deleted/edited/in-flight removal: cache не обходит authorization, произвольный URL API не принимает.
- [x] 8.3 Документировать exact metadata DTO в BFF.md и commit HTTP/cache с тестами.

## 9. Commit: safe preview images

Files: backend/src/modules/messaging/messaging-link-previews.{service,controller}.ts; backend/tests/messaging-link-previews.integration.test.ts; BFF.md.
Interface: GET link-preview/image?version=N → private no-store image/webp или контролируемая ошибка.

- [x] 9.1 Общий transport/policy для image, raster<=16MP/2MiB, sharp→WebP<=640x360, общий cache budget16MiB; reject SVG/animation. Тесты private redirect/oversize/unsupported/stale version/revoked access и отсутствие raw external src.
- [x] 9.2 Документировать media headers/fallback и commit; критерий — bounded response, session/expected-viewer применяются также к binary fetch.

## 10. Commit: links and preview cards

Files: web/src/entities/message/{model/messageLinks.ts,model/types.ts,api/messagingApi.ts,index.ts,links.content.ts}; web/src/features/messaging/model/useMessageLinkPreview.ts; web/src/widgets/messenger/ui/{MessageText.tsx,MessageLinkPreview.tsx,ConversationPanel.tsx,Messenger.module.scss}; web/tests/message-links.test.mjs; docs/{features/messaging.md,architecture.md,project-status.md}.

- [x] 10.1 Безопасный linkify HTTP(S), сохранение punctuation/переносов, target/rel, без dangerouslySetInnerHTML. Fixtures brackets/unicode/multiple links/unsafe schemes/XSS; text helper можно отдельным commit, если общий diff велик.
- [x] 10.2 Lazy first-link card и same-origin binary image через API с expected-viewer, objectURL cleanup, actor/version guards. Не использовать img без нужного auth header. Error →адрес/карточка без изображения; state tests stale response/invalidation/cleanup.
- [x] 10.3 Завершить responsive/RTL/keyboard/6 locales, docs actual state и focused commit; документация не утверждает ручную приёмку заранее.

## 11. Final verification and acceptance

- [x] 11.1 Один полный итоговый review task diff с фокусом SSRF/privacy/stale state; reviewer read-only без checks/delegation. Все findings одним списком с приоритетом/источником/исправлением владельцу, код по findings не менять до согласования.
- [x] 11.2 Один scoped проход: backend build, новые search/preview suites и затронутые exact contract assertions; новые web search/link tests; scoped ESLint/Stylelint. После review один production web build (включает types). Успешные RED→GREEN без изменения источника не дублировать; results в docs/verification-history.md.
- [x] 11.3 После согласованных fixes повторить только затронутые/упавшие проверки. Без full suites/browser automation/отдельного web typecheck/review циклов. Указать ограничения fixtures/сети.
- [ ] 11.4 Перед ручной приёмкой проверить версию backend без browser automation; устаревший локальный runtime обновлять по постоянному разрешению владельца. Ручная приёмка владельцем по feature checklist.
- [ ] 11.5 PR только после явного разрешения, карточка в Проверка; merge владельцем. Завершить карточку после merge и подтверждения критериев.

## Workflow follow-up

- Archive только после явной приёмки/merge и отдельного запроса; предыдущие change не архивировать в этой задаче.

Пакет6 findings исправлен после согласования владельца. Проверки PASS и ограничения — docs/verification-history.md; локальный runtime обновлён одним backend restart; ready200/search401 через backend+proxy, messenger200. Ручная приёмка/PR/merge не выполнены.
