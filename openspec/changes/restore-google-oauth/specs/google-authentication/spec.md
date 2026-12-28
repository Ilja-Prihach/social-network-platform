# Spec Delta

## Purpose

Дать пользователю полноценный вход через Google и явную привязку существующего профиля, сохранив собственные сессии и привычный вход/восстановление пароля.

## ADDED Requirements

### Requirement: Google and password entry points
Экран входа и регистрации SHALL предлагать Google и текущий email/password. GitHub SHALL отсутствовать в этом согласованном UI; остальные функции приложения MUST сохраняться.

#### Scenario: Choose sign-in method
- **WHEN** пользователь открывает sign-in или sign-up
- **THEN** видит Google и существующую форму, Google start использует собственный API, а кнопки GitHub нет

### Requirement: Verified browser-bound authorization
Вход SHALL принимать только действительную Google identity с проверенными подписью/issuer/audience/time, nonce и verified email. Одноразовый state, PKCE и ограниченный по времени browser binding MUST исключать чужой/просроченный/replayed callback.

#### Scenario: Invalid callback
- **WHEN** callback имеет неверный state/nonce/token/audience, отсутствующий browser binding или уже использован
- **THEN** аккаунт/identity/session не создаются и прежняя пользовательская сессия сохраняется

### Requirement: Subject-based account resolution
Google subject SHALL определять привязанный account независимо от нового email claim. Новый subject с новым email SHALL создать ровно один профиль с внутренним временным username и явным незавершённым шагом выбора собственного username.

#### Scenario: First and returning login
- **WHEN** новый пользователь завершает Google-вход, а затем входит повторно с тем же subject
- **THEN** используется один и тот же аккаунт/профиль; повторный вход или изменение provider email не создаёт дубликат и не меняет чужую identity

### Requirement: Explicit existing-account linking
Совпавший email MUST NOT автоматически объединять аккаунты. Привязка SHALL требовать Google proof и явный пароль существующего подтверждённого/unblocked аккаунта; конфликтующий binding MUST NOT перезаписываться.

#### Scenario: Match an existing email
- **WHEN** неизвестный Google subject имеет email существующего аккаунта
- **THEN** показано подтверждение паролем, без дубля/новой сессии; только корректный password proof завершает atomic link/login

#### Scenario: Invalid password or concurrent conflict
- **WHEN** пароль неверен, account заблокирован/неподтверждён, intent истёк либо identity уже занята
- **THEN** прежний аккаунт/credential/binding/session не изменяются; попытки ограничены, UI сообщает понятную ошибку

### Requirement: Existing session contract
Успешный Google login/link SHALL выдавать обычную серверную HttpOnly session cookie с текущими TTL/renew/revoke/metadata правилами. Provider tokens, session secrets и credential proofs MUST NOT попадать в client storage, JSON ответа или публичные логи.

#### Scenario: Use and revoke a Google session
- **WHEN** пользователь завершает Google-вход, обновляет страницу, просматривает устройства и выходит
- **THEN** me и авторизация работают как при password login, а отозванная сессия перестаёт действовать

### Requirement: Password setup for Google-only accounts
Google-only verified/unblocked аккаунт SHALL иметь возможность задать первый локальный пароль через существующее recovery-письмо. Neutral responses/cooldown/captcha/TTL и одноразовость SHALL сохраняться; завершение MUST отзывать все прежние сессии как обычный reset.

#### Scenario: Add the first password
- **WHEN** Google-only пользователь запрашивает recovery и завершает его действительным кодом
- **THEN** пароль создаётся после proof, дальнейший email/password login доступен, повтор кода и прежние сессии отклоняются

### Requirement: Useful localized outcomes
Google flow SHALL иметь6локалей и различимые pending/success/link/cancel/error/expired/retry состояния. Проверка me после успеха MUST предшествовать auth-success; временная ошибка me MUST NOT вызывать ложный logout или повторный OAuth exchange.

#### Scenario: Cancel or temporary failure
- **WHEN** пользователь отменяет Google consent либо provider/network/me временно недоступен
- **THEN** видит понятное восстановимое состояние без токенов в URL, дубля аккаунта и потери прежней сессии

### Requirement: Bounded legacy retirement
После переключения consumers система SHALL убрать заменённый Google BFF и исключённый GitHub-only legacy code. Общие BFF helpers MUST сохраняться до миграции последних остальных consumers.

#### Scenario: Other functions after cleanup
- **WHEN** OAuth legacy handlers удалены после tracing
- **THEN** Google использует own API, GitHub отсутствует в UI, а действующие payment/translation и прочие consumers общих helpers сохранены

### Requirement: Guided username setup
Новый Google профиль SHALL пройти шаг выбора username с проверкой текущей policy и занятости перед обычным UI. Состояние SHALL храниться явно на сервере и возвращаться только в private me; reload/повторный login MUST возобновлять незавершённый шаг. Established/linked аккаунты MUST сохранять выбранный username.

#### Scenario: Choose and resume username
- **WHEN** новый Google пользователь входит впервые либо возвращается до завершения выбора
- **THEN** видит локализованный шаг выбора username, вводит своё имя и после успешного сохранения/rechecked me переходит в профиль

#### Scenario: Occupied name or interrupted save
- **WHEN** имя невалидно/занято, запрос повторён или actor сменился во время сохранения
- **THEN** сохраняются форма и понятная ошибка, чужой профиль не меняется; exact retry уже сохранённого имени идемпотентен, второй другой username не перезаписывает первый
