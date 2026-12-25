# Tasks

Единственный план UI09, карточка PVTI_lAHOBX6bH84BtX3zzhRB1pM/[доска](https://github.com/users/Ilja-Prihach/projects/2), feat/ui-feed-viewer от4666d69. Последний запрос владельца заменяет CSS-only ограничения: полный reference feed + real data. Период popular/tags7days согласован. Архитектура и contracts/schema согласованы24.12; владелец отдельно разрешил выполнить все шаги подряд с подробными небольшими коммитами.25.12 согласован пакет исправлений по реальным снимкам. Cover заведён отдельной карточкой PVTI_lAHOBX6bH84BtX3zzhUybiI, без параллельной реализации. tasks/todo.md — краткий индекс, без второго подробного плана.

Предварительные source commits ea80d84/a776553/9acef60/f867027 сохраняются как основа; новый backend/frontend scope дополнительно реализован, проверен и reviewed. Объяснения request/data flow перед этапами сохранены; весь согласованный план и focused commits явно разрешены владельцем. Ручная приёмка остаётся отдельной.

## 1. Data and contracts

- [x] 1.1 По запросу владельца подготовить local demo data и проверить целостность/доступность:15users/45posts в7днях/60images/285likes/135comments/mutualfollows сprofile3. Проверка: SQL фактическиеcounts15/45/60/285/135,15following/15followers; existing public API200/12demoitems и imageGET200JPEG. P1 rollback-risk seed исправлен после отдельного ownerapproval до выполнения; чужие данные не менялись.
- [x] 1.2 Согласовать architecture/design contracts feed/recommendations/tags/search/save и смысл tabs до backend/schema/API кода; адресно найти DTO consumers/exact-shape/nested/privacy assertions. Проверка: конкретные paths/contracts утверждены владельцем, inventory отражён в существующих docs без копии плана; новыеdeps/env/infra не добавлены.

## 2. Feed, recommendations and tags backend

- [x] 2.1 TDD новых tab/7-day ranking/tag/visibility/cursor сценариев: падение → reuse существующих posts/follows/session primitives → успех. Проверка: for-you legacy behaviour/guest, following excludesown, popular sort/ties/window, ru/he duplicate tags, blocked/unverified visibility и invalid/changed cursor покрыты в целевом suite; не фильтровать клиентскую страницу.
- [x] 2.2 Добавить recommendations public DTO/cursor/self-follow exclusion и совместимость follow; обновить BFF.md/architecture/DECISIONS в этом этапе. Проверка: целевые cases actor/privatefields/follow refresh/pagination PASS, legacy endpoints не сломаны и новые routes толькоsame-origin Nest.

## 3. Search and saved backend

- [x] 3.1 TDD server search по public username/posts/tags с bounded q/limit/cursors и visibility. Проверка: literal query escaping, Unicode, guest/actor, no private fields, zero/error и multi-page cases проходят; обновлены API docs данного этапа.
- [x] 3.2 После согласования schema создать saved membership migration/API/actor-bound DTO и updated consumers. Перед реальной local migration одна verified backup; сейчас копии не создавать. Проверка: idempotent PUT/DELETE/owner isolation/CSRF/Expected-Viewer/post deletion и affected DTO contract suites PASS, old data совместимы; docs/mapping/privacy assertions обновлены вместе.

## 4. Full frontend composition

- [x] 4.1 Собрать feed header/search/3URLtabs/main/sidebar поreference1040/640/280 с compact recommendations/tags до infinite list; подключить server data и actor/query/tag scope. Проверка: настоящие requests/counts/empty/errors/retry/pagination и SSR actor-validation, без fake blocks; HomePage route flows сохраняются.
- [x] 4.2 Подключить recommendations follow/«Показать ещё», tagsfilter и SearchPage результаты вместоstub; новыеlabels6локалей. Проверка: запросы/abort/late actor suppression, profile/post/tag links и cache invalidation работают, stale results не остаются.
- [x] 4.3 Подключить share/save и FavoritesPage end-to-end, сохранив existing post actions/edit/comments/media. Проверка: reload membership/guest gates/error/pending, canonical link clipboard/native share, profile sharedviewer/Back/query/commentfocus; исправить известный P2 RTLdropdown clipping logical inset.
- [x] 4.4 Обновить current-state README/status/architecture/DECISIONS/BFF по факту каждого соответствующего этапа. Проверка: планы/реализация/приёмка различены, отсутствующий backend не выдан за готовый control, scope covers reference без молчаливых исключений.

## 5. Final review and acceptance

- [x] 5.1 Один итоговый независимый read-only review нового backend/privacy/data и общего UI diff, в рамках coordinator+2max бездетей. Проверка: все находки и проверки единым пакетом priority/source/fix владельцу до правок; старый UI-only review переиспользован только для неизменённого scope, без formal review loops.
- [x] 5.2 Финальные scoped lint/stylelint, affected contract suites и meaningful TDD integration results; personal-feed suite/целевые search/saved/discovery regressions по фактическому diff, strictOpenSpec/diffcheck. Проверка: успешные результаты неизменённого кода переиспользованы; нет full/admin/typecheck дубля CI и зеркальных CSS tests.
- [x] 5.3 После согласованных fixes один affected backend build и web production build, затем привести local runtime к актуальному source с прежними keys/storage. Проверка: зафиксированы exit/results и ограничения, backup только перед actualmigration, no restart current runtime/no rebuild loops.
- [x] 5.4 Получить actual safe screenshots обеих тем/3607681440 и сравнить каждый reference block на seeded multi-post данных. Проверка: вкладки/recommendations/tags/search/media/actions/viewer представлены, неправильная вкладка/empty-only screenshot не объявлены сходством; данные обезличены, blind OS keys не используются.
- [x] 5.5 Ручная приёмка владельцем: tabs/filtered pagination/recsfollow/tags/search/save-share/guest/accountswitch/401409/errors; feed→post→profile→back, comments/media/edit, light/dark/RTL/keyboard/shortscreen. Проверка: конкретный ответ владельца записан отдельно отHTTP/lint/build, непроверенные критерии открыты.

## Workflow follow-up

- Владелец24.12 одобрил architecture/design и явно подтвердил реализацию с подробными небольшими коммитами. Владелец отдельно разрешил выполнить все согласованные шаги подряд; объяснения перед backend этапами сохранены. Push/PR отдельно.
- Реализация, review, согласованные fixes, узкие проверки, сборки и актуальный local runtime завершены. Результат принят владельцем25.12; push/PR разрешены. Архивирование и закрытие карточки требуют merge владельцем.
- Push/PR отдельно; карточка «Проверка» после связанного PR, merge только владельцем и без перепроверки его сообщения.
- «Завершено»/archive после merge и подтверждения критериев, archive только отдельным разрешённым действием.

Результат25.12: backend contracts42/42 + public counter1/1, frontend31/31, touched ESLint/Stylelint и backend/web build PASS.0027 применена после одной backup с проверенным восстановлением; прежние counts сохранены. Backend74781/web74872 актуальны, mail/VAPID/storage сохранены. Feed6screenshots обеих тем/3607681440, direct multi-photo viewer1440light/360dark и search1440dark проверены визуально; root scrollWidth равен viewport. Доказательства/ограничения — docs/verification-history.md. Технические доказательства перечислены отдельно от подтверждения владельца25.12.

## 6. Approved visual correction25.12

- [x] 6.1 По реальным6screenshots исправить mobiletagchips/768panelstretch, author-time metadatafeedvariant и компактный локализованный PeopleCounter. Владелец одобрил пакет «да». Диагностика доказала404bothBFF/Nestcounter: восстановить существующий `{totalCount}` read contract видимых профилей без PII/schema; directsame-originclient, старый BFF не менять. Проверки: counterTDD, touchedlint/styles/frontregression, affectedbuild и повтор только изменённых screenshots.

## 7. Owner clarification25.12 — Instagram likes total

- [x] 7.1 Показать полный likesCount отдельной жирной строкой под actions в feed/viewer, включая0, не заменяя его namedsummary «и ещёN». API/mutations прежние. Проверки: real-component regression124/125/0 сlikername, scopedlint/style, affectedwebbuild и снимок изменённого блока; backend не повторять.

## 8. Owner follow-up25.12 — sticky discovery sidebar

- [x] 8.1 Закрепить desktop sidebar рекомендаций/тегов при прокрутке posts, с offset существующей шапки и внутренним scroll на коротком viewport; compact layout сохранить. Проверки: CSS-only scopedStylelint1PASS, фактическийscroll900px на1440×1100/600 — aside.top88px в обоих случаях, shortpanel496px и последнийtagдоступен; diffcheckPASS. Runtime актуален черезHMR, appbuild/backendtests/restart не нужны.

## 9. Owner follow-up25.12 — reverse-scroll feed toolbar

- [x] 9.1 Возвращать feedtitle/search/tabs при первом upwardscroll, скрывать вниз с12pxпорогом; focus поиска сохраняет доступ, actualheight учитывается sidebar, viewport/reducedmotion/cleanup поддержаны. Проверки: reducerTDD, affectedfrontendregression/lint/style, фактическийscroll1000→999 desktop/shorttag/mobile, affectedwebbuild; backend не менять.

Приёмка25.12: владелец сообщил «да проверил, открывай пр» после ea1091e. Текущий результат принят, push/PR разрешены; конкретные устройства/отдельные RTL/keyboard сценарии не перечислялись, их нельзя выдавать за отдельно подтверждённые. Merge и archive ещё не разрешены/не выполнены.
