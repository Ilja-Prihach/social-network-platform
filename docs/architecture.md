# Текущая архитектура

Обновлено: 2026-11-30. Реализованный сервер и сохранённые клиентские интеграции различаются ниже. Результаты запусков — в [истории проверок](verification-history.md), развитие — в [целевой архитектуре](backend-design.md).

## Реализованные сценарии

```mermaid
flowchart LR
  Browser[Браузер] --> Web[Next.js web]
  Web --> BFF[Публичные BFF-маршруты регистрации]
  BFF --> Identity[NestJS identity]
  Web -->|Session API через same-origin rewrite| Identity
  Identity --> PG[(PostgreSQL через Drizzle)]
  PG --> Worker[Worker почтовой очереди]
  Worker --> SMTP[SMTP / локальный Mailpit]
```

В `backend/` находятся NestJS, общий пул PostgreSQL, Drizzle и SQL-миграции. `GET /health` проверяет процесс, `GET /ready` — доступность базы. Модуль identity реализует регистрацию/подтверждение/resend и login/logout/me/renew с серверными сессиями. Почтовый worker доставляет сообщения из зашифрованного outbox вне транзакции регистрации; при остановке сервер завершает worker и закрывает пул.

Accounts, password_credentials, email_verifications, profiles и registration_mail_outbox обслуживают этот сценарий. Строка profiles хранит username и отдельный публичный числовой public_id, выдаваемый PostgreSQL identity (миграция0002). UUID остаётся внутренним ключом. `/me` возвращает `profileId`; собственный числовой маршрут показывает username/email по сессии. HEAD-проверка существования чужого номера требует сессию и не отдаёт персональных данных. В текущей ветке GET/PUT `/api/v1/users/profile` восстанавливают общие данные существующей формы, миграция0003 добавляет её поля. Публичный просмотр чужого профиля ещё не подключён; аватар восстановлен в текущей ветке. Таблица sessions используется для проверки/отзыва и суточного продления; браузер хранит непрозрачный секрет в HttpOnly-cookie, база — его SHA-256. Сессия истекает через 90 дней от последнего записанного продления с погрешностью активности до суток.

Web обращается к трём `/api/auth/registration*` маршрутам Next.js, проксирующим `/api/v1/auth/registration*`. Они публичные, не запускают старый refresh и не выдают сессию. После явного подтверждения web показывает форму входа. Login/logout/me/renew обращаются к `/api/v1/auth/*` через один rewrite; их три старых BFF-обработчика удалены. SSR /me идёт напрямую с session-cookie, без Bearer/refresh и продления. Контракт и приёмка — на [странице регистрации](features/registration.md) и в [BFF.md](../BFF.md).

Подготовка публикаций разделяет файлы и метаданные: миграция0004 добавляет `post_image_uploads` в PostgreSQL, а `PostImageStorage` хранит нормализованные JPEG/PNG/WebP вне `dist` и публичного web-каталога. Ключ — UUID загрузки; пользовательское имя файла не участвует в пути. `sharp` проверяет декодирование и применяет ориентацию, ограничены байты, пиксели, время и одновременная обработка. Session guard перед FilesInterceptor проверяет доступ и Origin/CSRF мутаций, multipart ограничен и пишется на диск; POST/GET/DELETE image проверяют владельца/срок, GET отдаёт приватный поток. Проверка/продление черновика и ограниченная фоновая очистка используют блокировки записей; истёкшие загрузки не возрождаются. Editor вызывает эти endpoints через same-origin rewrite, отправляя фото последовательно, чтобы запрос был не больше21MiB. Клиент хранит текст/настройки черновика отдельно по UUID аккаунта и сохраняет их при недоступности фото; ручная приёмка сценария выполнена владельцем в PR17. Создание поста не входит в эту миграцию.

