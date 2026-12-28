# Design

## Context

Карточка `PVTI_lAHOBX6bH84BtX3zzhMNO3I`;27.12 владелец выбрал Google + email/password, GitHub отложен и его кнопка исключена. Попросил небольшие commits. Мотивация и предлагаемые границы — [proposal.md](proposal.md).

Google/GitHub кнопки находятся в SignInPage/SignUpPage. useOauthLogin формирует Google URL в браузере с NEXT_PUBLIC_GOOGLE_CLIENT_ID/offline consent; OAuthGooglePage отправляет code/произвольный redirectUrl в `/api/auth/google/login`. GitHub callback принимает legacy token из URL. Nest OAuth отсутствует. SessionsService.login сейчас соединяет password proof и issue session внутри метода; PostgreSQL sessions/HttpOnly cookie/me/renew/revoke уже работают. Profiles требуют username/publicId. RecoveryService использует inner join password_credentials и UPDATE, поэтому Google-only аккаунт без credential пока не поддержан.

## Goals / Non-Goals

**Goals:** полный Google-вход на текущих сессиях, явная password-confirmed привязка текущего профиля, совместимость recovery, понятные callback/error состояния и маленькие независимо проверяемые commits.

**Non-Goals:** GitHub backend, другие провайдеры, generic OAuth engine, Google contacts/Drive/avatar import, offline access/refresh tokens, автоматическое объединение по email, отвязка/замена последнего метода, редизайн auth screens, изменения admin/CI/infra/actual .env. Отвязка Google не имеет действующего UI и не добавляется в V1.

## Decisions

### 1. Конфигурация и официальный provider adapter

Предлагается добавить только backend dependency `google-auth-library` с совместимой фиксированной версией после разрешения. GoogleProvider оборачивает OAuth2Client, не реализует JWT-криптографию вручную. Библиотека проверяет подпись/issuer/audience/time; приложение дополнительно проверяет nonce, email_verified строго true, непустой sub и email по текущим правилам приложения; azp при наличии должен соответствовать нашему client ID. Ошибки библиотеки могут содержать token/request: наружу и в логи идут только безопасные public codes, без cause/token/credentials.

