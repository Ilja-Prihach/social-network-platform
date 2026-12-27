# История проверок

Результаты конкретных этапов сохраняются с датой, проверенной версией и ограничениями. Они не заменяют [текущий статус](project-status.md) и не означают повторный запуск всех проверок при последующих изменениях документации.

## 2026-12-05: исправление CI PR24

Запуск47523723329 упал по двум причинам: identity-schema ожидал старый список таблиц без user_follows; follows assertions прошли, но DROP DATABASE WITH(FORCE) завершал ещё закрывающиеся соединения и вызывал late uncaughtException после окончания теста. В schema inventory добавлена новая таблица. Follows teardown отслеживает client end для fixture/app pools, дожидается настоящего закрытия после Pool.end и удаляет БД без FORCE. Ошибки не подавляются, sleep/retry/CI rules не добавлялись.

Backend lint/build и один целевой прогон только двух упавших файлов PASS: follows11 + schema10 =21/21. Приложение/frontend/миграции/runtime не менялись, web/full suites повторно не запускались. Исправление публикуется в тот же PR; результат нового полного CI пока не заявляется. Владелец уже подтвердил ручную приёмку сценария подписок/уведомлений.

## 2026-12-05: follow-notifications и последнее правило повторной подписки

Владелец добавил уведомления в этот PR и уточнил: retry уже активного PUT без события; после отписки новый PUT даёт новое unread-уведомление, старая история/прочитанность сохраняются. Backend lint/build PASS. Targeted follows11/11, notifications REST7/7 и SSE9/9 —27/27 PASS в автоматически удалённых временных БД. Follows-тест сначала применяет миграции по0009, создаёт legacy like, затем применяет0010 и проверяет kind/post-like плюс сохранность snapshot/дат/readAt. Проверены recipient-only signal после видимого commit, отсутствие event при retry/unfollow, новая ID/unread после refollow, concurrent retries→одна запись/event, общий read-state, отсутствие orphan edge/event при отказе INSERT notification. Старые like/SSE/heartbeat/limits/REST regression прошли без изменений их правил. Начальные lint замечания к неиспользованным test assertions исправлены; успешные backend проверки после этого не дублировались.

Web lint0errors/12existing warnings и единственная build этого нового изменения (TypeScript включён) PASS. Узкий check настоящих formatter/header item/header callback/Alert PASS:6локалей, plain-text escaping/fallback, follow vs like icons и тот же neutral Alert. Изолированный loader для проверки clsx default-import скорректирован, повторён только этот source check; production code из-за loader не менялся. Read-only review существенных замечаний не нашло. Предыдущий useFollow/cache/menu результат commit7396611 переиспользован, browser automation/full suites/stylelint не запускались: нет SCSS изменений, UI принимает владелец.

0010 —3DDL-оператора плюс штатный полный schema snapshot, default post-like и2CHECK; follow actor/recipient unique не добавляется. После приватного backup0010 применена к рабочей локальной БД, backend ready, существующие данные сохранены. Более10файлов нужны для schema/migration artifacts, атомарной записи/shared event-module/REST type, общего UI formatter/локалей/icon, целевых regressions и актуальной документации. Списки/звуки не реализуются этим расширением; ручная приёмка и разрешение push/PR впереди.

## 2026-12-05: подписки, шаг2 — общий UI/кэш и локальная миграция

Web lint PASS:0errors/12existing warnings; одна production web build с TypeScript PASS. Узкий source-level check настоящего useFollow с QueryClient PASS: переключение target flags, сохранение реальных counts до GET, отмена/инвалидация только текущего actor, другие авторы/аккаунты не затронуты, поздние actor/target результаты подавляются, pending/self/guest rules, одинарное направление меню, CSRF/PUT/DELETE и ownerId/isFollowing mappers. Boundary mocks не равны browser acceptance.

Read-only review не нашло существенных функциональных замечаний. Добавлена очистка isFollowing в preview fallback при смене viewer (undefined для неизвестного нового состояния); после этой локальной правки прогнан только ESLint изменённого HomePage, PASS, полная сборка не повторялась. Первый вызов ESLint из корня не нашёл web config; команда повторена в web, правила не менялись. Код backend54554c7 не менялся, его lint/build/follows9/profiles6 переиспользованы. SCSS не менялся, stylelint/browser automation/full suites не запускались по предпочтению владельца.

Перед применением0009 сохранён приватный pg_dump рабочей локальной БД; миграция применена, backend перезапущен/ready, существующие данные не сбрасывались. Общий hook переиспользуется профилем и существующим post menu; профильная кнопка не показывается владельцу, counts берутся из backend GET. Списки — отдельная следующая карточка. Более10файлов нужны для общих API/hook/словаря, обязательного DTO/mapping ownerId/isFollowing через feed/profile/SSR, двух consumers и сохранения owner counters, маленькой правки account preview guard и актуальной документации. Ручная приёмка и разрешение push/PR ещё предстоят.

## 2026-12-05: подписки, шаг1 — связь/защищённые мутации/реальные DTO

Backend lint/build PASS. Новый follows HTTP9/9 и обновлённый profiles HTTP6/6 PASS на автоматически созданных/удалённых временных БД. Проверены session/Origin/CSRF/JSON/строгий body, self/invalid/missing/blocked/unverified target, directed one-way/reverse relations, PUT retry с сохранением даты, DELETE retry/чужие связи, реальные profile/own counts и viewer-specific post detail/global/profile feeds, guest false и отсутствие приватных IDs. Concurrent retries не дублируют строки; unique/check/FK работают независимо от API; искусственный отказ INSERT/DELETE откатывается, отвечает безопасной500 и не продлевает сессию. Недоступные counterpart accounts исключаются из counts без удаления связей. ERROR в журнале принудительных отказов ожидаем.

Read-only review не нашло существенных замечаний по SQL correlation/row locks/idempotency/privacy. Existing profiles exact DTO и own-profile baseline в sessions test дополнены реальными0 counts; полный sessions suite вручную не дублировался, собственный GET проверен новым follows-набором. Frontend/SCSS не менялись: web lint/build/stylelint/browser automation/full suites не запускались.

0009 сгенерирована штатным Drizzle: SQL добавляет одну таблицу/PK/CHECK/2FK/обратный индекс; snapshot — полный generated снимок схемы. База рабочего приложения/runtime не менялись,0009 пока только в test DB. Перед новым backend нужна миграция. Более10файлов нужны для schema+штатных migration artifacts, маленького service/shared SQL+existing controller/profile/post DTO/DI, целевого теста/обновления прежнего exact DTO и актуальной документации. Списки — отдельная карточка, UI подписок остаётся следующим учебным шагом; push/PR нет.

## 2026-12-05: чужой профиль, шаг2 — подключение существующего frontend

Web lint PASS:0errors/12existing warnings. Единственная production web build вне ограниченного окружения PASS, включая TypeScript; прежнее зависание сборки из PR22 не повторялось циклами. Узкий check текущих модулей PASS: SSR guest/401/404/500/own/foreign, post owner match для прямого postId; browser прямой endpoint/AbortSignal; SSR session:true; viewer-scoped key/initialData только нужного profileId, отклонение позднего ответа после смены UUID, перепроверка /me после401. Source-level check использовал реальные модули с управляемыми boundary mocks и QueryClient; это не browser acceptance.

Read-only review не нашло существенных замечаний по SSR/cache/viewer/owner controls/подмене postId и замене BFF. Backend не менялся: успешные lint/build/HTTP6/6 шага087426b переиспользованы. Сохранены header/grid/pagination/viewer, имя лайкнувшего передаётся и в профильный viewer. Repo consumer search после удаления profile BFF не нашёл старых profile URLs. Остальные BFF сохранены.

Локальный backend перезапущен и ready без миграций/сброса данных. Browser automation/full suites/stylelint не запускались: нет SCSS изменений, визуальную приёмку делает владелец. Более10файлов нужны для согласованной связки API/type/query, существующей SSR/client страницы и viewer mapping, удаления одного заменённого handler и актуальной документации. Ручная приёмка и разрешение push/PR ещё предстоят; карточка остаётся В работе.

## 2026-12-05: чужой профиль, шаг1 — защищённый GET

Backend lint/build и новый targeted profiles HTTP6/6 PASS на автоматически созданной/удалённой временной БД. Проверены guest/invalid/revoked/expired/blocked/unverified viewer401; точный разрешённый DTO своего/чужого профиля, реальные counts/нулевой count после удаления, no-avatar/avatar metadata без upload internals/private fields; no-store, отсутствие Set-Cookie/renewal; malformed/missing/blocked/unverified target404 в GET и прежнем HEAD. Искусственная недоступность posts даёт sanitized500 в GET, HEAD остаётся200 и пустым: существующий лёгкий маршрут не подменён новым GET. ERROR в журнале этого сценария ожидаем, ошибка создаётся тестом и устраняется в finally.

Самопроверка охватила session-before-target, выбор только разрешённых полей, общий visibility predicate, один запрос с реальным count, отсутствие fake relationship/платных полей. Existing own GET/PUT не менялись. Миграций/новых env/infra/deps нет; рабочая БД/runtime/frontend не менялись. Web checks/stylelint/browser automation/full suites не запускались: нет web/SCSS изменений, приёмку UI делает владелец после подключения frontend. Код/документация фиксируются одним backend-коммитом; новый экран не объявляется готовым, push/PR не выполнялись.

## 2026-12-05: подпись лайков под постом и ручная приёмка

Владелец подтвердил «проверил вроде все ок». Исправленная нейтральная всплывашка и подпись текущего этапа приняты; push/PR ещё не разрешён. Подпись общая для ленты/viewer: имя+число остальных с локализацией/Intl.PluralRules, нейтральный fallback при недоступном имени. Backend добавляет nullable likesUserName в прежний batch response без N+1, имени не нужен аватар; отдельный rank ненулевых аватаров сохраняет top3. Миграций/новых env/infra/deps/SCSS нет.

Backend lint/build и целевой posts API14/14 PASS: mutation/detail/feed/profile, имя пользователя без аватара, top3avatars после более нового лайка без аватара, изоляция viewer/отсутствие приватных IDs. Web lint0errors/12existing warnings и tsc --noEmit PASS. Узкий render-check настоящего PostLikesSummary PASS: named/remaining counts, RU0/1/2/5/11/21/22/25,6локалей и HTML-escaping username. Самопроверка охватила DTO→mapper→mutation/cache→оба UI, удалены только заменённые likesLabel translations. Неизменённые SSE результаты шага76d41ea переиспользованы. Web build повторно не запускалась после зафиксированного зависания предыдущей попытки; это ограничение сохранено, успешная production build текущей версии не заявляется. Browser automation/full suites/stylelint не запускались.

Local backend перезапущен и ready без миграции/сброса данных. Более10файлов нужны для backend response/window rank+целевого теста; web DTO/mappers/mutation и двух consumers; одного общего summary/словаря вместо двух «2Лайк»; актуальной документации.

## 2026-12-05: пропуск первого toast во время ready-fetch

Владелец сообщил: первый лайк специально созданного поста появился только в колокольчике. Узкий reproducer на текущем hook и настоящем TanStack QueryClient подтвердил: последовательный ready→changed работал, перекрывающиеся ready-fetch/changed теряли toast, принимая новую запись за baseline. Исправление передаёт post-commit notificationId в SSE, ставит ID в очередь до успешного REST refresh и показывает соответствующий toast один раз. ready/read-only payload остаётся пустым, текст/аккаунты/секреты в SSE не передаются. Таблицы/запросы/REST contract не менялись.

Regression PASS: initial-fetch/changed overlap доставляет один callback, повторный ID/read-only/reconnect/смена аккаунта не дублируют. Backend lint/build PASS; targeted SSE9/9 PASS на временной БД, включая точный payload/изоляцию/post-commit/rollback/read-only/limits/revocation. Web lint0errors/12existing warnings и tsc --noEmit PASS. Единственная web production build остановлена: более4мин без прогресса на Creating an optimized production build, процесс0%CPU; успешной сборкой это не считается, повтор не запускался. Browser automation/full suites/stylelint не запускались: нет SCSS изменений, приёмку делает владелец.

Локальный backend обновлён/ready без миграций/сброса данных. Старый процесс задержался в shutdown, затем завершился сам; принудительное завершение не выполнялось. Владелец может обновить страницу получателя и проверить новый чужой лайк. Более10файлов нужны для server ID signal/целевого SSE assertion, client parsing/очереди и согласованной документации. Ручная приёмка исправления предстоит, push не разрешён.

## 2026-12-05: нейтральное оформление notification-toast

По замечанию владельца зелёный success заменён отдельным notification-вариантом существующего Alert: тёмная карточка/рамка/сердечко, адаптивная ширина и перенос текста; прежние success/error и4сек сохранены. Web lint PASS:0errors/12existing warnings. Stylelint нашёл порядок селекторов close_button, он исправлен; повторён только изменённый SCSS, PASS. Самопроверка ограничена variant/стилями/местом вызова. Build/backend/browser automation не запускались: UI-правка, визуальную приёмку делает владелец. Подпись лайков под постом остаётся согласованным следующим шагом.

## 2026-12-05: приёмка SSE и расширение всплывашкой

Владелец подтвердил «все окей» после проверки двумя аккаунтами. Затем запросил всплывающее сообщение3–5сек и подпись с именем/количеством под постом. Первый дополнительный шаг переиспользует Alert4сек и разделяет ready/changed на клиенте; API/backend/SCSS не менялись. Web lint PASS:0errors/12existing warnings. Самопроверка охватила baseline/reconnect, повторный сигнал/read-only, account guard и cleanup. Новые browser automation/build/full suites не запускались: UI-only правка, приёмку делает владелец. Всплывашка ждёт ручной проверки, подпись под постом ещё не реализована, push не разрешён.

## 2026-12-04: уведомления/SSE, шаг4 — существующий колокольчик

Web lint: 0 ошибок, 12 существующих предупреждений. Production web build PASS после удаления заменённых BFF/socket handlers; после исправления concurrent-read callbacks узкий ESLint и финальная web build PASS. Read-only review выявило потерю per-call onError при одновременных mutations: исправлено через отдельный mutateAsync/catch и стабильный callback, повторное review замечание закрыло.

HTTP smoke через реальный same-origin Next rewrite PASS: ready, новый чужой like → changed → REST unread1, mark-as-read → changed → REST unread0. Временные два аккаунта/сессии/пост/уведомление удалены после проверки. Перед применением0008 сделана приватная резервная копия локальной БД; миграция применена, backend ready. Проверки persistence8/8, REST7/7 и SSE9/9 из шага3 переиспользованы: backend не менялся.

Browser automation и полные suites не запускались по предпочтению владельца; stylelint не нужен без SCSS изменений. Ручная приёмка владельца ещё предстоит, push/PR не выполнены. Более10файлов нужны для прямого API/UUID-cache/EventSource, подключения существующего header с локализацией, удаления пяти заменённых handlers/adapters и актуализации документации. Сценарий приёмки — [уведомления](features/notifications.md).

## 2026-12-04: уведомления/SSE, шаг3 — серверный поток

Backend lint/build PASS. Targeted persistence8/8 и REST7/7 PASS после изменения точек отправки сигналов; SSE9/9 PASS (HTTP stream + registry bounds). Проверены guard до SSE headers, ready/changed с пустыми payloads, recipient isolation, сигнал после видимого commit, отсутствие сигнала для self/retry/unlike/re-like и rollback, read-sync двух вкладок/без сигнала на повтор, ready+REST при переподключении,429 до SSE и возврат зарезервированного слота, глобальный cap/shutdown cleanup.

Реальная проверка heartbeat дождалась30сек и подтвердила закрытие отозванной сессии без изменения lastActiveAt/expiresAt. Узкое read-only review жизненного цикла/лимитов/авторизации/момента сигнала существенных замечаний не выявило. На первом SSE-прогоне assertion сравнивала Cache-Control целиком; Nest добавляет более строгие no-cache/must-revalidate/max-age=0. Assertion проверяет обязательные private/no-store/no-transform директивы; повторён только SSE-набор, успешные persistence/REST не дублировались.

Текущая версия Nest12.6.3 проверена по установленным definitions/source и актуальной документации: @SseSignal и maxPendingDataLength доступны. Новых зависимостей/миграций/env/infra нет. Рабочая БД/runtime/frontend не менялись; web checks/browser automation/full suites не запускались. Поток через same-origin Next rewrite и ручная UI-приёмка остаются шагом4. Более10файлов нужны для server stream/двух post-commit точек/DI, целевого теста и актуальной документации. Push/PR нет; после коммита пауза для вопросов владельца.

## 2026-12-04: уведомления/SSE, шаг2 — приватный REST API

Backend lint/build и новый targeted notifications-http7/7 PASS на автоматически созданной/удалённой БД. Проверены guest/invalid/expired/revoked/blocked session и private headers; PUT Origin/CSRF/content-type; отсутствие renewal из GET; own/foreign history и DTO без account IDs; snapshot с отсутствующим постом; cursor asc/desc/ties/microseconds и cursor после изменения read-state; global unread при isRead-фильтре; owner-only read/duplicate IDs/idempotent timestamp; strict limits/unknown fields/ambiguous query; откат всей отметки при искусственном отказе UPDATE и отсутствие внутренних деталей в ответе.

Сессии и HTTP helpers переиспользованы через локальный guard уведомлений без переделки существующих auth/post guards. Schema/like persistence и их предыдущие успешные проверки не повторялись: код этих шагов не менялся. Новая миграция не добавлялась, рабочая localDB/runtime/frontend не менялись. Web lint/build/stylelint/browser automation/full suites не запускались: нет frontend/SCSS изменений. Более10файлов нужны для контроллера/сервиса/guard/валидации и DI, одного целевого HTTP-набора, актуальной документации.

SSE и подключение колокольчика пока не реализованы. Учебный этап заканчивается коммитом и паузой для вопросов владельца; push/PR не выполнялись.

## 2026-12-04: уведомления/SSE, шаг1 — сохранение вместе с лайком

Backend lint/build PASS. Узкие наборы: identity schema10/10 и posts14/14 PASS; новый notifications8/8 PASS после уточнения проверки вложенной ошибки Drizzle. Проверены новый чужой like/recipient/unread/snapshot имени, self-like/повтор существующего like без уведомления, unlike/re-like без изменения даты/readAt, concurrent PUT без дубля, ограничения unique/self/read-date, rollback like+notification при искусственном отказе INSERT, сохранение нескольких исторических сообщений одного actor после удаления разных постов.

Первая проверка rollback ожидала текст ошибки непосредственно в Error.message; драйверная ошибка обёрнута Drizzle и находится в cause. Исправлена только assertion, затем повторён только notifications-набор; успешные schema/posts не дублировались. Тестовые БД создавались/удалялись изолированно. Рабочая локальная БД и frontend не менялись, миграция0008 к ней пока не применялась.

Реализованы только таблица и транзакционная запись. История/read-state HTTP, SSE и подключение готового колокольчика ещё впереди. Web lint/build/stylelint/browser automation/full suites не запускались: нет frontend/SCSS/API-route изменений этого шага. Более10файлов обусловлены schema/generated metadata, минимальным изменением like transaction и целевыми tests, обязательной актуализацией документации. Шаг не является ручной приёмкой всего сценария; push/PR не выполнялись.

## 2026-12-04: восстановление лайков постов

В feat/restore-post-likes backend lint/build и schema10/10 PASS. Миграция0007 хранит уникальную пару post/account и каскадно очищает likes после удаления поста; старые записи сохранены. Целевой posts HTTP-набор14/14 PASS: session/CSRF, идемпотентные PUT/DELETE, viewer-specific detail/global/profile feed и гостевое false, отсутствие renewal из чтения, реальные count/до3avatar URLs, без private identifiers, конкурентные like/unlike/delete и недоступный автор.

Web lint PASS0ошибок/12прежних warnings, production build PASS. После устранения запрещённой зависимости entity/profile→entity/user в типе account guard и нестабильного dependency массива проверены изменённые файлы и итоговый lint. Existing serverApi strict-session сохранён, optional-session используется только для публичных readers; /me memoization ограничена серверным render. SSR initialData и query keys разделены по UUID viewer. Дизайн/SCSS не менялись.

Review нашло2P2: preview исчезал при смене viewer, direct SSR viewer сохранял старые reactions после refetch. Исправлено: публичный preview сохраняется без старого личного isLiked; memoized viewer берёт актуальные reaction-поля совпавшего поста из существующего списка, сохраняя остальной SSR fallback. Финальный web build и узкий eslint PASS; повторное review исправлений без существенных замечаний. Дополнительный GET или общий cache framework не добавлялись.

Перед ручной приёмкой сохранена приватная резервная копия локальной БД, применена0007, backend перезапущен/ready, существующие аккаунты/публикации сохранены. Browser automation/full suites не запускались по предпочтению владельца. После замечания владельца исправлены SVG heart/heart-outline (в heart был конверт) и красный цвет активного лайка в двух controls; stylelint и узкий eslint sprite PASS. Backend и сборку для этой локальной SVG/SCSS-правки повторно не запускали. Ручная приёмка и разрешение push ещё ожидаются. Уведомления/SSE не реализованы в этой ветке и остаются следующим отдельным PR.

## 2026-12-04: восстановление аватара

В `feat/restore-profile-avatar` общие storage/normalization/metadata/worker переиспользованы из публикаций. Миграция0006 добавляет только nullable unique FK профиля на текущий файл. Backend lint/build PASS; schema9/9 и image14/14 подтвердили миграцию/FK/unique, защиту аватара от draft read/renew/render/delete, прикрепления к посту и cleanup даже при ошибочном expiry. Проверка журнала миграций вместо фиксированного6 использует фактическое число entries.

API/posts19/19 PASS до review. После исправления неопределённого COMMIT повторён только avatar API:9/9 PASS. Покрыты session/Origin/CSRF до multipart,10MiB/один file/запрет полей, настоящий JPEG/PNG/декодирование/квадрат512, DTO профиля и автора в ленте, публичная выдача только текущего доступного аватара, старые/blocked/unverified URLs404, изоляция владельца, rollback, потеря ответа после успешного COMMIT, retry unlink и concurrent replace/delete. В тесте конкуренции учитывается, что coalesced cleanup pass мог начаться до последнего commit: следующий проход видит новые expirations; отдельный worker не создавался. Ожидаемые ошибки искусственных отказов в логах не означают падение сценария.

Web lint0ошибок/12прежних warnings, production build PASS. После review узкий eslint трёх Image components и production build PASS: наши avatar URLs идут без дополнительного Next optimizer cache. Перенос формы сохраняет UI/crop; ошибка crop не заменяет результат исходником, mutation.data больше не перекрывает удалённый аватар, подтверждённое состояние обновляет query профиля без reset текстового черновика. Старый avatar BFF удалён после трассировки двух callers.

Перед ручной приёмкой сохранена приватная резервная копия локальной БД, применена0006, backend перезапущен и ready. Существующие аккаунты/публикации сохранены. Browser automation/full suites не запускались по предпочтению владельца; SCSS не менялся, stylelint не нужен. Ручная приёмка и разрешение push ещё ожидаются; CI локально не дублировался.

## 2026-12-04: редактирование и удаление постов

В `feat/edit-and-delete-posts` backend lint/build PASS; итоговый целевой posts integration11/11 в изолированной БД. Проверены сохранение описания и неизменность фото/location/createdAt, PUT session/CSRF/валидация и чужой доступ, DELETE session/CSRF/владелец, rollback при отказе БД, недоступность удалённых detail/images, запрет продления/повторной публикации истёкших фото, retry после отказа unlink и конкурентные edit/delete/create-retry. Ошибки в логах для искусственных отказов ожидаемы. После перевода cleanup в отдельный асинхронный запуск повторён только изменённый целевой набор.

Web lint:0 ошибок/12 прежних предупреждений; после локальной правки mutation дополнительно узкий eslint PASS. Production build PASS вне sandbox; первый ограниченный запуск остановлен после отсутствия прогресса. SCSS не менялся, stylelint не запускался. Узкое review нашло сохранение удалённого поста в кэше при отказе refetch; после подтверждённой mutation кэш теперь обновляется до сверки с сервером. Фронтенд сохраняет существующие формы/подтверждения и обработчики URL; старый PUT/DELETE BFF удалён после трассировки consumers.

Автоматизация браузера и полный backend suite не запускались по предпочтению владельца. Повторное review исправлений существенных замечаний не выявило. Локальный backend перезапущен с PUT/DELETE и ready, схема БД не менялась. Владелец подтвердил ручную приёмку и разрешил push: PR19 открыт, merge ещё ожидается. CI локально не дублировался.

## 2026-12-03: API создания и публичного просмотра постов

В `feat/create-and-view-posts` добавлены POST, публичные detail/image и global/profile cursor feeds. Backend lint и build прошли. Один новый posts integration —8/8 на автоматически созданной и удалённой БД: session/CSRF/поля/дубликаты IDs, чужие/expired/missing файлы и отсутствие частичного поста, искусственный отказ при снятии expiry откатывает post/links/metadata, порядок/публичный DTO/фото, конкурентное закрепление даёт ровно один успех, published-файлы переживают cleanup, cursor сохраняет PostgreSQL microseconds и стабильность при одинаковой дате, границы query/totalCount и скрытие блокированного владельца.

Компиляция до прогона выявила неподдерживаемые class-level Header и toReversed при текущем ES2022 target; исправлены в коде/тесте без ослабления TypeScript. Сессии, storage и существование профиля переиспользованы. Рабочая БД/frontend не менялись, web и старые тестовые наборы не повторялись. Это подтверждает backend API, но не пользовательскую публикацию: editor export/callers ещё следующие шаги.

## 2026-12-03: схема постов и защита закреплённых фото

В `feat/create-and-view-posts` от d73adb2 добавлены posts/post_images и миграция0005; expires_at существующих загрузок становится nullable. Backend lint/build прошли. Schema integration —9/9: сохранность существующих аккаунтов/профилей/загрузок при переходе0004→0005, повторное применение, числовой ID, описание, порядок, unique upload/position и FK. Image integration после исправления SQL-условия —11/11: закреплённые фото нельзя читать/продлевать/удалять как черновик, worker сохраняет файл и metadata даже при ошибочно оставшемся истёкшем сроке.

Первый общий прогон обнаружил некорректное выражение NOT EXISTS с ручным SQL; оно заменено подзапросом Drizzle, повторён только затронутый image integration. Тестовые БД создавались и удалялись автоматически. Рабочая БД, frontend и запущенное приложение не менялись; web/browser и неизменённые наборы не повторялись. Это подготовка схемы и хранения: post endpoints, публичное чтение и публикация результата редактора ещё не реализованы.

## 2026-12-03: подключение редактора и ревью загрузок

Существующие upload/delete/save/open draft подключены к image session API; сохранены редактор, crop/filter/description, навигация и остальные handlers. Web lint прошёл:0ошибок/12прежних warnings. Production web build прошёл вне sandbox; после трёх конкретных findings ревью повторены только eslint изменённых файлов и web build, оба PASS. Исправлены повторное появление импортированного legacy-черновика после discard, продолжение upload после смены аккаунта/unmount, перезапись ввода поздним draft response. Повторный read-only review этих исправлений новых P1/P2 не выявил.

Для существующего лимита20MiB обнаружен стандартный10MiB лимит Next proxy: файлы отправляются по одному с rollback успешных при ошибке, proxy ограничен21MiB с multipart-запасом. После приватной резервной копии локальная БД получила миграцию0004, backend перезапущен. Единственная целевая HTTP-проверка через реальный localhost:3000 proxy загрузила валидный JPEG больше10MiB, получила приватное превью и удалила тестовое фото; созданная сессия завершена. Рабочие аккаунты не сбрасывались.

Браузерные автопрогоны не запускались: UI-приёмку выполняет владелец. Проверяются выбор JPEG/PNG/WebP, удаление, save/reload draft и сохранение текста при недоступности фото. Создание самого поста и публикация crop/filter не объявлены реализованными. Backend22/22 и прежние успешные проверки этого кода повторно не запускались.

## 2026-12-03: срок черновика и очистка загрузок

Backend lint/build и один целевой прогон schema/image/session-http прошли22/22. Проверены GET без продления, JSON POST с CSRF, собственные действующие ID/пустой список/неверные ID/чужие и просроченные загрузки, skip-locked очистка, сохранение metadata после ошибки unlink и повтор, удаление старых неопознанных файлов при сохранении действующих. Worker проходит не больше50записей и100элементов каждого каталога за минуту, без перекрывающихся запусков; остановка ждёт активный проход.

При сверке готового UI найдена поддержка WebP: backend whitelist/декодирование и ещё не выпущенная миграция0004 приведены в соответствие. Проверка10фото теперь включает JPEG, PNG и WebP. Рабочая БД и frontend не изменялись, web/storage проверки предыдущего шага не повторялись. Этот этап ещё не подтверждает пользовательский сценарий редактора.

## 2026-12-03: защищённый image API, третий шаг

В `feat/post-image-uploads` добавлены session guard до multipart и POST/GET/DELETE image с приватными превью, владением, сроком доступа и очисткой ошибок batch. Backend lint/build прошли. Один целевой прогон `post-images.integration`, `session-http` и app smoke —12/12: реальные HTTP-запросы к отдельной автоматически созданной и удалённой БД, загрузка ровно10фото/порядок/DTO, авторизация до разбора повреждённого multipart, CSRF, чужой и просроченный доступ, oversized/parser limits, ошибка БД после обработки и отсутствие частичных файлов, удаление метаданных/файла. При проверке намеренной ошибки INSERT ожидаемый HTTP500 логируется без деталей исключения.

Рабочая БД, frontend, зависимости и инфраструктура не менялись. Успешные web lint/build предыдущего шага переиспользованы; полный backend-набор и браузерные прогоны не повторялись. Существующий JSON Content-Type контроль auth сохранён; только общая проверка Origin/CSRF выделена для multipart. Продление черновика, плановая очистка, публикация и подключение клиента ещё не подтверждены.

## 2026-12-03: файловое хранение фотографий, второй шаг

В `feat/post-image-uploads` добавлены `sharp` 0.35.5 как прямая backend-зависимость, `PostImageStorage`, нормализация JPEG/PNG и конфигурация постоянного каталога. Backend lint/build прошли; два целевых файла config/storage — 12/12. Проверены EXIF-поворот до удаления метаданных, прозрачность PNG, сохранность после повторного создания storage, идемпотентное удаление, отклонение traversal/повреждённых/слишком больших файлов, лимит пикселей и ограничение одновременной обработки. Новые проверки включены в существующий backend test script.

Web lint прошёл с 12 прежними предупреждениями. Первую web-сборку в sandbox остановили после отсутствия прогресса на компиляции; один повтор вне sandbox завершился успешно. Другие версии зависимостей сохранены, фактическое изменение lockfile — прямая зависимость и снятие optional для её цепочки. Frontend-код, рабочая БД, env-файлы и инфраструктура не менялись. HTTP-приём и права доступа, аварийная/30-дневная очистка ещё не реализованы; интеграционные и браузерные сценарии этим шагом не подтверждаются и повторно не запускались.

## 2026-12-03: схема загрузок фотографий, первый шаг

В `feat/post-image-uploads` от `776dd50` добавлены `post_image_uploads` и миграция0004. Backend lint и TypeScript build прошли. Один изменённый `identity-schema.integration.test` прошёл 8/8: миграции применяются и повторно запускаются на отдельной автоматически созданной и удалённой БД, существующие профили сохраняются; проверены владелец, JPEG/PNG, положительные размер/габариты, начальные 30 дней и возможность продления. Сравнение snapshot подтверждает, что существующие таблицы не изменились.