Миграция0005 добавляет `posts` и упорядоченные связи `post_images` с имеющимися загрузками. Unique upload_id исключает повторное закрепление, а published metadata сохраняется с expires_at=NULL. Черновые операции и worker также проверяют отсутствие связи с постом; ошибочно оставшийся срок не должен привести к удалению опубликованного файла. PostsService создаёт post/ordered links/снимает expiry одной транзакцией после проверки владельца и файла; сессия/CSRF переиспользуют существующий guard. Отдельные публичные read/detail/image endpoints по решению владельца фильтруют владельцев с блокировкой/неподтверждённым email и не ослабляют приватный image guard. Списки используют точный createdAt+id cursor и пакетную загрузку изображений без N+1. Серверный render endpoint создаёт отдельную временную копию: центральная обрезка/zoom и упорядоченные sRGB-фильтры реализованы через имеющийся sharp с общими лимитами storage. Исходник черновика не меняется. Точный повтор POST с теми же ordered IDs/текстом/местом возвращает существующий пост. Готовый редактор последовательно получает обработанные копии и публикует их IDs; оригиналы сохраняются для черновика. Клиентские и SSR-списки читают публичные NestJS endpoints, три заменённых POST/list BFF удалены. Счётчик публикаций использует totalCount списка. Web lint/stylelint/build и ручная приёмка пройдены, PR18 вмержен.

## Сохранённые интеграции клиента

В `web/app/api` также есть старые обработчики токенной авторизации, профилей, постов, уведомлений и платежей. Все используют выбранный `API_URL`; автоматического переключения на старый сервер нет. При `API_URL` собственного NestJS отсутствующие endpoints не начинают работать от наличия прокси. Перевод постов реализован отдельным обработчиком Next.js с внешними провайдерами.

Уведомления web переведены с Socket.IO на same-origin SSE с cookie-session. Admin содержит GraphQL-клиент и операции старого API; административные и прочие ещё не подключённые сценарии остаются отдельными задачами. Ожидания клиентов — в [инвентаризации интеграций](api-inventory.md), состояние областей — в [карте функций](feature-inventory.md).

## Первый этап миграции и оставшийся объём

Для сессий уже действует `/api/v1/*` на origin приложения через rewrite в NestJS. Сервер управляет cookie, проверяет состояние сессии/аккаунта, защищает POST точным Origin и custom CSRF-заголовком. Продление запускается браузером при активности, без polling; GET /me и SSR только читают. Суточный cooldown выдаёт сервер. Backend, чистая production-сборка и локальная HTTP/HTTPS-браузерная приёмка проверены.

Переход идёт по одному законченному сценарию: замена, обновление клиентов и SSR, сквозная проверка, затем удаление соответствующих BFF-маршрутов. Вход, выход и текущий пользователь составляют первый реализованный этап; остальные обработчики и helpers сохраняются до переноса их потребителей. Причины — в [решениях](DECISIONS.md), правила — в [AGENTS.md](../AGENTS.md).

### Изменение и удаление публикации

Существующие owner actions используют PUT/DELETE `/api/v1/posts/:postId` через общий proxy. Проверки сессии, Origin/CSRF и валидация переиспользованы; описание обновляется одним owner-scoped UPDATE. DELETE блокирует uploads в порядке ID, затем пост, удаляет связи/пост и выставляет срок фото в одной транзакции. После commit существующий PostImageCleanup удаляет файлы; при ошибке metadata остаётся для повторной попытки. Новых таблиц, зависимостей и очередей нет.

### Хранение и восстановление аватара

В текущей ветке profiles.avatar_upload_id — nullable unique FK на общую metadata post_image_uploads (миграция0006). Активный аватар исключён из операций черновика, закрепления в посте и фоновой очистки независимо от expiry. Хранилище/нормализация и worker публикаций переиспользуются; отдельное файловое хранилище не добавляется. Backend POST/DELETE аватара использует existing session/CSRF/multipart guard. Файл готовится до транзакции; блокировка профиля сериализует замену/удаление, затем ссылка и сроки меняются атомарно. Старый файл очищается после commit, при неуспехе записи новый файл удаляется существующим storage. Публичный GET выдаёт только текущий аватар подтверждённого/незаблокированного владельца. Profiles DTO и posts.avatarOwner получают текущий URL без N+1. Сохранённые controller/modal/crop подключены к API напрямую; прежний avatar BFF удалён. Query профиля обновляется после подтверждённой mutation, черновик общей информации сохраняется; feeds перечитывают avatarOwner. Ручная приёмка владельца ещё предстоит.

