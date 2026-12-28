# Google OAuth

Статус на 28.12: Google + email/password реализованы в `feat/google-oauth` от `bea4a4c`. GitHub отложен и удалён из OAuth UI. Один итоговый security review завершён; согласованные ошибки lifecycle и оформление кнопки исправлены отдельными коммитами. Production backend/web builds прошли;0029 применена локально после проверенного восстановления одной backup, runtime обновлён. Google config загружен из предоставленного владельцем локального JSON вне проекта: start200, fixed callback и локальный cancelled redirect проверены. Реальный вход в браузере ожидает владельца. Google-клиент настроен владельцем, базовый вход подтверждён; ручная приёмка обновлённого username шага впереди.

[Единственный план](../../openspec/changes/restore-google-oauth/tasks.md), [проверки и review](../verification-history.md), [настройка backend](../../backend/README.md#google-oauth-конфигурация-реализация-по-шагам).

## Конфигурация и HTTP

Backend использует официальную `google-auth-library`. `GOOGLE_CLIENT_ID` и `GOOGLE_CLIENT_SECRET` задаются вместе с доверенным `PUBLIC_WEB_URL`; без Google config endpoints возвращают безопасный503. Частичная конфигурация отклоняется без вывода значений. Секреты не передаются в browser code, Git или чат. Actual `.env` и CI этим изменением не менялись.

Фиксированный локальный callback: `http://localhost:3000/api/v1/auth/google/callback`. Все четыре Nest endpoint подключены через существующий same-origin `/api/v1` proxy:

| Endpoint | Контракт |
| --- | --- |
| POST `/auth/google/start` | `{locale}` → `{authorizationUrl}` |
| GET `/auth/google/callback` | Provider callback → фиксированный `/locale/oauth/google?result=…` |
| GET `/auth/google/link` | Browser-bound challenge → только `{email}` |
| POST `/auth/google/link` | `{password}` →204 и session cookie |

POST требует trusted Origin, JSON и `X-CSRF-Protection:1`. Responses private/no-store, nosniff/no-referrer. Отдельная HttpOnly Lax cookie на10мин связывает intent с браузером; при HTTPS используются `__Host-` и Secure без Domain. Session secret выдаётся только HttpOnly cookie с прежним TTL90дней. Rate limiter ограничен одним backend process; общий deployment limiter вне scope.

## Проверка Google и одноразовый intent

`GoogleController` вызывает подключённые `GoogleProvider`, `GoogleIntentsService`, `GoogleSigninService` и `GoogleLinkService`. Scope только openid/email. Provider создаёт PKCE S256/nonce; official library проверяет ID token с pinned audience, приложение дополнительно проверяет nonce/email_verified/sub/azp/email. Возвращаются только sub/email; provider access/refresh tokens не сохраняются. Ошибки библиотеки заменяются безопасными400/503, transport timeout10с.

Миграция0029 добавляет только `google_identities` и `google_oauth_intents`. State/browser/nonce хранятся как hashes; verifier очищается при atomic consume до remote exchange. Повторный start заменяет только прежний browser flow. Callback проверяет single state/code-or-error, browser binding и TTL; replay не обменивает код повторно. Cleanup удаляет до100просроченных строк в минуту с SKIP LOCKED. SQL/schema проверены в изолированных БД; generated snapshot сохранён для Drizzle и исключён из обычного review. 0029 применена локально после проверенного restore backup; прежние данные и session bindings сохранены.

## Аккаунт, привязка и первый пароль

Известный Google sub ведёт к исходному verified/unblocked аккаунту; изменённый provider email не переписывает локальный профиль. Новый canonical email создаёт verified account, внутренний временный username `user_<24randomhex>`, Google identity и сессию атомарно, без fake password credential. По уточнению владельца новый профиль проходит обязательный выбор собственного username; 0030 и согласованный onboarding navigation fix проверены, миграция применена локально после verified backup, runtime обновлён. Локальная часть email чувствительна к регистру, домен — нет. Named unique races ограниченно повторяют всю транзакцию, откатывая проигравшие account/profile/session.

Совпавший существующий email создаёт только pending link. `GoogleLinkService` резервирует одну из5browser-bound попыток, проверяет пароль вне locks, затем повторно сверяет account/credential/intent/binding/TTL и атомарно сохраняет identity/session. Пятая корректная попытка допустима; шестая429. Иная Google binding не заменяется; username, профиль и локальный email сохраняются. Account блокируется перед credential/intent. Shared `issueSession` используется password и Google flows, заменяет только предъявленную прежнюю сессию и откатывается вместе с caller transaction.

Google-only аккаунт может установить первый пароль через существующий recovery: verified/unblocked плюс password credential или Google binding, нейтральный204 запроса, token TTL30мин/cooldown60с. Credential вставляется/обновляется после recovery proof атомарно с consume и отзывом всех сессий; Google binding и WS/SSE revoke сохраняются.

## Browser lifecycle и границы приёмки

`useOauthLogin` вызывает собственный start API, передаёт locale, блокирует double-click и переходит по проверенному Google URL. `OAuthGooglePage` использует подключённые `useGoogleCallback` и `GoogleCallbackView`, принимает ровно один allowlisted result без code/token. Pending/link/cancelled/expired/failed/retryMe/retryLink и ошибки локализованы на6языках. SignIn/SignUp сохраняют email/password формы и оформленную Google button с focus/disabled.

Реальный `me` проверяется до `setAuth(true)`. Первая загрузка из пустого cache устанавливает actor, последующие смены и поздние ответы отключают scope. При смене actor private cache отменяется/очищается. RetryMe повторяет только me, retryLink только GET challenge; успешный POST привязки повторно не вызывается. Неверный пароль и истёкший flow читаются из фактического `data.error.code`. Null-me не выдаёт auth; отдельная утечка прежнего actor на review не подтверждена.

Obsolete Google BFF,3GitHub BFF, GitHub callback route/page и неиспользуемые token adapters удалены после tracing. Shared sprite и BFF helpers/auth-update сохранены для update, subscriptions/my-payments и public-user callers. Unit/integration проверки с mocked provider не подменяют реальный Google, браузерную проверку и ручную приёмку владельца.

## Выбор собственного username (локально включён28.12, ручная приёмка впереди)

Новый Google-only profile хранит явный username_setup_required=true, existing/linkeddefaultfalse. Private me.usernameSetupRequired возобновляет шаг в AppShell после reload/повторного входа. На шаге пустое поле с подсказкой3–30Latin/digits/underscore, ошибки занятости, сохранение/продолжение и выход;6локалей и отступы24/16px. Случайное имя не предлагается как выбранное пользователем.

Username-only PUT описан в BFF.md: session/CSRF/expectedactor, атомарное имя+flagfalse, unique conflict и exact retry. Frontend подтверждает реальный me и переходит в профиль; transient me retry не повторяет успешный PUT, actor changes/unmount не применяют поздний ответ. Текущий уже созданный Google profile владельца отмечен точечно после verified backup и0030, без массового определения по regex; выбранное имя пользователь введёт сам. Existing public profile/общая profile update не меняются. 0030 применена, backend72834/web72629 актуальны, прежние Google/mail/push/storage сохранены. Setup остаётся смонтированным до смены actor/path, поэтому старый OAuth callback не перебивает переход в профиль. Ручная приёмка нового шага впереди.