Рабочая БД, запущенное приложение и frontend не изменялись. Это подготовка метаданных: приём/хранение файлов, HTTP-права доступа, продление от сохранения черновика и очистка ещё не реализованы и этой проверкой не подтверждены. Web/build/browser и полный интеграционный набор повторно не запускались: шаг меняет только backend-схему и её проверку.

## 2026-11-29: публичная регистрация, PR №9

Проверена реализация [PR №9](https://github.com/Ilja-Prihach/social-network-platform/pull/9), включённая в main коммитом `bbd1c52`. Перенесённые из прежнего статуса результаты регистрации и предшествующих этапов:

В реализации PR №9 после чистого npm ci на Node.js 24 прошли 14 обычных backend-тестов и 18 интеграционных проверок с реальной PostgreSQL и локальным SMTP-приёмником. Проверены публичные ответы, транзакции, конкурентность, одноразовое подтверждение, resend, зашифрованный outbox, отказ SMTP и повторная доставка. Отдельно выполнен реальный браузерный сценарий web → Mailpit → кнопка подтверждения, включая отсутствие автоматического POST при открытии ссылки. Это локальная проверка; браузерный сценарий не включён в CI. Также прошли backend lint/typecheck/build, web lint/stylelint/build, проверка форматирования и diff; все тестовые базы и контейнеры удалены.

26–27 ноября установлены зависимости и проверен запуск web/admin, затем добавлены каркас NestJS, общий pg.Pool, Drizzle, health/ready и первая identity-миграция. Проверены HTTP 200 скомпилированного приложения, ready 503 при остановке БД и восстановление до 200, SIGTERM и отсутствие оставшихся соединений. Внутреннее создание аккаунта проверено на конфликты email и откат credentials. Линтеры, stylelint и production-сборки web/admin проходили на соответствующих этапах; существующие предупреждения `<img>` и устаревающих правил boundaries не отключались.

Изначальная установка сообщала о 28 уязвимостях; после обновлений audit показывал ноль. После добавления drizzle-kit появились четыре moderate-замечания в цепочке dev-инструментов esbuild без high/critical. На этапе PR №9 npm audit --audit-level=high снова прошёл: четыре moderate, без high/critical.

## 2026-11-29: окружение для ручной проверки владельцем

На том же коде регистрации поднято отдельное локальное окружение: PostgreSQL, Mailpit, NestJS и web с `API_URL` собственного backend. Применены миграции; `/ready` ответил 200. Пройден браузерный путь с восьмисимвольным паролем, письмом в Mailpit и явным подтверждением; повторный код отклонён. В новой локальной базе после прогона был один подтверждённый аккаунт и ноль сессий.

Окружение оставлено запущенным для владельца. Это результат запуска, а не гарантия доступности процессов после перезагрузки. Секреты и ссылки подтверждения в документацию не включаются. Повторяемая инструкция — на [странице регистрации](features/registration.md).

## 2026-11-29: актуализация документации, PR №10

В [PR №10](https://github.com/Ilja-Prihach/social-network-platform/pull/10) изменены только Markdown-документы: инструкции агентов и workflow, обзор/индекс/статус, архитектура и решение о постепенном отказе от BFF, история проверок и страница регистрации. Ранее описанные проверки приложения при этом повторно не запускались.

Прошли Prettier, проверка локальных ссылок и якорей во всех 12 изменённых Markdown-файлах, `git diff --check` и независимая сверка утверждений с кодом. При сверке восстановлена обязательная настройка `NEXT_PUBLIC_API_URL` для запуска admin; собственного GraphQL API это не добавляет. Runtime, конфигурация, зависимости и CI не менялись, поэтому lint/build приложения не повторялись.

## 2026-11-30: серверные сессии и первый перенос BFF

Backend-коммит `203f022` и web-коммит `d54e40a` в `feat/server-session-auth`. Прошли backend lint/typecheck/build, 20 обычных проверок и 31 интеграционная с реальной отдельной PostgreSQL. Первоначальный HTTP unit-тест не мог открыть порт в песочнице (EPERM); повторный запуск с разрешением локального порта прошёл 20/20.

Интеграционные проверки включают вход с единым отказом для неверного/неподтверждённого/blocked аккаунта, изменение credentials во время scrypt, отсутствие UPDATE в /me, суточное продление с оставшимся cooldown, параллельные login/renew/logout, отсутствие оживления отозванной сессии, cookie/CSRF и отказ БД при logout. Отдельно проверены compiled entrypoint, ready 503/health 200 при остановке БД, восстановление 200 и SIGTERM с нулём оставшихся соединений.

Web lint прошёл с 12 существовавшими предупреждениями. В изолированной worktree выполнены чистый npm ci на Node 24 и production-сборка с API_URL тестового backend; работающий dev-сервер не использовался как production-сборка. В Chrome пройдены регистрация через Mailpit и явное подтверждение, login/me, SSR reload, полный перезапуск с тем же профилем браузера, сохранение постоянной cookie, UUID-состояние неподключённого профиля, сетевой отказ logout без ложного выхода, успешный logout и отсутствие stale SSR, отказ /me после верного login без ложного успеха. Повторено по HTTPS через временный локальный TLS-прокси: __Host-session имеет Secure/HttpOnly/Lax, секрет отсутствует в JSON, document.cookie и браузерном storage. Старые auth/notification/socket-token запросы в этом сценарии не запускались.

В браузерном harness исправлены ожидания гидратации и использованы реальные CDP-клики: видимый SSR HTML ещё не гарантирует подключённые обработчики. После исправления HTTP- и HTTPS-сценарии прошли. Это локальная проверка с временным self-signed сертификатом, не проверка production-домена.

На 10 000 тестовых строк sessions EXPLAIN подтвердил использование sessions_token_unique для lookup секрета с проверкой аккаунта. Это подтверждение пути доступа, не нагрузочный benchmark и не измерение пропускной способности системы. Изолированные контейнеры/тома/серверы очищены. Рабочая локальная база сохранена; её backend перезапущен, новый /api/v1/auth/me доступен через web и отвечает 401 без сессии.

SCSS и admin/shared packages не менялись: stylelint и проверки admin повторно не запускались. Зависимости, lockfile, миграции и CI не менялись. Процессный limiter за текущим прокси видит общий IP; distributed rate limiting, доверенная proxy-топология, внешняя почта и production-развёртывание остаются отдельными задачами. Инструкция ручной проверки — [сессии](features/session-auth.md).

Публичные TypeScript-типы ответов дополнены коммитом `fe53f9f`; lint/typecheck backend повторно прошли. Это аннотации без изменения поведения; исходники проверенного production/browser web побайтово совпадают с текущей веткой.

## 2026-11-30: собственный профиль с коротким числовым ID

Backend `24e3fb8`, web `a5cf0c8` в `feat/own-profile-uuid` от слитого PR11 (`97b5d67`). Прошли backend lint/typecheck/build, 20 обычных и 35 интеграционных проверок с отдельной PostgreSQL. HTTP unit-тест первоначально получил sandbox EPERM при открытии порта; повтор с разрешением прошёл. Миграция `0002` проверена после двух прежних миграций с существующим профилем: UUID/username/createdAt сохраняются, publicId заполнен, повторное применение не меняет номер. Проверены конкурентная выдача номеров, unique/positive constraints, /me.profileId, HEAD200/404/401/no-store без приватного тела и без продления сессии, скрытые аккаунты, истёкшие/отозванные сессии, отказ БД без ложного404. Compiled backend также прошёл readiness outage/recovery и SIGTERM без оставшихся соединений.

Web lint: 0 ошибок, 12 прежних предупреждений; source-only TypeScript прошёл. В отдельной worktree выполнены чистый npm ci Node24 и backend/web production builds. Проверенная копия backend/web побайтово совпадает с исходниками ветки; работающий dev не использовался для production build.

В Chrome по HTTP проверены login, короткий адрес и оба alias, собственные username/email при SSR/reload, общий metadata безemail, HEAD через rewrite с пустым телом/no-store, чужой существующий профиль безemail в UI, настоящий document HTTP404 для отсутствующего/некорректного/UUID адреса, гостевой HTML безemail, ru/en, исходный и повторный отказ /me, серверный отказ backend с локализованной ошибкой вместо гостя/404, logout → Back/reload и смена аккаунта на прежнем адресе. Профильные документы не вызывают legacy profile/posts/notification APIs. На главной /ru после login/logout остаётся старый /api/public-user; главная вне scope.

В harness уточнены ожидания: английский является default locale и канонизируется без /en; текущий авторизованный viewer может получать собственный /me в SSR props общей AppShell. Проверка не запрещает это, но требует отсутствия чужогоemail в HTML/RSC, любогоemail в гостевом HTML и email в видимом чужом профиле/metadata. Ни межаккаунтной выдачи email, ни дефекта приложения этими первоначальными harness-ожиданиями не выявлено.

Независимый read-only review backend/web не нашёл блокирующих дефектов. Изолированные Chrome/Next/backend, контейнеры, том и сеть удалены после прогона. Это локальная HTTP-приёмка; HTTPS-cookie уже проверялась в PR11, текущая задача не меняла cookie/CSRF. Рабочая локальная БД и её backend этим прогоном не обновлялись.

Зависимости/lockfile, SCSS, admin/shared packages и CI не менялись; stylelint и admin-проверки повторно не запускались. Добавление identity-колонки блокирует profiles на время миграции: для большой production-БД нужен отдельный план применения. Правила применения — в [миграциях](../backend/migrations/README.md), пользовательская проверка — в [профиле](features/own-profile.md).

После изолированной приёмки обновлён ранее запущенный локальный проект владельца: сохранена частная pg_dump-копия, применена `0002`, сравнены прежние поля аккаунтов/профилей, backend корректно перезапущен. Для ручной проверки создан отдельный подтверждённый аккаунт через публичную регистрацию и Mailpit. Через live web прошли login/me, переход /my-profile на числовой адрес и HEAD404 отсутствующего номера; тестовая сессия завершена. Рабочие аккаунты сохранены, пароль/почтовые секреты и резервная копия не включены в Git.

## 2026-12-01: восстановление общей информации профиля

Ветка `feat/profile-general-information` от слитого по подтверждению владельца PR12. Этапы: `7fd407d` — поля существующей формы и миграция0003; `2486ea7` — GET своего профиля; `2005be6` — PUT/валидация; `b194eb9` — существующий web-экран и удаление его BFF. Локальные проверки запускались только после соответствующих изменений: backend lint/build,7schema/migration,7validation-unit и19HTTP/session проверок. Временные БД создавались и удалялись отдельно от рабочей базы. Проверены сохранение старых UUID/publicId/username/createdAt, календарная дата без сдвига timezone, доступ только к своему профилю, CSRF, unknownfields, очистка optional, уникальность и конкурентный конфликт username без частичной записи, отказ БД без ложного успеха и отсутствие записи/продления сессии.

Web lint/types прошли:0ошибок,12прежнихпредупреждений. Чистый npmci Node24 и production backend/web builds выполнены в отдельной worktree. В Chrome по HTTP пройдены Settings-кнопка→существующаяформа, чтение/сохранение/reload, обновление username в/me/своёмпрофиле, ru/en со стабильными кодами страны/города, календарь и ввод/очисткаDOB, очисткаlocation,409уusername с сохранениемdraft, failedPUT без ложногоуспеха, PUT204+GET503 с честным saved-but-refresh-failed, закрытые avatar/остальныевкладки без старых API, logoutBack/accountswitch. Успешные результаты неизменённой сборки использовались повторно; после конкретных правок проверялись только затронутые сценарии. После добавления подписи неверного форматаDOB повторены только web-build и targeted invalid/valid/clearDOB checkpoint.

По прямому запросу владельца перед PR выполнено отдельное review избыточности и переиспользования. Найден P2: временный background/me500 размонтировал форму и терял unsaved draft. Исправление сохраняет keyed-компонент прежнегоUUID смонтированным, скрывая его UI при ошибке; logout/другойUUID сбрасывает состояние. Убраны недостижимые avatar mutation/file/modal/crop подключения и собственный legacy decoder в create-post reader, который теперь используетgetMyProfile. Коммит `60e12fd`:4webфайла,33добавления/172удаления (net−139), без новых зависимостей/абстракций; сами avatar-файлы сохранены. Повторный review только этих правок не выявил новых замечаний.

Для review-правок прошли адресныйeslint, source-types, один web-only production rebuild без повторногоnpmci/backendтестов и узкий Chrome-checkpoint: реальное переключение вкладки hidden/visible→background/me500→recovery сохраняет несохранённый draft без PUT; disabledavatar не создаёт fileinput/API; create читает тотже directprofile через общийклиент; logoutBack/accountswitch не возвращают чужие черновики. Итоговый runtime соответствует проверенной копии. Свои Chrome/Next/backend и контейнеры/тома/сети после прогонов очищены. Проверка локальная HTTP; cookie/HTTPS уже проверялись в PR11 и здесь не менялись.

Рабочее локальное окружение обновлено после частнойpg_dump-копии:0003применена,backendперезапущен,идентификаторы сохранены,GETownprofile/settingspage200. Значения профиля пользователя автоматически не редактировались. Секреты и backup внеGit. SCSS/admin/deps/env/CI не менялись; их локальные повторные проверки не запускались. Добавление колонок/constraints требует блокировкиprofiles, для большойproductionБД нужен план применения. Контракт — [BFF](../BFF.md), пользовательская проверка — [профиль](features/own-profile.md), применениеSQL — [миграции](../backend/migrations/README.md).

## 2026-12-01: блокировка аудита PR №13

CI [46713405183](https://github.com/Ilja-Prihach/social-network-platform/actions/runs/46713405183) остановился на `npm audit` до линтеров и тестов: critical в `cross-spawn@7.0.6`. После разрешения владельца lockfile точечно обновлён до `7.1.2` (только version/resolved/integrity). В изолированной копии выполнен чистый `npm ci`; на Node.js 24.18.0 с установленной исправленной версией прошли web/admin lint и production web build. Web сохраняет 12 прежних предупреждений. Backend и браузерные сценарии не повторялись: код приложения не менялся.

Повторный аудит lockfile подтвердил устранение cross-spawn, но выявил high в `ws@8.21.3` через engine.io-client/socket.io-client. Исправленная ws 8.23.0 выходит за диапазон `~8.21.0` актуального engine.io-client 6.6.8; force-откат Socket.IO не применялся. На этом этапе аудит ещё не был пройден; обновление ws согласовано владельцем следующим шагом. Четыре прежних moderate в dev-цепочке drizzle-kit/esbuild остаются.

После согласования добавлен корневой override `engine.io-client → ws@8.23.0`; версии Socket.IO/Engine.IO сохранены. Lockfile обновлён по официальным registry-метаданным ws (version/resolved/integrity), поскольку npm оставлял старую запись при пересчёте. Чистый `npm ci` в изолированной копии прошёл; установленная ws —8.23.0. На Node.js24 прошли web lint (0ошибок,12прежнихпредупреждений), production web build и реальное локальное Engine.IO WebSocket-подключение: handshake, обмен сообщением, закрытие. `npm audit --package-lock-only --audit-level=high` завершился0: только4прежнихmoderate, безhigh/critical. `npm ls ws` при этом помечает исходный диапазон Engine.IO как invalid; чистая установка и runtime-проверка пройдены, override намеренно выходит за этот диапазон. Неизменённые backend/миграционные/полные браузерные проверки не повторялись. Результат нового GitHub CI фиксируется отдельно.

## 2026-12-01: описание собственного профиля

Ветка `feat/own-profile-description` от подтверждённого владельцем merge PR13 (`07b5a7d`): восстановлен только вывод сохранённого непустого «О себе» в OwnProfile. Чтение профиля вынесено из контроллера настроек в общий hook с прежним UUID-ключом кеша, проверкой profileId и защитой позднего 401; сохранение инвалидирует тот же ключ.

На Node24 прошли web lint (0ошибок,12прежнихпредупреждений), production web build и узкая Chrome-приёмка: исходное описание, Save → SPA Back, обычный текст вместо HTML, reload, очистка, GET503 без выхода, чужая страница без запроса своего профиля, HTTP404 отсутствующего ID, logout/Back и смена аккаунта без прежнего описания. Временная БД/контейнер/браузер удалены. При подготовке проверки исправлены только QA-окружение (API_URL сборки) и селектор существующего поля «Обо мне»; код приложения из-за них не менялся. Итоговый review проверил границы слоёв, общий кеш, owner-gate и отсутствие смежных возможностей. Backend/миграционные и полный прежний браузерный набор не повторялись; API, БД, BFF, зависимости и стили не менялись. Результат GitHub CI учитывается отдельно.

## 2026-12-02: полный сценарий вкладки «Устройства»

Ветка `feat/active-sessions-list`: метаданные d42de40, чтение85c8cf1, правило сохранения frontend3f0d8ef, отзыв99a293a и подключение готовой вкладки. Backend lint/build и25session-интеграций с реальной изолированной PostgreSQL прошли: owner/UUID/current, весь список130others, CSRF/Origin, one/all/idempotency, invalid/revoked/expired/blocked/unverified, no-store/DBfailure, GETбеззаписи и гонка отзыва actor. После precondition X-Session-Id пройден целевой повтор, не весь backend-набор.

Web lint:0ошибок/12прежнихпредупреждений; productionbuild Node24 с явно заданным API_URL. Chrome подтвердил исходные карточки/current, отказ DELETE без потери входов, bulk с сохранением текущего и401остальныхcookies, single с401targetcookie, ошибку GET после успешного отзыва, сброс прошлой ошибки после успеха, logoutBack/accountswitch, прямойAPI без legacyBFF и закрытость unrelatedвкладок. Тестовые ресурсы удалены. Ранее read-only checkpoint отдельно проверял одинаковыеIP/UA/nullметаданные; его отменённый браузером late401 не выдаётся за доставленный ответ.

Два read-only review проверили backend и сохранение frontend. Закрыты замечания о ложном204 при потере авторизации, несброшенной ошибке предыдущего действия и распознавании неизвестногоUA. Добавлена защита staleDELETE между вкладками по ожидаемому UUIDcurrent, проверена серверным409. Готовые карточки/кнопки сохранены; клиент менялся только для API/CSRF/UUID/authcache, обработки ошибок и корректного вывода метаданных. Backend/миграционные/полные прежние browserнаборы не повторялись после изменения только web. Нет миграций/новых зависимостей/CI/infra/стилей. Результат GitHubCI учитывается отдельно.

## 2026-12-02: возвращение исходного frontend профиля

Ветка `fix/restore-profile-interface` возвращает сохранённые ProfileHeader и ProfileDetailsPageClient: grid, viewer, клавиатуру, догрузку и URL `postId`/`from=home`. Username/aboutMe — из действующего owner API, неизвестные counters — `—`, аватар без URL — нейтральная иконка. Ошибки данных шапки и постов локальны; общий PublicProfile DTO не ослаблен. Владельца определяет me.profileId; ownerId выбранного публичного поста сохраняется в mapper, свой URL не даёт прав на чужой пост.

Web lint прошёл: 0 ошибок, 12 прежних предупреждений; production build и stylelint прошли на соответствующих изменениях. Read-only review исправил размонтирование страницы при ошибке header. При восстановлении viewer обнаружены прежние CSS-проблемы: крестик вне обрезающего контейнера на узком экране и неверные слои. Крестик перенесён внутрь на narrow viewport, слои viewer/confirm/alert разделены (1000/1001/1002); исправления проверены review. Разметка и action handlers сохранены, ни одного файла frontend не удалено.

Узкие browser checkpoints подтвердили реальный header, placeholders counters/avatar, settings/Back и локальные ошибки. Fixtures использовались только в изолированном тесте для сохранённых grid/infinite loading/keyboard/owner menu; полная приёмка viewer закрытия не завершена. Владелец остановил browser/rebuild циклы и взял ручную проверку на себя. Новых прогонов не запускали; готовность backend постов/медиа и полной ручной приёмки не заявляется. Backend/миграции/зависимости/infra не менялись. Временные тестовые ресурсы удалены.

Владелец вручную подтвердил видимый профиль: исходная шапка/расположение блоков, username/описание, нейтральный аватар, `—` счётчики, локальная ошибка публикаций, переход в настройки и возврат. Действия постов/viewer в эту ручную приёмку не входили из-за отсутствующего API. Backend постов, загрузка изображений и новые зависимости не входят в этот PR.

## 2026-12-04: серверная обработка фото публикации

В feat/create-and-view-posts backend lint/build PASS. Один целевой прогон post-image-storage, post-images.integration и posts.integration:27/27 PASS. Проверены все девять фильтров, размеры crop/zoom, alpha и сохранность исходного файла, приватность render/валидация настроек, атомарное создание, публичные reads, курсоры и точный повтор/гонка без дубля. Ошибки БД/cleanup в логах — ожидаемые инъекции отказа из тестов. Рабочая БД и ручная UI-приёмка этим прогоном не проверялись.

## 2026-12-04: подключение редактора и лент

Web lint PASS (0ошибок,12предупреждений), stylelint PASS, production build PASS. Узкое read-only review server render/retry и frontend flow/геометрии не выявило существенных P1/P2. Изменения >10файлов нужны по связанным областям: API-транспорт/удаление трёх заменённых BFF, editor/draft/preview, readers/counter и актуальная документация. Backend миграция0005 применена локально после приватного pg_dump; перезапущенный backend ready. Владелец выполняет ручную приёмку; UI-успех, push и открытый PR не заявляются.


## 2026-12-05 — списки подписок, backend

Ветка feat/profile-follow-lists от b9133f5 после подтверждённого владельцем merge PR24. Защищённые GET followers/following, безопасный DTO, размер20/max50, курсор (точное время связи + публичный номер). Backend lint/build PASS; единственный необходимый integration-файл follows —13/13 PASS во временной БД. Проверены доступ/параметры/404, приватность/no-store/no-renewal, обе стороны связи, пустой список, одинаковые даты/микросекунды, удаление курсорной связи, добавление новых и скрытие недоступных участников; существующие mutation/notification проверки сохранены. Первый запуск теста заблокирован sandbox EPERM до подключения, разрешённый запуск успешен. Frontend и ручная приёмка этого этапа ещё не выполнены. Рабочая БД/миграции не менялись.


## 2026-12-05 — списки подписок, frontend и ревью

Существующие счётчики открывают ProfileFollowList с реальными ссылками/аватарами, страницами20, догрузкой, обновлением и локальными состояниями. Использованы Button/Icon/оформление модалки; native dialog управляет фокусом/Escape. Web lint PASS (0errors,12existing warnings), stylelint PASS, production build/TypeScript PASS — по одному запуску. Браузер/полный backend suite не запускались: ручную приёмку выполняет владелец, backend13/13 уже проверен без последующих изменений. Read-only review backend/frontend нашло переопределение позиции native dialog общим modal style; локальный :modal селектор с fixed/inset исправлен и проверен узким stylelint. Других конкретных замечаний нет. Ограничение — сортировка по времени не покрыта отдельным индексом, нагрузочная проверка не выполнялась. Запросы/DTO не раскрывают внутренние ID и не продлевают сессию; env/infra/схема/пакеты не менялись. Ручная приёмка и публикация PR ещё предстоят.


## 2026-12-05 — коррекция списков: отдельные страницы

Владелец отклонил модальное представление69e8547. В той же ветке добавлены /profile/:id/followers и /following (один route с проверкой kind), SSR auth/404/noindex через существующие helpers, page-level UI с навигацией/владельцем/счётчиками/адаптивными строками. Курсорная загрузка, состояния, локали, account guards перенесены; исходный профиль/viewer/follow сохранён. Удалён только заменённый modal component/styles с единственным consumer ProfileMeta, словарь перенесён к странице и дополнен навигацией.

Новая web lint PASS (0errors/12existing warnings), stylelint PASS, production build/TypeScript PASS; route появился в build manifest. По одному запуску, browser automation/скриншоты не выполнялись — визуальную приёмку делает владелец. Backend не менялся, результаты13/13 и backend lint/build переиспользованы; CI не дублировали. Итоговое read-only review не нашло блокирующих замечаний; отмечен60сек кеш counters, поэтому только страница списков передаёт staleTime0 в общий query hook (остальные callers сохраняют60сек). Это актуализирует counters при входе и не добавляет эффектов с дублирующими refetch. После точечной правки выполнены узкий ESLint и TypeScript без повторной сборки; новая ручная приёмка и push/PR ещё предстоят.


## 2026-12-05 — удаление избыточного обновления перед PR

По запросу владельца удалены отдельная кнопка обновления и её неиспользуемые переводы; повтор после ошибки сохранён. Узкий ESLint двух изменённых файлов и git diff --check PASS. Стили/API/backend не менялись; предыдущие build/types/stylelint/HTTP результаты переиспользованы, повторная сборка и browser automation не запускались. Владелец разрешил push и открытие PR.


## 2026-12-05 — комментарии, backend + notification/SSE

feat/restore-post-comments:0011/schema с штатным snapshot, guest GET/auth POST,2000Unicode points, cursor/real counts, actor/requestId retry and payload conflict, atomic foreign-comment notification and post-commit existing SSE. Backend lint/build PASS; feature HTTP/SSE9/9 PASS, schema inventory10/10 PASS (новая таблица учтена). Проверены реальные ready/changed и private REST, retry/concurrent duplicates, self/2000emoji/invalid2001, metadata/count visibility, old like/follow/read-state сохранность миграции, unchanged like dedup, notification failure rollback/no signal, post-delete cascade/history и отсутствие session renewal. Review без конкретных blockers; отдельная гонка create-vs-delete/block не тестировалась, код использует share locks.

Первый feature-запуск нашёл ambiguous id во вложенном count: ORM single-table projection снимал квалификацию колонок. Исправлен параметризованный SELECT для count; повторены только feature9/9 и narrow lint/build изменённого service. Успешный schema10/10 не повторялся. Рабочая БД/runtime/frontend ещё не менялись; ручная приёмка/публикация впереди. Большой0011 snapshot сгенерирован Drizzle штатно.


## 2026-12-05 — comments frontend и ревью

Подключены формы/real count/DTO/SSR, последние20 + предыдущие, guest-readable home-viewer с URL и возвратом к смонтированной ленте, neutral post-comment toast/bell6локалей. Web lint0errors/12old warnings PASS, stylelint PASS + narrow styles для нового home viewer/scroll PASS. Первая production сборка нашла nullable params/pathname в совместимых Next types; исправлено, повтор failed build PASS. После финальных небольших cache/empty-param исправлений узкие ESLint и tsc --noEmit PASS, сборку повторно не дублировали.

Read-only review выявило: broad cancellation мог отменить первичную загрузку другого профиля (ограничено кешами с целевым postId); новый comment мог оставаться ниже scroll-области (однократный переход к submittedId после reread); отдельный home detail cache не обновлял Follow (включён в существующий useFollow); пустой postId паузил ленту без окна (попадает в invalid state). Замечания исправлены. Ручная/визуальная приёмка, Back/scroll в реальном браузере и UI SSE-toast ещё не подтверждены владельцем; автоматический браузер/скриншоты/full suites не запускались по его предпочтению. Backend9/9 +schema10/10 неизменны, не повторялись.

Локальная0011 применена после приватного pg_dump backup, backend перезапущен/ready; прежние аккаунты/данные сохранены. Это проверка запуска, не browser acceptance.

Новый home detail cache также подключён к usePostLike: отмена старого GET и запись подтверждённой реакции сохраняют уже работающие лайки при новом способе открытия. Узкие ESLint и tsc PASS, build не повторяли. Объём frontend-этапа45файлов:37web (API/types/DTO forwarding, общий comments handler/list, исходные две формы, home viewer/back и existing notification/follow/like integration),8связанных docs. Backend13файлов с migrations/tests уже в отдельном коммите; штатный snapshot1631строк составляет основную генерацию.


## 2026-12-06 — comment actions, backend

feat/edit-delete-post-comments от main1b72e3c после owner mergePR26.0012/schema immutable hash+deleted marker/clear text, same guard PUT/DELETE/roles, shared validation/count/row-lock transaction. Backend lint/build PASS; feature10/10 +schema10/10 PASS. Existing comments UTF8 hash backfill и preservation проверены, edit2000Unicode/unknown fields/Origin/session/CSRF/foreign rights, current resource on original POST retry, conflict on changed payload, owner-only moderation, repeated delete/marker timestamp/empty body/cursor по deleted/последний count0/history/no renewal проходят.

Review нашло отсутствие author visibility в target lookup mutation; добавлены accounts join/filter и blocked/unverified tests, повторены только feature10/10 и узкий lint/build. Успешный schema10/10 не повторялся. UI/runtime/рабочая0012 ещё не менялись; ручная приёмка/публикация впереди, replies/reactions не реализовывались.


## 2026-12-06 — comment actions frontend/review/local runtime

Подключены entity PUT/DELETE, ⋯/inline editor/shared confirm, server counts и targeted cache patch. Shared commentCache используется create/edit/delete; common mutation scope сериализует записи в одном post/actor. Web lint0errors/12old warnings, production build/TypeScript и stylelint PASS одним запуском.

Review нашло empty-positive окно без старого nextCursor (добавлен guarded latest20 reread) и cancellation initial detail without data (дожидаемся initial read перед patch, unrelated feeds не отменяем). После двух правок narrow ESLint +tsc PASS; build повторно не дублировали. Владелец отклонил голое оформление действий, меню/editor доработаны локально: иконки/danger/hierarchy Save-Cancel/счётчик. Narrow ESLint прошёл; stylelint нашёл только порядок specificity, исправлен и narrow stylelint PASS. Новая визуальная приёмка не заявляется.

0012 после приватного pg_dump backup применена локально, backend перезапущен/ready, прежние comments и аккаунты сохранены. Backendfeature10/10 +schema10/10 неизменны после frontend, не повторялись. Browser automation/скриншоты/full suites не запускались по предпочтению владельца; ручные права/вид меню/ошибки/переходы проверяет владелец перед push.


## 2026-12-06 — replies, шаг хранения

feat/post-comment-replies от main52bd93d после подтверждённого владельцем mergePR27.0013 добавляет rootId/replyToId/self-FK/pair-and-not-self CHECK/thread index, nullable notification commentId с SET NULL и kind:comment-reply. Backend notification DTO/fallback принимает kind, но его создание ещё не подключено; API/UI ответов не реализованы.

Backend lint/build PASS; существующий comments feature10/10 PASS (миграция сохраняет UTF8 text/hash/date, старые notifications/read-state, новые ссылки NULL). Schema11/11 PASS: корень/ответ/ответ на ответ, неполные/self/dangling links, удалённый root сохраняет replies, удаление всего поста очищает comments и обе notification ссылки, сохраняя историю. Тест выявил преждевременную FK-проверку на двойном каскаде: scoped ALTER CONSTRAINT делает notification comment FK deferred. Повторён только schema набор; явный SET CONSTRAINTS IMMEDIATE после каскада проверяет целостность, последующая dangling-ссылка запрещена. После дополнения теста узкий ESLint/build PASS.

Штатный snapshot сохранён без ручных изменений; явная deferrability добавлена только в SQL, так как Drizzle её не моделирует. Объём13файлов:7backend (schema/DTO, два теста, SQL/journal/snapshot),6docs (контракт/архитектура/решение/индекс/статус/проверки). Рабочая БД без0013, сервер не перезапускался, браузер/full suites/CI не запускались.


Replies API: backend build и точечный ESLint PASS; comments/replies feature11/11 PASS. Проверены root/reply-to-reply, target другого поста, поддельный root, guest/CSRF/2000, target-bound retry после edit, hidden/deleted root без утечки, сохранность детей и cursor после удаления, отсутствие прав root author на чужой reply. Исправлено преобразование raw SQL timestamp в Date, повторён только feature. Schema11/11 не повторяли. Reply notifications/UI/local0013 пока не подключены.


Replies notifications: backend build/узкий ESLint PASS, feature12/12 PASS. Реальный HTTP SSE ready/changed содержит committed notificationId, recipient actual target (включая reply-to-reply), own/retry без дублей; notification failure откатывает reply и не сигналит. Post cascade сохраняет read-state и обнуляет ссылки. Frontend notification kind/formatter/bell/toast6локалей: узкие ESLint и tsc PASS, финальная web-сборка после подключения веток. Неизменённый транспорт/heartbeat/schema не гоняли заново.


Replies UI чтения: entity DTO/API, нейтральный anchor, actor/post/root-scoped infinite query, раскрытие и предыдущие ответы, общий row/editor/delete и canonical root/count cache подключены. Точечные ESLint/tsc/stylelint PASS; финальная lint/build после composer. Owner visual acceptance ещё не выполнялась; новый экран/вторая система edit-delete не добавлены. Изменения сгруппированы по entity API/types, comments renderer/cache/локали/стили и guide/history.


## 2026-12-06 — replies, отправка и итоговое review

Existing composer переведён в target-bound reply mode с адресатом/отменой/фокусом; успех раскрывает только нужную ветку, перечитывает её и обновляет server root/count без reset загруженных корней. Черновик/ключ сохраняются при error и не очищаются поздним success после изменения текста/адресата. Реакции и звуки не добавлялись.

Web lint PASS (0errors/12прежних warnings), stylelint PASS. Sandbox build завис на compile и остановлен; запуск вне sandbox выявил отсутствующий export createCommentReply, исправлен. Повторная production build/TypeScript PASS. Read-only review выявило регенерацию requestId при повторном выборе того же target и empty-positive thread: исправлены сохранение key и bounded recovery только этой ветки, без reset корней; backend blockers не найдено. После исправлений повторён только узкий ESLint, полная сборка уже включает финальные правки. Backend feature12/12 и schema11/11 повторно не гонялись после web-only правок.

0013 после private pg_dump backup применена локально; backend обновлён/ready, существующие аккаунты/публикации сохранены. Browser automation/скриншоты/full suites/CI не запускались; визуальную и пользовательскую приёмку выполняет владелец, push ещё не разрешён. Последний этап затрагивает entity API/export, comments model/renderer/локали/стили, существующий viewer/footer composer и документы контракта/текущего состояния/приёмки.


## 2026-12-06 — CI после PR28: завершение profiles suite

Main run47647160712:140/141 PASS, profiles suite падал terminating connection due to administrator command на DROP DATABASE WITH(FORCE). В fix/ci-cleanup-and-lint-warnings тест отслеживает end соединений обоих pool и ждёт их до обычного DROP своей временной БД, как existing follows suite. Узкие backend ESLint/build и profiles suite PASS. Приложение, CI-конфигурация, рабочая БД не менялись; полный integration набор не повторяли. По решению владельца оставшиеся12web warnings входят в тот же PR отдельными коммитами.


## 2026-12-06 — устранение12web lint warnings в том же fix PR

OAuth2: явные URL для full-document API/provider redirect сохраняют параметры/обработчики; фактическое восстановление OAuth/CAPTCHA остаётся отдельной задачей. Create-post6:5image warnings и unused cropGalleryPage устранены Next Image с исходными размерами/unoptimized blob previews и удалением только неиспользуемой цепочки prop. Avatar1: existing crop hook отдаёт naturalSize для Image, crop math/offset/scale/pointer events не меняются. Auth illustrations2: реальные SVG размеры432×300/473×353, прежние CSS/alt. Profile effect1: stable openPost/closePost и выбранный ID вместо whole viewer dependency.

По шагам узкие ESLint и TS PASS; после удаления оставшегося unused destructuring повторён только его lint. Итоговые npm run lint -- --max-warnings=0 и production build/TypeScript PASS. Служебные сообщения boundaries о legacy configuration не входят в12diagnostics; настройки правил/зависимости не менялись. Backendprofiles6/6 успешный результат не повторялся после web-only правок. SCSS не менялся — stylelint не нужен; browser/full suites/ручная CI-дубликация не запускались. Визуальную приёмку crop/filter/avatar/profile выполняет владелец до push.

Изменения16файлов: backend test cleanup; frontend OAuth/preview Image/crop prop chain/эффект;3документа current state/index/verification. Функции UI не удалялись; удалён только реально неиспользуемый параметр без потребителей.

Итоговое read-only review не нашло блокирующих замечаний: проверены порядок shutdown обоих pools, сохранность OAuth redirect parameters, размеры/crop styles изображений и стабильность зависимостей effect. Дополнительные тесты/браузер review не запускал.


## 2026-12-06 — notification targets, хранение источника

feat/notification-post-targets от main04a8304 после owner mergePR29.0014 sourceCommentId/deferred FK, atomic insert for root/reply; old target reference не переписан. Backend lint/build PASS; schema11/11 и existing comments/notifications12/12 PASS (всего23), проверены точный source, сохранность старых dates/read-state и SET NULL обеих comment references при cascade. Generated snapshot не редактировался. API/UI/local0014 пока не подключены.


Notification target DTO: bounded joins in existing page query, no per-item query. Backend build/scoped ESLint and feature13/13 PASS: exact new source, legacy like fallback, follow null, recipient isolation, blocked/unverified post owner and deleted post target null; history/read-state unchanged. Schema11/11 reused unchanged. UI has only target type so far, navigation pending.


Direct context API: backend build/scoped ESLint and feature14/14 PASS. Target root/reply are older than latest20 in fixtures, same-post enforced, blocked/unverified/deleted targets stripped, available replies keep neutral deleted/hidden root, post deletion404, guest read/no-store consistent. Simplified plan: return root+exact target (at most2rows), reuse ordinary pagination for surrounding history rather than add another page cursor contract. UI will merge/dedup context outside normal cursor pages.


Notification links: entity href helper валидирует public numeric IDs и строит localized internal URL, без server-supplied arbitrary URL. Existing item/read observer сохранены, panel close/keyboard focus/unavailable label6локалей подключены. Scoped ESLint--max-warnings0/tsc/stylelint PASS. Точный context scroll/viewer пока впереди, browser acceptance не выполнялась.


## 2026-12-06 — notification targets, viewer и итоговое review

Existing viewer принимает commentId из URL, separate actor-scoped context query с source/neutral root объединяется с root/reply lists без fake cursor pages. Focus opens/scroll/highlight, cache/count/edit/delete/new reply обновляют context и обычные readers; known unavailable focused row исключён из stale обычной страницы. Read-only review: исправлены type typo в cache state и повторный click свёрнутой ветки. Exact context invalidation даёт новый client focus token, count-only cache patches сохраняют его. Backend review blockers по правам/источнику/миграции не найдено. Self-review уточнило neutral empty root для адресного unavailable target, ordinary lists его не показывают.

Backend build/scoped ESLint и feature14/14 PASS после уточнения; schema11/11 успешный результат переиспользован. Full web lint--max-warnings0 PASS, stylelint выявил keyframe kebab-case/blank line — исправлены, точечный stylelint PASS. Production build первоначально выявила type typo, после исправления focus-token контракта повторная build/TypeScript PASS. После последнего scoped rendering fix узкие ESLint/tsc PASS; без новой полной сборки/неизменённых backend suites.

0014 после приватного pg_dump backup локально применена, backend ready; после API review загружена последняя исправленная версия без повторной миграции/изменения данных. Browser automation/скриншоты/full suites/CI duplication не запускались. Owner manual acceptance до push ещё впереди. Generated snapshot1754строки штатный, остальное сгруппировано по source/schema/API/tests, notification links, viewer/comments cache/render/locales/styles и обязательной документации.


## 2026-12-06 — owner acceptance: hydration в ленте

Владелец сообщил server/client mismatch p.likes vs comments button. Причина — module-level QueryClient в ReactQueryProvider: серверный cache переиспользовался между запросами. Client/provider instance теперь создаётся useState factory, без suppression hydration и без скрытия likes/UI. Узкий SSR regression harness на реальном transpiled provider подтвердил: old provider отдаёт stale count для двух последовательных renderToString, fixed provider отдаёт0/2 независимо. Это доказывает изоляцию SSR cache; browser acceptance остаётся владельцу. Scoped ESLint/TypeScript PASS.


Owner acceptance: переходы работают, но badge2 оставался. Read-only inspection подтвердило две старые unread записи (follow/post-comment), не удаляли/не отмечали их административно. По окончательному уточнению владельца click должен mark-read. Header вызывает existing onRead/PUT для каждой unread activation, включая follow/unavailable записи без href; keyboard Enter/Space поддержан. Existing visibility75%/3сек/ошибки/account-scoped mutation сохранены, records остаются в истории. Scoped ESLint/TypeScript/stylelint PASS; backend API не менялся, повторный full suite/build не запускался. Owner должен повторно проверить badge и hydration после обновления страницы.


## 2026-12-06 — PR30 CI: точный HTTP-контракт уведомлений

Run47655648900 упал на allowlist полей NotificationItem: старый test не учитывал новое target. Обновлён точный Object.keys список, дополнительно проверен target:null для всей fixture истории без сохранившегося поста; проверки изоляции/UUID не ослаблены. Приложение не менялось. Scoped ESLint/backend build и только notifications-http suite7/7 PASS; web/schema/прочие suites повторно не запускались. Исправление публикуется в текущий PR30.


## 2026-12-07 — reactions, шаг хранения

feat/comment-emoji-reactions от mainf4949df после owner mergePR30; DTO impact-check rule сохранено отдельным a78707c.0015/schema: PK actor/comment, exact6emoji allowlist, FK, новый notification kind и partial unique только для comment-reaction. NotificationsService DTO/fallback подготовлены, production actions такой kind ещё не создают. Generated snapshot штатный, ручной правки meta нет.

Backend lint/build PASS. Узкие schema12/12 и прежний comments/notifications/context14/14 PASS (всего26). Проверены все6emoji/invalid variants, duplicate reaction/foreign IDs/independent actor/self choice; notice dedup после remove/re-add с неизменными date/readAt, independent target и coexistence прежних comment notices. Soft delete сохраняет relation, физическое post deletion удаляет reactions и обнуляет обе notification ссылки, сохраняя всю историю. Schema inventory обновлён. Exact DTO assertions вне feature просмотрены: поля/обычные outputs пока не менялись, новые summary contracts будут проверяться при подключении чтения.

UI/endpoints/SSE нового kind и рабочая0015 не менялись; web/full suites/browser/CI повторно не запускались.13файлов:7backend (schema/common catalog/notification type/tests/SQL+generated meta),6docs (index/state/architecture/decision/BFF/history). Следующий шаг — идемпотентный PUT/DELETE по серверным правам.


Reactions write API: dedicated posts-domain service/validation/provider, shared six-emoji catalog and batch summary helper. Scoped backend ESLint/build PASS; feature15/15 PASS: six choices/invalid/unknown fields, session/Origin/CSRF, own/foreign rows, duplicate PUT/repeated DELETE, replacement, hidden/unverified/deleted target, wrong post, visible reply under deleted root, concurrent choices one stored row and safe public DTO. Read endpoints/notifications/UI still pending; schema12 reused unchanged.


Reactions read integration: existing PostCommentsService projection and optional PostsController viewer reused. Batch positive summaries/myReaction cover roots/replies/exact context and create/edit responses; neutral anchors unchanged. Backend scoped ESLint/build, feature15/15 and web tsc PASS. Added exact normal-comment field allowlist and nested summary keys, guest/other-actor/self selection, context/reply/edit consistency, hidden reactor omission; existing session no-renewal assertion still passes. No per-row request, unchanged schema12 not rerun.


Reaction notifications: backend scoped ESLint/build и feature15/15 PASS; existing real HTTP SSE scenario дополнен новым kind/точным recipient/source/target link, read-by-click API, replace/retry/delete-readd/self без дополнительных сигналов/unread/date changes. Искусственная notification failure откатывает reaction и не сигналит; post deletion сохраняет reaction notice/readAt с NULL references. Shared frontend formatter/bell/toast6locales: scoped ESLint/tsc PASS. UI buttons пока не подключены, неизменённые heartbeat/schema не повторяли.


Shared EmojiPicker: каталог6emoji, six-locales labels, native button keyboard/aria-pressed, initial focus и Escape callback, scoped SCSS. Никаких comments/auth/API зависимостей или новых packages. Scoped ESLint--max-warnings0/tsc/stylelint PASS; browser acceptance и подключение к comments renderer ещё впереди.


## 2026-12-07 — реакции: UI, ревью и ручная приёмка

Shared EmojiPicker подключён через CommentReactions к existing PostCommentItem для roots/replies/context. Selected counter click снимает, другой устанавливает; server summary patch обновляет оба page/context caches без изменения focusToken/cursors/черновика/scroll, без unrelated feed read cancellation. Existing actor/post write scope и account/target guards предотвращают позднее перетирание edit/create/delete snapshots. Old cached records без новых fields не вызывают crash, после read получают canonical summary.

Итоговые web lint--max-warnings0, production build/TypeScript и stylelint PASS. Backend source после feature15/15 не менялся, повторный feature/schema не гоняли. Отдельно проверен exact HTTP notification contract вне feature suite:7/7 PASS; schema12/12 ранее PASS. Read-only review backend/migration/cache/Picker/notification wiring не нашло actionable blockers, дополнительных tests/browser/network review не запускал.

0015 после private pg_dump backup локально применена, backend обновлён/ready, прежние аккаунты/публикации/история сохранены. Browser automation/скриншоты/full suites/CI duplication не запускались; owner manual acceptance до push/PR впереди. Финальный этап затрагивает entity reaction API/export, domain hook/cache/renderer/локали/стили и обязательную документацию; snapshot1847строк относится к первому schema-коммиту и штатно сгенерирован. Shared UI в отдельном проверенном коммите, UI/документация не смешаны с соседними restoration tasks.

## 2026-12-07 — персональная лента, backend-шаг

Ветка feat/personal-feed от fd2f1f5. TDD: новый personal-feed HTTP сценарий получил ожидаемый 404 до реализации; после реализации узкий posts.integration suite 15/15 PASS. Проверены viewer-specific состав/count/курсоры, свои посты/empty без подписок, blocked/unverified, session/no-store/no-renewal, неизменный DTO/изображения, одинаковые даты и микросекунды, чужой/удалённый/после отписки курсор, публичный detail после отписки. Backend lint/typecheck/build PASS. Использован отдельный временный postgres:17-alpine с localhost-портом, без рабочей БД и .env. Первый тестовый запуск был заблокирован sandbox EPERM; после разрешённого запуска исправлена очистка fixtures (restrict FK post_images), затем подтверждены RED и GREEN. Web/браузер/full suites не запускались: UI ещё не подключён. Коммит, push и приёмка этим шагом не подтверждаются.

Независимый reviewer нашёл asc в персональном маршруте и гонку удаления курсора между validation/SELECT. По обоим случаям новые тесты дали RED (200 вместо400); после исправлений итоговый posts-suite 17/17 PASS, backend lint/typecheck/build PASS. Исправлен контекст nested node:test после одного прерванного запуска; таймеры/успешные проверки не заменяют результат. Повторный read-only review двух исправлений без blockers. Проверка курсора перенесена после rows/count; public asc остаётся доступен, personal asc отвергается400.

## 2026-12-07 — персональная лента, SSR/client/cache

Подключены private reader, mode/source выбор SSR/browser, AbortSignal и проверки viewer до/после HTTP. Убран legacy +1: backend exclusive cursor после обрезанного лишнего поста мог пропустить публикацию; nextCursor=null теперь завершает выдачу явно. Follow очищает только actor personal pages/pageParams, независимый home-post detail сохраняется.

Первые пять направленных node:test сценариев дали RED до реализации. Итог web14/14 PASS: реальные QueryClient/InfiniteQueryObserver, React static rendering HomePage и actual serverApi с подменой framework hooks/HTTP, без новых зависимостей. Проверены source selection, public preview при auth failure, actor race, отсутствие stale SSR display, точные размеры/курсор/end, first-page reset без возврата initialData, mutation error/late result, cookies/no-store и known mismatch→me503. Серверный precondition regression дал RED200 вместо409, после исправления backend posts18/18 PASS; backend lint/typecheck/build PASS. Web lint и финальная production build/TypeScript PASS; исходный web/AGENTS.md сохранил SHA256 063098f6cb31bb44c6f8fbea25b3876de7ee1e5f7d00a50dbab506f6415eb7f0.

Независимый review потребовал expected-viewer precondition, отсутствие personal SSR fallback и сброс actor данных после409/401 даже при503 восстановления; добавлены проверки. Первый sandbox build прерван перед изменениями review; итоговая сборка вне sandbox прошла. Lint выдаёт existing boundaries migration notices, build — existing middleware/Intlayer рекомендации; правила/зависимости не менялись. Browser acceptance/full suites не запускались. UI empty/error/retry остаётся третьим коммитом; направление не завершено. Финальный regression закрывает cache+первый503: лишь успешный queryFn записывает внутренний mount token, поэтому ошибка первого запроса не открывает старую выдачу; после успеха фоновые ошибки сохраняют уже подтверждённые посты. Проверка 14/14; isFetchedAfterMount не используется как признак успеха.

Повторный review подтвердил закрытие последнего cache+первый503 blocker. Итоговая production web-сборка после token-gate: compile/TypeScript/static generation PASS. Сборки повторялись только после релевантных исправлений review, не как самостоятельная ручная приёмка. Пользовательский untracked web/AGENTS.md исключён из коммита.

## 2026-12-07 — персональная лента, состояния UI и итог

Пять новых сценариев дали RED до реализации; после подключения состояний/кнопок/restart/resume направленные проверки прошли. Итог web21/21 PASS: loading/empty/end, auth error с повтором me, сохранение карточек при next error, next retry против INVALID_CURSOR restart, closed viewer resume без auto-error-loop, actor switch во время cancelawait. Независимый review обнаружил обход через background refresh: focus после next503 отправлял третийHTTP (RED3 вместо2). После guard для interval/focus/reconnect тест сохраняет ошибку без новых запросов, явный next retry200 возобновляет refresh.

Web lint и итоговая production build/TypeScript PASS. Одно новое exhaustive-deps warning исправлено; existing boundaries/middleware/Intlayer notices остаются. Backend после шага2 не менялся: posts18/18, lint/typecheck/build результаты используются повторно. SCSS не менялся, stylelint не нужен. Ручная приёмка описана в docs/features/personal-feed.md, не выполнялась агентом; browser automation, full suites и CI duplication не запускались. Карточка остаётся «В работе», push/PR/merge не выполнялись.

Повторный review единственной находки background error/retry подтвердил отсутствие blockers. Итоговый build после исправления guards: compile/TypeScript PASS; исходный пользовательский web/AGENTS.md не изменён. Git hook ранее не был активирован (core.hooksPath не задан), приложение проверено отдельными командами; конфигурация hooks не менялась.


### 2026-12-07 — PR01 переписки, шаг хранения

- TDD: новый узкий integration test сначала падал из-за отсутствующего MessagingService; затем реализация прошла 7/7 (родитель и 6 subtests).
- Проверены конкурентное создание канонической пары, SQL-ограничения пары/FK, параллельный повтор отправки, конфликт ключа, запрет записи постороннего, границы 10 000/10 001 Unicode code points и пробельный текст.
- `npm run build` и `npm run lint` в backend PASS. Тест: `TEST_DATABASE_URL=<isolated> node --test dist/tests/messaging.integration.test.js`. Полные suites/web build/browser automation не запускались: UI/API ещё не менялись.
- Изолированная временная PostgreSQL из локального образа, миграции до 0016 применены в одноразовой базе, база удалена тестом. Рабочая БД/секреты/зависимости не затрагивались. Приёмка всей переписки и независимый итоговый review впереди.


### 2026-12-07 — PR01 переписки, шаг API чтения

- Новый HTTP integration test сначала подтвердил отсутствие POST direct (404 вместо 200); после реализации final messaging-http suite 8/8 PASS (родитель и 7 subtests).
- Проверены session/no-store, обязательный/mismatched expected-viewer, Origin/CSRF, одинаковый 404 foreign/missing, недоступный профиль и self, body/query allowlists, privacy exact-shape DTO, курсоры микросекунд/равных timestamp: 65 сообщений страницами 30/30/5 и 24 диалога 20/4. Проверен лимит 10 direct-запросов/минуту по session actor и независимость другого actor.
- Backend build и lint PASS; после дополнения тестов выполнены build, только изменившийся suite и eslint только изменённого теста. App health/unknown-route contract PASS при первом запуске; неизменённый не повторяли. Storage suite первого шага не повторяли: storage/schema неизменны. Полные suites/web/browser automation не запускались.
- Тесты работали на одноразовой PostgreSQL; рабочая база и runtime не менялись. Итоговый независимый review и ручная приёмка всего PR впереди.


### 2026-12-07 — PR01 переписки, шаг HTTP-отправки

- TDD: новый POST messages сначала давал 404; после реализации HTTP+storage suites PASS 20/20. Проверены параллельный/последующий retry после потерянного ответа, один row в БД, canonical DTO с точным временем, конфликт ключа по содержимому/диалогу, независимость ключей разных авторов.
- Границы 10 000/10 001 Unicode code points, пустой/пробельный текст, NUL, непарные surrogate, неверные типы/UUID, spoofed author/time отклоняются без записи. Session revoke, expected-viewer, Origin/CSRF и outsider/missing диалог проверены для POST. 30 отправок/минуту и независимость другого actor PASS.
- Backend build и lint PASS. Storage suite повторён по причине переноса text validation в общий validator; приложение/CI/web/full suites не дублировались. Использована одноразовая PostgreSQL, рабочая БД/runtime не менялись. Итоговый review и приёмка полного PR ещё впереди.


### 2026-12-07 — PR01 переписки, клиентская модель и прямое открытие

- GET /messaging/conversations/:id: RED 404 до подключения; final HTTP suite13/13 PASS после подключения. Same DTO и 404 outsider/missing, сессия/expected-viewer/no-store переиспользованы. Backend lint/build PASS. Storage suite не повторяли: SQL/storage не менялись.
- Клиентские модели: 7/7 PASS (retry сохраняет UUID/текст, новый текст при pending не стирается, terminal error позволяет исправление, late actor response отбрасывается, 409 конфликта не сбрасывает me, overlap страниц дедуплицируется). Без дополнительной тестовой инфраструктуры; native node:test + strip-types и настоящий QueryClient для гонки.
- Одно независимое read-only review gpt-6.1-sol/medium: найден P2 late send → cancel нового initial GET при повторном mount. Регрессионный тест InfiniteQueryObserver сначала RED (signal.aborted=true), затем GREEN: reconcileHistory ждёт invalidateQueries(cancelRefetch:false), проверяет текущий actor и patch текущего cache. Новый текст очищается только по подтверждённой отправке/совпадению revision. Повторное review неизменённого не запускалось.
- Web lint и TypeScript PASS, stylelint изменённых web/package SCSS PASS без изменения правил; итоговая production-сборка web PASS вне sandbox. Первый sandbox-запуск остановлен после отсутствия compile-прогресса/CPU, тот же исходный код собрался вне sandbox; перестроек после source fixes не дублировали. Browser automation/screenshots не запускались: ручная проверка владельцем.


Общий мобильный layout: по отдельному разрешению владельца изменены только три SCSS файла AppFrame/SidebarShell/Sidebar. Stylelint этих файлов и web build PASS на финальном коде; успешные проверки не дублировались после разделения на коммиты. Browser automation не запускалась, ручная проверка нижней панели/всех действий/RTL/мобильной клавиатуры ожидается.


### 2026-12-07 — Локальный runtime переписки

- Владелец сообщил: «Написать» → «диалог недоступен». Прямой POST direct и web-proxy возвращали HTTP_404 до проверки сессии; readonly schema check показал отсутствие обеих таблиц и16 записей migration journal. Код/сборка уже содержали маршруты — работал старый процесс.
- Создан private pg_dump custom-format и проверен pg_restore --list, затем применена готовая0016 без повторной сборки. После миграции обе таблицы существуют, journal17. Перезапущен только сохранённый backend PID после проверки cwd/команды, конфигурация/секреты не печатались.
- /ready200, unauthenticated POST direct напрямую и через localhost:3000/127.0.0.1:3000 →401 UNAUTHENTICATED вместо404. Это подтверждает маршрут/соединение, не заменяет авторизованную ручную приёмку владельцем. App tests/build не повторяли: source не менялся.


### 2026-12-08 — PR35: перечень таблиц в общем schema-контракте

CI48031207674 упал в identity-schema.integration.test.ts: строгий список public tables не включал direct_conversations/messages из0016. Добавлены только две ожидаемые таблицы, assertion сохранён. Backend compilation, ESLint изменённого файла и только этот schema suite на одноразовой PostgreSQL/Node24 PASS12/12. Full suites и web build локально не повторяли; CI workflow не меняли, новый запуск следует из push.


## 2026-12-08 — Messaging PR02: realtime/statuses, готово к ручной проверке

Frontend:43/43 messaging/realtime/visibility/notifications/personal-feed tests на Node24 PASS; web ESLint, TypeScript, Stylelint и production build PASS. Backend lint/build PASS. Изолированные storage/HTTP/upgrade/receipts и реальные socket protocol проверки исполнителей использованы, без повторного review. Один независимый review выявил две frontend гонки: mount observer после history-before-detail и сохранение свежих receipts при позднем send; обе исправлены, stale-send regression включён в43 tests. Реальную геометрию браузера/мобильную клавиатуру проверяет владелец, browser automation не запускалась.

Финальный связанный backend-набор на Node24:118/121 PASS; два конкретных сбоя и родительский failure. Исправлен strict upgrade snapshot post-comments: добавлено message_id:null, существующие записи сохраняются. Cookie max-age assertion sessions повторно проходит без изменения production/test session code; первопричина старого единичного сбоя не установлена. Повторены только эти два suites:40/40 PASS (Node24, /private/tmp/pr02-backend-remaining.log). Общий набор повторно не запускался. Ранние неуспешные попытки включали sandbox EPERM и неверный cwd migrations в temporary compile; они не считаются успешной проверкой.

Рабочий runtime: private pg_dump archive с правами600 проверен pg_restore --list,0017 applied (18 migration journal rows), backend Node24 перезапущен, ready200. Authenticated HTTP через web PASS; WS напрямую PASS, через Next сначала timeout. Узкая диагностика подтвердила308 для path со слешем. Client/gateway исправлены addTrailingSlash:false; protocol fixture использует тот же path. Backend пересобран после правки, restart без повторной миграции. Реальный authenticated WebSocket через http://localhost:3000: ready+presence ACK PASS, временная session удалена. Лог /private/tmp/pr02-runtime-socket-fixed.log. Полные web build/test/review после этой настройки не повторяли; применимый ESLint выполнен pre-commit hook, backend option проверен build/runtime.

Основные сохранённые логи: /private/tmp/pr02-web-tests.log, pr02-web-build.log, pr02-web-lint.log, pr02-web-tsc.log, pr02-stylelint.log, pr02-backend-tests.log, pr02-backend-remaining.log, pr02-backend-build-pathfix.log, pr02-runtime-socket-fixed.log. Команды/ранние outputs аудита: /private/tmp/pr02-checks-command-history.txt и pr02-checks-{root,receipts,gateway}-outputs.txt. Это временные локальные файлы, не артефакты репозитория.

Изменения затрагивают несколько групп (>10 файлов): backend receipts/HTTP+notifications contracts, gateway и protocol tests, actor-scoped client lifecycle, UI/statuses/six locales, bell routing, migration snapshot и current-state docs. Группы необходимы одному сквозному PR02 сценарию; соседний продукт/CI/infra/.env не менялись. Правки правил экономии отдельно разрешены владельцем и вынесены в отдельный commit. User web/AGENTS.md не включается. Ручная приёмка PR02, push/PR и merge не выполнены. Checklist: docs/features/messaging.md, tasks11.1–11.3 в OpenSpec change.


## 2026-12-08 — Messaging PR03: lifecycle, menu/copy

Согласованный scope реализован: author edit<4h/version/edited marker, author delete-for-everyone с очищением текста, participant self-hide, preview/unread/notice/receipt consistency. Дополнительно владелец сообщил clipping incoming menu и запросил copy: portal/fixed viewport-clamped MessageMenu, Clipboard API с existing Alert. Пересылка остаётся PR04 по его уточнению; пробный тест удалён, endpoint/schema/control не добавлены.

Проверки на Node24: RED edit endpoint404 до реализации; первый scoped backend storage/http/receipts/lifecycle/schema/notification run55/57. Исправлены2 тестовых fixtures: вместо относительного last migration выбран фиксированный PR01 boundary и последующие migrations; FORCE drop вызывал async connection error и заменён обычным cleanup как в existing fixture. Повторены только эти два suites15/15 PASS, lifecycle scenarios проходят. Прежние successful suites не повторяли. Backend build и scoped ESLint PASS. Tests/миграции запускались на отдельном disposable PostgreSQL, не на рабочей БД.

Frontend messaging/lifecycle13/13 PASS; единственный review выявил retained text после DELETE204+failed GET. Исправление: everyone DELETE200 canonical tombstone, self204, cache clears history/list/detail до refetch. Адресный cache suite5/5 PASS, включая failed GET после подтверждённого удаления. Geometry menu3/3 PASS. Scoped web ESLint, Stylelint и TypeScript PASS. Production compilation прошла; build остановился на2 JSX unknown conditions, исправлены boolean guards и выполнен только failed TypeScript stage через tsc. Полный production build/prerender после исправления и portal/copy локально не выполнялся; оставлен CI согласно правилу без повторных сборок. Browser automation/screenshots не запускались, clipboard/visual/mobile/RTL проверяет владелец.

Local runtime: verified private pg_dump archive (pg_restore --list),0018 applied (19 journal entries), backend restarted, /ready200. Узкий probe выявил proxy PATCH404 при direct backend401; восстановлен Next dev, старый процесс после graceful stop удерживал lock/WS и был завершён после проверки cwd/PID/command. После рестарта authenticated send/edit/global tombstone/self-hide и WS hints через http://localhost:3000 PASS, временные accounts/profiles/sessions/messages/receipts/notices/hides/conversation удалены. Подробная внутренняя причина прежнего proxy404 не установлена; приложение/infra/.env ради обхода не менялись.

Логи: /private/tmp/pr03-backend-tests.log, pr03-backend-fixed.log, pr03-web-tests.log, pr03-web-lifecycle-fixed.log, pr03-menu-tests.log, pr03-menu-types.log, pr03-menu-lint.log, pr03-menu-style.log, pr03-backend-build-final.log, pr03-backend-final-lint.log, pr03-web-build.log, pr03-runtime-lifecycle-after-web.log. Ранние неуспешные попытки (cwd, module path, missing generation DATABASE_URL) не считаются успешной проверкой; полный журнал команд остаётся в session history. Scope >10 файлов оправдан группами: storage/migration snapshot, API/read/notification contracts+tests, client cache/actions, UI/menu/six locales и current-state docs; это один сквозной PR03, не дополнительные функции.

Один независимый review выполнен6.1-sol/medium; повторный review не запускался. Runtime/helper files и ignored tasks не входят в PR. User web/AGENTS.md сохраняется. Ручная приёмка, push/PR и merge не выполнены. Checklist — docs/features/messaging.md, единый план — openspec/changes/messaging-edit-delete/tasks.md.


## 2026-12-08 — PR04: код подготовлен, проверки отложены владельцем

Владелец одобрил план replies/forward/reactions и7 commits, отдельно указал не выполнять промежуточные проверки и разрешил коммиты по мере работы. Код backend/schema0019/client/UI/localization и focused tests написан. Вручную tests, ESLint, Stylelint, TypeScript, build и independent review PR04 не запускались; stdout PASS отсутствует и не предполагается. При разрешённых commits сохраняются штатные hooks, которые могут выполнять lint/format staged frontend файлов; это не проверка всей ветки. Schema generation — создание0019 SQL/journal/snapshot, не validation и не применение миграции.

Рабочая БД остаётся на0018/runtime PR03;0019 и новые API не объявляются проверенными или запущенными. До owner manual QA нужна отдельная фаза8 в openspec/changes/messaging-replies-forwards-reactions/tasks.md: targeted backend/client/contracts, один independent risk review, необходимые compile/type checks, verified backup/migration/restart и один targeted API/WS smoke. Прежние successful PR01–PR03 checks не повторять, snapshot JSON исключать из ordinary context/diff/review. Новые dependencies/env/CI/infra отсутствуют.

Группы >10 файлов соответствуют семи этапам: generated snapshot policy/план, schema+reply/context backend, forward backend, reaction backend, reply UI/cache, forward selector/attribution, reaction picker/badges/reactor list и associated docs. Тестовые fixtures изолированы, tests пока только подготовлены. Полный manual checklist — docs/features/messaging.md. Push/PR/merge PR04 не выполнялись.


### PR04: исправление reactionTarget ReferenceError

После сообщения владельца в ConversationPanel добавлены пропущенные вызов useMessageReactions и state для reactionTarget/reactorsTarget вместе с setters. Причина — JSX использовал отсутствующие declarations после не сработавшей текстовой вставки. Один web TypeScript проход `tsc -p web/tsconfig.json --noEmit --incremental false` PASS, лог /private/tmp/pr04-web-types-reactionfix.log. Tests/build/review не запускались; общая проверка backend/runtime/0019 остаётся впереди.

### 2026-12-09 — PR04: итоговые проверки и полное ревью

Владелец разрешил итоговые проверки. Node24: backend build PASS; пять затронутых integration suites (reply, forward, reaction, messaging-http, identity-schema)32/32 PASS на отдельном временном PostgreSQL, включая0019 и затронутые DTO assertions. Контейнер после тестов удалён. Логи: /private/tmp/pr04-final-backend-build.log, /private/tmp/pr04-final-integration.log.

Web state19/19 и context-access regression1/1 PASS; scoped backend/web ESLint и Stylelint PASS после исправления найденных refs-render/SCSS ошибок. Production web build с TypeScript PASS вне sandbox (/private/tmp/pr04-final-web-build-unrestricted.log). Первый sandbox build без прогресса/CPU остановлен и не считается PASS. Отдельный дублирующий typecheck поверх этой сборки не выполнялся. Остальные логи: /private/tmp/pr04-final-web-tests.log, /private/tmp/pr04-final-context-test.log, /private/tmp/pr04-final-backend-eslint.log, /private/tmp/pr04-final-web-eslint-fixed.log, /private/tmp/pr04-final-stylelint-fixed.log.

Один reviewer gpt-6.1-sol/medium проверил backend access/privacy/concurrency/contracts, затем дополнил этот же review оставшимися UI/client/spec scenarios. Файлы он не менял, проверки не запускал, generated Drizzle snapshots не читал. Первая P2 — React Query сохраняет hidden context после404 — закрыта visibleContextData и regression-test. Ранее refs-render и SCSS исправлены до коррекции владельцем порядка работы и включены в общий комит согласованных исправлений.

Владелец затем установил порядок: полное ревью → все находки → согласование → исправления. Оставшиеся находки показаны и согласованы: P2 повторный scroll к anchor при context pagination/завершении highlight и P3 устаревшие статусы проверок/hash в документации. Jump теперь хранит явный запрос до появления строки и расходует его один раз; выход к latest отменяет ожидающий запрос. Три jump-regressions PASS (/private/tmp/pr04-message-jump-green.log): ожидание строки, сохранение scroll после загрузки страниц/обновления, повторные явные jumps и отмена. Первый red запуск нового тестового файла остановился на отсутствии нового модуля; он не доказывает воспроизведение прежнего UI дефекта. После этой правки адресный ESLint ConversationPanel/messageJump и web TypeScript PASS (/private/tmp/pr04-review-fixes-eslint.log, /private/tmp/pr04-review-fixes-types.log). Этот typecheck проверяет изменённый после production-сборки код; повторная production-сборка не запускалась.

Каталог явно одобрен: emoji-picker-react@5.1.4, native Unicode16.0, lazy datasets, без CDN и localStorage history; he — переведённый UI с en search dataset. Lockfile меняет только web dependency и добавляет emoji-picker-react/shipstyles. Комит каталога после amend —38e3c94; лог комита без вывода hooks, поэтому PASS из факта комита не выводится.

Не выполнены: owner browser QA и runtime backup/migration0019/restart/API+WS smoke. Последняя runtime-команда была прервана до запуска: лог не создан и PR04 backup отсутствует. Рабочая БД0018/запущенный backend PR03 сохранены; дальнейшее обновление runtime только по отдельному явному разрешению. PR/push не выполнены.

Проверка артефактов после согласованных правок: OpenSpec strict validate PASS; git diff --check PASS.

## 2026-12-09 — PR05: preferences и message pins

Scope: hidden folder/restore, mute1h/24h/forever/deadline/clear, до3 personal chat pins, shared message pins/live visibility/bounded jump. Ветка от fa47859, семь функциональных commits. SQL0020/0021 со snapshots сгенерированы; snapshots сохранены в Git, их содержимое в context/review не читалось.

Первый финальный backend build и scoped ESLint PASS; web scoped ESLint PASS. На отдельном временном PostgreSQL семь затронутых integration suites:37/37 PASS (preferences, pins, replies, forwards, reactions, messaging-http, identity-schema), /private/tmp/pr05-integration.log. Проверены upgrade/schema/DTO, private membership, hidden unread/delivery/no-notice, mute expiry/forward, max3 concurrent chat pins, cursor pagination, shared pin lifecycle/deletion race. Client targeted cases21/21 PASS, /private/tmp/pr05-web-tests.log. Stylelint первоначально нашёл12 ошибок оформления/specificity в новом SCSS.

Полное read-only review gpt-6.1-sol/medium: P2 preference response ломал detail wrapper {value,token}; P2 forward selection сохранялась после folder change и могла указывать на невидимый target. Findings одним списком показаны владельцу; его текущий явный апрув разрешал пакет исправлений без нового ожидания. Исправлены wrapper-preserving update без создания cache неоткрытого чата, сброс выбора при смене папки и проверка выбранного target по текущему отфильтрованному списку. Stylelint исправлен без ослабления правил. Дополнительно добавлены nested settings exact allowlist и concurrency mute/send с ожиданием recipient lock.

Адресные повторы: Stylelint PASS (/private/tmp/pr05-stylelint-fixed.log), ESLint изменённых review-файлов PASS (/private/tmp/pr05-web-eslint-fixed.log), regression forward selection PASS; новый cache regression сначала упал из-за пропущенного test import (ошибка тестового harness), после добавления импорта только этот case1/1 PASS (/private/tmp/pr05-web-cache-regression.log). Backend compiler повторён для двух изменённых test suites; только изменённый messaging-http contract и новая mute/send гонка15/15 PASS (/private/tmp/pr05-integration-regressions.log), исходный набор37 не повторялся.

Web production build после review вне sandbox: compile PASS, TypeScript выявил unknown в JSX condition ошибки pin panel. Условие исправлено на boolean; повторена только эта сборка, PASS (/private/tmp/pr05-web-build-fixed.log). Отдельный дублирующий typecheck не запускался. После этого сохранение hidden folder при кнопке «Назад» исправлено одной строкой маршрута и проверено scoped ESLint (/private/tmp/pr05-final-navigation-eslint.log); сборку ради этого повторно не гоняли. Одно техническое редактирование пути запущено с неверным cwd, файл не изменился; исправление выполнено по абсолютному пути. OpenSpec strict validate PASS, whitespace check без ошибок.

Backend исходники/контракты чувствительны к notifications/delivery/cache, независимый reviewer не менял файлы/не запускал checks. Browser automation/full suites/review loops не запускались. Ограничения: owner keyboard/focus/mobile/RTL/two-account QA и runtime API+WS smoke не выполнены. Рабочая БД/процессы не затрагивались, backup/restart отсутствуют; локальные миграции0019–0021 требуют отдельного разрешения. Временная тестовая БД удаляется после проверки, push/PR отдельно.

### PR05: подготовка локального runtime к ручной проверке

После явного запроса владельца «подготовь к ручной проверке» выполнен отдельный runtime шаг, без повторного запуска tests/build/review. До изменения проверены PID/cwd/command прежнего backend и исходный migration journal19/отсутствие новых таблиц. Создана одна приватная pre-chat-settings backup-копия (umask077), архив непустой и pg_restore --list PASS; это проверка читаемости архива, не пробное восстановление.

Миграции0019/0020/0021 применены к локальной social DB; journal22 и таблицы reactions/preferences/shared pins подтверждены. Один перезапуск backend на Node24 с уже собранным актуальным кодом, /ready PASS. Web dev не перезапускался. Код приложения, env/dependencies/CI/infra не менялись.

Один smoke на временных трёх actors через http://localhost:3000/api/v1/messaging и существующий WS proxy: personal hide/mute/chat pin и peer isolation; hidden incoming/global unread/no bell; reply/context; Unicode reaction/reactors; forward attribution; shared pin/list/unpin/global deletion; restore/unmute; actor WS hints — PASS. Аутентифицированная /ru/messenger HTTP200. Все временные accounts/profiles/sessions/conversations/messages/receipts/reactions/pins/preferences/notices удалены в finally; cleanup PASS. Скрипты /private/tmp/social-pr05-runtime-update.py и /private/tmp/pr05-runtime-smoke.cjs завершились exit0, секретные значения не печатались. Browser automation не запускалась; UI keyboard/mobile/RTL и субъективная приёмка остаются владельцу.

Owner acceptance: после подготовки runtime владелец сообщил «все ок открывай пр». Ручная приёмка PR05 подтверждена; это не подтверждает ещё не выполненные направления messenger. Повторные checks/build/review не запускались.

## 2026-12-10 — PR06: private attachments

Ветка feat/messaging-attachments, девять функциональных коммитов. Generated Drizzle snapshot сохранён, но не читался и исключён из review. Архивы opaque: без распаковки/анализа/внешнего сканирования. Новых зависимостей/env/CI/infra нет; одобренный proxy limit105MiB, backend20/100MiB прежние.

Единственный полный read-only reviewer gpt-6.1-sol/medium: compiler blocker private HttpException.status, отдельный pool.query внутри upload transaction (риск pool exhaustion), images-first renderer нарушал mixed order. Находки показаны владельцу до правок. Исправлены getStatus(), общий transaction client и consecutive attachment runs. Backend build после compiler fix PASS; web production build/TypeScript PASS. Scoped web/backend ESLint PASS; Stylelint первоначально27 formatting errors, адресный --fix PASS. Повторных reviewer/browser automation/full suites не запускали.

Client исходный адресный набор23/23 PASS (/private/tmp/pr06-web-tests.log); после mixed-order regression только attachment-state4/4 PASS (/private/tmp/pr06-web-regressions.log). Initial backend/storage/contracts integration50:42 PASS,8 FAIL (/private/tmp/pr06-integration.log): binary PUT ошибочно проходил JSON-only guard и давал415. Исправлен только binary route: session/viewer + assertSessionOrigin вместо JSON guard, общая защита не ослаблена. Дополнительно исправлено Date|string чтение raw SQL timestamptz, backend build PASS (/private/tmp/pr06-backend-build-binary.log). Только затронутый media suite10/10 PASS (/private/tmp/pr06-media-regressions.log); остальные успешные cases не повторялись. Проверены abort/staging cleanup, quota/concurrent cancellation, десять ordered slots/отказ11th, canonical send retry, ACL/HEAD/Range, caption/reply privacy, forward/source delete и cleanup race. Scoped ESLint четырёх изменённых backend source files и media tests после исправлений PASS.

Сообщённая владельцем ошибка картинки: локально всё ещё PR05, upload endpoint404 и message_uploads отсутствовала, journal22. По отдельному явному «да» создана одна private pg_dump copy с проверкой pg_restore --list, применена0022 (journal23), backend перезапущен один раз и /ready healthy. Smoke PNG через localhost:3000: reserve/binary PUT/send/native read/Range/foreign404 и forward после source deletion PASS; /ru/messenger200. Первая smoke-попытка остановилась на ошибочном ожидании WebP вместо корректного PNG; исправлено только ожидание MIME по DTO, повторён лишь smoke, без новой копии/сборки/restart. Временные accounts/sessions/conversations/messages/uploads/notices/blobs удалены.

Ограничения: owner UI/keyboard/mobile/RTL/browser codecs/large video ручная приёмка не выполнена, HTTP smoke её не заменяет. Политика размера100MiB проверена адресно, реальная загрузка большого видео через браузер впереди. Push/PR/merge не выполнялись. Успешные результаты переиспользованы; дальнейшие повторы только при конкретном изменении или ошибке.

Артефакты после итогового обновления: openspec validate messaging-attachments --strict PASS; git diff --check PASS. Пакет разделён на отдельные backend и UI fix commits, документация — отдельно.

## 2026-12-11 — PR07: первый финальный проход

HEAD a86637d,11 предметных commits. Backend build PASS; один scoped прогон voice-validation/schema/HTTP+ACL+Range+retry+forward, изменённые attachment/HTTP/reply contracts и schema upgrade42/42 PASS (/private/tmp/pr07-backend-tests.log). Клиентские recorder/attachment/lifecycle/forward state cases19/19 PASS. Scoped backend/web ESLint PASS; Stylelint одна no-descending-specificity ошибка (/private/tmp/pr07-style-lint.log).

Единственный native reviewer gpt-6.1-sol/medium, fork none, read-only: P1 forged WebM Info.Duration обходит реальную длительность/целостность; P1 Item generic не содержит используемые attachments (TS2339); P2 native audio previews не включены в правило одного playing instance. Вместе с CSS finding показаны владельцу одним списком; fixes ещё не согласованы и не внесены. Web production build отложен до исправления доказанного TS blocker, без заведомо неуспешного build/typecheck. Не выдавать42/42+19/19 за закрытие найденных рисков: текущие fixtures их не покрывают.

Никаких рабочих миграций/backup/restart/browser automation, повторных full suites/review loops не было. Synthetic WebM не доказывает browser playback/MP4 compatibility; host fixture encoders не ремонтировались. Ручная приёмка, публикация и PR впереди.

### PR07: согласованный пакет исправлений

Владелец явно разрешил исправления («да исправляй»). Исправлены все4 findings;5 focused fix commits:91ee36d AAC sample tables,8258c00 WebM framing/duration,2d0235d generic type,2ac3747 exclusive playback,42f24cb selector order. Самый большой ручной fix245строк вместе с tests; generated snapshots не читались.

P1 duration: music-metadata оставлен для распознавания, authoritative duration теперь из bounded Opus packets/timestamps либо AAC-LC sample tables/fragments + byte coverage mdat. Проверяются packet framing, sample presence/границы/overlap, AudioSpecificConfig rate/channels, bound по сумме frames и presentation span; заголовки не уменьшают длительность. Один адресный follow-up того же reviewer только по новому parser обнаружил TrackTimestampScale bypass; закрыт запретом non1 scale/offset и неоднозначных критических полей, добавлен regression. Delay metadata также не уменьшает bound. Третьего review/full review повторно не было.

Backend compile первый раз упал на синтаксисе нового MP4 fixture builder, builder исправлен. Повторный compile PASS. Voice/MP4 unit cases4/4 PASS; voice HTTP integration1/1 PASS (/private/tmp/pr07-voice-fixed.log). После scale fix повторены только affected3voice unit cases и compile, PASS; прочие42 успешных cases не повторялись. Клиентские affected attachment/lifecycle cases15/15 PASS, scoped backend/web ESLint PASS; Stylelint PASS. Первый production web build после TypeScript fix PASS, включая TypeScript; отдельный typecheck и повторная web сборка не запускались.

Ограничения: framing/sample validation не является entropy decoder и не гарантирует качество/декодируемость звука. Реальные browser WebM/MP4 fixtures и owner microphone/mobile/RTL/codecs ручная приёмка впереди; synthetic fixtures доказывают структурные границы. Локальная0023 не применена, рабочий backend остаётся PR06; backup/restart отсутствуют. Runtime обновляется отдельно по разрешению, PR пока не открыт.

### PR07: локальный runtime для ручной приёмки

После явного запроса владельца «обновляй все под ручную приемку» подтверждён локальный journal23 без duration_ms. Создана ровно одна приватная pg_dump копия, проверены непустой файл и pg_restore --list. Применена0023: duration_ms присутствует, journal24. Запущен актуальный ранее собранный backend, /ready healthy; frontend не перезапускался, новая сборка и общий прогон тестов не выполнялись.

Через localhost:3000 выполнен один authenticated HTTP smoke с synthetic WebM: reserve/binary PUT/send/duration1000ms/private read/Range/foreign404 и forward после source deletion PASS; /ru/messenger HTTP200. Временные accounts/sessions/conversations/messages/uploads/notices/blobs удалены. Реальную запись микрофона и браузерные codecs проверяет владелец, HTTP smoke не заменяет ручную приёмку. PR не открыт.

После runtime подготовки владелец уточнил UI: старт записи значком микрофона вместо текстовой кнопки. Применён существующий mic-outline,44px круглая кнопка, aria-label/title; scoped ESLint и Stylelint PASS. Повторных tests/build/restart для этой локальной visual правки не было.

## 2026-12-12 — PR07: Telegram-style UX final pass

HEAD2e1ebde,8 небольших source commits после1fb34b0. Новый bounded waveform contract0024, recorder pause/live meter, direct delivery/retry, pointer gestures/mic возле send и custom waveform player. Trim/view-once созданы отдельно в Идеи. Generated snapshot не читался; новая миграция не применялась к runtime.

Backend compile и scoped ESLint PASS. Client recorder/delivery/gesture/attachment16/16 PASS. Backend waveform/voice/attachments/identity migration scope24:13PASS/11FAIL (/private/tmp/pr07-ux-backend-tests.log). Root cause всех11 — optional waveform ошибочно в required keys messageFields; сломаны legacy uploads без этого поля. Voice integration с waveform и schema upgrade PASS. Web ESLint4 react-hooks/refs errors, Stylelint2 selector order errors. Web build отложен до согласованного пакета corrections, без дополнительного typecheck/build loop.

Daemon restart прервал исходный review без полученного отчёта, live agent отсутствовал. Выполнен один заменяющий native read-only reviewer gpt-6.1-sol/medium fork none, только новый diff; установленные parsers/старое review не повторялись. Proven P1 old ACK/reconcile completion может отменить новый capture; P2 pointercancel после lock сохраняет capture/late permission. Эти2 плюс backend regression и lint/style сгруппированы в5 findings владельцу до fixes. Код по findings не менялся, решения/пакет в OpenSpec tasks.md section7.

### PR07 UX: согласованный пакет5 findings — 2026-12-12

Владелец разрешил corrections («да исправляй»). Исправлено3 небольшими commits:04e38ea optional waveform, f29487f guarded voice completion/pointer cancellation/refs,10478c6 selector order. ACK теперь завершает локальную отправку независимо от reconcile; общий operation guard проверяется после ожиданий для send/retry и инвалидируется при discard/unmount. Pointercancel и unexpected capture loss отменяют matching gesture включая lock, нормальный release lock сохраняется. Callback sync в effect, hasAttempt из state, render-ref writes/read удалены.

Повторены только11failed legacy attachment/waveform cases:11/11 PASS (/private/tmp/pr07-ux-backend-fixed.log); прежние13PASS и16client cases не повторялись. Новые/affected completion/gesture/delivery7/7 PASS, scoped backend/web ESLint и Stylelint PASS. Backend compile PASS; первый production web build нового flow/TypeScript PASS. Повторных full suites/review/typecheck не было.

В рамках ранее явного разрешения «обновляй все под ручную приемку» создана одна проверенная backup-копия непосредственно перед0024, pg_restore --list PASS; migration waveform/journal25 и один актуальный backend restart, /ready healthy. Voice reserve/PUT/send/duration/waveform/private GET/Range/foreign404 и forward-after-delete через web proxy PASS; временные fixtures полностью удалены.

Messenger page сначала500: dev PostCSS subprocess exited0/IPC reset, при успешном production build. Один frontend restart повторил ошибку; установленная Next16.4.6 документация подтвердила reuse persistent .next/dev/cache/turbopack. После удаления только этого generated dev cache и второго обоснованного restart page HTTP200. Source/config/deps/.env/build cache не менялись, повторялись только failed page requests; API smoke/test suites/builds не повторялись. Backend дополнительных restart/backup не было.

Среда готова к owner manual QA нового flow; HTTP/state tests не доказывают physical microphone/real codecs/gestures/mobile/RTL. Обрезка и одноразовые — отдельные карточки, PR ещё не открыт.
# PR08 — первый шаг поисковой выборки, 2026-12-12

Ветка `feat/messaging-search-link-previews`, change `messaging-search-link-previews` принят владельцем. Реализованы только search service/validation и integration tests, HTTP и UI ещё не подключены.
Проверены membership, личное скрытие/удаление, global hidden/local hidden, актуальный текст после edit, отсутствие read side effects, буквальные wildcards/backslash/SQL-like text,20+3 видимых результата после фильтрации25 скрытых, одинаковые микросекундные timestamps, cursor actor/query/scope и invalid input.

- RED: два новых integration cases упали на отсутствующей выборке, `/private/tmp/pr08-search-red.log`.
- После реализации pagination/pattern case PASS; visibility дошёл до edit и выявил ошибку fixture: фиксированное время вышло за4h. Код поиска не менялся; fixture использует недавнее время с заданными микросекундами. Логи `/private/tmp/pr08-search-green.log`.
- После fixture fix повторён только visibility case: PASS, `/private/tmp/pr08-search-visibility-green.log`. Pagination не повторяли. Backend compile PASS; компиляции перед RED/GREEN/fixture retry требовались для выполнения изменённых TypeScript tests.
- Повторно использован disposable PostgreSQL `social-pr06-tests`; fixture создаёт/удаляет изолированную БД. Рабочая БД, runtime, backup и frontend не затрагивались. Lint/build web/полные suites/final review пока не запускались: впереди после реализации ветки. Производительность на большой истории и HTTP-контракт пока не проверены.


## PR08 — единый итоговый проход до согласования fixes

Реализация search/global-local UI/context jump и private previews/image собрана. Один reviewer `/root/review_pr08_search_previews`, native reviewer gpt-6.1-sol/medium/fork none, read-only; пакет `/private/tmp/pr08-review.diff` (46 файлов,1816 строк), без чужого web/AGENTS.md/снимков/env. Находки до исправлений показываются владельцу.

- Policy RED2 failed → GREEN2 PASS. Transport RED на отсутствующей реализации → GREEN2 PASS, включая5sec DNS deadline. Не повторялись после успешного результата. В первом policy compile исправлена только неверная сигнатура assert.throws теста; ошибки не скрывались.
- Search service2cases ранее PASS; итоговый проход запускал только новый HTTP case (session/expected-viewer/validation/membership/limiter/exact DTO) →PASS, service cases не повторяли.
- Metadata unit PASS, preview authorization/private-image integration PASS. In-flight deletion/fallback integration failed: Nest вернул пустой body вместо контрактного JSON null, response.json() завершился SyntaxError. `/private/tmp/pr08-final-backend-tests.log`:3/4PASS.
- Backend compile FAILED: TS2345 в messaging-link-previews.service.ts100 (nullable imageUrl в async closure). TypeScript emitted JS, поэтому scoped runtime tests выполнились по этим артефактам; compile от этого не считается успешным.
- Web search-state/link-text tests2/2PASS. Scoped backend ESLint PASS; Stylelint двух новых SCSS PASS. Scoped web ESLint FAILED: ConversationPanel209 set-state-in-effect, warning exhaustive-deps211; warning img в MessageLinkPreview20. Логи `/private/tmp/pr08-{backend,web}-lint.log`. Existing boundaries deprecation notices не относятся к изменению.
- Web production build отложен до полного review и согласованного пакета fixes, отдельный typecheck не запускался. Никаких full suites/browser automation/backup/runtime migration/restarts/push/PR.

### PR08 — полный review: единый пакет находок, ожидает согласования

1. P1 `web/src/features/messaging/model/useMessagePreviewImage.ts:20`: initial image=null/path=undefined вызывает null.src; явный guard и regression для первого render.
2. P1 `backend/src/modules/messaging/messaging-link-previews.service.ts:100`: TS2345 nullable URL в closure; сохранить проверенный URL локально.
3. P2 `web/src/entities/message/api/messagingApi.ts:11`: binary error теряет VIEWER_MISMATCH code; сохранить standard JSON error payload, regression409+cache reset.
4. P2 `web/src/features/messaging/model/useMessagePreviewImage.ts:18`: cleanup revoke оставляет stale src, после refetch/failure возможен revoked URL; связать состояние с загрузкой, regression cleanup/refetch/failure.
5. P2 `backend/src/modules/messaging/messaging-link-previews.controller.ts:27`: null превращается в пустой200, нарушает JSON contract; явный JSON null и только упавший integration повторить.
6. P2 `web/src/widgets/messenger/ui/ConversationPanel.tsx:209`: set-state-in-effect и incomplete deps; переработать initialization/jump без lint disable, regression repeated/old anchor. Дополнительно новый img warning в MessageLinkPreview20 — штатный локальный Blob renderer без remote optimization/config changes.

Все6 подтверждены reviewer, кода по findings после review не меняли. Предложен один пакет fixes после согласования владельца. Проверять только изменённые lifecycle/binary/jump, один упавший integration, scoped web lint и failed backend compile; успешные backend lint/style/policy/transport/search/metadata/auth-image без новых изменений не повторять. Первый web production build после approved fixes, отдельного typecheck не будет.
Ограничения review: fake connector не доказывает фактический TLS/headers; добавить узкую проверку transport boundary при исправлениях при согласовании. Физический browser/внешние сайты/производительность на большой истории не проверены.

### PR08 — согласованные6 fixes выполнены

Владелец согласовал пакет6 findings. Проверенный imageUrl локально сохранён до async closure; null preview явно сериализуется JSON null. Binary errors сохраняют JSON payload и VIEWER_MISMATCH. PreviewImageResource связывает BlobURL с actor/path/load token, отменяет поздние ответы, cleanup очищает только собственное состояние и отзывает URL. Initial null/undefined безопасен. URL-driven jump запускается отменяемым post-commit callback без setState-in-effect; локальная Blob image использует существующий Next Image unoptimized pattern.

- Backend compile PASS после двух изменённых backend файлов. Scoped backend ESLint этих файлов PASS. Повторён только упавший preview rejects/in-flight/fallback case:1/1PASS, `/private/tmp/pr08-preview-fixed.log`; прежний authorization/image integration и HTTP/search suites не повторяли.
- Новые preview lifecycle4cases + адресный jump suite4cases:8/8PASS (initial null, revoked URL/retry failure, late response/old cleanup, binary409 identity reset, context/repeated jump). Scoped web ESLint8 затронутых файлов PASS; только прежние boundaries deprecation notices. Stylelint прошёл ранее, SCSS не менялся — не повторялся.
- Первая production web build после review/fixes PASS, включая TypeScript/172pages. Отдельный typecheck и повторная сборка не запускались. Web search/link2cases, backend policy2/transport2/search-service2 и metadata/HTTP/auth-image ранее успешны и переиспользуются. Review один, повторного reviewer нет.
- Проверка runtime: PID50803, started2026-12-12 18:51:54 local, node dist/src/main.js; GET backend /api/v1/messaging/search?q=xx возвращает404. Это старая запущенная версия, source/build readiness не означает ручную приёмку. Отдельно запрошено разрешение на один backend restart; DB migration/backup не нужны. Не перезапускали и не трогали runtime/рабочую БД.
- Ограничения: actual external DNS/TLS/browser/mobile/RTL и производительность на большой истории не подтверждены fixtures; ручная приёмка владельцем впереди. Ни archive contents, ни secrets/env, ни infra/dependencies не затронуты.

### PR08 — runtime готов к ручной приёмке

Владелец дал постоянное разрешение самостоятельно обновлять локальный runtime под ручную приёмку и всегда сообщать сценарии проверки. Правило зафиксировано в AGENTS.md и tasks/lessons.md; production/infra/dependencies разрешение не расширяет.
Точный старый backend PID/cwd/command проверен; один restart существующим launcher/settings на уже собранный код a51bda9, новая revision сохранена в private state.json. `/ready`200, новый search endpoint требует сессию401 напрямую и через web proxy (до обновления404), `/ru/messenger`200. Frontend не перезапускался. DB migrations/backup/copies и повторные tests/build/review не выполнялись. Browser acceptance владельцем впереди.

## PR09 — implementation and one final review/check pass, 2026-12-13

Ветка feat/messaging-group-chats от1d06415. Scope реализован25 небольшими коммитами до665108a: schema/access/lifecycle/read-write-adapters/private-media/receipts/WS/contracts/UI; основной объём в75 task files объясняется сквозной заменой pair assumptions, не побочными refactors. Generated0025snapshot сохраняется дляDrizzle и исключён из чтения/review; большая часть migration commit line count — snapshot. Рабочая БД/runtime/backup не трогались.

Schema TDD: новый upgrade case RED (root отсутствует) →GREEN1/1PASS; затем fixture дополнен preserved media/pin/reply/forward references и включён один раз в итоговый проход, PASS. Clean schema/strict inventory PASS в identity-schema suite.

Один read-only independent reviewer /root/review_pr09_groups_final, native reviewer gpt-6.1-sol/medium/fork none, без delegation/checks. Пакеты /private/tmp/pr09-review.diff и files.txt, snapshots/env/чужой web/AGENTS исключены. Итоговое review5 доказанных findings, код после review не менялся.

Проверки:
- Backend compile FAILED: TS2339 messaging-receipts.integration.test.ts89 fixture обращается к peer без discriminant narrowing. JS emitted, поэтому runtime tests могли выполняться; это не делает compile успешным.
- Один affected scope10 backend suites:53cases,50PASS/3FAIL, /private/tmp/pr09-final-backend-tests.log. Schema/upgrade/HTTP exact DTO/search/voice/preview/WS/current group permissions/cap/transfer passed. Missing receipts вызвал2FAIL (group history и direct receipt scenario). Group media case FAIL400 вместо200: fixture не передал обязательный native ?viewer=actorId в URL (реальный messageMediaUrl это делает). Остальные assertions этого case после первой ошибки не достигнуты. Старый idle-revocation WS case занял30sec; успешный результат сохраняется, не повторять.
- Web new group state + existing affected realtime:13/13PASS. Scoped web ESLint PASS с прежними boundaries deprecation notices; Stylelint Group.module.scss/Messenger.module.scss PASS. Backend scoped lint FAILED2 unused imports or/messageReceipts в messaging.service.ts; последний связан с отсутствующим receipt insert. Логи /private/tmp/pr09-{backend,web}-lint.log.
- Web production build пока отложен до approved fixes; отдельный typecheck/full suites/browser automation не запускались.

### Единый пакет findings до fixes (ожидает согласования)

1. P1 messaging.service.ts110: append потерял INSERT receipts, создаёт только notices. Восстановить per-recipient receipts в транзакции независимо от mute/hidden;2упавших cases уже доказывают регрессию.
2. P1 messaging-media.service.ts44: после ожидания m/u locks и async storage.open отсутствует fresh root/member guard, возможна выдача после revoke. Root→membership→message/upload ordering и проверка перед выдачей, добавить targeted controlled-race test.
3. P2 messaging-groups.service.ts101: rejoin сохраняет pinned_at; после leave можно закрепить3других, потом получить4active pins и потерять один чат из list LIMIT3. Согласовать rejoin pin с общим cap атомарно; regression rejoin+3pins.
4. P2 messaging-forward.service.ts34 и append: created_at=transaction-start now() может оказаться до joined_at, хотя membership уже включён в audience после lock wait. Timestamp после root lock и тест add/send race/unread.
5. P2 messaging.service.ts133 и forward: empty audience не публикует hint автору, группа owner-alone не синхронизируется между его устройствами. Публиковать на каждый новый message даже без recipients, сохраняя retry no-duplicate behavior; regression single-owner events.
6. P2 validation fixtures/lint: narrow direct Conversation в receipt fixture; native media URLs с mandatory viewer в group fixture, не ослаблять API; убрать unused or (messageReceipts импорт станет используемым после1). После approval повторить только affected/failing cases и compile/lint затронутого.

Результаты reviewer статические, concurrency воспроизведения2–5 ещё не выполнялись. Actual browser/mobile/RTL и ручная приёмка впереди; source readiness не означает runtime acceptance. Все findings сначала владельцу, исправления только после согласования; повторный reviewer без нового конкретного риска не нужен.

### PR09 — approved fixes and runtime preparation

Владелец согласовал пакет: «вноси правки». Commit099fd3d восстанавливает receipts независимо от notice suppression, root→message/upload ordering с повторным media access check после storage.open, сброс retired pin при rejoin, wall-clock timestamp после root lock, owner-alone hints только для новых append/forward. Исправлены TS narrowing/native viewer fixture/unused import. В затронутом receipt privacy case обнаружена разница CONVERSATION_NOT_FOUND/MESSAGE_NOT_FOUND;404 нормализован к единому MESSAGE_NOT_FOUND.

- Новые controlled-race/regression cases4: RED4/4 → GREEN4/4, /private/tmp/pr09-fixes-{red,green}.log. Проверены rejoin+3pins, timestamp join boundary append/forward, media/upload-lock/removal ordering, sole-owner/retry events.
- Backend compile PASS; ESLint7 затронутых files PASS. После receipt404 fix compile и только receipts.service lint PASS. Повторён только упавший receipt privacy child: PASS, /private/tmp/pr09-receipt-fixed.log. Другие5 успешных child не повторялись.
- Адресный retry ранее упавших cases и непосредственно затронутых native media/voice: /private/tmp/pr09-affected-fixed.log. Group history/media/photo, native media/Range/archive opacity, voice и прочие receipt assertions PASS; единственный receipt privacy failure устранён указанным выше узким повтором. Прежние50 успешных backend cases,13 web cases, web lint/style и WS idle не повторяли.
- Первый production web build PASS (TypeScript,172pages,43 dictionaries); отдельного typecheck/повторной сборки/full suites/browser automation/повторного reviewer не было. OpenSpec strict PASS после code fixes.
- Runtime: проверены точные stale backend PID/cwd/command; одна приватная pg_dump backup с pg_restore --list перед реальной0025. Backend остановлен до migration;0025 applied, journal26, новая версия099fd3d запущена один раз, ready200. Новый endpoint напрямую401, через старый frontend404 при старых search/auth401; messenger page200. Один frontend refresh без очистки cache устранил расхождение, новый endpoint через сайт401/page200. Повторных миграций/backup/backend restarts не было; причина in-memory proxy расхождения отдельно не доказана.
- Узкий authenticated HTTP smoke через сайт: group create/send/unread/new member old-history без backlog PASS. Скрипт ошибочно проверил SearchHit.id вместо контрактного messageId; исправлен только script. На новых fixtures завершены только недостигнутые search/revoke/delete, PASS; предшествующие actions нужны лишь для подготовки fixtures. Обе попытки удалили только свои временные group/message/accounts/sessions. Owner данные/credentials не изменялись, секреты не выводились.

Готово к ручной приёмке на http://localhost:3000/ru/messenger. Actual gestures/browser/media codecs/mobile/RTL/100-member UX и внешние preview sites не подтверждены этим smoke; privacy/cap/concurrency покрыты source integration tests. PR/push/приёмка/merge не выполнялись.

### PR09 — creation picker clarity after owner manual feedback

Владелец уточнил: кнопка создания не активна до выбора участника, но причина непонятна, нужен выбор из контактов. Добавлены начальный список пользователей из личных диалогов текущей папки с existing pagination/retry, сохранён username search; явная member-required подсказка с aria-describedby и disabled button style. Список переиспользуется из Messenger без второго query observer, дополнительных endpoint/schema/auth изменений нет. Контакты здесь — existing direct peers, отдельный адресный справочник не вводится.
Адресный ESLint4 TS/TSX и Stylelint1 SCSS PASS; self-review изменённого diff без новых findings, diff check PASS. Локальная страница после HMR HTTP200; backend/runtime не перезапускались, migrations/backups/builds/tests/browser automation не запускались для этой простой UI-правки. Ручная проверка: открыть форму без поиска → выбрать/снять участника, подгрузить ещё, поиск, название+участник активируют кнопку. Приёмка владельцем впереди.

### PR09 — owner-requested creation dialog redesign

Изменены GroupCreateDialog/GroupMemberPicker/Group.module.scss и optional className/semantic header в общем MessageDialog: отдельная name section, поиск/selected count/chips, avatar rows с доступными checkbox controls, sticky action footer, responsive/RTL logical spacing. Group-specific overrides scoped в create_form/create_dialog; shared picker сохраняет native checkbox вне create card. API/backend/schema не менялись. Self-review diff без новых поведенческих findings. Scoped ESLint3TSX PASS; Stylelint сначала3 ordering violations, после перестановки только selectors повторён один SCSS PASS. Успешный ESLint не повторялся. Full build/tests/browser automation/reviewer/backup/migrations/restarts не запускались: presentation-only scope. Визуальная приёмка владельцем впереди.

### PR44 — CI lifecycle compatibility fix

CI49114941450 упал на Test backend with PostgreSQL:238cases,235PASS/3FAIL, фактически2lifecycle children и их parent. При group adaptation receive() начал отвергать запоздалый delivery ACK после delete/self-hide, нарушая прежнее direct поведение. Лог /private/tmp/pr44-ci-failed.log, исходный RED получен из CI и локально не повторялся. Владелец одобрил исправление.

Сохранены current root/membership guard, direct recipient existing receipt, uniform atomic404; delivery-only exception допускает direct late ACK после hide/delete без readAt. Для read ACK и group hidden/deleted/revoked исключения нет. Lifecycle assertions дополнены deliveredAt/non-read и read404; добавлен отдельный group privacy case.
Backend compile PASS, scoped ESLint3files PASS. Единственный targeted integration pass:7/7 (2parent+5child/cases), /private/tmp/pr44-ci-fix.log,1.6sec. Включены оба failing children, author-edit prerequisite (создаёт version1, нужную expiry case), atomic recipient privacy и новый group late-delivery guard. Остальные успешные tests/full suites/web build/reviewer не повторялись. Рабочая БД/schema/backup не затрагивались. Следующий общий проход — штатный CI после push.

## PR10 — transport/config step, 2026-12-13

Ветка feat/messaging-push-notifications отd577f38, план openspec/changes/messaging-push-notifications/. После owner approval добавлены ровно web-push4.0.0 и types3.6.4 в backend. Node24 поддерживает его ESM named exports из текущей CommonJS сборки; проверено реальным encryption request generation. AppConfig default shape сохранён (optional push отсутствует без config). Все private settings fail closed без вывода значений. Endpoint/DNS policy сразу включена в transport до рабочих API.
Backend compile PASS, scoped ESLint5files PASS, новые unit5/5 PASS (117ms): optional/mismatched config, provider URL policy, actual encrypted request/TTL, mixed DNS/no private connect, provider classification. Реальную внешнюю доставку не выполняли, runtime/schema/backup/env/infra не трогали, полные suites/reviewer не запускали. Два npm install нужны для runtime package и types; успешные установки не повторять. Установщик сообщил5 non-high vulnerabilities; автоматических audit fixes/allow-scripts изменений не выполняли.

### PR10 — one final scoped pass (review in progress)

Source phase12commits до855e1cd,58manual files/~1700lines без generated0026snapshot. Основные группы: SQL/schema/config/network, session-bound subscription/prefs/display HTTP, append/forward/outbox/dispatcher, client worker/consent/settings, requirements/tests/docs. Большое число файлов связано с end-to-end push сценарием, не соседним рефакторингом. Ни .env*, CI/infra, production, project copies или migrations рабочей БД не менялись.

- Atomic append/outbox TDD: RED1failed (0jobs вместо1) →GREEN1/1PASS; /private/tmp/pr10-outbox-{red,green}.log. Проверены rollback/retry/mute. Повторять доказанное падение/успешный case не нужно.
- Final backend compile PASS (/private/tmp/pr10-final-compile.log), changed-files backend/web ESLint и1SCSS Stylelint PASS (pr10-final-*-lint/stylelint.log). Web lint только прежние boundaries deprecation notices.
- New browser/worker state7/7PASS, /private/tmp/pr10-final-web-tests.log. Проверены duplicate/opaque metadata/denied/invalid packet/click target/account reset/late permission/registration/VAPID rotation без настоящего браузера.
- Final PostgreSQL scope11/11PASS за3.1sec, /private/tmp/pr10-final-backend.log. New schema/subscriptions/forward/dispatcher/private display; existing identity migration+inventory root и4непосредственно затронутых HTTP cases (open — необходимый setup для send). Unrelated identity child scenarios/pagination/neighboring auth cases и ранее успешный append TDD пропущены. DB disposable social-pr06-tests, fixture БД/данные очищаются; рабочая БД/backup/runtime не тронуты.
- Transport5unit PASS и их ранние compile/lint из предыдущего шага переиспользованы; final compile нужен после остальных TS изменений, это другой revision, не повтор неизменённого кода.
- OpenSpec strict/diff check PASS. Web production build отложен до full review/approved fixes; отдельного typecheck/full CI/browser automation/reviewer chain нет.

Один native read-only reviewer /root/review_pr10_push_final, gpt-6.1-sol/medium/fork none, без tests/delegation. Его role запрещает Git, поэтому выдан только необходимый /private/tmp/pr10-review.diff без snapshots/env/untracked webAGENT, не копия проекта. Уже подтверждённая generation race в worker собирается в единый пакет; остальные findings ожидаются. Код по findings заморожен до показа владельцу и его approval. Actual HTTPS/VAPID/provider/OS/mobile/browser acceptance не подтверждены тестами.

### PR10 — full review findings packet, awaiting owner approval

Один reviewer завершил полный scope без записи/проверок/делегирования,2 доказанные findings. Все результаты final checks выше PASS; дополнительных прогонов не было.
1. P1 web/public/push-sw.js52–65: syncSession увеличивает generation после await /me. Logout/account-swap message при медленном /me допускает завершение старого resolve раньше инвалидизации и показ private sender/text. Fix: синхронно инвалидировать текущие display/navigation операции сразу при проверенном lifecycle message до I/O, controlled delayed-session-fetch regression.
2. P2 backend/src/modules/push/push-dispatcher.ts14–17: при config=false timer/drain не работают, но append/forward enqueue для прежних active subscriptions продолжается. Expired/pending/terminal jobs не очищаются, TTL не ограничивает хранение. Fix: отделить expiry/retention housekeeping от transport availability и исключить неограниченное накопление новых jobs при выключенном push; regression disable config с existing queue/subscriptions.
Код по findings НЕ менялся. Перед утверждением готовности нужны approval fixes, только affected checks, production web build (первый для этой ветки), локальная0026/runtime и отдельно согласованная реальная HTTPS/VAPID/provider/OS приёмка. Мок-тесты/сообщение reviewer не считаются OS acceptance; PR не открыт.

### PR10 — approved review fixes

Владелец одобрил оба findings: «исправляй». P1: проверенный same-origin lifecycle message синхронно инвалидирует generation ДО любых await; удалён лишний /me из card cleanup, доступные старые cards закрываются. Fresh session authorization для actual display/click сохраняется. Новый controlled regression задерживает session fetch и завершает прежний private resolve: RED (Private sender вместо безопасного site title) →GREEN. Запущены только2непосредственно затронутых worker cases,2/2PASS.

P2: optional injected PushConfig в append/forward запрещает новый enqueue без конфигурации, не меняя обычные notice/message contracts. Worker housekeeping работает независимо от transport:60sec disabled/1sec enabled; expiry/retention до config early-return, ни отправки, ни массового revoke действующих подписок при временном отключении. Tests enabled producers теперь явно включают config и останавливают fixture background dispatcher до отправок; no real providers.

Backend compile/scoped ESLint5changed files и worker ESLint PASS. Одним targeted pass4/4PASS (1.8sec), /private/tmp/pr10-approved-backend-tests.log: existing lease/retry/mute/expiry, new disabled config/no append+forward jobs/old queue cleanup, append atomic rollback/retry и forward retry. Ранний успешный outbox case повторён именно из-за нового producer config guard; остальные prior11/11 и transport5/5/browser7/7 не повторялись.

Первый production web build PR10 PASS, TypeScript+178pages, /private/tmp/pr10-web-build.log. Ни отдельного web typecheck, ни повторного build/reviewer/full suites/browser automation не было. Локальная0026/runtime пока не обновлены: перед actual migration будет одна verified backup. Запрошено отдельное разрешение local VAPID key generation вне Git, без .env*/production/HTTPS tunnel; реальная OS acceptance остаётся владельцу.

### PR10 — local runtime prepared after key approval

Владелец ответом «да» разрешил отдельную генерацию local VAPID pair вне Git. Одна пара сохранена приватным файлом0600, проверено соответствие public/private; значения не печатались. .env*/infra/production не менялись, HTTPS tunnel не создавался: localhost secure context для проверки текущего desktop браузера.
Точный старый backend PID/cwd/command проверен. Одна pg_dump private backup/catalog verified непосредственно перед0026; остановка stale backend, compiled migrate once, journal27/table present, один backend restart на code9790758 с keys через process env, ready200. Первый unauthenticated route probe получил404 и остановил helper до frontend checks; повторены только этот failed probe и ещё недостигнутые page/worker checks: backend/proxy401, worker200 с application/javascript, settings page200. Причина разового404 отдельно не доказана. Frontend restart/cache removal и повторные tests/build не потребовались.
Authenticated proxy smoke с1собственным временным account: available=true и exact public-only config DTO, defaults prefs false0, save true1→false2 PASS. Только временные account/profile/session/preferences удалены. Никаких fake browser subscriptions/провайдерных requests, чужих данных или credentials не меняли; это не доказывает OS delivery. Ручной checklist docs/features/messaging.md; реальное permission/show/click выполняет владелец.

### PR10 — manual feedback: settings tabs, OS display and SSE proxy

Владелец подтвердил Chrome granted/worker active/handled3 и отсутствие даже manual showNotification карточки. Read-only DB:1valid subscription,3sent jobs/1attempt,FCM; actual read44–88сек позже enqueue. Это доказывает provider acceptance и successful worker showNotification path, но не видимый баннер/OS delivery. Владелец проверяет отдельное разрешение Chrome в macOS, banner style/Focus; нельзя объявлять OS acceptance или править backend resend ради отсутствующей карточки. Секреты, endpoint tokens и содержимое сообщений не читались/не выводились.

CSS root cause подтверждён владельцем:5tabs в прежней grid repeat(4), mobile repeat(2). Commit9fa9313 — auto column flow с bounded horizontal scroll/focus, прежние действия сохранены. Один Stylelint changed SCSS PASS; web build/tests не повторяли для presentation-only fix, frontend HMR без restart.

SSE причина доказана одним paired35sec probe: backend200 открыт35sec/1heartbeat, proxy200 abort ровно30sec/0heartbeat; source Next proxyTimeout30000 и server heartbeat30000. Commit56abf61 снижает heartbeat до15sec, session validation/no renewal/limits сохраняются. Один fake-clock regression heartbeat<30sec/revoke/cleanup PASS (2ms), backend compile и ESLint2files PASS. Единственный необходимый backend restart на56abf61 с прежними VAPID keys; no migration/backup/frontend restart. Повторён только упавший proxy probe после изменённого heartbeat:200 открыт35sec/2heartbeat, /private/tmp/pr10-sse-after.log. Own temporary session/profile/account fixtures обоих probes удалены. Новых reviewers/full suites/push retries/production builds не было. SSE относится к колокольчику, не к транспорту Web Push.

### PR10 — owner local acceptance

После пояснения о раздельном разрешении сайту/Chrome в системе и исправлений tabs/SSE владелец подтвердил: «да, все работает открывай пр». Это подтверждение реальной текущей локальной Chrome/macOS приёмки; не распространять его на непроверенные Firefox/Edge/Android/Safari/iOS сценарии. Открытие PR разрешено. Успешные проверки/review/build/runtime не повторялись ради публикации; generated snapshots/секреты/чужой webAGENT в пакет review не добавляются.

## 2026-12-13 — UI-01, первый итоговый проход

Ветка feat/ui-themes, код b0e9f30. Новые theme-preference/theme-colors tests: 6/6 PASS (`node --experimental-strip-types --test web/tests/theme-preference.test.mjs web/tests/theme-colors.test.mjs`). Адресный ESLint15 TS/TSX/MJS PASS, только прежние deprecation warnings boundaries. Адресный Stylelint71SCSS FAIL: новая no-descending-specificity в CheckBox/styles.module.scss:111; также прежние unknown :global в shared CredentialsForm:26/39/40. Правила/конфигурация не ослаблялись. git diff --check PASS.

Один независимый read-only review всего diff (reviewer, gpt-6.1-sol/medium) выявил5 P2: PeopleCounter white-on-white; selected peer reaction тёмный текст/синий фон; own bubble стирает различия receipt/wave/reaction states; light accent-text/accent-soft4.24:1; checkbox selector order из Stylelint. Доказанных ошибок bootstrap/hydration/store и admin fallback не найдено. Все находки переданы владельцу до правок. Исправления ждут согласования; production build и ручная приёмка ещё не выполнялись. Успешные проверки не повторять без непосредственно затронувшего их изменения.

## 2026-12-14 — UI-01, согласованные исправления review

По команде владельца исправлены все5 P2: PeopleCounter использует text role; selected reaction — on-accent text и inset outline; own bubble имеет отдельные reaction/wave/receipt indicator roles; light accent-text #1D4ED8 читаем на accent-soft; focus checkbox расположен до checked/disabled rules. Contrast fixture дополнен accent-soft, selected reactions и non-text indicators (3:1); muted indicator не используется как мелкий текст.

Повторены только затронутые проверки: theme-colors2/2 PASS; ESLint изменённого fixture PASS; Stylelint4 изменённых SCSS PASS после исправления двух отступов перед комментариями (повтор только themes.scss). Один промежуточный запуск Stylelint не получил правку из-за ошибочного cwd; затем использован абсолютный patch, успешные checks не повторялись. Прежние theme-preference4/4 и ESLint остальных TS/TSX переиспользованы. Три прежних :global замечания shared CredentialsForm остаются ограничением полного scoped Stylelint и не скрыты изменением правил.

Один запланированный npm run build PASS, включая TypeScript и prerender178/178. Без отдельного typecheck, повторного reviewer и full suites. Текущий dev процесс на3000 сохранён: один успешный HTTP GET /ru →200 с data-web-theme, bootstrap key и доступным theme control (локальный доступ потребовал sandbox escalation); это не browser acceptance. Ручная приёмка владельца впереди. Подробные находки не дублировались в карточке.

## 2026-12-14 — UI-02, один итоговый review

Ветка feat/ui-kit,8 implementation commits, HEAD221bf06. Полный diff36файлов просмотрен независимым read-only reviewer gpt-6.1-sol/medium; код по находкам до согласования не исправлялся. git diff --check PASS. Один адресный ESLint12 TS/TSX — exit0 с новым warning DatePicker.tsx:441 (aria-invalid не поддержан implicit button role) и прежними boundaries deprecations. Один Stylelint11SCSS — FAIL13 no-descending-specificity в Button/Input/Textarea/Select/DatePicker/Tab; полный локальный лог /private/tmp/ui02-stylelint.log. Ни full suites, ни browser automation, ни повторного UI-01 contrast/preference run не было. Production build впереди после review fixes.

Единый список владельцу: P2 Button.tsx:58 — disabled href допускает auxclick/context-menu переход (предложение: disabled anchor без href, enabled Next Link сохранить); P2 ModalWindow.tsx:54 + PostCommentItem.tsx:119 — инициатор удаления размонтируется до native showModal, нужен focus существующего actions buttonRef в caller; P2 Stylelint13 — упорядочить/уточнить селекторы без отключения правила; P3 DatePicker.tsx:441 — убрать aria-invalid с button, сохранить aria-describedby/error и invalid на actual Input даты рождения. Визуальный viewport/RTL, DOM focus и Tab без живого consumer остаются ограничениями ручной приёмки. Подробные findings в карточку не переносились.

## UI-02 — согласованные исправления и подготовка ручной приёмки

По команде владельца исправлены4 находки: disabled Button-link рендерится anchor без href, сохраняя блокировку callback/aria-disabled/Tab; PostCommentItem фокусирует существующий actions buttonRef до удаления menuitem/showModal;13 selector-order ошибок устранены без ослабления Stylelint и с сохранением invalid/focus/disabled; aria-invalid убран только с DatePicker button, связанное error description и invalid на actual Input сохранены. Поведение сохранено коммитом78e049e, CSS и результаты идут следующим focused commit.

Повторены только затронутые проверки: ESLint3 TSX PASS (прежние boundaries deprecations), Stylelint6 SCSS PASS. Остальные успешные ESLint/Stylelint результаты первоначального прохода переиспользованы; новый reviewer, full suites и отдельный typecheck не запускались. DOM/keyboard/focus остаются ручной приёмкой владельца, Tab runtime limitation сохраняется.

Первый npm run build в sandbox более4мин стоял на Creating an optimized production build, процесс6692 имел0%CPU и не имел сетевых соединений. Остановлен только этот процесс (SIGINT/exit130), затем та же команда один раз запущена вне sandbox: PASS, compile1.6сек, TypeScript7.5сек, prerender178/178. Точная внутренняя причина первого зависания не доказана; успешный запуск отличается разрешениями среды. Финальный лог /private/tmp/ui02-build.log. Успешная сборка не повторялась.

Локальный dev3000 (PID78733) сохранён без restart/backup; один HTTP GET /ru/sign-in →200, в SSR есть новая доступная кнопка пароля и уникальные id полей. Это проверка актуальности runtime, не browser acceptance. Ручной checklist передан владельцу; PR/push не выполнялись, подробные findings в карточку не дублировались.

## 2026-12-15 — UI-03, первый итоговый review

Ветка feat/ui-navigation,7 implementation commits, HEADf821da5. Один независимый read-only review всего diff28файлов (reviewer gpt-6.1-sol/medium) не выявил доказанных функциональных регрессий. Auth/provider hooks/keys, callbacks/href/notifications сохранены; shared CSS ограничен web marker. Это source review, не browser acceptance.

Route helper suite17/17 PASS; один scoped ESLint5 TS/TSX/MJS PASS (только прежние boundaries deprecations); diff check PASS. Stylelint13 SCSS FAIL5: shared AppFrame:58 inset-inline shorthand,:73 padding-inline shorthand; shared SidebarShell:93 и AppShell styles:81 grid-template shorthand; Sidebar styles:67 complex :not notation. Все5 замечаний сведены в один пакет владельцу до правок. При слиянии :not сохранить превосходство над общим Button hover через nav .sidebar_button:hover:not(:disabled,[aria-disabled='true']). Логи /private/tmp/ui03-{eslint,stylelint}.log. Web/admin builds впереди после согласованного пакета исправлений; успешные UI-01/02 проверки не повторялись.

Ручная проверка впереди:759/760/761,360/768/1440, обе темы/RTL/keyboard, guest/auth/loading, safe-area/короткий viewport/composer/Save, language/notifications bounds и admin header/menu. Поддержка :has/display:contents и фактическое соответствие runtime референсам браузером не проверялись. Никаких full suites/browser automation/backup/runtime restart. Подробные findings в карточку не дублировались.

## UI-03 — согласованные Stylelint fixes и сборки15.12

Пять замечаний исправлены одним узким пакетом: inset-inline/padding-inline, эквивалентный grid-template для панели/skeleton, combined :not с сохранённым nav specificity над Button hover. Повторён только Stylelint4 изменённых SCSS — PASS. Route17/17, ESLint5 и остальные успешные SCSS результаты переиспользованы; нового reviewer/full suites/typecheck не было.

По одному build каждого приложения, сразу вне sandbox: web PASS (compile2.5сек, TypeScript2.6сек, prerender178/178); admin CSS/JS compile и TypeScript PASS, полный build FAIL при сборе /[locale]/sign-in из-за отсутствующего NEXT_PUBLIC_API_URL в прежнем shared/config/graphql.ts. Логи /private/tmp/ui03-{web,admin}-build.log. Повтор admin build не выполнялся. Владелец сообщил, что admin будет переписан на REST; временный GraphQL URL не подставлялся, файлы .env не изменялись, успешная полная admin-сборка не заявляется.

Dev3000/PID78733 сохранён без restart/backup. Один HTTP GET /ru →200: присутствуют web shell/language markers и reserve guest row, protected sidebar не выдан гостю. Это SSR/runtime readiness, не браузерная проверка. Web передан на manual acceptance; admin visual/runtime остаётся ограничением текущего legacy окружения. Подробные findings не переносились в карточку, PR/push не выполнялись.

## 2026-12-18 — UI-04, реализация и итоговое review

Ветка `feat/ui-profile`, база `d9487a2`, пять implementation commits `a2a812d` → `19bfd1b`. Реализованы карточка/аватар176/88, компактные Meta/actions, container grid4/3/2 с квадратными плитками, локализованная keyboard activation и presentation loading/error/empty/pagination. В21файле:12sourceфайлов профиля/словаря/SCSS,4current-state/decision документа и5артефактов согласованного OpenSpec; за пределами profile presentation source не менялся. Чужие AGENTS.md и untracked web/AGENTS.md не включены.

Один полный независимый read-only review diff `d9487a2 → 19bfd1b` (gpt-6.1-sol/medium) без доказанных findings. Проверены source compatibility own/public/guest/404, actor/cache/avatar sources, follow/chat/actions, viewer/query/from=home/scroll hooks, контейнер/карусель и keyboard guard. Единый пакет владельцу: findings отсутствуют; source review не подтверждает browser acceptance. Copy link безhandler, новые вкладки/обложка/actions, backend/API/cache и redesign общего carousel/viewer остались внеscope по согласованному плану.

Один scoped ESLint8 TS/TSX — PASS, exit0, без file-level замечаний (прежние Next pages path/boundaries configuration сообщения). Команда: `npx eslint --config web/eslint.config.mjs` с ProfileAvatar.tsx, ProfileMeta.tsx, ProfileHeaderSkeleton.tsx, profile-header/index.ts, ProfileDetailsPageClient.tsx, ProfileDetailsPage.tsx, OwnProfile.tsx и profile-details.content.ts. Stylelint4 SCSS — PASS, exit0: `npx stylelint --config web/stylelint.config.js` с ProfileAvatar.module.scss, ProfileMeta.module.scss, ProfileHeader.module.scss и ProfileDetailsPage.module.scss. `git diff --check d9487a2 HEAD` — PASS. Новые зеркальные tests, full suites, отдельный typecheck, admin/backend builds и browser automation не запускались по плану.

Один `npm run build` вне sandbox после clean review — PASS, exit0: compile1535ms, TypeScript4.6s, prerender178/178. Лог `/private/tmp/ui04-web-build.log`. Успешные checks не повторялись. Ручная приёмка впереди: свой/чужой/гостевой/отсутствующий профиль, обе темы/RTL/360/768/1440, длинные тексты/нет аватара, loading/error/empty/next page, actions, несколько media/keyboard/focus, прямой/некорректный postId/from=home/прочие query, scroll и обновление аватара/смена аккаунта. Подробные findings в карточку не переносились.

Локальный web до запуска не слушал3000; после сборки один `npm run dev`, PID39632, ready. GET `http://localhost:3000/ru/profile/1` →200: SSR содержит обновлённые page/main/content/state wrappers и прежний гостевой sign-in gate, приватные данные не запрашивались. Первый sandbox HTTP-запрос не видел localhost; предусмотренный повтор внеsandbox успешен, это не сбой приложения. Dev log `/private/tmp/ui04-web-dev.log`. Актуальный процесс оставлен запущенным. Миграций/backup/restart существующего процесса не было.

Сверка с шестью ADDED requirements change: Profile summary card, Responsive publication grid, Publication activation and carousel, Viewer navigation compatibility, Loading and unavailable states, Existing profile access and data consistency — покрыты source review.9/9 implementation tasks + review/lint/build/runtime readiness выполнены; browser-сценарии всех6требований остаются не проверены и требуют владельца. Тесты, сборка и статический review не означают ручную приёмку; change не архивирован. UI-04 на доске «В работе», push/PR не выполнены.

## UI-04 — восстановление локального runtime18.12

После сообщения владельца «Не удалось проверить аккаунт. Обновите страницу.» доказаны две причины запуска: backend4000 не работал, Docker/PostgreSQL/Mailpit были остановлены; web был запущен без API_URL, и GET /api/v1/auth/me возвращал404. Предыдущий HTTP200 гостевого профиля не проверял auth backend: без cookie getMeServerSafe сразу возвращает guest state. Ранее заявленная runtime readiness была недостаточно проверена.

Запущен установленный Docker Desktop, затем только существующие social-network-local-postgres-1 и social-network-local-mailpit-1. Backend dist13.12 запущен с прежними PostgreSQL/mail/VAPID ключами из приватной конфигурации, существующим backend/var/post-images и PUSH_ENABLED=true; секреты не выводились, ключи не ротировались. Web перезапущен с API_URL=http://127.0.0.1:4000. Никаких изменений .env/инфраструктуры/исходников, миграций/backup/повторных builds/tests/review.

Узкие проверки после восстановления: backend /ready →200 {status:ready}; same-origin web GET /api/v1/auth/me без cookie →401 UNAUTHENTICATED вместо404; SSR GET /ru/my-profile с заведомо недействительной тестовой session cookie →307 redirect вместо account-check error. Настоящие cookies/аккаунт владельца не читались; authenticated UI/manual acceptance остаётся владельцу. Актуальный backend PID41772, web PID41840; процессы оставлены запущенными.

## 2026-12-18 — UI-05, реализация и итоговый review

Ветка `feat/ui-messenger`, база `b94327a`, пять implementation commits `876e6ca` → `074895d`. Изменения14файлов:4 UI source (Messenger.tsx с нейтральной обёрткой и3SCSS),5current-state/feature/decision документа и5артефактов единственного OpenSpec. Это presentation scope: available-height shell, sidebar280–320/container800, history96/shortscreen fallback, list/search, message/meta/RTL, composer/media/voice bounds и прежние состояния. Hooks/API/cache/keys/providers и recorder/player TSX не менялись. Чужие dirty AGENTS.md и untracked web/AGENTS.md не stage.

Один полный независимый read-only review diff `b94327a → 074895d` (gpt-6.1-sol/medium) без дополнительных доказанных функциональных находок. List wrapper сохраняет callbacks; history ref/jump и selected/back rules сохранены; menu portal не получает нового clipping ancestor; вложенные outgoing roles UI-01 сохранены. Это source review, не browser acceptance.

Проверки одного итогового прохода: `npx eslint --config web/eslint.config.mjs web/src/widgets/messenger/ui/Messenger.tsx` — PASS, exit0, только прежние Next/boundaries configuration сообщения; `git diff --check b94327a HEAD` — PASS. `npx stylelint --config web/stylelint.config.js web/src/widgets/messenger/ui/Messenger.module.scss web/src/widgets/messenger/ui/MessageSearch.module.scss web/src/widgets/messenger/ui/MessageLinkPreview.module.scss` — FAIL, exit2, одна ошибка; Search/LinkPreview SCSS PASS. Логи `/private/tmp/ui05-eslint.log` и `/private/tmp/ui05-stylelint.log`.

Единый пакет владельцу до правок: **P2 — Stylelint no-descending-specificity**, `Messenger.module.scss:255`, новый `.list_actions .refresh` стоит после `.refresh:hover:not(:disabled)` на251. Предложение: перенести блок перед hover, оставив declarations и правила проверки. Исправление ещё не согласовано и не применено. Других доказанных findings нет; повторный reviewer не требуется. После апрува повторить лишь Stylelint этого SCSS (две успешные SCSS/ESLint/diff source results переиспользовать), затем один web build внеsandbox по известному ограничению среды.

Production build ещё не запускался: ждём апрув fixes-пакета. Full suites, state/contract tests, typecheck, admin/backend builds и browser automation не запускались по плану presentation-only. Runtime не перезапускался, миграций/backup нет. UI-05 на доске «В работе», push/PR отдельно.

Непроверенные ручные сценарии: обе темы/RTL/keyboard,360/768/1440 и короткий экран; empty/selected/unread/group/loading/error/search; hidden-folder return, hit дважды/вне первой страницы/ранняя история и scroll; text/retry/reply/reaction/forward/pin, media/upload/cancel/voice hold-lock-pause-preview и recorder tooltips, reconnect/theme switch/account change. Вне scope — новые звонки/вкладки/фильтры и изменение backend/API/state/cache/providers; этого аудит не обещал. Ручная приёмка владельцем ещё не подтверждена.

## UI-05 — согласованное исправление и готовность к ручной приёмке

18.12 владелец согласовал единственный P2. `.list_actions .refresh` перенесён перед `.refresh:hover:not(:disabled)` без изменения declarations, правил проверки или поведения. Повторён только `npx stylelint --config web/stylelint.config.js web/src/widgets/messenger/ui/Messenger.module.scss` — PASS, без замечаний; адресный diff check исправления PASS. ESLint1 и остальные2SCSS первоначального прохода переиспользованы; нового reviewer/full suites/typecheck не было.

Один `npm run build` вне sandbox — PASS, exit0: compile1622ms, TypeScript2.1s, prerender178/178. Лог `/private/tmp/ui05-web-build.log`. Проверки не повторялись после успешного результата. Всего15файлов:4 UI source,6 current-state/feature/decision/verification документа,5 OpenSpec артефактов.

Существующие dev3000/PID41840 и backend4000/PID41772 сохранены без restart/backup/миграций. Backend /ready →200, web same-origin /api/v1/auth/me без cookie →401: API_URL/backend/database доступны; приватный аккаунт владельца не проверялся. HTTP-готовность не является manual acceptance. Для ручной приёмки: http://localhost:3000/ru/messenger и /ru/messenger?folder=hidden, затем реальные conversationId/messageId/jump. Сценарии — предыдущий раздел и docs/features/messaging.md#ui-05--оформление-существующего-мессенджера: обе темы/RTL/keyboard/360/768/1440/короткий экран, list/search/group/states, hidden return/repeated/off-page jump/history scroll, composer/media/voice и reconnect/account/theme lifecycle. Всё браузерное остаётся не проверено. UI-05 на доске «В работе»; PR/push отдельно, merge/приёмка/архивирование не объявлены.

## UI-05 — визуальное замечание и согласованная коррекция18.12

Владелец сообщил несоответствие референсу, явно разрешил screenshot/compare и затем согласовал пакет правок в текущем change. Снимок реального Chrome-диалога `/private/tmp/ui05-current-messenger.png` сопоставлен с messenger-desktop-light-dark.png; реальные данные не включены в Git/доску. Доказаны избыточные page-heading/наружные поля, высокие toolbar/messages/composer. Владелец позднее остановил ранний контрольный screenshot; новых снимков после этого не делали.

Внесены compact heading/flush shell, create-search toolbar, incoming surface-raised/inline metadata, меню рядом с bubble. По двум уточнениям владельца menu32×32/no-wrap расположено у НИЖНЕГО края (bottom0), а реакции стали округлыми плашками с emoji/count и прежним отдельным details button. AttachmentComposer перенесён внутрь grid ввода с прежними props/ref: queue/error full-row, attach/textarea rows1/record/send main-row; voice_mode сохраняется. Обновлены те же proposal/design/spec/tasks, без второго change и без новых функций.

Новый пакет меняет3TSX+1SCSS, поэтому прежние ESLint/build этих источников обесценены. Scoped ESLint Messenger/ConversationPanel/AttachmentComposer — PASS, exit0; после дополнительной reaction-разметки повторён только ConversationPanel — PASS, остальные2TSX переиспользованы. Stylelint Messenger.module.scss — FAIL1: line895, declaration-block-no-redundant-longhand-properties. После reaction CSS повторён только этот файл, та же единственная ошибка; остальные SCSS/UI05 проверки не повторялись. Diff checks PASS. Логи `/private/tmp/ui05-visual-eslint.log`, `/private/tmp/ui05-visual-stylelint.log`, `/private/tmp/ui05-reactions-eslint.log`, `/private/tmp/ui05-reactions-stylelint.log`.

Один ограниченный read-only review НОВОГО риска DOM move/file input/ref + active voice + keyboard/touch menu + search toolbar (Sol/medium), без повторного полного review messaging: доказанных functional findings нет. Reaction callbacks/aria-pressed/disabled/details по локальному diff сохранены. Браузерные file picker/focus/touch/overflow/reactions не проверены, screenshot отложен владельцем.

Единый пакет владельцу до fixes: **P2 Stylelint**, Messenger.module.scss895, `.own .bubble_meta > .message_trigger` использует inset-inline-start:auto и inset-inline-end:calc(100% + 4px). Предложение: эквивалентное `inset-inline: auto calc(100% + 4px)`, без изменения геометрии. До апрува не исправлено. Других доказанных findings нет; после согласования — только Stylelint1 и один web build нового source (предыдущий build не покрывает этот diff). Runtime/API_URL/mail/VAPID/storage не менялись, backup/миграций/full suites нет. Ручная приёмка и push/PR впереди.

## UI-05 — уточнение реакций и собственные UI/UX замечания18.12

Владелец попросил реакции вне отдельной строки с нахлёстом на край и поручил пересмотреть/внести собственные UI/UX замечания. Последнее уточнение заменило предыдущие плашки: реакции ближе К ЦЕНТРУ (incoming right/own left), без фона/рамки; emoji toggle + count/details вместо отдельного ⋯. message_edge объединяет прежние реакции и MessageMenu, ограничивает полосу размером пузыря с внешним резервом меню и горизонтальной прокруткой при переполнении. Padding-bottom20/row margin24 защищают metadata/следующий bubble. Дополнительные named containers/cqw оказались не нужны и не внесены. Handler/aria-pressed/disabled/details/portal сохранены; итоговый source diff проверен координатором, нового полного reviewer не было.

Собственные точечные UX правки: монохромный SVG paperclip вместо emoji, компактный native group-read counter и hover affordance меню. Показанный ранее P2 inset-inline shorthand закрыт эквивалентной записью в рамках поручения владельца внести UI/UX правки. Существующий функциональный scope/API/cache/providers/voice callbacks не расширялся.

После первой редакции этого пакета ESLint2 (ConversationPanel/AttachmentComposer) и Stylelint1 — PASS; один npm run build внеsandbox PASS, exit0, compile1285ms/TypeScript3.1s/prerender178/178, лог `/private/tmp/ui05-dialogue-ux-build.log`. Затем владелец уточнил сторону/подложку реакций и placement count. Только эти изменения обесценили результаты ConversationPanel/SCSS: повторены их ESLint1 и Stylelint1 — PASS, exit0; AttachmentComposer и остальных неизменённых файлов результаты переиспользованы. Финальные логи `/private/tmp/ui05-reaction-edge-final-{eslint,stylelint}.log`, исходные `/private/tmp/ui05-edge-{eslint,stylelint}.log`. Source/delta diff checks PASS. Сборка прошла ДО последнего CSS/markup уточнения и повторно не запускалась: изменены только позиция/оформление и перенос существующего count span, без новых типов/API/handlers; production артефакт с последним вариантом не заявляется.

Финальная геометрия, цвета на экране, touch/keyboard/file-picker и все ручные сценарии не подтверждены агентом. Скриншоты остаются ОТЛОЖЕНЫ владельцем, после запрета не получались. Runtime/backend/database/API_URL/keys/storage не менялись, backup/миграций/full suites нет. Карточка UI-05 «В работе»; manual acceptance/push/PR впереди. В ветке17файлов:6 UI source,6 affected current-state/feature/decision/verification документов и5 OpenSpec артефактов.

Последнее уточнение владельца: для одиночной реакции убрана видимая1, count/details отображается от2; существующий MessageMenu с просмотром участников сохранён при любом числе. Выбранная реакция имеет лёгкое accent/underline отличие и без счётчика; подложки/рамки нет. Это изменило только ConversationPanel/SCSS: адресные ESLint1 и Stylelint1 — PASS (логи `/private/tmp/ui05-reaction-single-{eslint,stylelint}.log`), прочие успешные результаты переиспользованы. Сборка/снимки не повторялись после этого малого CSS/markup уточнения. Последний пакет12файлов:3 UI source,6 affected docs,3 существующих OpenSpec артефакта; чужие AGENTS.md/web/AGENTS.md не stage.

## UI-05 — стиль всего диалога и удаление подчёркивания18.12

По явному поручению владельца подчёркивание реакций удалено полностью и внесена единая CSS-композиция диалога: messages/composer760, bubblemax520/radius16 без own outline, text15/1.45, timestamps11, peerheader64, pageheading40/16, inputradius18/circularsend/monoattach secondary-hover. Edge/no-background/no-single1 и все прежние callbacks/refs/actions сохраняются. Менялся только Messenger.module.scss; source diff просмотрен координатором, нового reviewer не было.

Первый scoped Stylelint1 — FAIL5, все no-descending-specificity: composer reply/error width rules раньше базовых (3), attach hover раньше disabled/focus (2). Единый пакет показан владельцу; ответ «да исправляй» явно разрешил перестановку без изменения declarations. После перестановки scoped Stylelint1 — PASS, exit0; diff check PASS. Логи `/private/tmp/ui05-telegram-dialogue-stylelint.log` и `/private/tmp/ui05-telegram-dialogue-stylelint-fixed.log`. Редактирующий вспомогательный script первоначально не нашёл grouped selector и ничего не записал; лишний неуспешный lint видел тот же source. Исправление затем выполнено apply_patch, зафиксирован только успешный финальный результат.

ESLint/TSX и build не повторялись для CSS-only редакции, успешные предыдущие результаты сохранены с прежними ограничениями production artifact. Нет screenshots/browser/full suites/reviewer/restart/backup/миграций/push/PR. Реальное визуальное сходство и keyboard/touch остаются ручной приёмкой владельца. Существующий OpenSpec дополнен группой9, нового change/плана нет.

UI-05 уточнение18.12: владелец попросил вернуть сообщения к краям. У message_row убраны только max-width760 и margin-inline:auto; width100%, incoming left/own right, bubble bounds и остальные стили сохранены. Composer остаётся760px. Scoped Stylelint Messenger.module.scss PASS; diff check PASS. Новых build/reviewer/screenshots не было, ручная приёмка впереди.


## UI-06 — реализация и единый review18.12

Ветка feat/ui-create-post от3fde77d. Владелец разрешил весь согласованный план, focused commits и screenshot comparison. Реализованы рамка/header/UI03 metrics, upload/draft entry, definite preview с исходными cqw/cqh/frameRatio, crop overlays, filters/publish composition и thumbnails, формы/диалоги. Geo hook возвращает isError с query-generation/abort guards и loading во время debounce; props проведены через три UI consumers,6переводов, manual input/canPublish сохранены; pin focus/open, neutral avatar fallback. Controllers/API/draft/operation/navigation/invalidation не менялись.

Один independent Sol/medium read-only review текущих source и полного diff /private/tmp/social-ui06-review.diff подтвердил сохранность controllers/draft/privacy/guards/навигации. Дополнительных функциональных findings нет. Проверки: scoped ESLint7TS/TSX PASS (существующие boundaries deprecation notices), strict OpenSpec PASS4/4, git diff --check PASS. Stylelint единственного SCSS FAIL: один no-descending-specificity. Production build пока не запускался: ждёт согласования finding и исправления; успешные проверки не повторять.

Единый пакет владельцу до правок:
- P2, источник Stylelint: web/src/widgets/create-post-flow/ui/CreatePostFlowWidget.module.scss:1081; publish_location_input:focus-visible следует после более специфичного autofill:hover875. Предлагается перенести focus-visible блок перед autofill, не меняя декларации; затем только Stylelint1 и один web build. До согласования код по finding не исправлен.

Разрешённый OS screenshot начального /ru/create: /private/tmp/ui06-create-current.png; актуальный authenticated UI, карточка/радиусы/отступы видны. Сопоставлен с create частями theme-screens.png: локальная поверхность/иерархия приняты по design, существующий отдельный шаг upload намеренно сохраняется вместо объединённого mock-композера. Полное визуальное совпадение не заявляется. Browser translation popup виден вне карточки. JavaScript через Apple Events в Chrome выключен; настройка не менялась. Попытка обычного file picker через System Events потеряла целевое окно и ввела путь в чат; keyboard automation остановлена, фото не загружено. Второй screenshot не редактора и не служит доказательством UI-06.

Dev web41840/backend41772 уже актуальны для прежнего backend и HMR UI; перезапуска, backup и миграций не было. Backend/admin/full suites/typecheck/browser test runner не запускались. Ручная приёмка владельцем впереди: upload1/many/invalid; original/portrait/landscape/crop/filter против published render;500символов/publish→feed/profile; draft/reload/expired/account switch; save/discard/continue/busy/errors; geo loading/empty/network/non2xx/abort/pin/manual; avatar; light/dark/RTL/360/768/1440/shortscreen/keyboard. Пока не проверены screenshots crop/filter/publish и узкий экран, геосетевые cases и опубликованный render. Commit/push/PR не выполнены, карточка остаётся «В работе».


## UI-06 — согласованное исправление и сборка23.12

После yes владельца focus-visible блок перенесён перед autofill без изменения деклараций. Stylelint единственного SCSS PASS; git diff --check PASS. Прерванный сервером запрос сборки18.12 не создал лог/процесс; после восстановления выполнен один фактический npm run build23.12 вне sandbox, exit0 (лог /private/tmp/ui06-web-build.log). Предыдущие ESLint7/OpenSpec/review результаты неизменённого кода переиспользованы; нового reviewer/full suites/browser прогонов нет. Ручная приёмка и screenshots фото-шагов остаются открытыми; runtime после перезапуска среды не объявляется проверенным. Изменения сгруппированы в presentation, geo props/hook/locales и docs/OpenSpec: число файлов обусловлено существующей цепочкой компонентов и обязательными current-state документами. Чужие AGENTS.md/web/AGENTS.md не включаются. Push/PR отдельно.


## UI-06 — единый композер, согласованная смена композиции23.12

Владелец одобрил общий экран по референсу вместо раздельных upload/publish. Новый diff не закоммичен: описание/profile, photo picker/thumbs/edit/remove/add, geo и footer; upload возвращает в композер, crop back возвращает туда, filters next показывает «Готово». Старые draft Step сохранены, pipeline не меняется. ESLint3 PASS, Stylelint1 FAIL; diff check PASS. Узкий review нового перехода/черновика выполнен прежним Sol/medium reviewer; прошлый review не повторялся.

Единый пакет перед fixes:
- P2: CreatePostFlowWidget.tsx785 open_draft теперь доступен в заполненном composer и может затереть несохранённый текст/фото. Предлагается подтверждать замену перед вызовом open_draft при заполненных полях/фото, сохранив действие.
- P2: CreatePostFlowWidget.module.scss1195 composer_footer>button нарушает no-descending-specificity после close_actions>button:last-child. Перенести правило выше без изменения деклараций.
- P3: PublishPanel DOM содержит geo перед picker/photos, CSS order переносит его вниз. Разделить description/location presentation секции и выстроить DOM в визуальном порядке, не вводить положительный tabindex.
- P3: CreatePostFlowWidget.module.scss1092 --web-bg не определён; заменить на существующий --web-page-bg.

Код по findings не исправлен до согласования владельца. Screenshot /private/tmp/ui06-unified-composer.png показал старую вкладку, не подтверждает новый UI; запрошен reload-снимок. Build нового diff не запускался. API/backend/deps/infra не затронуты. Приёмка, commit/push/PR впереди.

Reload screenshot /private/tmp/ui06-unified-reloaded.png захватил IDE вместо Chrome, не подтверждает UI. OS capture больше не повторялся. Визуальное сравнение нового композера остаётся открытым.


## UI-06 — исправления согласованного пакета24.12

Владелец одобрил4findings. Реализованы подтверждение замены заполненного composer черновиком (cancel сохраняет, confirm вызывает прежний loader; actor/busy guards), media children PublishPanel между description/location без CSS order, --web-page-bg и перестановка footer selector. ESLint3 непосредственно изменённых TS/TSX, Stylelint1, strict OpenSpec и diff check PASS; Header ESLint PASS предыдущего прохода переиспользован. Единственный новый production npm run build PASS, /private/tmp/ui06-composer-build.log exit0. Повторный reviewer/full suites не запускались: новый независимый риск не возник.

Старый dev41840 остановлен по постоянному разрешению, web запущен с прежним API_URL=http://127.0.0.1:4000. Первый старт столкнулся с завершающимся старым процессом/lock, повтор после его завершения успешен; env-файлы/backend/storage/keys не изменялись. Точный системный screenshot через CoreGraphics/JXA не получен (ошибка преобразования window list), дальнейшие попытки прекращены. Полное визуальное совпадение нового композера не заявляется; снимки старого экрана/IDE не доказательство. Ручная приёмка photo/draft/keyboard/themes/responsive и пункт7.3 остаются открытыми.


## UI-06 — приёмка владельцем24.12

После коммита a00f237 владелец сообщил «да, все окей»: ручная приёмка подтверждена. Отдельных результатов по каждому edge case он не предоставлял; агент не заявляет автоматическую/визуальную проверку всех сценариев. Screenshot comparison агентом остаётся незавершённым. Локальный runtime next40453 слушает3000, разрешённый HTTP GET /ru/create200; предыдущее sandbox-подключение000 не означало падение сервера. Push/PR и merge не разрешены этим подтверждением.


## UI-07 — реализация и единый review24.12

Ветка feat/ui-settings-profile отa3d8812. Реализованы nav5links/aria-current, avatarleft/formright heading/intro/namepair/geopair, ошибки около полей, localized avatar labels/hint, safe modal/targets. Controllers/API/auth/cache read-only. Scoped ESLint5TS/TSX и Stylelint5SCSS PASS, strict OpenSpec/diffcheck PASS. Один independent read-only Sol/medium review полного diff /private/tmp/ui07-review.diff: один доказанный P2. Build ещё не запускался до согласованного исправления.

Единый пакет владельцу до правок:
- P2, источник reviewer: MyProfileSettingsPage.module.scss:66 breakpoint760 заменил1024. При769 LTR/auth sidebar форма257px, DatePicker popup320 (344coarse) выходит за viewport39/63px. DateOfBirthField max-width ограничивает wrapper, не внутренний popup. Предлагается вернуть breakpoint1024 для локальной one-column композиции; shared DatePicker не менять. До согласования код по finding не исправлен.

Других доказанных регрессий review не выявил:5routes/gates/keyedactorform/callbacks/validation/crop316→512/6locales сохранены. Manual save/refetch/avatarcrosscache/account-switch/RTL/shortscreen/keyboard ещё не проверены. Для screenshot впервые получен точный CGWindowID через Swift (без blind keys), выполняется один capture текущего Chrome; screenshot не равен ручной приёмке. Новых тестов/зависимостей/runtime restart/backup/миграций/full suites нет.

Точный capture Chrome получен: /private/tmp/ui07-settings-current.png. На текущем authenticated dark desktop видны новые heading/intro/namepair/avatar и5tabs. Композиция сопоставлена с профильным референсом: сохраняются реальная delete-кнопка и пятая вкладка; mock camera shortcut не добавлен. Снимок содержит реальные данные локального профиля, поэтому не публикуется в Git/карточке как обезличенный. Light/compact/modal/RTL screenshot ещё не получены; полное визуальное соответствие не объявляется.


## UI-07 — согласованная коррекция полей и аватара24.12

Владелец одобрил visual correction и календарный P2. Выполнены input person/calendar icons, local geo icon, save check, radius10/local semantic gradient, camera shortcut к прежнему picker, change-photo label6локалей и one-column≤1024. Scoped ESLint4/Stylelint3/OpenSpec/diffcheck PASS; один production web build PASS, /private/tmp/ui07-web-build.log exit0. Предыдущие неизменённые SettingsTabs/content/Modal/DateSCSS checks и review переиспользованы; нового независимого риска нет.

После build владелец отклонил сужение всей frame680: просил именно внешний вид полей и отсутствие красного avatar-cross. Frame1040/avatarcolumn192 возвращены; delete сохранён нейтральным текстовым действием. После этого только AvatarSection ESLint и3затронутых SCSS Stylelint PASS; production build последнего удаления/ширины не повторялся, прежний результат не объявляется сборкой последнего diff. Никаких API/model/deps/infra/runtime изменений.

Dark screenshot прежней версии получен точным capture окна; refined screenshot /private/tmp/ui07-settings-refined-dark.png не используется как доказательство последнего указания владельца. Снимки содержат реальные profile data, в Git не публикуются. Новые обе темы/compact/RTL/modal/keyboard и ручная приёмка save/refetch/avatarcrosscache/account switch ещё впереди. Полное визуальное совпадение не заявляется.


## UI-07 — приёмка и разрешение PR24.12

Владелец ответил «отлично открывай пр» после d6113ac/a33acfb: итог текущего UI принят, публикация разрешена. Детальных отдельных результатов edge cases владелец не предоставлял; обе-theme/compact/modal/RTL screenshot comparison агентом не завершён. Последний production build предшествует небольшим width/delete уточнениям, их scoped lint PASS; полный build final HEAD не заявляется. Успешные проверки не повторялись.


## UI-08 — реализация и проверки24.12

feat/ui-settings-devices отf221f51. Реализованы header/intro/primary bulk с прежним callback/disabled, sections current/otherscount, card realtitle/IP/lastActive, success-only empty, status/alert и6локалей. Только3webpresentationfiles; hook/viewmodel/API/auth/backend/sharedframe read-only. Source review полного diff /private/tmp/ui08-review.diff один Sol/medium без доказанных findings: keyed userId/current-filter/no-current-terminate/pending/account/error gates сохранены.

Scoped ESLint2TSX/content и Stylelint1SCSS PASS, strict OpenSpec/git diff --check PASS. Один production web build PASS, /private/tmp/ui08-web-build.log exit0. Полные/backend/admin suites/отдельный typecheck/new tests не запускались: нет logic/API diff. Начальная JSX authoring опечатка закрывающего h3 исправлена по formatter до review/checks; успешные проверки не дублировались.

Точный локальный screenshot Chrome /private/tmp/ui08-devices-dark-private.png фактически показывает LIGHT theme (имя файла не определяет тему), текущую сессию и0others, disabled bulk. Композиция title/action/current/others/meta просмотрена против reference; geo/logos/menu mock не добавлялись по design. Снимок содержит реальные локальные session metadata, в Git/карточку не публикуется. Тёмная тема, compact/RTL/keyboard, multiple/unknown/error/pending/401/409/accountswitch и реальное one/bulk termination владельцем ещё не подтверждены. Нет заявления о полном визуальном совпадении. Актуальный dev58066 обслуживает исходники без перезапуска, backend/env/storage/keys не менялись; backup/миграций нет.

Ручной checklist владельцу: load/error/empty/several/long IPv6/title/date fallbacks; current безterminate; terminate выбранной другой и bulk сохраняют current; pending/retry/error401409/account switch; light/dark360/768/1440/short/RTL/keyboard. Это открытая приёмка, не автоматический тест. Commit/push/PR и merge различаются; push/PR отдельно.


## UI-08 — замечание владельца и удаление accuracy24.12

Владелец отклонил первоначальное визуальное сходство и явно потребовал убрать суточную погрешность. activityAccuracy JSX удалён; dictionary/backend accounting и lastActive не менялись. Identity теперь содержит иконку по уже существующему formatter title, имя/OS двумя строками, дата отдельным блоком с calendar, bulk logout icon. Unknown не обозначается Desktop. Shared frame/handlers/gates/API прежние. Затронутые TSX/SCSS lint PASS; production build предыдущей версии не объявляется проверкой нового JSX. Full screenshot/multi-state/обе темы и ручная приёмка текущей коррекции ещё не подтверждены.

UI-08 публикация: владелец «окей открывай пр» после последних поправок. Итоговый scoped TSX ESLint PASS, Stylelint последнего SCSS PASS, diffcheck PASS. Старый production build не выдаётся за final HEAD; новый full review/build/screenshots не запускались. Отдельных результатов всех manual edge cases владелец не предоставлял; публикация не подменяет их проверку.


## UI-09 — focused commits и итоговый review24.12

Владелец согласовал композицию и потребовал отдельные коммиты. ea80d84 — HomePage/frame/title/counter/states; a776553 — cards/description-before-media и feed carousel counter;9acef60 — shared viewer responsive SCSS. SSR/query/mappers/URL/actor/mutations/API/auth/backend не менялись. Перестановка JSX сохранила edit/comment/like handlers, keyboard активация media wrapper теперь игнорирует события его дочерних controls.

Адресные ESLint5TS/TSX/content и Stylelint6SCSS PASS (каждая группа проверена отдельно, результаты неизменённых файлов переиспользуются), strict OpenSpec/git diff --check PASS. personal-feed21/21 PASS: первый прогон16/21 выявил новый heading без.value при mockedIntlayer object; исправлено в HomePage, результат21/21. Один промежуточный повтор не применил правку из-за ошибочного относительного пути в web cwd и повторил тот же fail; фактическая правка выполнена затем из repo root. Финальный HomePage ESLint после.value PASS. Production build не запускался: ждёт review fix approval.

Один independent Sol/medium read-only review /private/tmp/ui09-review.diff: один доказанный finding, единый пакет владельцу до правки:
- P2: web/src/widgets/post-viewer-modal/ui/PostViewerModal.module.scss:19 overflow-y:auto ограничивает горизонтальный overflow; в RTL desktop HeaderActions dropdown по-прежнему right:0/width204 (components/PostViewerHeaderActions.module.scss:34–38), уходит за левый край modal и обрезается/создаёт горизонтальный scroll. Предлагается только right:0→inset-inline-end:0 в локальном menu SCSS. Сохранить вертикальную прокрутку. После согласования — только Stylelint этого файла и один web build. До согласования код по finding не исправлен.

Других доказанных регрессий review не выявил; compact profile carousel/URL/actor guards и callbacks viewer сохранены. Screenshots UI09 не подтверждены: первые windowIDs оказались устаревшими/невидимыми; combined activate/select/capture дал снимок другой вкладки devices, не feed. /private/tmp/ui09-feed-current-private.png не является доказательством ленты. Full visual match/light-dark/compact/viewer/RTL/keyboard/Back/commentfocus/current-account manual не заявляются; owner checklist в tasks4.4 остаётся открытым. Референс viewer отдельно отсутствует, утверждена предлагаемая композиция.

## UI-09 — локальный runtime24.12

Владелец сообщил зависание всех переходов и попросил restart. Backend41772 readiness200, web40453 отвечал на HTTP, но работа клиентской навигации этим не подтверждалась; старые HMR errors в логах не доказывают причину текущего зависания. Apple Events JavaScript выключен, настройка не менялась. Web40453 остановлен, первый restart столкнулся с блокировкой завершающегося процесса; после exit143 старой session58066 повторный старт успешен: PID47693/session74360/API_URL4000. Feed/messenger HTTP200, settings безсессии307expected. Backend/env/keys/storage не менялись, backup/миграций нет. Владельцу предложен Cmd+Shift+R для нового клиента; пользовательская навигация после обновления ещё не подтверждена.


## UI-09 — запрошенные локальные demo data24.12

Владелец выбрал7days для popular/tags и явно запросил10–20mockusers с постами/лайками/комментариями и связями текущему аккаунту. По authenticated profile evidence выбран publicprofile3/profile_check_1796066360; username/ID дополнительно assert вseed. Созданы15 verified demo users с уникальным ui09_demo_*@example.invalid prefix, неизвестными random passwords через штатный PasswordHasher, существующими local mock photos и действительными FK. Никаких mail/session/notifications/runtime/env/infra/prod изменений, schema migration не выполнялась.

Перед выполнением один узкий database read-only review ephemeral /private/tmp/ui09-seed.cjs нашёл P1: FScleanup при неизвестном результате COMMIT мог удалить references. Finding показан владельцу, получено отдельное «да». Исправлено: verification ждёт тот же advisory lock, после завершения transaction проверяет uploadUUID; удаление только при подтверждённом0 references, при неясности files сохраняются. После этого node --check PASS и одно seed выполнение exit0. Повторный reviewer не запускался: исправлен конкретный риск, новые риски не добавлены.

Фактическая SQL проверка:15accounts/15profiles/45posts, все45в7days/60postimages/285likes/135comments и15following+15followers сprofile3. Публичный GET posts/all/0?pageSize12 HTTP200 возвращает12demo items; первое imageGET200 image/jpeg. Avatars15 также указывают реальные local media files. Другой active account6 не менялся, исходные данные/пароли целевого аккаунта сохранены. Файлы только в existing backend/var/post-images/images, no external protected media. Seed не обещает готовности ещё не реализованных рекомендаций/tabs.

Владелец также запросил cover profile: создана отдельная карточка PVTI_lAHOBX6bH84BtX3zzhUybiI. Полный feed scope перепланирован в существующем web-feed-viewer-layout; старые UI-only ограничения отменены, новые backend contracts/schema требуют архитектурного согласования до кода.


## UI-09 — first backend teaching step24.12

Owner approved full design and detailed small commits. Plan8569683 records approval and prior demo-data evidence. Implemented only feed input/cursor validation; no HTTP handler, SQL, schema or UI changes in this step. Minimal TDD: targeted TypeScript compilation of `backend/tests/feed.validation.test.ts` and its imports (not production/full build); RED7/7 failed on explicit unimplemented stubs, first implementation6/7 PASS with repeated-cursor error classification failure, fixed non-string cursor validation, final7/7 PASS. Covered defaults/limit/allowlist/repeated query, Russian/Hebrew/NFC tag input, tab/tag cursor scope, invalid dates/future/out-of-window positions, fixed asOf, microseconds and inclusive7-day/year-boundary. Scoped ESLint production module+test PASS. Test registered in existing backend test command without dependency/lockfile changes. Full suite/build/integration/browser/runtime/migration not run: handlers/DB/UI unchanged. General final review remains pending for the complete implementation; no new per-step independent review.

Проверка diff этого шага: P3 `backend/src/modules/posts/feed.validation.ts:98` — new blank line at EOF, `git diff --cached --check` exit2. Предлагается убрать только последнюю пустую строку; владелец уведомлён до исправления, async approval ожидается. Тесты/ESLint не затронуты; общий independent review полной реализации ещё впереди.

Владелец ответил «да исправить и закомитить»: согласованная P3 пустая EOF строка удалена. Повторная проверка ограничена diff; ранее успешные7тестов/ESLint не повторяются, runtime не менялся.

UI09 feed SQL/controller TDD: новый feed-discovery.integration.test.ts RED (отсутствующие handlers404), после реализации3/4casesPASS и tag SQL alias500; read-only SQL доказал ORDER BY alias COLLATE issue, исправлено outerquery; итог5/5testsPASS (4cases+parent). Реальная isolatedPostgreSQL с migrations и HTTP, fixturesvisible/blocked/unverified; own/following/public/ranking/window/cursor/expectedviewer, ru/he/NFC/distinct tags и privacy рекомендации. Ни рабочая БД, ниruntime не менялись. Финальный lint/review/build впереди.

UI09 search TDD: discovery-search.integration.test.ts RED на отсутствующих routes404 →GREEN4/4 (3cases+parent). Проверены literal100%_, Unicode, blocked exclusion, public DTO exactkeys, multipage/profile scope, changedkind/query cursor400, boundedquery и expectedviewer409. Изолированная БД, рабочая БД/runtime неизменны; lint/review/build финальные впереди.

UI09 saved TDD RED (routes404)→GREEN4/4 (3cases+parent): idempotent PUT/DELETE, private crossactor/guestfalseDTO, savedcursorpages, guest401/viewer409/CSRF403, каскад postdelete. Schema migration0027 сгенерирована штатным Drizzle без чтения generated snapshot, SQL только additive table/FKs/index. Проверки в isolatedDB; localruntime не migrated. Изменены backend+frontend DTO consumers вместе, полная затронутая posts contract suite запланирована в финальной проверке.

UI09 frontend composition: реализованы HomePage header/search/URLtabs/sidebar, scoped keyset hook и API client/6локалей. Финальные lint/stylelint/personal-feed regression/build и visual/manual ещё не выполнялись; этот этап не объявляется визуально принятым.

UI09 actions/shared viewer этап: API-backed save/share, actor-scoped cache updates и расширение follow/like invalidation; общая URL viewer implementation для нескольких страниц. Functional/frontend regression и итоговый review/lint/build запланированы после завершения всех согласованных frontend шагов; browser acceptance пока не заявляется.

UI09 Search/Favorites frontend: реальный API, typedkindqueries, debounce и actor/query guards, profile/post/tag links, saved cards/retry/more и shared route viewer. Проверки этого кода входят в один финальный проход; до него готовность/визуальное совпадение не заявляются.


## UI09 final review and approved correction package

Один independent read-only review нового7015263..ca24326 завершён, generated snapshots исключены. Единый пакет владельцу до правок: P1 `PostRouteViewer.tsx:48`/PostsController.read+user — unbound cookieactor мог положить privateisSavedB в cacheA; P2 `discovery-search.service.ts:28` NULtagcursor→SQL500; P2 `discovery.validation.ts:27` year0000 и popularwindowunderflow→SQL500; P2 Stylelint56formaterrors4SCSS. Предложены Expected-Viewer+cacheclear/me recheck, cursorformat/range checks и форматирование. Владелец ответил «да» на весь пакет; только после этого начаты fixes.

До fixes: backendESLint16PASS/webESLint38PASS (только прежние deprecationwarnings boundaries), frontend26/26PASS, posts+extendedfeed24/24PASS, OpenSpec/diffcheckPASS; Stylelint4of5FAIL. После добавления regressions RED: backend17PASS/7FAIL включаяparents по четырём новым причинам, frontend detail guardFAIL. После исправления: backend42/42PASS (affectedposts/feed/search/saved/validation), frontend28/28PASS; touched backendESLint8/webESLint4PASS; четыре ранее упавших SCSS после prettier+stylelintfix PASS. Успешные неизменённых файлов не повторялись. Полная сборка/runtime/migration/visual ещё впереди; повторного reviewer нет.

UI09 visual correction25.12 approved: compact tags и panel alignment, name/timefeedvariant, secondarylocalizedcounter. PubliccounterTDD RED404→GREEN1/1 guest+actor exact{totalCount:3}, excludesblocked/unverified. Front29/29PASS, touchedESLintbackend3/web9PASS;3SCSSPASS, UserBadge SCSS shorthand замечание нормализовано в рамках согласованного formatting, целевой StylelintPASS. Старые backend42/42 и неизменённыеlint не повторялись. New counter/AppModule и frontend changes обесценили предыдущие builds — выполняются только affected backend/web builds, без повторного review/backup/schema.


## UI09 итог локальной реализации25.12

Основной full-layout source a377635; последующее уточнение likes total —435781e, доказательства ниже. Backend42/42 affected contracts и public-counter1/1, frontend29/29, scoped lint/stylelint PASS. После согласованного visual follow-up новые affected backend/web builds оба exit0; отдельного typecheck или повторного full suite не было. Первая прежняя web build остановилась до compile на transient Intlayer generatedmodule missing при параллельном dev watcher; watcher остановлен, штатный intlayer build --no-cache, повтор только упавшего build PASS. После более поздних согласованных source changes выполнены ровно affected builds, их новый повод зафиксирован выше.

Local0027: одна `/private/tmp/ui09-before-0027.dump`,125776bytes, проверена реальным pg_restore во временную БД и сравнением counts. VerificationDB удалена, одна backup сохранена. После миграции journal28; accounts19/posts50/images66/likes290/comments137/follows32 сохранены, новая saved table пуста. Первый launcher завершился до backup из-за root/workspace module resolution; путь исправлен на backend, затем единственный dump+restore+migration успешен. Новых миграций/backup после визуального follow-up нет.

Runtime backend74781 и web74872/session91936 соответствуют последнему source. Mail/VAPID значения перенесены в памяти из прежнего процесса и проверены конфигурацией, без печати/ротации/.env правок; media directory прежний. Первый readiness poll нового процесса53238 ошибочно использовал/api/v1/ready; сам процесс был healthy, корректный/ready200 подтверждён без лишнего restart. Позднее backend обновлён только из-за нового countercontroller; теперь readiness сразу200. Новые same-origin feed/tags/recommendations/search200, saved/me401guest, pagesfeed/search/favorites200; после counterfix public-user200{totalCount:19}. Production/dependencies/infra не менялись.

Визуальные доказательства: actual authenticated Chrome window1440 снят native API, корректный URL/titleFeed подтверждён; последующий полный matrix выполнен отдельным guest Chrome profile без изменения пользовательского браузера и без blind keys. Первые CLI файлы light/dark оказались одной OS theme и не считались доказательством. Финальный CDP matrix подтвердил `innerWidth=scrollWidth`1440/768/360 и actual theme light/dark,16реальных постов на каждой ленте. Снимки `/private/tmp/ui09-feed-{light,dark}-{1440,768,360}.png` просмотрены; согласованные chips/metadata/counter исправления видны, root overflow нет. Дополнительно `/private/tmp/ui09-viewer-light-1440.png`, `ui09-viewer-dark-360.png` с multi-photo arrows/dots/comments/actions и `ui09-search-dark-1440.png` с реальными результатами. Screenshot evidence JSON сохранён в private/tmp; изображения/браузерные профили не добавлены вGit. Это визуальная проверка блоков, не обещание pixel-identical данных или ручной приёмки.

Открыто только owner manual checklist5.5: actualaccountsave/share/follow, Back/profile/commentfocus/edit/delete, RTL/keyboard/errors/accountswitch на пользовательских устройствах. Код и тесты не считаются подтверждением этих ручных действий. Никаких push/PR/merge/archive без отдельных разрешений.


### UI09 likes total — уточнение владельца25.12

Владелец потребовал видимый общий счётчик «как в Instagram». Уточнено: отдельная жирная строка под actions, а не число возле сердечка. Использован existing PostLikesSummary count-only mode без передачи имени liker; total не превращается в «имя + ещёN», нулевое значение видно. Подключено в FeedPostCard и PostViewerFooter, backend/DTO/права не менялись. Уплотнены только отступы/вес строки. После уточнения добавлены real-component regressions на124/125/0 и наличие likername: RED воспроизвёл прежний namedsummary/отсутствие zero, GREEN31/31. Изменённые TSX2ESLint и SCSS2Stylelint PASS. Прежние backend43проверки и review переиспользуются; новый webbuild/screenshot обусловлены только этой явно запрошенной поправкой.

Likes follow-up435781e: affected web build exit0; активный dev74872 подхватил source без перезапуска, backend74781 не менялся. Только затронутые feed1440dark/360light и viewer1440light/360dark screenshots повторены, actualtheme/width/scrollWidth подтверждены; явный count-only total виден наdesktop/viewer, на коротком mobilefeed находится ниже actions при прокрутке. Ранее успешные768/другаятема/Search снимки переиспользуются как доказательство остального layout, не выдаются за новые снимки счётчика. Counterrow использует6существующих plural translations. Числа отражают liveAPI, не фиксированныеfixturevalues.


### UI09 sticky sidebar25.12

По явному запросу владельца desktop recommendations/tags закреплены через sticky в HomePage.module.scss дляwidth>1100. Offset берётся из existing --header-h +16px; max-height100dvh−header−32px, internaloverflow-yauto/overscrollcontain/thinscrollbar. Layout/providers/API не менялись; compact поток сохранён.

ScopedStylelint изменённого SCSS1PASS иdiffcheckPASS. Узкая фактическая scroll-проверка в отдельном Chromeпрофиле:1440×1100dark и1440×600light, window.scrollY900, aside.top88(совпадаетсoffset), normalheight790, shortheight496/scrollHeight790 и последнийtagдоступен после internal scroll. RootscrollWidth1440 в обоих; снимки `/private/tmp/ui09-sticky-desktop.png` и `ui09-sticky-short.png`, evidence JSON просмотрены. Это проверка sticky и доступности, не повторная ручная приёмка всех feed actions. CSS-only правка не требует appbuild/backendtests/runtime restart; прежние sourcechecks переиспользуются.


### UI09 reverse-scroll toolbar25.12

Владелец запросил возвращение feedheader без прокрутки к началу. Реализован локальный useFeedToolbar: pure direction reducer, immediate up1px reveal,12pxdownthreshold, focusin удерживает видимость; passive scroll+RAF и ResizeObserver measure. Cleanup отменяет RAF/observer/listeners. Toolbar sticky под existingglobalheader, CSS transform скрывает вниз, reduced-motion отключаетtransition; sidebaroffset/maxheight учитывает actualtoolbarheight. API/providers/globalheader не менялись.

ReducerTDD RED2unimplemented→GREEN33/33 frontend. ScopedESLint2 иStylelint1PASS. Фактическийscroll1000→999:1440×1100dark paneldownbottom71/header72, uponetop72/bottom173, sidebar189;1440×600light сselectedtag uponetop72/bottom238, sidebar254/bottom584;360×900dark uponetop124/bottom270.59 под guestheader124. Везде focus удержан, rootwidth равенviewport, sidebarнеперекрыт. Снимки `/private/tmp/ui09-toolbar-{desktop,short,mobile}.png`, evidence JSON; mobile просмотрен. Это узкая проверка нового взаимодействия, общий owner checklist5.5 остаётся открытым. Affectedwebbuild запущен из-за нового TS hook/wrapper; backendchecks/runtime не повторяются.

Reverse-scroll follow-up: affected web production build/TypeScript exit0. Непроверенных находок по этому небольшому diff нет; отдельный reviewer/backendbuild/restart не требовались. Активный web74872 получил source черезHMR, подтверждено фактическими снимками; прежние backend43проверки сохраняются.

UI09 owner acceptance25.12: «да проверил, открывай пр» после reverse-scroll ea1091e. Это явное подтверждение текущего результата и разрешение push/PR; отдельные платформы, RTL и keyboard cases не перечислены и не объявляются отдельно проверенными. Последние frontend33/33/targetlint/style/webbuild, ранее backend42+counter1 и visual evidence переиспользуются, повторных проверок/сборок/runtime действий нет. OpenSpec5.5 отмечен по фактическому ответу владельца; merge/archive не выполняются.

### UI09: исправление CI PR54, 25.12

CI run51791630847: 252/255 тестов прошли. Schema inventory не учитывал `user_saved_posts`; search/feed завершались ошибкой `terminating connection due to administrator command` при очистке временной базы. Владелец согласовал обе правки: inventory обновлён, discovery fixture отслеживает client `end` для своего и прикладного pool, дожидается закрытия сокетов и удаляет базу без FORCE по существующему образцу follows tests.

Адресная компиляция пяти затронутых test entries, ESLint двух изменённых TS-файлов и diff check успешны. PostgreSQL: identity-schema, discovery-search, feed-discovery, saved-posts, public-users — 30/30 PASS. Полный CI локально не дублировался; исправление гонки окончательно проверяется повторным CI. Код приложения, миграции, зависимости и runtime не менялись.

### Восстановление пароля: schema, шаг1 · 25.12

Ветка feat/password-recovery от актуального origin/main9898e26 после разрешения владельца. Одобрены OpenSpec architecture и отдельная recovery-очередь; код этого шага ограничен schema/миграцией0028 и identity-schema constraints. FK/уникальность/хеш/trimmed email/даты/defaults и удаление зависимостей проверены на временной PostgreSQL базе. TDD: новый inventory сначала RED без двух таблиц, после schema/migration GREEN13/13. Адресная TS-компиляция и ESLint двух изменённых файлов PASS. Generated Drizzle snapshot сохраняется для дальнейших миграций, обычная проверка выполнена по schema и SQL без чтения snapshot.

Это только хранение: TTL30мин, cooldown60сек, worker, endpoints и session revoke должен выполнять следующий прикладной код. Рабочая БД, runtime, env/зависимости/инфраструктура не менялись; backup не создавалась, поскольку рабочая миграция не выполнялась. Full suites/build/browser automation не запускались. Independent review чувствительного готового сценария запланирован один раз по всему feature diff; текущий ограниченный schema diff просмотрен координатором.

### Восстановление пароля: промежуточный итог реализации25.12

После «все делай» реализованы backend request/reset/codec/worker/CAPTCHA и web adapters/forms/cache/retry; scope сохраняется, push/PR отдельно. Первый HTTP TDD RED404→GREEN4, затем расширенный recovery5/5 PASS включал SMTP retry, rollback, foreign cookie, существующие WS/SSE закрытия. Recovery/config unit10/10 PASS; новые web4/4 PASS; ESLintbackend16PASS, frontend11—0errors/1warning (unused isLengthInvalid). Это результаты соответствующих промежуточных версий.

При последующем добавлении login/reset race широкая вставка в test внесла undefined sessions вне scope: актуальная targeted TS compilation RED TS2304. Несмотря на это orchestration ошибочно запустил ожидавший PG набор; его нельзя считать подтверждением корректной сборки. Результат32tests:17pass/15fail; registration и notification SSE прошли, WS custom mock не поддерживает новый subscribeRevocation (9timeout cases), recovery имеет каскадные ошибки после первого ReferenceError. Existing registration-validation/verification-tokens8/8 PASS. До согласования общего списка находок код по ним не исправлялся; build/runtime/миграция не запускались. Один final independent review покрывает feature; дополнительные Git diff материалы переданы для завершения недостающего покрытия того же прохода.

### Восстановление пароля: итог после согласованного пакета25.12

Владелец одобрил весь пакет находок. WS подписывается на revoke до финального me; SSE регистрируется до финальной revalidation и не отправляет ready/hints до её успеха. Transient me error сохраняет actor/cache и инвалидирует me, подтверждённый401/null очищает private cache. Исправлены integration scope, WS mock, ожидание racing login и lintwarning; controlled hash/verify barriers доказывают обе очередности login/reset. Дубликат review не запускался. Targeted compile PASS; исправленные recovery/WS/SSE28/28 PASS, web5/5 PASS; адресные backend7/frontend2+последнийform1 lint PASS без sourcewarnings. Предыдущие schema13, recovery/configunit10, registration-validation/verification8 и успешные public-registration проверки неизменённого кода переиспользованы. Backend production build/TypeScript PASS.

Web build сначала блокировался sandbox DNS Google Fonts (curl не разрешает hostname внутри, вне sandbox200), затем обнаружил повреждённые генерируемые .next/dev/types от живого dev и nullable params формы. Dev остановлен, удалён только повреждённый dev-types кеш, params исправлен; словари Intlayer восстановлены существующим CLI build --no-cache при остановленном dev. Итоговый web production build/TypeScript exit0, localhost возвращён. Это адресные исправления фактических сбоев, без ослабления TypeScript, env/config/dependencies/CI. Браузерная автоматизация не запускалась.

Одна backup `/private/tmp/password-before-0028.dump`,128375байт, реально восстановлена во временную БД и сверена до миграции.0028 применена, journal29; сохранены19accounts/50posts/66images/292likes/137comments/32follows/1saved. Recovery/outbox изначально0. Старый backend74781 после SIGTERM освободил4000, но остался жив; после переноса настроек в памяти завершён принудительно, запущен актуальный84747. Web85065 (npm parent85044), оба процесса готовы, mail/push/storage сохранены.

HTTP smoke через localhost: backend ready200, /ru/forgot-password200 без module error, отсутствующий уникальный email204/empty, случайный неверный code400 INVALID_RECOVERY_CODE, чужой Origin403. Писем/аккаунтов этот smoke не создаёт; frontend CAPTCHA в текущем localhost выключена, реальный Google challenge не выполнялся (mocked verifier tests). Почтовой полный flow проверен локальным тестовым SMTP во временной БД. Ручная приёмка владельцем, внешние устройства/реальный CAPTCHA provider, push/PR/merge/archive остаются отдельными действиями.

### Восстановление пароля: ручная приёмка26.12

После согласованной browser-диагностики владелец подтвердил открытие формы в инкогнито. Отказ старой ссылки разобран read-only: она выдана25.12, expires16:20UTC, consumednull; пароль тогда не менялся. По явному запросу обновлён frontend: выявлен повреждённый .next/dev/prerender-manifest.json, удалён только этот generated file при остановленном dev, Next восстановил его. Web205/npm183, backend84747 сохранён; feed/messenger/create-password/ready200. Код, env, зависимости и рабочая БД в этом исправлении runtime не менялись.

Владелец26.12 ответил «да всё ок» после инструкций по свежей ссылке и повторной ручной проверке. Это подтверждает приёмку согласованного результата; отдельные платформы, темы/RTL и live CAPTCHA provider не перечислены и не объявляются отдельно проверенными. OpenSpec manual5.4 отмечен по фактическому ответу. Документальная фиксация не требует повторных тестов, сборок или перезапуска. Push/PR/merge/archive отдельно.

### Статистика автора: первый SQL-шаг26.12

После согласия владельца main обновлён fast-forward до f40c836, создана feat/author-statistics; PR55 merge повторно не проверялся. Согласованный OpenSpec сохранён в092a410. Новый PostgreSQL-тест сначала скомпилирован и запущен: RED MODULE_NOT_FOUND для ещё отсутствующего StatisticsService, fixture закрылась штатно. После реализации service/DTO targeted compile и SQL6/6 GREEN; проверены zero, 2/3/3/3 без fan-out, hidden followers/comments против сохранённых likes, own likes, unlike, soft-deleted parent/visible reply, post cascade и unfollow. Адресный ESLint двух файлов PASS. Одна реализация SELECT, без endpoint/web/schema/migration/runtime изменений; full suites/build/browser automation/backup не запускались.

Service36 + test136 =172 строки; координатор просмотрел SQL/test diff, находок для исправления нет. Единственный independent privacy review остаётся на весь законченный сценарий после endpoint и web; успешные проверки этого шага переиспользуются при неизменённом коде. Документы включены в соответствующий source commit, без отдельного коммита ради статуса.

### Статистика автора: private HTTP26.12

TDD HTTP: scoped compile PASS, Node RED404 при отсутствующем маршруте; после StatisticsController и регистрации AppModule scoped compile/HTTP6/6 GREEN. Проверены guest/invalid/duplicate cookie, exact4numbers/noextraPII, два actor и zero, неизменность session timestamps/rows,409expectedviewer/400query, blocked/unverified/revoked/expired,503origin и приватные headers на ошибках/успехе. ESLint3/diffcheck PASS; SQLservice неизменён, его6/6 не повторялись. Controller43+HTTPtest121+AppModule4=168строк; полный feature review остаётся на итог. Без full suites/build/runtime/schema/миграций/backup/browser.

### Статистика автора: typed web API26.12

После endpoint3bec865 по «продолжай» выполнен отдельный шаг3.1. Test-first Node RED5 при отсутствующем adapter; после реализации5/5 GREEN. Проверены request path/method/expected viewer/noownerbody/signal, zero и обычные числа, malformed/missing/extra/negative/fraction/unsafe counters, сохранение401/409/503 и network/abort errors, отсутствие запроса без actor. Тест использует реальный shared/baseApi с fake fetch; только HTTP boundary подменён. Адресный ESLint2 PASS (старые deprecation messages конфигурации не менялись), API41+index1+test109=151строка. BackendSQL/HTTP6+6 не повторялись, full typecheck/build/runtime/browser не запускались; полный web build будет после UI и итогового review.

### Статистика автора: чистый компонент карточек26.12

Шаг3.2 по «делай»: StatisticsSummary/SCSS и statistics.content.ts с4подписями в6локалях. Render2/2 PASS на настоящих TSX/ReactDOMServer: успешные нули, четыре semantic пары, декоративные иконки, соответствие подписей значениям и locale formatting en/ru/fr/es/it/he. Подменены только SCSS module и t как контейнер переводов; реальный Icon используется. Scoped ESLint2 и Stylelint1 PASS; прежние warnings boundaries конфигурации не менялись. Код компонента38+SCSS53+тест65=156строк, словарь41строка отдельно (всего197). Проверки SQL6/HTTP6/API5 не повторялись. Полная production сборка, independent feature review и ручная визуальная приёмка отложены до подключения страницы. Runtime, схема, зависимости и env не менялись; браузерная автоматизация не запускалась.

### Статистика автора: actor query26.12

Узкий model шаг3.3: Node RED3 (отсутствующий module) → GREEN3 с реальными QueryClient/QueryObserver. Проверены успешные нули/refresh/error503/retry, сохранение me при503, A→B/guest с abort/cache removal/неотменяемым поздним ответом,401/409 invalidate me и отсутствие запроса для устаревшего actor. Подменены только React hook boundary и HTTP adapter; scoped ESLint1 PASS. Ранее успешные suites не повторялись. Полная page integration, independent review/build/runtime ещё впереди.

### Статистика автора: тексты экрана26.12

Добавлены заголовок, пояснение и тексты loading/refresh/error/retry/identity/guest для6локалей; metadata больше не описывает stub. Scoped ESLint2 PASS. Render summary2/2 повторён адресно, потому что словарь расширен: тест выбирает только4metric keys; поведение карточек сохранено. Page/state integration следующим commit, остальные green suites не повторялись.

### Статистика автора: page integration26.12

Test-first render RED3 на прежнем placeholder → GREEN3 на реальной StatisticsPage/Summary/Dictionary с подменой auth/query hook boundaries и Button. Проверены identity loading/guest/no stats request, transient identity error с/без cached me и retry без logout, успешные4нуля/refresh/pending disabled и aria-busy, viewerB forwarding, initial stats loading и failed refresh без cached totals с retry. Scoped ESLint1/Stylelint1 PASS. Query lifecycle3/3 переиспользован: код модели не менялся. Page107+SCSS53+test100=260строк (новый полезный сценарий вместе с тестами; model и80строк локализации уже вынесены в отдельные commits). Без full suites/browser/schema/runtime, independent review и production сборки — следующие этапы.

### Статистика автора: итоговый review/build/runtime26.12

Один independent review всего scoped diff относительно f40c836: функциональных P1/P2 не доказано. Единственный список показан владельцу после сборок: P3 BFF.md:520–524/docs/architecture.md:329–335 противоречиво описывали промежуточные стадии (web pending/HTTP не зарегистрирован). Предложение — свести к текущей реализации. После ответа «да мы же от бфф избавляемся вообще» уточнён прямой browser→rewrite→Nest путь и исправлены только эти описания; новых BFF handlers нет, другие unmigrated handlers не удалялись. Повторный reviewer и повторные зелёные suites/builds для Markdown не нужны.

Production backend build PASS (/private/tmp/statistics-backend-build.log); web build PASS (/private/tmp/statistics-web-build.log), включая TS и statistics route. На время web build остановлен старый dev, затем восстановлен с прежним API origin/public settings; backend обновлён до собранной версии с сохранением mail/push/image storage. Актуальный backend PID4963 ready200, web npm parent4835. Read-only HTTP: direct/backend statistics401guest и web proxy401guest оба с private,no-store/nosniff; /ru/statistics200 HTML/no-store. SQL6/HTTP6/API5/query3/page3 и lint/style переиспользованы; summary2 повторён только после изменения словаря. Схема/env/dependencies/production не менялись, миграций/backup/browser automation/full suites не было.

Ограничения: настоящий React lifecycle/StrictMode не проверен интеграционно (hook boundaries подменены в тестах), конкретной ошибки review не нашёл. Desktop/mobile/themes/RTL, реальные цифры текущего аккаунта и переключение аккаунтов в браузере принимает владелец. OpenSpec10/11, manual4.4 остаётся открытым. Push/PR/merge/archive не выполнялись.

### Статистика автора: приёмка и разрешение PR26.12

Владелец ответил «да все окей открывай пр»: согласованный результат принят, push и открытие PR разрешены. OpenSpec manual4.4 отмечен по фактическому ответу (11/11); отдельные devices/themes/RTL не объявляются отдельно проверенными. Фиксация приёмки меняет только документы, поэтому повторные тесты/сборки/runtime restart не нужны. Успешные результаты итогового review/build/HTTP сохраняются. Merge и archive отдельно.

### PR56: согласованное исправление CI26.12

Первый CI run51959988787 упал на web lint: три новых mjs harness использовали локальное имя module, запрещённое @next/next/no-assign-module-variable; variant не использовался. После показа единого P2 пакета владелец ответил «да исправляй». Исправлены только локальные имена loadedModule/_variant в statistics-page/query/summary tests; VM ключ module сохранён. Адресный ESLint3 PASS, затронутые Node tests8/8 PASS; повтор оправдан изменением harness. Код приложения/CI rules не менялись, успешные production builds/SQL/HTTP/API проверки не повторялись, runtime не перезапускался.

### Регистрация: прямые browser adapters26.12

После согласования main обновлён до1efc412, создана refactor/registration-direct-api; merge PR56 повторно не проверялся. План ea9f646. Новый real adapters/baseApi+fakefetch test сначала RED1 на старом URL (остальные3совместимости уже PASS), затем после смены3URL GREEN4/4. Проверены same-origin direct URLs, точные JSON/method/content-type,202 и пустой204, прежние field/409username errors и UI mapping,400confirmation/429/503/network без hidden retries/token refresh. Browser storage globals в harness отсутствуют; backend session purity основана на неизменённом существующем backend и успешном CI51960331221. Scoped ESLint3 включает оба TS и новый mjs, PASS. Общая backend логика не менялась; backend tests/full suites/build/runtime не повторялись. Три handlers удаляются следующим focused step.

### Регистрация: удаление трёх BFF handlers26.12

После adapter commit8035056 точный поиск `/api/auth/registration*` по production web/src/web/app/packages/admin и backend/tests не нашёл callers. Удалены только registration, registration-confirmation и registration-email-resending route.ts (sensitive область согласованного scope). Consumers bffFetch/cookies/bffResponse подтверждены в OAuth/payment handlers, shared helpers сохранены. Новые frontend tests4/4/ESLint3 остаются применимы: adapters/test не менялись, повтор не нужен. Current-state/API/registration документы обновлены без промежуточного web-pending описания. Backend/API validation/service/worker и auth policies не менялись; его CI51960331221/public-registration результаты переиспользованы. Один итоговый независимый review и web production build следуют после завершения diff.

### Регистрация: итоговый review/build/runtime26.12

Один independent review scoped diff от1efc412: доказанных P1/P2/P3 нет. Проверены consumers форм/HomeQueryBridge, rewrite/controller/validation/errors, session purity и полнота3route deletions; shared BFF helpers сохранены. Ограничения: fakefetch tests не проверяют реальную почту/браузерные cookies, browser automation не запускалась; ручная приёмка не подменяется review.

Единственный web production build PASS (/private/tmp/registration-direct-web-build.log); Next routes регистрации отсутствуют в production manifest. Backend source/runtime не менялся, его успешный CI51960331221/public-registration/PG tests переиспользован без rebuild/rerun. При подготовке localhost первый old-route HTTP запрос получил500. Диагностика доказала отдельную dev-cache проблему: .next/dev/prerender-manifest.json невалиден (Extra data, offset686), routes/app-paths manifests корректны и не содержат старых handlers. По постоянному runtime-разрешению остановлен dev, удалён только повреждённый generated file и восстановлен процесс с прежними API/public settings, без повторного build/исправлений приложения. После восстановления JSON валиден. Web npm parent7224; backend4963/ready200 сохранён.

HTTP проверка завершена: /api/v1/auth/registration400VALIDATION_ERROR, confirmation400INVALID_CONFIRMATION, resend400VALIDATION_ERROR на пустом JSON, все без Set-Cookie; три удалённых /api/auth/registration* возвращают404; /ru/sign-up200. Повторён только упавший old registration request, остальные оставшиеся проверки выполнены впервые. Аккаунтов/писем/DB migrations/backup не создавалось. Scoped tests4/4/ESLint3 переиспользованы; код adapters/test не менялся после успеха. OpenSpec6/7: только manual3.3 остаётся владельцу; push/PR не разрешены.

### Регистрация: диагностика Mailpit и ручная приёмка26.12

После сообщения о неполучении письма read-only диагностика подтвердила доступность Mailpit, правильный локальный SMTP и отсутствие backlog регистрационной очереди. По указанному идентификатору найден уже подтверждённый аккаунт; существующий duplicate-email сценарий сохраняет нейтральный202 без нового письма. По второму идентификатору аккаунта не найдено; причина конкретной второй попытки не установлена. Один контрольный POST через реальный localhost rewrite создал отдельный локальный pending test account в example.test и получил202; письмо Confirm your email появилось в Mailpit. Пароль генерировался случайно и не выводился, внешняя доставка не использовалась.

Владелец уточнил «нет я проверил все работает»: текущий direct-registration результат принят. Отдельный браузерный прогон агента отменён до запуска; browser automation/скриншоты не выполнялись. Общий ответ не объявляет отдельные устройства/темы/все ошибки проверенными. Предложенное по просьбе владельца уведомление409EMAIL_ALREADY_REGISTERED/локализованное поле пока осталось проектом изменения контракта — без согласования план и код не менялись. OpenSpec7/7 относится к исходному direct-transport scope. Для фиксации приёмки новые тесты/сборки/runtime restart не нужны, push/PR отдельно.

### Регистрация: согласованный email conflict26.12

После «добавляй» текущий OpenSpec уточнён в4артефактах: duplicate email409 вместо нейтрального202 с явным раскрытием наличия адреса; shared error shape/neutral resend и прочие policies сохранены. Public-registration contract suite обновлён до кода: targeted compile PASS → RED202≠409 (pending/confirmed) → после замены одной service branch GREEN6/6. Проверены exact error code/message/fields, domain-case equivalence, pending/confirmed, отсутствие Set-Cookie/нового outbox, сохранность credential/profile; остальные expiry/replay/resend/SMTP cases того же suite прошли. Scoped ESLint service/test PASS. Source и test не меняют schema/deps/env; рабочий backend ещё прежний до итогового build/runtime update. Локализация/форма, bounded review и affected builds — следующие шаги; успешный старый transport review повторно не проводится.

### Регистрация: локализованный email conflict26.12

Hook behavior test использует настоящий useSignUpForm, dictionary и error mapper; подменены React/framework hooks, mutation и alert/router boundaries. RED1 (прежняя английская ошибка) → GREEN3/3 после status/code mapping:6локалей/field+alert/значения сохранены/no navigation, новый email идёт к waiting page, прочие409/503 ошибки не меняются. Shared getRegistrationError return shape сохранён. Scoped ESLint hook/content/newmjs выявил1error react-hooks/rules-of-hooks в тестовом h.render, не production hook; источник/предлагаемое исправление собираются с итоговым review до fixes. Source app не трогает CSS; успешные backend6/6 и прочие transport checks переиспользуются. Affected production builds и runtime — после bounded review.

### Email conflict: итоговый пакет и согласованное исправление26.12

Bounded review только нового backend contract/privacy/UI scope (исходный transport не повторялся): единственная P2 web/tests/registration-feedback.test.mjs:75 — React hook вызван в h.render, не распознанном как custom hook. Список из одной находки и минимальный fix показаны владельцу до правки; ответ «да исправь». Renderer назван function useTestForm(), без изменения production hook или отключения lint. Адресный ESLint только исправленного mjs PASS; ранее проверенные hook/content TS неизменны. Затронутые hook tests3/3 повторены из-за изменения harness и PASS. Backend6/6 не повторялся.

После review новые исходники service/hook/content обесценили прежние transport builds: выполнены по одному affected production backend/web build, оба PASS (/private/tmp/registration-feedback-{backend,web}-build.log). Backend обновлён до PID10402 с прежними mail/push/storage settings, ready200; web npm parent10292, прежний API origin сохранён. HTTP на localhost с существующим локальным pending test account:409 EMAIL_ALREADY_REGISTERED, exact code/message/fields.email, без Set-Cookie; /ru/sign-up200. Новых аккаунтов/писем/миграций/backup для проверки conflict не создавалось. Изменение имени тестового renderer после этих builds/HTTP не меняет приложение, повтор сборок/runtime не нужен.

Новых функциональных findings нет. OpenSpec11/12: новая ручная приёмка уведомления4.5 впереди. Браузерный прогон был отменён владельцем до запуска; новых browser/screenshot действий не было. Push/PR/merge/archive не выполнялись.

### Google OAuth: config/dependency27.12

По «приступай» main обновлён fast-forward доbea4a4c, создана feat/google-oauth, согласованный план сохранён8d2ee5c. Merge PR57 повторно не проверялся. npm registry metadata: google-auth-library11.4.1/node>=22, добавлена только эта direct backend dependency с exact version; lock +212generated lines, без соседних dependency updates. npm reported5low/moderate/no high/critical; pending install-script warnings не обходились и allowScripts не менялись.

Новый config test: compile PASS → RED2 (keys ignored/partial accepted) → после readGoogleOAuthConfig/config DI GREEN9/9 вместе с existing config suite. Адресный ESLint5 PASS. Defaults exact shape без Google сохраняется, partial/unsafe/missing origin отклонены без значений, callback закреплён на trusted origin. Никаких Google network requests/endpoints/schema/migration/backup/runtime/env/CI изменений или full suites/build. Следующий шаг — additive schema и provider verification; готовый config не означает Google sign-in readiness.

### Google OAuth: additive schema27.12

Новый schema suite: compile PASS → RED отсутствующих google_identities/google_oauth_intents → после schema/генерации0029 GREEN16/16 вместе с затронутым identity-schema suite. Проверены subject/account unique/FK, hashes/locale/verifier/expiry/stage/link-attempt constraints и прежняя account/credential integrity, migrations journal и exact table allowlist обновлены на2таблицы. Scoped ESLint schema/2tests PASS. Generator использовал dummy local DATABASE_URL только для config parsing, рабочая БД не подключалась. SQL и schema прочитаны, generated snapshot не читался; SQL/snapshot/journal сохраняются вместе. Backup/migration/runtime/full builds ещё не выполнялись.

### Google OAuth: provider verification adapter27.12

Отдельному Sol/medium worker с ownership2файлами передан независимый security-risk компонент, без DI/schema/docs/Git edits. Targeted compile PASS; Node RED28 на отсутствующей реализации → GREEN28, scoped ESLint2 PASS. Координатор прочёл production adapter для интеграции и переиспользовал результаты без повторных прогонов. Проверены PKCE/scopes/fixed redirect/nonce/audience/options/verified email/sub/azp/ошибки/token-redaction; mocked OAuth2Client boundary, не реальные Google calls или собственная проверка криптографических алгоритмов. Source122+test183=305строк: один законченный проверяемый provider module с28кейсами, без смешивания с account/session logic; превышение ориентира100–200 обосновано этим bounded security contract. Итоговый full feature security review остаётся обязательным.

### Google OAuth: shared session issuance27.12

Узкое выделение прежнего issuance из password login: helper41строка, тест88строк, sessions.service3добавления/23удаления. Compile PASS → RED4новых сценария и parent на заглушке → GREEN30/30 с existing sessions suite под Node24.18.0; scoped ESLint3 PASS. Проверены hash-only/TTL/metadata, previous-session-only replacement и общий rollback; password verification/row locks не переносились. Результаты исполнителя переиспользованы без повторного запуска, координатор прочёл helper и diff для будущего Google caller. GREEN /private/tmp/session-issuer-green.log.

### Google OAuth: intent store27.12

Targeted compile0 → RED отсутствующего GoogleIntentsService → GREEN5/5 на изолированной PostgreSQL под Node24.18.0, scoped ESLint2 PASS. Проверены wrong state/browser, два concurrent consume с одним победителем, replay/verifier clearing, supersede и rollback некорректного replacement, browser-bound link proof и попытки1–5/429, expiry и bounded cleanup100без удаления live flow. Первый sandbox runner остановился на Docker permission, затем выполнен с escalation; этот infrastructure failure не считался TDD RED. Логи /private/tmp/google-intents-{red,green}.log. Timer/HTTP ещё не подключены к runtime, рабочая БД не менялась.

### Google OAuth: browser API adapters27.12

Node RED4 missing module → GREEN4/4: real baseApi/fakefetch verifies same-origin paths, CSRF/minimal POST bodies/no token transport, Google redirect endpoint allowlist, structured error preservation, malformed link read rejection and closed callback outcomes. Scoped ESLint TS/newMJS2 PASS (existing boundaries deprecation notices only). Source44/test87lines plus docs form one API commit; UI unchanged and backend HTTP registration still pending. Logs /private/tmp/google-web-api-{red,green}.log.

### Google OAuth: callback presentation27.12

Focused render/interaction4/4 PASS: pending без password form, escaped email/password/error/recovery links, submit preventDefault и busy/empty gating, отдельные me-retry/restart и terminal outcomes. Scoped ESLint view/content/newMJS3 PASS с прежними boundaries notices. Это pure presentation, business logic/async здесь нет; TDD RED не требовался. Log /private/tmp/google-callback-view.log. Browser automation/manual acceptance не выполнялись.

### Google OAuth: identity resolution27.12

Independent worker source92/test165строк, одна transactional boundary. Targeted compile0 → RED9 наstub (после исправления fixture: consumed_at через SQLnow вместо JSDate из-за microseconds) → GREEN9/9 realPG Node24, scoped ESLint2PASS. New/returning, changed provider email, canonical existing-email link/no session, case-sensitive local part, blocked/pending, invalid/expired intent rollback, concurrent same subject/email и deterministic usernamecollision. Account→intent lock, finalTTL и bounded namedconflict retries. Координатор прочёл production source для link/controller integration, проверки не повторял. Логи /private/tmp/google-signin-{red,green}.log. Реальный Google/HTTP/passwordlink не входили в этот шаг; exhaustiveinterleavings не заявляются.

### Google OAuth: recovery first password27.12

Existing recovery suite расширен двумя Google-only сценариями. Targeted compile0 → RED2новых(+parent): отсутствие письма → после eligibility EXISTS(password|Google)/account lock и atomic credential UPSERT GREEN7/7 под Node24.18.0, scoped ESLint2PASS. Проверены request cooldown, first credential rollback при failed revoke, один concurrent reset winner/replay, credential uniqueness/new password login/Googlebinding сохранён, blocked/pending/unbound и completion recheck; прежние neutral/TTL/SMTP retry/password races/foreign cookie/WS/SSE tests того же suite прошли. Temporary emitted build вне backend/dist исключил конфликт с worker; dependencies/migrations доступны через NODE_PATH и symlink, проект/данные не копировались. Первое выполнение не нашло nested backend dependency, затем исправлен NODE_PATH до валидного RED; infrastructure failure не считается business RED. Логи /private/tmp/google-recovery-{red,green}.log.

### Google OAuth: browser lifecycle27.12

Independent worker actualhooks/realQueryClient/mockReact harness: RED→GREEN7/7, scoped ESLint6ownedTS/TSX/MJS PASS. Проверены me-before-auth, private actor cache cancellation/cleanup, retry без повторного linkPOST, linkGET retry, duplicate submit/start, late A→B→A/unmount, strict callback parameters и6locale start. После завершения предусмотренной localised start ошибки testRED6/7→GREEN7/7; повторён только изменённый hook/test ESLint2PASS. Root добавил retryLink view/text (прежний retryMe обещал completedsignin): повтор meaningful view4/4 + scoped view/content/newdictionary/test ESLint4PASS.

Sourcehook126/test164+start46 и page/button wiring образуют один законченный lifecycle step; превышение100–200ручных строк обусловлено async/race coverage, соседний layout/CSS не рефакторились. Source прочитан координатором для интеграции, успешные worker checks не повторялись. Обнаружен реальный nestederror contract mismatch (data.code vs data.error.code); это queued finding, не скрыто за GREEN mock tests, исправления после owner approval единого пакета. Nullme stale state также передаётся review. Production builds/browser/full suites не выполнялись.

### Google OAuth: explicit password link27.12

Independent worker source73/test194строки: одна security boundary с12сценариями. Targeted compile0 → RED13stub → GREEN13/13 на realPG Node24.18.0, scoped ESLint2PASS. Correctactualscrypt/dummycredential, fifthsuccess/sixth429, wrongbrowser/expired/replay, blockedpending, controlled hash/email/block change duringverify, existing exactbinding/conflict, sameintent one winner/concurrentdifferentaccounts samesubject409, AUTH_BUSY и DB-trigger expiry rollback session/binding/previousrevoke. Координатор прочёл production source для HTTP integration, checks переиспользовал. Логи /private/tmp/google-link-{red,green}.log. Реальный Google/HTTP/UI не проверялись исполнителем; финальный independentsecurityreview впереди.

### Google OAuth: Nest HTTP wiring27.12

Targeted compile0 → RED5 missing routes404 → controller/cookiehelper/DI → GREEN7/7 realNest+isolatedPG Node24.18.0; scoped ESLint4PASS. CookieHTTPS __Host/Secure/host-only и clear, missingconfig503/no writes, Origin/CSRF/locale, fixedcallback/scopes/minimalJSON, wrongbrowser/duplicateparams/noexchange, validcallbacksession/me/replay, cancellation/providererror безsessionchange, supersede/expiry/noforeignredirect, browser-bound email-only linkGET и wrong/correctpassword link204/session/me. Provider.exchange mocked наverifiedidentity boundary, actual Google network не выполнялся. Cookie/HTTP/DI+их contracttests сохраняются одной законченной boundary; объём выше100–200ручных строк обусловлен контроллером и7security cases, без mixed frontend/recovery refactor. Логи /private/tmp/google-http-{red,green}.log, временная compile directory общая с recovery, fixtures мигрировали только isolatedDB. Runtime migration/restart/build ещё не выполнялись.

### Google OAuth: legacy cleanup27.12

Tracing до удаления показал callers только старых Google/GitHub adapters/pages/start и4handlers; после замены removed8obsoletefiles плюс неиспользуемые exports/hook. rg по web/src/app/tests для старых OAuth URLs/functions/types вернул0matches (exit1 ожидаемый); shared BFF helpers остаются у auth/update, subscriptions/my-payments, public-user. Scoped authApi/startHook ESLint2PASS, diffcheckPASS. Source Google behavior не менялся, повтор7lifecycle/4API suite не нужен. Исторический RouteMap BFF.md приведён к фактически оставшемуся auth/update, ранее migrated registration/recovery entries также убраны из неверного remaining inventory (app files не затрагивались). Build/browser/runtime ещё не выполнялись.

### Google OAuth: единый итоговый review27.12

Independent security reviewer проверил полный согласованный diff bea4a4c..5a670f1 (generated snapshots исключены, проверки не запускал). Координатор сверил доказательства, сохранил прежние GREEN и проверил конкретный риск оформления заменённой native кнопки по JSX/CSS. Единый пакет владельцу до любых исправлений:

1. P2, reviewer/root: web/src/features/auth/oauth/model/useGoogleCallback.ts:72 читает data.code вместо фактического data.error.code; web/tests/google-oauth-lifecycle.test.mjs:111 использует неверный flat envelope. Wrong password становится unavailable, expired flow не уводит к новому входу. Предлагается nested mapping + реальные HTTP fixtures и обе ветки.
2. P2, reviewer: useGoogleCallback.ts:92/97 фиксирует undefined actor при новом документе и считает initial me→A сменой пользователя. ReactQueryProvider.tsx:8 создаёт пустой cache, AppShell.tsx:29 независимо загружает me; valid result=link signed-in A превращается в failed, возможно перезаписывается cancelled. Предлагается отделить начальное определение actor от последующей смены, сохранить A→B→A/unmount guards, добавить empty-cache startup test.
3. P3, reviewer: docs/features/google-oauth.md:19/23/27/31/35/39 оставляет историческое «не подключён», конфликтующее с итоговой реализацией ниже. Предлагается единый current-state, отдельно pending runtime/manual Google.
4. P3, coordinator UI source inspection: SignInPage.tsx:20 и аналогичный SignUpPage используют native button без оформления; globals.scss:53 задаёт только cursor, AuthPageShell.module.scss:53 только flex. В отличие от прежней ссылки остаются системные button background/border. Предлагается явное оформление иконки без фона/рамки с сохранением focus/disabled. Browser screenshot не выполнялся, оценка по source/CSS.

Других подтверждённых state/identity/session/recovery/privacy нарушений reviewer не нашёл; отдельный leak через null-me не доказан и не включён в пакет. Никаких fixes по findings до ownerapproval. Build/OpenSpec finalcheck/local migration/runtime/realGoogle acceptance остаются следующими gated шагами; .env/секреты/CI не трогались. Более10файлов обусловлены единым Google OAuth flow (backend storage/auth/tests, web consumers/UI, согласованная legacy очистка и документы), а не соседними задачами.

### Google OAuth: согласованный fix1 — nested error27.12

Владелец согласовал весь пакет («да всё разными коммитами»), каждый пункт сохраняется отдельно. Реальный nested PublicHttpError fixture дал RED2: wrongPassword→unavailable и expired GET→retryLink. После чтения data.error.code вместо data.code GREEN8/8 lifecycle, scoped TS/MJS ESLint2PASS (прежние boundaries warnings). Добавлен expired pending GET без повторного lookup; прежние status429/503 и me-retry сохраняются. Логи /private/tmp/google-review-errors-{red,green}.log. Другие находки этим коммитом не исправляются; прежние backend suites не повторялись.

### Google OAuth: согласованный fix2 — initial actor27.12

Три cold-cache сценария сначала RED: initial me→A ломал link/cancelled, baseline pending становился failed. Scope теперь отдельно помнит наличие первого resolved me (включая null guest); первая загрузка устанавливает actor, последующие изменения по-прежнему навсегда отключают scope. GREEN11/11 lifecycle, включая pending link→password completion, cancelled, cold guest и subsequent changes, прежние A→B→A/unmount/me retry; scoped TS/MJS ESLint2PASS. Повтор lifecycle обоснован изменением subscriber/callback guard; backend/прочие web checks не повторялись. Логи /private/tmp/google-review-startup-{red,green}.log.

### Google OAuth: согласованный fix3 — оформление Google button27.12

SignIn/SignUp используют уже существующий shared Button variant=text: без системного background/border, с имеющимися focus-visible/disabled styles. Native button/aria-label/async disabled сохранены, новая CSS abstraction не добавлена. Scoped ESLint2PASS; SCSS не менялся, Stylelint и зеркальные CSS-тесты не требуются. Actual browser/визуальную приёмку выполняет владелец, скриншоты агентом не запускались.

### Google OAuth: согласованный fix4 — current-state docs27.12

Feature guide приведён к подключённым source components/endpoints: удалены исторические «не подключён», сохранено различие source/проверки/live runtime/реальная Google приёмка. Project status, architecture, docs index/backend README и единственный OpenSpec checklist согласованы;5.1review и4.3integration закрыты по фактическим результатам/ownerapproval. Документация сама по себе не требует app tests; проверяются diff/ссылки/остаточные противоречия. Сборки следуют отдельным необходимым этапом5.2 после готового review/fix пакета.

### Google OAuth: production builds и актуальный localhost27.12

После согласованного пакета четыре отдельных fix commits:5470699 nested errors, d49c2e3 initial actor, f3474da icon button, f5d3334 current-state docs. Последний lifecycle11/11 и scoped lint GREEN переиспользованы; прежние backend suites не менялись и не повторялись. Production backend tsc и Next build на Node24.18.0 завершились exit0, strict OpenSpec и diffcheck PASS. Логи /private/tmp/google-oauth-backend-build.log и google-oauth-web-build.log. Ни full suites, ни отдельного эквивалентного typecheck, ни повторного review/browser automation не было.

Одна backup /private/tmp/google-before-0029.dump (136948байт,0600, SHA2561dd2e925fe148f8b1ae140af2d418e8a6150e618066505ce21beb7a12b94dc92) создана с PostgreSQL exported snapshot; восстановлена в временную отдельную БД. Counts и fingerprints account/credential/profile/content + неизменяемые session bindings совпали; временная БД удалена после закрытия соединений. Затем применена только pending additive0029, migration ledger30. Сохранены21accounts/credentials/profiles,15sessions,50posts,66images,292likes,137comments,32follows,1saved; новые Google tables пусты. Volatile session timestamps не сравнивались как immutable data. Evidence /private/tmp/google-migration-result.json, restore log google-backup-restore.log.

Перед restart установлено, что backend10402 запущен раньше новой сборки. Обновлён до66057, ready200, прежние mail/push/storage и config сохранены без вывода секретов. Web parent65726 восстановлен после build с прежним API origin. HTTP smoke: same-origin Google start503 GOOGLE_OAUTH_UNAVAILABLE/no-store/no Set-Cookie (Google keys отсутствуют), sign-in/sign-up/callback cancelled200, старые Google login/GitHub login/callback404, guest me401. Helper /private/tmp/google-runtime-check.cjs завершился exit0. Google network не вызывался; эта503 проверка не объявляется успешным OAuth входом. Actual .env/CI/infra не читались/не менялись, секретные значения не печатались.

OpenSpec18/19: все implementation/review/local-runtime шаги готовы,5.4остаётся до Google client setup и фактической ручной приёмки владельца. Push/PR/merge/archive не выполнялись. Для ручной проверки доступны auth pages/Google error/cancelled; реальные new/returning/password-link/logout/recovery-first-password требуют настроенного Google test client.

### Google OAuth: локальная конфигурация клиента27.12

Владелец создал Web OAuth client, настроил exact localhost callback и предоставил имя скачанного credentials JSON. Файл найден в Downloads и прочитан только для этой настройки, значения в Git/чат/логи не выводились. Проверены web client shape, обе keys и exact redirect URI; Google pair передана в память нового backend через environment с сохранением прежних mail/push/storage. Actual .env/CI/infra не читались/не менялись, секретные копии не создавались. Существующий process66057 обновлён из-за изменения config до69145, ready200. Код приложения/зависимости/БД schema не менялись; повторные builds/tests/backup не нужны.

HTTP smoke через same-origin rewrite: start200 private/no-store, selected client/fixed callback/openid+email/PKCE/nonce/browser-bound cookie проверены в памяти без вывода URL/state/cookie/secret. Own diagnostic intent погашен локальным error=access_denied callback:302 к /ru/oauth/google?result=cancelled, session не создавалась; Google network не вызывался. Helper /private/tmp/google-configured-http-check.cjs завершился exit0. Это проверка подключения config, не доказательство реального Google token exchange.

5.4 остаётся открытым до ручного Google new/returning/password-link/cancel/error/logout/recovery-first-password. Локальный JSON остаётся вне проекта; при полностью новом запуске backend Google pair должна попасть в process environment, файл автоматически backend не читает. Текущие runtime maintenance helpers сохраняют существующие Google env keys при перезапуске. Push/PR/merge/archive не выполнялись.

### Google OAuth: отступы формы привязки27.12

Владелец при ручном Google flow дошёл до password-link экрана и сообщил, что кнопки слипаются с формой; явно запросил отдельный commit. Причина в source: новая link form/action groups не имели layout, прежний callback SCSS задавал только text-align/padding. Добавлены form/container gap24px, отдельные primary/recovery и secondary action groups gap16px, одинаковая ширина основных кнопок, max-width426px и перенос длинного email. Auth handlers/validation/cookie/API не менялись. Полный узкий diff проверен координатором, findings нет; scoped TSX ESLint1 и SCSS Stylelint1 PASS. Это обратимая layout правка: business tests/build/restart/browser automation не запускались, текущий Next dev подхватит изменение. Owner визуальная/полная Google приёмка5.4 ещё впереди.

### Google username: explicit setup flag27.12

Plan уточнён по ownerapproval в c3431d4. Targetedcompile0→RED42703 missingcolumn→schema0030/newGoogletrue→GREEN9/9 GoogleSignin PG suite, scoped schema/service/test ESLint3PASS. Defaultfalse сохраняет existing профили, новыйGoogle profile true; returning/races/identity invariants прежнего suite проходят. SQL0030 — один ADD COLUMN boolean NOT NULL DEFAULTfalse. Generated snapshot/journal сохранены для Drizzle, snapshot не читался; actual migration/backup/runtime ещё впереди после onboarding review.

### Google username: own mutation/me contract27.12

Targeted compile0→RED6 missing endpoint/privateflag→service/controller/privateDTO→GREEN31/31 (username HTTP6 + exact sessions25). CSRF/session/actor mismatch/strictfields/validation/unique/idempotency/established invariant/concurrent names и sameactor single completion проверены, public DTO flag отсутствует. Scoped backend6+web me type1 ESLint PASS; private MeResponse/backend SessionUser и sessions exact assertion обновлены вместе, SSR mapper возвращает тот же DTO без reconstruction. Existing generalized profile PUT не менялся. Runtime ещё требует0030 после review, прежние OAuth suites не повторялись. Логи /private/tmp/username-endpoint-{red,green}.log.

### Google username: web mutation/state27.12

Independent Sol/medium worker реализовал actor-bound adapter/hook с проверкой реального me после PUT, no-double-submit, retry только me после успешного save, nested errors, confirmed actor и A→B→A/unmount guards. Пять hook/API сценариев входят в его GREEN7/7 вместе с UI2; исходники и meaningful tests прочитаны координатором, проверки переиспользованы. Для небольших commits UI-only2tests временно отделены от неизменённых API/hook5cases; scoped MJS ESLint после разделения PASS, без повторного прогона неизменённого поведения. API11/hook86/test~113строк — одна async boundary.

### Google username: guided UI/resume27.12

AppShell использует private flag и показывает UsernameSetup вместо ordinary content/sidebar для pending профиля, включая SSR initialMe/reload; Header/обычные аккаунты сохранены. Пустое поле, policy guidance, выбор/занятость/exit,6локалей и24/16gaps. После save реальный me и переход в профиль. UI2tests возвращены в исходный worker testfile, полный итоговый набор идентичен его GREEN7/7; UI/hook/adapter/content/MJS ESLint и SCSS Stylelint PASS по отчёту исполнителя, source читается координатором для review. Source/UI разнесены с async state на отдельные commits; новый ограниченный review onboarding diff впереди, owner manual не выполнялся.

### Google username: единый onboarding review27.12

Один independent security review нового scope294c4ba..e5fc76c завершён, generated snapshots исключены, проверки не запускались. Одна P2: useUsernameSetup.ts:70 снимает flag через setQueryData до завершения router.replace; AppShell.tsx:72 снова монтирует прежний OAuthGooglePage на /oauth/google?result=success. При медленной загрузке профиля callback useGoogleCallback.ts:123/67 повторяет me и redirect в /locale/, перебивая profile destination. Фоновый me после server save может так же снять guard. Причина установлена по source flow, runtime reproduction не выполнялось; отдельные hook/shell7tests этот стык не покрывают.

Предлагается удержать onboarding completion до route change/исключить повторное монтирование исходного callback и добавить integration case setup→shell→callback с задержанным переходом. До показа пакета владельцу/его согласования код не исправляется. Других подтверждённых проблем reviewer не нашёл: actor/CSRF/recheck/atomic uniqueness/idempotence/established invariant/private flag корректны. Current runtime69145 с Google config остаётся прежним;0030/targetmark/backups/builds нового scope ещё не выполнялись. Новая backup не создавалась заранее.

### Google username: согласованный navigation fix27.12

Owner «да» разрешил единственную P2 отдельным commit. Новый интеграционный тест соединяет AppShell, фактические setup/callback hooks и QueryClient: observer очищает serverflag до получения PUTresponse, переход в профиль задержан. RED вернул oldcallback вместо usernameform; после actor/path-bound удержания шага до committed pathname GREEN8/8, scoped shell/MJS ESLint2PASS. Старый callback не монтируется и не делает home redirect; после загрузки profile route guard снимается. Actor/path смена не переносит прежний setup на новый scope. Новый review не запускался: исправлена согласованная находка, прежние backend/Google suites не изменились и переиспользуются. Логи /private/tmp/username-navigation-{red,green}.log.

### Google username: актуальный runtime28.12

После owner-approved navigation fix8aaa981 production backend tsc и Next build завершились exit0, strict OpenSpec/diffcheck PASS. Логи /private/tmp/username-setup-{backend,web}-build.log. Последние web8PASS/lint2 и прежние new-scope PG9 +username/session31/ownedlint/style reuse; полный OAuth/suites/typecheck/review повторно не запускались.

Непосредственно перед0030 одна backup /private/tmp/username-before-0030.dump,143877байт/0600/SHA2562c7caea18ea3781402b112c10def9b4e567c94dec11cb6e8d53a88062dad89cb. Exported snapshot восстановлен в отдельную временную БД, counts/fingerprints (включая Googleidentity) совпали, verifyDB удалена после закрытия соединений. После0030 точечно отмечен ранее диагностированный новый Google profile владельца: изменён только username_setup_required=true. Прежние fields профиля, username, identity, credentials и session bindings сохранены; новый flag исключён из сравнения старых fields, volatile session timestamps также не сравнивались. Сохранены22accounts/22profiles/21credentials/16sessions/50posts/66images/292likes/137comments/32follows/1saved. Ledger31, pendingprofiles1, Googleidentities1. Evidence /private/tmp/username-migration-result.json.

Перед backend restart установлен stale runtime по времени изменённых compiled modules (не по неизменённому Googlecontroller).69145→72834, ready200, Googleconfig/mail/push/storage сохранены в памяти, .env/секретные JSON не читались повторно и значения не выводились. Web72629 восстановлен после build. HTTP smoke через proxy: ready200, guest usernamePUT401/no-store/no Set-Cookie (route существует и не пишет), sign-in и callbacksuccess pages200, guestme401; пользовательская browser session не читалась. /private/tmp/username-runtime-check.cjs exit0. Browser automation/screenshots не выполнялись, owner должен обновить страницу/выбратьusername/проверитьprofile navigation и reload.

OpenSpec23/24: новый source/review/fix/runtime готовы, pending5.4 — фактическая owner Google/username приёмка. Push/PR/merge/archive не выполнялись.

### Username console fix1: notification cache isolation28.12

Owner сообщил две React cross-render ошибки и запросил отдельные commits. Доказанная общая причина — synchronous глобальный QueryCache listener. Первый регрессионный тест создаёт/обновляет реальный notifications query во время имитации HeaderNotifications render: RED2Reactsetters→GREEN0 после exact ['me'] queryKey filter. Scoped hook/MJS ESLint2PASS, diff просмотрен координатором. Этот commit устраняет посторонние notification events; Header/me scheduling — следующий независимый пункт. Логи /private/tmp/username-notifications-render-{red,green}.log. Backend/schema/runtime settings не менялись.

### Username console fix2: me observer scheduling28.12

Три регрессионных случая дали RED: real QueryObserver lifecycle во время Header render, me-data event в чужом render и readiness до unmount. React updates теперь coalesced microtask с owner/subscription cleanup guard; cache proof инвалидируется синхронно и не восстанавливается после A→B→A. Повторные подтверждения того же actor не вызывают setters, initial snapshot синхронизируется после effect. GREEN12/12 единственного затронутого web suite, scoped hook/MJS ESLint2PASS и diffcheckPASS. Source diff просмотрен координатором, новых findings нет. Логи /private/tmp/username-me-render-{red,green}.log. Контекст TanStack Query subscribe/queryObserver сопоставлен с установленным исходником и Context7: cache notifications синхронные, не React subscription scheduling. Backend/schema/API/style не менялись; повторные builds/migration/restart/browser не требовались, Next dev подхватит изменение. Owner console/manual acceptance остаётся открытой.