### Лайки постов

Миграция0007 добавляет post_likes: составной PK(post_id,account_id) исключает дубли, timestamp и индекс поддерживают чтение реакций поста. Отдельный изменяемый счётчик не хранится. FK с ON DELETE CASCADE сохраняет существующее удаление поста; аккаунт берётся из серверной сессии на следующем API-этапе. PUT/DELETE like API переиспользует session/CSRF и блокировку поста; repeated request не дублирует запись. PostLikesService считает агрегаты, до3аватаров и имя последнего доступного лайкнувшего пакетно в прежних двух запросах. row_number выбирает имя независимо от наличия аватара; отдельный оконный count ненулевых аватаров сохраняет прежние top3. likesUserName проходит через mutation/public/profile/SSR DTO в общий PostLikesSummary; тот локализует подпись и склоняет количество через Intl.PluralRules. personal isLiked определяется только действующей session-cookie. Публичные GET остаются доступны гостям и не продлевают сессию. Сердечки ленты/viewer используют общий hook mutation. Query keys включают viewer UUID, SSR initialData привязаны к серверному viewer, optional session SSR пересылает только session-cookie без Bearer и renew. Existing strict session SSR остаётся strict. Лайки приняты владельцем в PR21; уведомления/SSE и подпись под постом приняты владельцем в текущей ветке, merge ещё предстоит.

### Уведомление о лайке: сохранение данных

Миграция0008 добавляет notifications: recipient/actor, ссылка на пост, snapshot имени автора лайка, createdAt и nullable readAt. Unique(actor,post) не позволяет повторному лайку создать дубликат; notifyAt/isRead вычисляются для DTO из существующих колонок. Новый чужой like и notification записываются общей транзакцией PostLikesService; сбой второй записи откатывает первую. Unlike не меняет историю. При удалении поста ON DELETE SET NULL сохраняет запись/имя/дату/readAt; одинаковый actor может иметь несколько исторических уведомлений о разных удалённых постах. Отдельный outbox/очередь/framework не добавлены. NotificationsService/Controller/Guard реализуют owner-only GET истории и PUT read-state, используя SessionsService/session HTTP helpers. Курсор сравнивает createdAt+id в PostgreSQL, остаётся валидным после смены read-state; фильтр влияет на totalCount, notReadCount относится ко всей истории владельца. Одно UPDATE ограничено recipient/id/readAt IS NULL, поэтому повтор не меняет дату прочтения. SSE реализован следующим разделом; готовый header widget подключён напрямую к API.


### SSE уведомлений: сигнал после сохранения

NotificationEventsService хранит соединения по account UUID внутри одного backend-процесса. GET /api/v1/notifications/stream проходит session guard до начала ответа и регистрируется до динамического cursor route. ready отправляется после подписки; changed — только после успешного commit нового уведомления или фактической отметки прочтения. Для новой записи payload содержит только notificationId, для прочтения — пустой объект. Текст/счётчики остаются в приватном REST; reconnect/ready позволяет перечитать сохранённую историю без replay каждого сигнала.

Используются имеющиеся NestJS @Sse/@SseSignal и RxJS Observable. На соединение — heartbeat с проверкой сессии раз в30сек, без renewal и без открытой долгой DB transaction; ошибки/отзыв/expiry/block завершают поток. Abort до подписки, unsubscribe и BeforeApplicationShutdown освобождают слот/таймер/подписку. Лимиты10соединений на account/1000на процесс проверяются до ответа, Nest ограничивает очередь медленного клиента16Ki символов. Секрет сессии остаётся в серверном request context/проверке сессии, в SSE идут только ready/changed и служебные комментарии.

Ограничение этапа — один backend-процесс; межпроцессная мгновенная доставка не реализована. EventSource/header подключены к общему Next rewrite; HTTP-проверка ready/changed→like→history/read через proxy прошла, ручная UI-приёмка владельца ещё предстоит. Broker/Redis/новые зависимости и infra не добавлены.