Новые config keys: GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET. Пара отсутствует целиком → Google API явно503; неполная/невалидная конфигурация → безопасная config error без значений. PUBLIC_WEB_URL уже определяет доверенный web origin. Новый callback фиксирован: `${PUBLIC_WEB_URL}/api/v1/auth/google/callback` (локально http://localhost:3000/api/v1/auth/google/callback). Client-provided redirect URLs не принимаются. Настройки документируются в backend/README; .env-файлы не читаются/не меняются этим шагом. OAuth client создаёт владелец вне Git, secrets не передаются в чат. До настройки Google real-provider приёмка остаётся открытой.

Scopes только openid/email, без offline access. Provider tokens живут только в памяти exchange/verification и не сохраняются в БД/браузере. Google username/avatar/name не импортируются; профиль заполняется существующими настройками.

### 2. Две additive таблицы и короткие intents

`google_identities`: Google sub primary/unique → account FK, unique account_id (один Google на локальный аккаунт), created_at. Email не используется как provider identity key, email/профиль существующего аккаунта не синхронизируются молча из claims.

`google_oauth_intents`: state_hash, browser_secret_hash, code_verifier (nullable после consume), nonce_hash, allowlisted locale6, created/expires/consumed timestamps, стадия exchange/link, nullable verified Google sub/email + candidate account для pending-link, счётчик password attempts. TTL10min, одноразовое consume state до remote exchange; очищаем verifier после чтения в память. Link не продлевает TTL; после успешной привязки intent consumed/cleared. Bounded cleanup до100expired rows/minute, без удаления active intents и без секретов в логах. Внешних Redis/инфраструктурных зависимостей нет.

Отдельная browser-bound HttpOnly SameSite=Lax cookie с opaque secret, Secure по trusted origin и __Host semantics в HTTPS; не session cookie. В БД только её hash. Новое начало supersedes прежний intent этого браузера, старые callback не становятся действительными. Hash/state/nonce и PKCE S256 дополняют друг друга; отсутствующий/wrong browser cookie, expired/replayed state не выпускают session.

### 3. HTTP/redirect flow, без нового Next BFF

| Route | Поведение |
| --- | --- |
| POST /api/v1/auth/google/start | JSON {locale}; trusted Origin/CSRF, rate limit, intent/cookie, {authorizationUrl}; frontend full-document redirect в Google |
| GET /api/v1/auth/google/callback | Проверяет state/browser/TTL, одноразово consumes, меняет code с server-side PKCE, проверяет ID token; только фиксированный redirect на локальный callback screen с allowlisted outcome |
| GET /api/v1/auth/google/link | Pending-link cookie/intention → только {email} для подтверждения владельцем, private/no-store |
| POST /api/v1/auth/google/link | JSON {password}, trusted Origin/CSRF, cookie-bound pending link, max5attempts/intent + существующий limiter; proof и atomic link/session, без клиентского accountId/sub |

HTTP headers private,no-store/nosniff ставятся до ошибок; callback redirects используют no-referrer. Во frontend callback URL нет code/accessToken/idToken/session secret: только публичный enum результата. Валидная отмена очищает свой intent и ведёт на локализованный экран; неверный callback не потребляет чужой active intent. При provider/network error повтор начинается новым start, а не replay authorization code. Внешние вызовы имеют конечный timeout, проходят вне DB row locks.

### 4. Identity, profile и существующие сессии

Сначала ищем Google sub. Связанный subject → только его подтверждённый незаблокированный account; новый email claim не переносит identity на другой account. Неизвестный sub + новый email → одна транзакция создаёт verified account, profile с независимым случайным `user_<hex>` username (<=30, уникальность/ограниченные retries), Google identity и session. Username не раскрывает UUID и остаётся внутренним до завершения onboarding. По уточнению владельца profiles.username_setup_required=true для нового Google-only профиля; обычные и linked профили defaultfalse. Признак не определяется по строке/префиксу имени.

Неизвестный sub + совпавший email по текущим правилам (domain case-fold, local part сохраняется) → pending-link, без аккаунта-дубля/сессии. Предлагаемый и поддержанный владельцем путь: пароль существующего подтверждённого/unblocked аккаунта, затем явная привязка. Pending/unverified local account должен сначала пройти существующее email confirmation, его статус не меняется автоматически. Уже занятый Google/account binding не перезаписывается. Concurrent unique conflicts откатывают создание целиком и повторно разрешаются как existing-sub либо explicit-link, без авто merge.

Password verification идёт вне locks; перед commit повторно проверяются credential hash/account state/intent/binding. Узко выделяем общий session issuance из SessionsService: тот же secret/hash/TTL/metadata/cookie и замена только предъявленной прежней сессии. Выпуск вызывается из доверенной backend transaction после proof, не из endpoint с произвольным account ID. Google identity/link/profile/session пишутся атомарно; ошибки не оставляют новый валидный login. Password login/renew/revoke/WS/SSE semantics не меняются.

### 5. Google-only и первый локальный пароль

Фиктивный credential не создаём. Существующий recovery request должен принимать verified/unblocked Google-only account и отправлять прежнее neutral204 recovery-письмо с текущими cooldown/captcha/TTL. Completion под account lock после одноразового token proof создаёт первый password credential либо обновляет существующий; сохраняет revoke всех sessions/WS/SSE и остальные проверки. Никакой account linking по одному recovery-запросу или изменению email. Это отдельный небольшой compatibility commit с focused tests; прежние password-account/reset cases должны сохраниться.

### 6. Web и удаление legacy

useOauthLogin становится Google-only, start через own API, pending/error feedback6locales. OAuthGooglePage сохраняет route/surface и получает success/link/error outcome: success заново проверяет me до setAuth/redirect; transient me failure предлагает retry только me без logout или повторного exchange. Link показывает существующие InputPassword/Button и явное подтверждение; wrong password/error не скрываются, pending исключает повторную отправку. После успешного login/link private query cache прежнего actor отменяется/очищается перед отображением нового, используются существующие auth patterns. Все копии локализованы, включая cancel/expired/unavailable/restart.

Убираем GitHub controls sign-in/sign-up по явному решению владельца. После tracing удалить GitHub-only hook/adapter exports/callback route/page и три GitHub BFF handlers; старый Google BFF удаляется после переключения нового flow. Общие auth/update/bffFetch/cookies/bffResponse сохраняются для остальных consumers. Новых Next handlers нет; shared SVG asset не чистим ради косметики.

## Risks / Trade-offs

- Account takeover/ошибочное linking → subject primary key, отсутствие auto merge, оба proof и повторная проверка в transaction; block/unverified/races в tests.
- Подмена/replay callback → browser binding + state/nonce/PKCE + TTL/atomic consume, фиксированные redirects и безопасные errors.
- Утечка provider secrets → official verification adapter, no token persistence/logs, .env вне scope; fake provider tests не доказывают real Google setup.
- Новый credential тип ломает recovery → отдельный compatibility шаг, без выдуманного пароля и без регрессии all-session revoke.
- Избыточный общий auth refactor → только общий участок issue-session, прежние login/revoke contracts остаются tests-backed.

## Migration Plan

После разрешения обновить main (merge PR57 уже подтверждён), создать feat/google-oauth, добавить только согласованную dependency. Ориентир100–200ручных строк на independently useful commit, tests/docs вместе со своим шагом; generated SQL/Drizzle snapshot отдельно считать, snapshot не читать в обычном review. Plan не копировать в другой ledger.

После одного итогового independent security review и согласованного пакета findings — affected production builds. Перед реальным применением additive migration к localhost одна verified restore backup, не раньше; сохранить existing accounts/passwords/profiles/sessions/content. Только затем stale runtime update по постоянному разрешению с сохранением почты/push/storage. No production/CI/infra changes. Rollback — предыдущий рабочий релиз собственного кода без изменения пользовательских credentials; additive tables не требуют удаления данных. Real Google/owner manual acceptance, push/PR/merge/archive — отдельные этапы; Main update/feat/google-oauth, Google Auth Library и реализация согласованного плана разрешены27.12 («приступай»); base mainbea4a4c. Push/PR отдельно.

### 7. Согласованный username onboarding27.12

После Google login новый профиль видит шаг «Выберите имя пользователя», подсказку3–30Latin/digits/underscore и явный submit «Сохранить и продолжить». Имя не берётся молча из Google. Profiles.username_setup_required boolean NOT NULL DEFAULTfalse добавляется отдельной additive0030; новый Google профиль создаётся с true в прежней atomic transaction. Existing/linked профили не меняются. Текущий локальный профиль владельца отмечается точечно после проверенной backup без массового backfill по regex и без пересоздания аккаунта.

Private GET /auth/me добавляет обязательный boolean usernameSetupRequired; public profile DTO не меняется. PUT /api/v1/users/profile/username принимает только {userName}, session+trusted Origin/CSRF и X-Expected-Viewer=current account. Общий PUTprofile требует first/lastName и не подходит для username-only сценария. Новый endpoint переиспользует validUserName/unique constraint и блокирует account→profile; атомарно сохраняет username и очищает flag. Завершённый шаг не переименовывает established account: exact повтор текущего имени204, другое имя409USERNAME_SETUP_COMPLETED. Occupied409USERNAME_UNAVAILABLE, validation400сfields.userName, actor mismatch409VIEWER_CHANGED. Обычная смена профиля в settings остаётся прежней.

AppShell вместо обычного content для resolved pending actor показывает отдельную компактную feature UsernameSetup с6локалями, стандартными Input/Button, отступами и выходом. Это возвращает пользователя к шагу после reload/повторного входа без browser storage. Callback/me/auth guards остаются действующими; при сохранении обновляется реальный me и только затем переход в /locale/profile/profileId. Header не выводит технический username; existing controls для обычных пользователей сохранены. Late actor/unmount responses не обновляют чужой cache, duplicate submit блокируется, transient verification retry повторяет только me, не повторяет успешный PUT.

Проверки выбираются до кода: schema/default/new-google flag PG; username-only HTTP/CSRF/actor/validation/unique/concurrent/retry/established invariant плюс затронутый sessions DTO suite; web API/meaningful hook-render tests required/unrequired/reload/busy/409/lateactor; scoped lint/style включая MJS. Один review только нового onboarding diff после предыдущего OAuth review (новый чувствительный scope), единый findings packet до fixes. Затем affected builds, одна новая verified backup непосредственно перед0030, migration + точечная отметка текущего Google профиля + stale runtime update с сохранением Google/mail/push/storage. Owner manual, push/PR/merge отдельно.
