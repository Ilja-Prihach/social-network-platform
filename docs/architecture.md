# Текущая архитектура

Обновлено: 2026-11-30. Реализованный сервер и сохранённые клиентские интеграции различаются ниже. Результаты запусков — в [истории проверок](verification-history.md), развитие — в [целевой архитектуре](backend-design.md).

## Создание публикации: рамка UI-06

`/create` сохраняет CreatePage → CreatePostFlowWidget и шаги upload/crop/filters/publish. Локальная карточка учитывает `--header-h` и нижнюю навигацию UI-03; sticky header и естественная прокрутка страницы сохраняют доступ к действиям на коротком экране. Upload/crop ограничены компактной шириной, filters/publish используют более широкий контейнер. Article inert/aria-busy, backdrop close confirmation и прежние обработчики переходов сохранены. Это presentation редактора, без изменения API и маршрутов. Загрузка использует прежний file picker и account-scoped draft; обработчиков drop нет, UI не обещает перетаскивание. Filters/publish переключаются локальным container query760px; фото сохраняет size container и inline frameRatio/cqw/cqh, crop overlays остаются в своём relative parent.

Геопоиск сохраняет провайдера, параметры и debounce350ms/min2. `useLocationSuggestions` привязывает результат к текущему enabled/query поколению; отменённые ответы не меняют UI, ожидание debounce считается загрузкой. `isLocationError` передаётся Widget → EditorContent → ControlsColumn → PublishPanel; network/non2xx/parse failure отличается от пустого успеха. Ошибка подсказок не блокирует ручной ввод и canPublish; pin фокусирует поле и открывает подсказки, без GPS. Реальный avatar/query keys сохраняются, отсутствующий avatar заменён нейтральной иконкой. Close/validation dialogs сохраняют прежний engine и callbacks.

Уточнение композиции23.12: новый diff объединяет upload/publish в один composer; crop/filters открываются из миниатюры, filters «Готово» возвращает к composer. Это заменяет прежнюю раздельную presentation, сохраняя Step/draft storage и API; итоговые review fixes и ручная проверка ещё не завершены.


## UI-07 — настройки профиля

SettingsTabsLayout сохраняет5 локализованных route links, включая notifications; nav/aria-current описывают текущий маршрут. Account-management/payments сохраняют ProfileUnavailable. General-information показывает avatar слева, heading/intro и paired name/geo справа; на≤760px одна колонка. Ошибки country/city находятся в именованных группах рядом с соответствующим Select, shared API не менялся. Avatar160 и delete/select доступны, JPEG/PNG≤10MiB hint/labels локализованы. Модалка получает safe scroll/radius/targets, исходные stage332/crop316/output512 и pointer handlers сохранены.

Model/API/server owner gate не менялись: keyed me.userId form → controller/query/save → profile PUT; avatar POST/DELETE инвалидирует profile/home-posts/profile-posts/my-profile-create-post и router.refresh. Результаты review/checks/manual отмечаются отдельно.


## UI-08 — устройства и активные сессии

DevicesSettingsPage сохраняет useMe/keyed userId/DevicesList/useDevicesSessions. Представление разделяет current и filtered others, показывает others.length и success-only empty. Header содержит пояснение и прежний bulk callback, current без terminate. Карточки используют только title/IP/lastActive, без геолокации/online/mock меню. Hook/view-model/authApi и X-Session-Id не меняются; sameAccount/401/409/query refresh/pending gates сохранены.

## UI-09 — компоновка ленты

Главная и /feed сохраняют HomeFeedRoutePage с preview/feed и прежними SSR/query/actor boundaries. HomePage размещает оба режима одной колонкой max640, сохраняя различие PostCard/FeedPostCard, PeopleCounter и состояния/observer/retry. Route handlers и HomePostViewer URL/effects не меняются. Оформление не восстанавливает backend отсутствующих share/save действий.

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

Используются имеющиеся NestJS @Sse/@SseSignal и RxJS Observable. На соединение — heartbeat с проверкой сессии раз в15сек, без renewal и без открытой долгой DB transaction; ошибки/отзыв/expiry/block завершают поток. Abort до подписки, unsubscribe и BeforeApplicationShutdown освобождают слот/таймер/подписку. Лимиты10соединений на account/1000на процесс проверяются до ответа, Nest ограничивает очередь медленного клиента16Ki символов. Секрет сессии остаётся в серверном request context/проверке сессии, в SSE идут только ready/changed и служебные комментарии.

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