Кэш уведомлений разделён по UUID пользователя; запросы отменяются через AbortSignal, а поздние результаты проверяют текущий account. Header keyed по UUID закрывает поток/панель/таймеры при смене аккаунта. ready/changed вызывают последовательное обновление кэша с объединением сигналов; ready отменяет устаревший initial GET и перечитывает историю после подписки. При временной сетевой ошибке работает reconnect EventSource; терминальный CLOSED получает повтор через5сек и перепроверку /me. Cleanup снимает listeners/таймер повтора и закрывает EventSource.

Прочитанность меняет локальный кэш после подтверждённого PUT; восстановление старого полного snapshot не используется, чтобы не потерять новые события. Каждый visible-read запрос имеет отдельный Promise/catch/rollback; стабильный callback сохраняет3сек/75% поведение при обычных status rerenders. Текст post-like/follow локализуется общим formatter из snapshot actorName, message остаётся совместимым plain-text fallback. Два старых notification BFF, socket-token handler и неиспользуемые socket/polling adapters удалены; зависимости/lockfile и остальные BFF не менялись.

Согласованное расширение от2026-12-05: после changed клиент ставит notificationId в очередь до успешного REST refresh и передаёт соответствующую запись в существующий нейтральный Alert4сек. ID сохраняется, даже если событие приходит во время ready-fetch; ID уже показанных записей предотвращают дубли. ready/read-only не создают toast, account guard и cleanup потока сохраняются. ID — идентификатор приватной записи уведомления, текст/аккаунты/секреты в SSE не передаются. Замена сравнения списков устраняет потерю первого toast в гонке initial sync/new like.

### Просмотр чужого профиля: защищённое чтение и сохранённый интерфейс

GET /api/v1/profiles/:profileId использует текущую cookie-session и возвращает только id/username/aboutMe/avatars/реальное число публикаций. Сначала проверяется viewer, затем видимость target: verified/unblocked и корректный числовойID. HEAD и GET используют одну проверку, но HEAD не загружает аватар/счётчик. Собственные GET/PUT users/profile сохраняют прежний приватный DTO.

Одна выборка профиля с left join аватара и коррелированным count постов переиспользует profileAvatar и индекс posts_account_created_idx. Поля приватного own DTO не выбираются. Платный статус не подменяется фиктивным значением. В PR24 подписки добавили реальные counts/отношения и подключённый клиент. GET не продлевает сессию, ошибки тоже no-store;401/404/500 различаются. Новых схем/зависимостей нет. Сохранённые страница/шапка/сетка/viewer подключены к этому GET. SSR читает профиль только после /me, передаёт initialProfile проверенному посетителю и проверяет ownerId у выбранного postId. Browser query-key включает visitor UUID, запрос отменяется через AbortSignal, поздние ответы проверяют текущий аккаунт. Logout/смена пользователя закрывают старый экран;401 перепроверяет /me,404 возвращается к SSR404, ошибка доступа не отображает старые данные. Удалён только заменённый profile BFF, остальные сценарии сохранены.

### Направленные подписки: первый backend-этап

user_follows хранит follower→followed, createdAt и уникальную пару, с CHECK против self-follow и обратным индексом. Отдельных изменяемых счётчиков нет. Небольшой FollowsService зарегистрирован в текущем IdentityModule; PUT/DELETE добавлены в существующий ProfilesController и переиспользуют session/CSRF. Shared account lock держит target доступным до commit, не сериализуя всех подписчиков через exclusive lock. Повтор PUT не меняет дату, повтор DELETE не затрагивает чужие связи.

Общие followCounts/isFollowingSql переиспользуются в собственном/чужом profile GET и существующей выборке постов. Counts учитывают доступные verified/unblocked counterpart accounts, отношения направленные; isFollowing не требует взаимности. Никаких дополнительных HTTP/SQL round trips на каждый пост. Новая0009 обязательна перед запуском этой версии; локально применена после приватного backup, backend ready. Backend и frontend кнопка/меню приняты владельцем в PR24, CI прошёл; списки реализуются отдельным PR.

Один entity-level useFollow обслуживает widget шапки и feature меню поста, сохраняя разрешённые направления FSD imports. Он использует существующие QueryClient/Alert/CSRF/роут входа; actor+target объединяют pending state. После204 обновляются только actor-scoped flags нужного автора и инвалидируются текущие profile/feed/own queries для реальных counts. Опоздавшие результаты/ошибки ограничены actor/target, отдельные счётчики в браузере не ведутся. ownerId/isFollowing проходят через текущие DTO/mappers до viewer. Взаимность isFriendPost не определяет Follow/Unfollow. Кнопка в чужой шапке использует существующий Button/стили, свой профиль сохраняет настройки и серверные following/followers. Preview при смене viewer очищает персональный follow flag вместе с прежним like flag.

### Уведомления при новой подписке

0010 расширяет notifications типом kind с default post-like для старой истории и проверкой follow без postId. Новая строка user_follows и notification(kind:follow) сохраняются одной транзакцией; после commit отправляется прежний changed{notificationId}. Duplicate PUT активной связи не создаёт событие, DELETE сохраняет историю, новый INSERT после отписки создаёт новую unread-запись. Для follow нет вечной уникальности actor/recipient; like-unique по actor/post не меняется.

Registry теперь экспортируется одним небольшим NotificationEventsModule, явно импортируемым identity/app. Likes/follows/REST/SSE используют один экземпляр, без второго event bus. REST возвращает persisted kind; header row/toast переиспользуют один plain-text formatter и словари. Optional icon у существующего Alert даёт person-add для follow и прежнее сердце для like; styling/4сек/cleanup/account-scope не меняются.0010 локально применена после backup, расширение принято владельцем в PR24.


### Списки подписчиков и подписок

ProfilesController переиспользует currentUser и requireVisibleProfile; FollowsService читает нужную сторону существующей связи, соединяет доступные accounts/profiles и аватар одним запросом. Фильтры совпадают с followCounts. Существующие индексы ограничивают выборку связями целевого аккаунта; сервер сортирует их по createdAt/publicId и возвращает максимум pageSize+1. Это не готовый индекс для сортировки больших графов: отдельная оптимизация потребуется при подтверждённой нагрузке. Курсор — точное PostgreSQL-время и публичный номер, без внутреннего UUID; tuple-boundary не требует существования исходной связи. Список живой, не snapshot: новые связи выше курсора видны после обновления.

ProfileMeta теперь содержит локализованные ссылки на /profile/:id/followers и /following. Route /profile/[id]/[kind] допускает только два направления; server page переиспользует getMeServerSafe/getPublicProfileServer для auth и настоящего404, noindex сохранён. Page-level компонент переиспользует entity API, usePublicProfileQuery, Button/Icon и существующий layout. InfiniteQuery ключ включает viewer/profile/kind, AbortSignal и проверка текущего аккаунта ограничивают поздний ответ. Кеш списка удаляется при уходе; на этой странице profile query использует staleTime0 для актуализации counters при входе (остальные callers сохраняют60сек), отдельной кнопки обновления нет, повтор после ошибки сбрасывает страницы и перечитывает metadata. Содержимое пересоздаётся при смене аккаунта/профиля/направления, SSR profile передаётся только исходному проверенному посетителю. Приватные DTO, авторизация, CSRF и уведомления не меняются. Заменённый native dialog и его стили удалены после замены единственного consumer; общая модалка подтверждений не затронута.


### Комментарии: backend первого этапа

post_comments хранит автора/пост/текст/дату и actor+requestId uniqueness; пост→comments каскадирует при удалении. Индекс post/createdAt/id обслуживает выдачу последних20 и курсор к предыдущим; timestamp сравнивается в PostgreSQL без потери микросекунд. Общие visibleCommentAuthor/commentCount задают одинаковую видимость списка/счётчиков. Post DTO получает count внутри текущей выборки, без загрузки истории каждой карточки.

PostCommentsService использует транзакцию и share locks поста/аккаунтов, существующий guard проверяет session/CSRF. Идемпотентный INSERT и payload check разделяют retry и новый комментарий. Только новый чужой комментарий создаёт notification(kind:post-comment) в той же транзакции; общий NotificationEventsService сигнализирует после commit. Partial notification unique по actor/post действует только на post-like, иначе он запрещал бы несколько комментариев и их сосуществование с лайком. Snapshot actorName/read-state/history сохраняются; transport/event registry и cookie policy не меняются. Frontend подключён следующим шагом; локальная0011 применена после приватного backup, backend обновлён/ready перед ручной приёмкой.