`MessagingService.getOrCreate` возвращает канонический диалог при конкурентном создании; `append` проверяет участие автора, возвращает прежнее сообщение при точном повторе и 409 при повторе ключа с другим текстом/диалогом. Автор и время задаются серверной записью. Это сервис хранения, используемый API переписки ниже; UI подключён ниже. Миграция0016 применена к рабочей локальной БД после проверенного private backup; backend перезапущен. Приватный маршрут через web-proxy отвечает401 без сессии, /ready200. Ручная приёмка владельца ещё не подтверждена. Подробный согласованный план: [personal-messaging](../openspec/changes/personal-messaging/tasks.md).


### Личная переписка: API чтения PR01 (в работе)

MessagingController и сервисы хранения/чтения подключены через существующий `backend/src/app/app.module.ts` по образцу posts. POST direct разрешает публичный числовой профиль в account UUID на сервере; DTO использует только публичные profile IDs. Сессии, Origin/CSRF и ограниченный per-process RegistrationLimiter переиспользованы; создание/open ограничено 10 запросами/минуту на actor.

GET list/history проверяют session actor и обязательный X-Expected-Viewer, ответы no-store. Личный список/lastMessage получает один параметризованный SQL с LATERAL, история после проверки участия — один ограниченный запрос; нет N+1. Exclusive cursors сохраняют timestamp с микросекундами и UUID, история привязана к диалогу. Foreign/missing dialog одинаково 404; DTO allowlist не содержит email/account UUID. HTTP-отправка подключена с session/Origin/CSRF и expected-viewer; клиент передаёт только clientMessageId/text. Ответ отправки сохраняет тот же DTO и микросекунды, что история. Изменённый текст/диалог при повторе ключа даёт 409, точный повтор — ту же запись; ключ scoped по автору. Текст до 10 000 Unicode code points, непустой, без NUL/непарных surrogate. Лимит отправки 30 запросов/минуту на actor (включая retry), отдельный от создания чатов. UI PR01 подключён: entities/message API/DTO → features/messaging actor guard, pagination и send state → widgets/messenger → pages/messenger. ProfileMeta использует StartConversationButton. Browser-only чтение после me, actor-keyed cache с validation token текущего mount; private SSR snapshot не передаётся. Черновик в памяти открытого диалога, retry сохраняет UUID/текст, новый текст при pending не стирается. Late send не отменяет initial read нового mount: await invalidateQueries(cancelRefetch:false), actor recheck, затем canonical cache patch. Отображаются отдельные loading/empty/error/end, сообщения сортируются хронологически и дедуплицируются; старые страницы подгружаются с сохранением scroll. Тёмная палитра и accent tokens, шесть локалей, без фиктивных attachment контролов; online/read подключены в PR02 ниже. Контракт: [BFF](../BFF.md#direct-messaging-pr01--backend-read-stage-in-progress).


### Общий мобильный layout

По отдельному запросу владельца AppFrame/SidebarShell при width<=760px используют нижнюю прокручиваемую навигацию вместо фиксированного бокового отступа280px. Primary/tools/logout сохраняются с иконками и подписями; content имеет нижний отступ под панель и safe-area, RTL учтён. На более широком экране прежний sidebar остаётся. CSS: packages/layout-ui/src/app-frame/AppFrame.module.scss, sidebar-shell/SidebarShell.module.scss и web/src/widgets/sidebar/ui/Sidebar/Sidebar.module.scss. Ручная приёмка владельцем ещё не подтверждена.


### Messaging PR02: realtime и статусы

К существующему HTTP сценарию добавлен Socket.IO4 websocket-only gateway в том же NestJS процессе. Client/gateway задают addTrailingSlash:false, чтобы Next не перенаправлял upgrade с завершающим слешем. Auth middleware проверяет Origin/session/expected-viewer до событий; gateway сериализует frames, ограничивает подключения/размер/частоту и периодически перепроверяет idle session. MessagingEventsService маршрутизирует только приватные hints по account; MessagingPresenceService считает соединения доступных профилей. Typing хранится на5s с multitab cleanup. Горизонтальный fanout не реализован: текущая топология — один процесс, durable recovery через БД.

Миграция0017 и MessagingReceiptsService хранят отдельный recipient receipt каждого сообщения: delivered/read только монотонно, batch в транзакции, hint после commit. MessagingService атомарно создаёт message/receipt/notice; notification kind message ссылается на message, публичный target содержит только conversationId. Message-read обновляет notice, обратного эффекта нет. Старые timestamps остаются неизвестными, история не объявляется прочитанной при upgrade.

AppShell владеет actor-keyed MessagingRealtimeProvider: один socket/tab, no browser storage, защищённый HTTP sync на ready/hint/reconnect, ACK доставки после загрузки. Visibility hook использует смонтированный контейнер, геометрию viewport, focus и1s dwell; oversized сообщения не требуют невозможной половины полного элемента. Кэш после позднего send не заменяет свежие receipts устаревшим снимком. UI использует реальные статусы, unread в чате/sidebar, online в профиле/чате и typing; неизвестный presence отличается от offline. Existing notification SSE сохранён. Контракт: [BFF](../BFF.md#messaging-pr02--websocket-and-receipts).


### Message lifecycle PR03

Migration0018 добавляет message_hides(actor,message) и nullable text/editedAt/deletedAt/version/original_text_hash к messages. Tombstone сохраняет ID/author/createdAt/receipts, очищая текст; personal hide не меняет представление peer. Fingerprint backfill/immutable trigger сохраняет исходную идемпотентность send без хранения версий текста. Existing MessagingService выполняет mutation под row lock: author/participant, свежая visibility, DB clock<4h и expectedVersion; hints после commit. Reads фильтруют hides до LIMIT, исключают hidden/deleted из unread/pending, notification targets/read state согласованы без фиктивного receipt readAt.

Client entities contracts/API добавляют PATCH/DELETE, features/messaging — отдельный edit draft и version recovery, атомарное снятие/замена всех cached представлений. Everyone DELETE возвращает canonical tombstone200, self204; stale GET не восстанавливает текст. Late send перечитывает актуальную историю без вставки устаревшего снимка. Widgets показывают edit/delete/menu/copy; MessageMenu portal в document.body с viewport clamp устраняет clipping родительским overflow. Existing Alert сообщает clipboard result. Никаких новых пакетов/Next BFF/socket frames/polling; пересылка остаётся PR04.


### Messaging PR04: reply/forward/reactions (код проверен, runtime0019 отдельно)

0019 добавляет reply/forward origin и public attribution к messages, relation message_reactions с PK(message,account); private origin context неизменяем trigger. Reply write проверяет same-conversation visible source, source locks и original attempt metadata; forwarding отдельным controller/service атомарно создаёт copy/receipt/обычный notice. Shared messaging-http-access сохраняет одинаковые session/expected-viewer/Origin/CSRF для controllers. Reaction controller/service используют тот же доступ, row lock и canonical idempotent summaries, no new bell kind.

MessagingReadsService batch-enriches MessageDTO current quote/public attribution/reactions, без N+1, deleted metadata не выдаётся. Context endpoint возвращает bounded bidirectional window; источник и cursor scope проверяются. Reactors возвращают только public profile fields. Все изменения идут через существующие protected HTTP reads и actor WS hints.

Web entities/message хранит контракты/API, features — captured reply attempts, bounded context query, stable forward attempt, reactions and actor cache mapping; widgets — quote navigation, native dialog выбора существующего чата, attribution card, picker/badges/reactor list. Messaging использует быстрый ряд и lazy полный каталог emoji-picker-react@5.1.4; comments default прежний. Native Unicode, статические suggestions и временный skin tone: без CDN и browser history. Native dialog/portal menu используют существующую стилистику/six locales. Итоговые code checks выполнены (verification-history.md); применение0019 к рабочей БД и runtime остаются отдельным явно разрешённым шагом; env/infra не менялись; единственный явно одобренный пакет — emoji-picker-react@5.1.4 (транзитивно shipstyles).

### Messaging PR05: preferences и shared pins (код проверен, runtime отдельно)

0020 conversation_preferences — actor/conversation PK, hidden/mute/personal pin.0021 conversation_message_pins хранит shared pins. MessagingPreferencesService сериализует изменения и limit3 через account NO KEY UPDATE; append/forward используют такой же recipient lock для notice eligibility, message/receipt/WS hints независимы от bell. Reads разделяют main/hidden и возвращают pins в первой странице отдельным верхним блоком; global unread исключает hidden.

MessagingPinsService/Controller проверяют participant/live/self-hidden и блокируют source message при mutation; list bounded20, scoped cursor, MessageDTO.isPinned batch-enriched. Global deletion атомарно снимает pins, reader hide фильтрует персонально. Web FSD переиспользует MessageMenu/MessageDialog, actor access/cache/WS и bounded jump; pin caches входят в lifecycle privacy patch. Новых пакетов/Next handlers/env/infra нет; рабочий runtime отдельно.

### Messaging PR06: private media (код проверен, локальная0022 применена)

0022 добавляет message_uploads/message_attachments и immutable original_attachments_hash, deferred live payload check. AttachmentStorage bounded raw stream/private directories, reserve+PUT/status/cancel ownership; pending actor/conversation scopes,2 active/process,20 pending/actor, expiry24h. Images reuse existing sharp normalizer; archives opaque. Message/claim/link/receipt/notice transaction едина, canonical retry проверяется до повторного claim; forward clones associations и shares immutable blob без source URL leakage.

MessagingMediaService открывает handle под auth/visibility/row locks; native GET/HEAD принимает viewer query как precondition к HttpOnly session и поддерживает single Range. File routes private no-store/CORP/nosniff, документы/архивы attachment-only. Cleanup row-lock/refs/expiry и bounded incoming scan без чтения содержимого. Web queue File/XHR/AbortController scoped actor, immutable send snapshot, protected Image unoptimized/direct media URLs, native video and file cards. Lifecycle cache scopes PR05 включают pins; DTO media пусты у deleted/hidden, quotes безопасны. ProxyClientMaxBodySize105MiB глобально увеличивает buffering ceiling, backend route limits сохраняются.

PR06 runtime: journal23/0022, актуальный backend /ready healthy; private PNG HTTP smoke через web proxy PASS. Binary PUT сохраняет session/viewer и Origin/CSRF проверки отдельно от JSON-only mutation guard. Upload membership использует тот же transaction client; raw SQL timestamptz приводится из Date|string. Рендер группирует только соседние изображения, сохраняя исходный mixed order. Результаты/ограничения — verification-history.md.

### Messaging PR07: голосовые (код проверен, локальная0023 применена)

Additive0023 voice/durationMs и ready constraints; music-metadata13.3.0 отдельно согласована. Изолированный validator подключён в существующий private attachment upload, voice MIME audio/webm/audio/mp4,20МиБ/300sec, duration не принимается от клиента. После согласованного review duration enforcement вынесен в bounded packet/sample validators voice-webm.ts/voice-mp4.ts; metadata заголовки не сокращают bound. Проверяется структура/byte coverage, не entropy decode.

VoiceRecording управляет permission epoch/tracks/chunks/timer/preview URL, hook scoped actor/conversation; после stop/300sec нет автоотправки. Recorder preview добавляет File в прежнюю upload queue; retry сохраняет файл и identity. VoicePlayer использует защищённый media URL и validated duration, play/pause/seek/speed/download; localized captionless summaries используют attachmentKind. Новых endpoints/storage/WS events нет. Локальная0023/journal24 применена по отдельному разрешению, актуальный backend и voice web-proxy smoke PASS; frontend restart не потребовался.

PR07 UX revision: VoiceRecording pause/resume считает active time и измеряет waveform через Web Audio без destination. VoiceDelivery/useVoiceMessage изолирует voice попытку от общего draft/upload queue: immutable uploadId/clientMessageId/reply snapshot, late actor/epoch guards и retry после unknown outcome. VoiceRecorder pointer hold/lock/cancel и keyboard/quick click встроен в composer рядом с send; paused preview использует общий VoicePlayer.0024 добавляет nullable integer[64] display waveform, сервер проверяет размеры/диапазон/voice-only и неизменяемость reserve. Новых dependencies/infra нет; исходный private media и packet validators прежние. Новый flow проверен targeted tests/review,5 findings исправлены по согласованию, локальная0024 применена. Physical microphone/browser/gestures ещё не приняты владельцем.
## PR08 messaging search and previews — verified implementation, runtime acceptance pending

Поиск использует отдельный MessagingSearchService/Controller: параметризованный ILIKE по текущему тексту/caption, visibility до LIMIT, actor/query/scope cursor, read-only statement timeout. Новых таблиц/индексов/движка нет. Preview выделен в URL/IP policy, bounded pinned-IP transport, inert metadata extractor, authorized MessagingLinkPreviewsService/Controller и ограниченный process cache. Private image path повторно проверяет message/version/access и преобразует допустимый raster в WebP. Message/send/WS contracts прежние; Next route handlers/config не меняются.

Web entities/message хранит search/preview API и plain-text link parts; features/messaging — приватные query/lifetime/abort; widgets/messenger — общий/локальный search, context jump, lazy link card. Итоговые scoped проверки/сборки пройдены; локальный runtime обновлён, ручная приёмка впереди; детали API BFF.md, план openspec/changes/messaging-search-link-previews/.


## PR09 — group conversations (owner acceptance pending)

Добавлены общий conversations root и conversation_members, direct subtype сохраняет исходные UUID/ordered pair. SQL0025 переносит4 conversation FK и backfill существующих direct memberships. Deferred owner→membership FK поддерживается явным SQL (циклическая вставка); generated snapshot сохранён и не читается. Access/actions/read-write adapters и group UI реализованы. Root locks сериализуют membership changes и защищённые writes/media; send/forward ставят wall-clock timestamp после lock и создают receipts независимо от notices. Локальная0025 применена после verified backup, runtime обновлён; scoped проверки и proxy smoke прошли. Ручная приёмка остаётся владельцу, детали — verification-history.md.

## PR10 — Web Push storage (implementation in progress)

0026_messaging_push добавляет account preview preferences, session-bound browser subscriptions и notice/device delivery queue. Active endpoint hash уникален; retired subscription сохраняет собственную идентичность, rebind не переносит старые jobs новому аккаунту. Job attempts ограничены3, lease token подготовлен для fencing. Existing messages/receipts/groups не мигрируются и не backfill-ятся в push. Identity schema inventory обновлён. Generated0026snapshot сохранён дляDrizzle и не читался; SQL/schema проверены адресно. Локальная0026/journal27 применена после одной verified backup, scoped source tests PASS; реальная OS acceptance впереди.

PR10 dispatcher использует PostgreSQL SKIP LOCKED/30s lease с token fencing:20jobs/batch,4concurrent sends,3attempts/5min TTL. Network вне DB locks, общий transport deadline5s; expired leases восстанавливаются, terminal jobs очищаются bounded batches. Current session/account/membership, actual message unread, hides/mute/root/message liveness повторно проверяются через общий eligibility SQL, который будет использовать display resolver. При optional config=false append/forward не создают jobs и dispatch запрещён, но expiry/retention housekeeping продолжает работать раз в минуту; при config=true — раз в секунду. Локальный backend обновлён на9790758 с разрешёнными VAPID keys вне Git.

PR10 web lifecycle: entities/push-notification владеет DTO/API, features/push-notifications — permission/subscription/account guards. AppShell переиспользует имеющийся me observer и лишь уведомляет существующий dedicated worker об account changes; он не регистрируется без opt-in. Новая регистрация только в явном enable flow, permission вызывается до первого await; late permission/register после actor swap не делает bind. VAPID rotation требует явной подписки, не автоматической привязки новому login.

## Цветовые роли web · UI-01

`web/src/shared/styles/tokens/themes.scss` определяет web-only роли фона, поверхностей, текста, границ, акцентов, состояний и media overlays по референсу UI-01. `colors.scss` сохраняет исходную палитру. Общие layout/auth/i18n компоненты получают web-роли с прежним fallback, чтобы не переключать admin. Consumers переведены на эти роли. Header подключает ThemeSwitcher для гостя и пользователя; shared theme store хранит только system/light/dark в social-network:web-theme (system удаляет override), слушает media/storage events и сохраняет текущий выбор при denied storage. Статический root head script выставляет data-web-theme до paint; React использует стабильный SSR snapshot, без смены providers/ключей приложения. Portals наследуют html marker, native controls — color-scheme; emoji picker получает resolved theme. Backend/auth/cookies/route cache не изменены. Итоговое review и приёмка отслеживаются в [web-theme-system](../openspec/changes/web-theme-system/tasks.md).

## UI-02: глобальный диалог и web-контролы

Web shared controls используют controls.scss поверх цветовых ролей UI-01, сохраняя прежние props и controllers. Input.rightIconLabel — единственное optional расширение для двух существующих icon actions; web Select не объединяется с общим language select/admin. ModalWindow сохраняет singleton showModal(options), но показывает native dialog: showModal/close управляют top layer/inert/focus, callback confirm/cancel остаётся за прежним действием; крестик/Escape только закрывают. Binding очищается при unmount, close вызывается до удаления DOM. React effect cleanup не вызывает consumer callbacks. Меню удаления комментария перед showModal фокусирует остающийся actions trigger, чтобы native focus restore не ссылался на размонтированный menuitem. Специальные messenger/avatar/editor/viewer overlays не мигрируются. UI-02 прошёл итоговое review/согласованные исправления и готов к ручной приёмке; результаты и ограничения — в журнале проверок.

## UI-05: messenger presentation

Мессенджер сохраняет прежнюю цепочку `MessengerPage` → `Messenger` → actor-keyed `AuthenticatedMessenger` → `ConversationPanel`. После визуального замечания владельца компактная строка title/subtitle и flush shell заменяют большие внешние отступы; существующее создание группы и поиск находятся в toolbar. AttachmentComposer с прежними props/ref перенесён внутрь grid ввода: очередь/ошибка занимают полные строки, attach/textarea rows1/record/send — основную строку. Меню сообщений32×32/no-wrap расположено у нижнего края bubble, доступно при hover/focus/expanded и touch; реакции — прозрачная полоса с нахлёстом на нижний край со стороны центра (incoming right/own left), emoji toggle и count/details. Общий message_edge размещает прежнее menu рядом, без пересечения с metadata; переполнение реакций доступно горизонтально. Последняя CSS-редакция объединяет composer/reply/error центральной шириной760px, а message rows — по всей ширине панели с left/right выравниванием, compact header64 и мягкими bubbles520/radius16; все refs/handlers остаются прежними. Локальная flex-рамка использует доступную высоту после header/bottom occupied UI-03; shell имеет список280–320px и область диалога, при ширине контейнера≤800px показывается одна панель с прежним возвратом. Nav списка и history сохраняют свои scroll elements; минимальные размеры shell320px/history96px и fallback-прокрутка page/thread оставляют controls достижимыми при коротком экране. Hooks/refs/providers/keys/API не меняются; browser acceptance ещё впереди.

## UI-04: profile presentation

Собственный и чужой профиль используют общую карточку `ProfileHeader` → `ProfileAvatar`/`ProfileMeta` внутри `ProfileDetailsPageClient`. Фото и placeholder резервируют одинаковый круг 176px (88px в компактном контейнере); поверхность и границы используют роли существующей темы. Источники данных, SSR-проверки и actor-scoped queries сохраняются; новых API или прав эта раскладка не вводит.

## UI-03: responsive web shell

AppShell presentation wrapper data-web-shell/display:contents находится внутри прежнего MessagingRealtimeProvider, не меняет hooks/provider keys/auth/cache. AppShell styles — единственный источник header-h72/guest mobile124, sidebar240, mobile bottom144+safe. Header presentation marker сообщает о резерве guest row; data-sidebar определяет bottom occupied. Shared AppFrame/HeaderShell/SidebarShell и language/select CSS содержат web-scoped branches; прежние rules/DOM/public APIs для admin сохранены.

На≤760px semantic primary5/tools2/logout1 остаются в нижней grid5+3; slot/content/scroller offsets используют один occupied metric. Только mechanical height integration затрагивает Messenger/ProfileDetails/ProfileFollows, без их редизайна. Compact language визуально скрывает полную подпись, сохраняя accessible name, menu и callbacks. Notifications меняют только positioning CSS. Sidebar pure route helper учитывает locale/segment boundaries и собственный profileId из уже resolvedMe, aria-current не меняет href. UI-03 прошёл review и согласованные fixes, web передан на ручную приёмку. CSS и TypeScript admin скомпилированы; полный build/visual/runtime admin ограничены отсутствующей legacy GraphQL env. Будущий переход admin на REST обозначен владельцем и здесь не реализуется; safe-area/RTL/viewport требуют owner acceptance.

UI-06 correction24.12: PublishPanel media children помещены между description и location в DOM. Composer сохраняет исходные model/draft API; замена заполненного состояния через open_draft проходит через локальное actor-bound подтверждение. Все4findings нового review исправлены после согласования, scoped checks/build PASS; screenshot/manual остаются открытыми.

UI-07 latest presentation: широкая frame1040/avatar-column192, одноколоночная форма≤1024 для календаря. Поля используют локальные control tokens/icons/gradient, общий UI-kit API не менялся. Camera shortcut вызывает существующий onSelectPhotoClick; удаление — нейтральная текстовая кнопка под аватаром. Model/cache/API не менялись.

UI-09 viewer presentation: общий PostViewerModal для HomePostViewer и ProfileDetailsPageClient получает desktop media/sidebar360 и compactstack≤900 с доступным scroll/close40. Изображение contain, footer/comments остаются исходными компонентами, callbacks/effects/URL/actor guards не менялись. Композиция согласована владельцем отдельно, собственного reference mock у viewer нет.

UI-09 backend step24.12: `modules/posts/feed.validation.ts` изолирует проверку будущего feed query/cursor (tab/tag/asOf/score/microsecond boundary), покрыт `tests/feed.validation.test.ts`. Контроллер/SQL нового feed ещё не подключены; public/personal legacy endpoints, Post DTO, schema и session access неизменны. Approved full design — `openspec/changes/web-feed-viewer-layout/design.md`.

UI09 feed read layer: `FeedController/FeedService` зарегистрированы в AppModule; server-side tab/tag filters и ranking, Unicode tags/recommendations используют существующие PostgreSQL таблицы. Карточки собирает прежний PostsService через byIds с повторной видимостью и существующими media/likes. Schema пока прежняя.

UI09 DiscoverySearchController/Service подключены в AppModule; поиск posts/profiles/tags выполняется сервером. Общий DiscoveryAccess используется двумя новыми readers для сессии/Expected-Viewer; существующие auth/messaging readers не менялись.

UI09 saved storage: user_saved_posts(account_id,post_id,created_at), compositePK/FKsCASCADE/index(account,time,post). SavedPostsController/Service в AppModule, защищённые mutations и private reader; Post DTO actor-bound isSaved. Additive0027 schema готова, локальная runtime миграция отдельно перед приёмкой с backup.

UI09 web feed подключается к новым Nest read API: HomePage query state tab/tag, feed mode использует own actor-scoped cursor chain, preview сохраняет legacy readonly snapshot. FeedDiscoverySidebar выдаёт действующие рекомендации/follow и реальные теги; compact blocks перед infinite list, рекомендации horizontal. Новый discovery API client использует same-origin/Expected-Viewer/AbortSignal, новые query results проверяют actor до/после HTTP.

UI09 общий PostRouteViewer вынесен внутрь существующего post-viewer-modal widget для feed/search/favorites. HomePostViewer остался page adapter; URL/Back/commentfocus/query guards перенесены, старые stylesheet/dictionary перемещены без дублирования. Widget использует entity DTO mapper, FSD widget-to-widget импортов не добавлено. Save/share hook подключён к FeedPostCard/PostViewerFooter; logical inline-end исправляет согласованное RTL menu clipping.

UI09 SearchPage/FavoritesPage подключены вместо stub. Поиск имеет URLq/kind,300msdebounce, скрывает старый ответ при наборе и actor-scoped abortable queries, отдельные курсоры поkind; results All/People/Posts/Tags. Favorites — private saved chain/cards с общим viewer, sign-in/error/loading/empty/retry/more. Все новые UIlabels переведены на6локалей.


### UI-09 — актуальная реализация25.12

AppModule регистрирует FeedController/Service, DiscoverySearchController/Service, SavedPostsController/Service и PublicUsersController. Все browser API проходят same-origin `/api/v1`; новые Next BFF handlers не добавлены. Feed SQL фильтрует доLIMIT, cursor сохраняет asOf и microseconds; ranking живой. Post DTO.isSaved привязан к session actor, guestfalse, detail/profile readers сверяют Expected-Viewer до SQL. Public profile discovery DTO не выдаёт account UUID/email/DOB.0027 добавляет только user_saved_posts с FK/PK/index и уже применена локально после проверенной backup.

HomePage выбирает URLtab/tag и отдельный actor-scoped cursor chain; readonly root preview и legacy numeric callers сохраняются. Sidebar доступен перед постами на compact. Search/Favorites используют реальные запросы и общий PostRouteViewer внутри существующего widget; FSD границы сохранены. Save/share, pending/errors, cache invalidation и SSR/browser actor validation подключены. Счётчик видимых профилей — GET /api/v1/public-user, безPII. Контракты — BFF.md, ручные сценарии — features/personal-feed.md.

### Восстановление пароля: хранение, шаг1 (25.12)

В `feat/password-recovery` подготовлена additive миграция0028: `password_recoveries` хранит принадлежность аккаунту, снимок email, уникальный хеш токена и даты выдачи/истечения/погашения/отзыва. `password_recovery_mail_outbox` — отдельная очередь зашифрованных писем с уникальной записью на recovery, retry/lease/delivery полями. FK запрещают удаление связанного аккаунта/токена при оставшихся зависимостях. Ограничения БД проверяют формат/даты/уникальность, но не выполняют погашение токена и отзыв сессий.

Существующий registration outbox не меняется. Серверный recovery API, worker и web-подключение реализованы следующими шагами [плана](../openspec/changes/restore-password-recovery/tasks.md); миграция проверена в изолированных тестах и применена к рабочей БД после проверенной backup.

### Восстановление пароля: прикладной код (реализован и принят владельцем26.12)

PasswordRecoveryController/Service подключены в IdentityModule: same-origin JSON/Origin/CSRF/no-store, нейтральный запрос с durable cooldown и атомарный consume/hash/all-session revoke. RecoveryTokens использует отдельный purpose/AAD и доверенный locale URL; RecoveryMailWorker — отдельную очередь с lease/backoff, пределом10попыток и повторной проверкой актуальности задания. Существующий registration worker/очередь сохранены. CAPTCHA использует фиксированный siteverify URL, timeout и hostname из trusted web URL; env-файлы не менялись.

В SessionsService добавлены actor-scoped callbacks отзыва, gateway подписывается, NotificationEventsService закрывает account streams. По согласованному пакету review регистрация callback WS предшествует финальному чтению сессии, SSE выполняет финальную проверку после регистрации до ready/hints. Временная ошибка me сохраняет текущий actor/cache и инвалидирует me для повторной проверки; только подтверждённая потеря входа очищает private cache. Актуальный runtime и HTTP smoke проверены, ручная приёмка подтверждена владельцем26.12; перечень отдельных устройств/CAPTCHA provider не подтверждался. Shared BFF helpers и прочие auth handlers сохранены; удалены только два заменённых recovery handlers.

### Статистика автора: прямой сценарий NestJS (26.12)

StatisticsPage → entity statistics/baseApi → same-origin `/api/v1/statistics` rewrite → NestJS StatisticsController → SessionsService.me → StatisticsService/PostgreSQL. Обработчик Next.js BFF для статистики отсутствует. AppModule регистрирует controller/service; GET не изменяет сессию, не принимает owner query и выдаёт только4числа. expected-viewer связывает ответ с запрошенным actor; private,no-store/nosniff ставятся до ошибок.

StatisticsService.getForAuthor(accountId) считает postsCount/followersCount/likesCount/commentsCount одним SELECT с независимыми агрегатами в одном snapshot, без fan-out. Правила совпадают с текущими post/follow counters; [точные определения](features/author-statistics.md). Schema/миграции не менялись.

StatisticsPage использует features/auth/useMe; подтверждённый actor монтирует StatisticsResults по key=userId. Page model useAuthorStatistics вызывает entity adapter через TanStack Query с actor key и AbortSignal, проверяет me до/после HTTP и очищает прежние private stats при смене аккаунта/выходе. 401/409 повторно проверяют me. Ошибка me остаётся ошибкой проверки, guest только по явному null; stats error скрывает cached totals и предлагает retry.

PageFrame содержит локализованные heading/intro и action. StatisticsSummary получает готовые данные/подписи/locale, использует semantic dl/dt/dd, Intl.NumberFormat/bdi, shared Icon и SCSS grid4→2→1 с theme tokens. Подписи/состояния6локалей — в statistics.content.ts. Production backend/web builds и локальные HTTP route/proxy проверки прошли, runtime обновлён; владелец подтвердил ручную приёмку26.12 и разрешил push/PR; отдельные desktop/mobile/themes/RTL проверки не перечислены.

### Прямая регистрация26.12

SignUpForm/useSignUpMutation, RegistrationConfirmationHandler (email-verification и HomeQueryBridge) и useEmailVerificationResend/useResendVerification вызывают существующие adapters/baseApi → same-origin /api/v1/auth/registration* rewrite → Nest RegistrationController → прежние validation/service/outbox worker. Три registration Next BFF handlers удалены после замены всех callers. Сервер по-прежнему не создаёт/не продлевает сессии, сохраняет202/204/ошибки и доверенный PUBLIC_WEB_URL; явное подтверждение и UI cooldown не менялись. Остальные BFF/shared refresh helpers сохранены; backend policies/schema/deps/env/infra не затронуты. Итоговый review без находок и web build прошли. Локальный web runtime обновлён; direct routes400invalid body без Set-Cookie, старые routes404, sign-up200. Backend runtime не перезапускался, его source не менялся. Владелец подтвердил ручную приёмку26.12; отдельный браузерный прогон агента отменён до запуска. Уточнение duplicate-email202→409 согласовано владельцем («добавляй»): RegistrationService переводит прежний EmailAlreadyRegisteredError из unique-conflict в публичный409/fields.email. useSignUpForm локализует только этот status/code для поля/alert, не меняя shared error mapper shape и не перенаправляя к ожиданию письма. Новый bounded review выполнен, согласованная тестовая lint-находка исправлена; backend/web builds и HTTP409/no-cookie/sign-up200 прошли, runtime обновлён. Новая ручная приёмка уведомления ещё впереди.

### Google-only OAuth: source implementation27.12

IdentityModule содержит GoogleProvider (official library), GoogleIntentsService, GoogleSigninService, GoogleLinkService и4Nest HTTP endpoints. Браузер начинает flow через same-origin POST; fixed backend callback проверяет browser/state/PKCE/nonce, затем subject и account proof. Две additive таблицы0029 хранят identity и короткоживущий intent; provider tokens не сохраняются. Issuance общий с password login и атомарен с account/link. Google-only первый пароль использует существующий recovery, без fake credential.

Web Google-only UI получает только allowlisted callback result и проверяет me до auth-state; obsolete Google/GitHub token BFF/callbacks удалены после tracing. Shared BFF legacy для auth/update, payments и public-user сохранён. Итоговый review/builds/runtime migration ещё впереди, известный nested-error mapping ожидает согласованного исправления; это состояние кода, не принятый рабочий Google OAuth.