Общий feature usePostComments обслуживает исходные формы ленты/viewer: guard по actor/post, стабильный requestId на неизменённый текст, защита нового draft от позднего success, точечные count cache updates и bounded reset истории после подтверждённого POST. Query-enabled только у viewer; простые карточки не загружают историю. PostCommentsList выводит текст/даты/публичные profile-ссылки, предыдущие страницы сверху и однократный scroll к отправленному ID. Caption остаётся в исходном блоке, длинная история имеет ограниченную область прокрутки.

HomePostViewer использует existing viewer над смонтированной лентой и query-параметр postId; browser Back/close возвращают к её данным/прокрутке. Home polling/focus refresh/infinite loading приостанавливаются, текущий cached feed fetch отменяется при открытии; GET detail и его cache разделены по actor, source VM и existing DTO mappers переиспользуются. useFollow обновляет новый detail cache вместе с прежними feeds/profile caches; usePostLike отменяет его старое чтение и записывает подтверждённую реакцию, чтобы поздний GET не вернул старое сердце. Новые Next API handlers/инфраструктура не добавлены. Shared notification formatter/колокольчик и neutral Alert поддерживают post-comment с six locales/message-circle, singleton SSE registry остаётся прежним.


### Изменение и удаление комментария: backend

В текущем этапе добавлены PUT/DELETE comments через existing session/CSRF guard. Общая transaction change проверяет доступность поста/автора и серверные права; row lock comments сериализует edit/delete, post/account share-lock согласуется с удалением поста. Text validation и count query переиспользуются.

requestHash хранит неизменяемый SHA256 исходного UTF8 text, post/requestId остаются прежними: edit не меняет допустимый payload старого retry.0012 backfill сохраняет существующие comments. Удаление очищает text и сохраняет deletedAt/id/requestId/hash: marker не читается/не учитывается, но служит cursor и запрещает повторное создание старым ключом. Пустой text допустим только у marker, активные constraints сохранены. Edit/delete не создают уведомлений; frontend и локальная0012 подключены, PR27 вмержен по подтверждению владельца.


PostCommentItem использует существующие viewer/post owner для отображения действий, серверные права остаются обязательными. useCommentActions и создание используют общий commentCache и mutation scope per actor/post: изменение/count updates последовательны, поэтому поздний count не перетирает новый. Изменяем только затронутые loaded rows/счётчики, сохраняем cursor chain. Initial reads без data дожидаются завершения перед patch вместо вечного loading. При empty/count>0 догружается следующая страница либо один guarded latest reread; новый редактор/ошибки ограничены actor/post/comment и не затирают новый draft. Global confirmation переиспользован, изменения стиля меню/editor scoped.0012 локально применена после приватного backup, backend ready.


### Ответы одной веткой

0013 добавляет nullable rootId/replyToId в post_comments: корень имеет обе связи NULL, ответ указывает корень ветки и непосредственного адресата. Self-FK требуют существования строк; CHECK запрещает неполную пару и ссылку на себя. Индекс root/createdAt/id обслуживает ограниченную пагинацию. Проверка одного поста/корня и видимости адресата выполняется сервером при создании; одни внешние ключи этого не гарантируют. Существующие записи остаются корнями, requestHash/дата/удалённые маркеры не меняются.

В notifications подготовлены kind:comment-reply и nullable commentId. Ссылка не возвращает внутренние данные адресата и при физическом удалении комментария обнуляется, сохраняя историю/read-state; удаление поста каскадирует comments целиком. Ответ и comment-reply notification создаются атомарно, self/retry без события, SSE changed после commit. История/колокольчик/toast переиспользуют существующий транспорт и formatter.0013 локально применена после резервной копии.

FK notifications.comment_id проверяется в конце транзакции (DEFERRABLE INITIALLY DEFERRED): при удалении поста обе ссылки уведомления должны успеть обнулиться независимо от порядка FK-триггеров. Drizzle не описывает deferrability в модели, поэтому к generated SQL0013 добавлен один явный ALTER CONSTRAINT; snapshot не менялся вручную.


Reply API uses one comments service and validation/permissions. Root queries and thread queries share an SQL projection, including bounded indexed reply counts and visibility-filtered target names; one list query rather than a request per row. Deleted/hidden roots expose only a neutral anchor while visible children remain. Create resolves/locks a same-post visible target and stores rootId/replyToId; retry compares original hash and target. Mutations return canonical root state for targeted cache updates. Reply notifications target the actual replyTo author. Frontend reuses the item/editor/delete/composer; actor/post/root-scoped thread queries preserve the loaded root window. Canonical mutation root state handles deleted anchors and server counts without client arithmetic. Reply drafts and request IDs are actor/post/target bound, and empty-positive threads use bounded recovery. Owner manual acceptance remains pending.


### Переходы к источнику уведомления

notifications.sourceCommentId с0014 хранит id созданного комментария/ответа, а commentId сохраняет прежний смысл адресата. Nullable FK с SET NULL/отложенной проверкой сохраняет историю при физическом удалении; штатный snapshot, явный ALTER deferrability в SQL. PostCommentsService записывает source в текущей транзакции. Старые records без source не изменяются и открывают известный пост. Recipient-scoped target DTO проверяет доступность поста batch joins без N+1. Public context API отдаёт только canonical root и точный доступный target, без перебора истории; недоступная цель не раскрывает автора/body.


Контекст — отдельный actor/post/target query, а не новая cursor page. Renderer дедуплицирует root/reply с ordinary lists, existing mutations отменяют затронутые reads и обновляют оба cache. Публичный href строится из проверенных ids, existing viewer/лента остаются смонтированными. Точный context reread при повторном клике создаёт только клиентский focus token для раскрытия/scroll; обычные count patches сохраняют token и не перетягивают прокрутку. Source-less legacy notifications имеют fallback к посту; SSE прежний; по уточнению владельца click вызывает existing mark-as-read, passive visibility75%/3сек сохранена.0014 после private backup применена локально, backend ready; ручная приёмка владельца впереди.

ReactQueryProvider создаёт QueryClient на свой lifecycle через useState, а не хранит instance в серверном module scope. SSR requests получают изолированный cache, клиент сохраняет cache на время жизни provider; stale данные предыдущего server request не подменяют initialData текущей страницы при hydration.


### Реакции комментариев

0015 добавляет post_comment_reactions(commentId,accountId,emoji). Составной PK обеспечивает одну выбранную emoji на пользователя/комментарий и обслуживает выборки по commentId; FK comments CASCADE удаляет активные реакции вместе с физически удаляемым постом, account FK RESTRICT сохраняет существующую модель владения. CHECK и общий backend REACTION_EMOJIS допускают только👍❤️😂😮😢🔥; timestamp не добавляется без потребителя. При soft delete комментария данные остаются, доступность проверяется сервисом чтения/изменения; недоступный target не принимает изменения и не раскрывает summaries.

Notification kind comment-reaction подготовлен в enum/CHECK/DTO/fallback. Partial unique(actorId,commentId) только для него обеспечивает одно историческое уведомление независимо от replace/remove-readd. Существующие kinds/политики не меняются; sourceCommentId/commentId и deferred SET NULL уже готовы для навигации и сохранения истории. Доменный ReactionService обслуживает PUT/DELETE, batch summaries и atomic notification. Public GET использует existing optional viewer один раз, с гостевым fallback и без session renewal. Нет обратной зависимости ReactionService на PostCommentsService.0015 локально после private backup применена.

Shared web EmojiPicker — самостоятельный UI primitive с six-emoji catalog/локализованными именами, selected/disabled/onSelect и optional onClose для Escape. Не импортирует comments/auth/entities/API; будущий message composer сможет передать вставку символа тем же callback. Доменный host управляет открытием и запросами. Primitive подключён через CommentReactions в общем row root/reply; host отвечает за открытие/закрытие и domain mutation.

Реакции используют общий actor/post mutation scope с остальными comment writes, чтобы поздний edit snapshot не затёр реакцию. Canonical summary patch обновляет загруженные roots/replies/exact context, сохраняя focusToken и cursor chain. Cancel reads ограничен comments, не перезапускает unrelated feed/post queries. UI toggle выбирает идемпотентные PUT/DELETE, не считает counters локально. Read-only review без blockers; ручная приёмка владельца впереди.

## Персональная лента — backend, 2026-12-07

PostsController.feed использует существующий PostImagesGuard для обязательной read-only сессии, затем PostsService.feed добавляет фильтр своих авторов/подписок к общей queryPage. Один фильтр действует для rows/count/cursor; views пакетно собирает media/reactions/avatar. Публичные page/read сохраняют контракты. Новый маршрут /api/v1/posts/feed/:cursor, private no-store; schema/миграции/proxy не менялись. SSR getHomePageInitialData выбирает personal/public по mode и подтверждённому viewer, используя прежний serverApi session/no-store. useHomePosts запрашивает тот же источник и точный размер, проверяет actor до/после HTTP и передаёт AbortSignal. Для public SSR initialData разрешается только для совпавшего viewer и успешного SSR (включая empty). Персональный snapshot не используется как visible initialData/fallback: первая отрисовка требует успешный browser feed response с X-Expected-Viewer и refetchOnMount always. Внутренний token экземпляра hook отмечает только успешно проверенную страницу, ошибка первого запроса не открывает cache прошлого mount; последующие background errors сохраняют уже проверенные посты. Feed/all сравнивают header с session viewer, несовпадение409 очищает actor feed и reset-ит /me в unknown; это не передача прав через header. useFollow очищает pages/pageParams персональной цепочки actor перед invalidation, не возвращая initialData через resetQueries; home-post detail остаётся самостоятельным. HomePage различает loading/empty/end/error и auth failure; обычный next-page retry сохраняет страницы, INVALID_CURSOR вызывает actor-scoped restart с pages/pageParams=[] и cursor0. Auto-resume работает только при закрытом viewer, без активного запроса и ошибки. После error фоновый timer/focus/reconnect приостановлен до явного повтора; успешный запрос возобновляет его. UI переиспользует существующие карточки, Button и стили, тексты — home.content.ts для шести locale. Ручная приёмка впереди.


### Личная переписка: хранение PR01 (в работе)

В `backend/src/infrastructure/database/schema.ts` и добавочной миграции `0016_direct_messaging.sql` введены `direct_conversations` и `messages`. Упорядоченная уникальная пара аккаунтов исключает дубли личных диалогов; уникальность `(author_id, client_message_id)` обеспечивает повтор одной отправки без второй записи. FK ограничивают удаление связанных аккаунтов и диалогов, текст ограничен 10 000 символами. Индекс истории — `(conversation_id, created_at, id)`.

`MessagingService.getOrCreate` возвращает канонический диалог при конкурентном создании; `append` проверяет участие автора, возвращает прежнее сообщение при точном повторе и 409 при повторе ключа с другим текстом/диалогом. Автор и время задаются серверной записью. Это внутренний сервис хранения; модуль ещё не подключён к HTTP, UI остаётся прежним. Миграция пока применена только в изолированном тесте. Подробный согласованный план: [personal-messaging](../openspec/changes/personal-messaging/tasks.md).


### Личная переписка: API чтения PR01 (в работе)

MessagingController и сервисы хранения/чтения подключены через существующий `backend/src/app/app.module.ts` по образцу posts. POST direct разрешает публичный числовой профиль в account UUID на сервере; DTO использует только публичные profile IDs. Сессии, Origin/CSRF и ограниченный per-process RegistrationLimiter переиспользованы; создание/open ограничено 10 запросами/минуту на actor.

GET list/history проверяют session actor и обязательный X-Expected-Viewer, ответы no-store. Личный список/lastMessage получает один параметризованный SQL с LATERAL, история после проверки участия — один ограниченный запрос; нет N+1. Exclusive cursors сохраняют timestamp с микросекундами и UUID, история привязана к диалогу. Foreign/missing dialog одинаково 404; DTO allowlist не содержит email/account UUID. UI/отправка HTTP ещё не подключены. Контракт: [BFF](../BFF.md#direct-messaging-pr01--backend-read-stage-in-progress).
