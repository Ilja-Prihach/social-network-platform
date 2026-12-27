# Google OAuth

Статус27.12: владелец выбрал Google + email/password, GitHub отложен. Реализация начата в feat/google-oauth от mainbea4a4c. Добавлены официальная backend dependency, config/DI и проверяющий provider adapter; Google UI подключён к новым API contracts, password-link и HTTP wiring реализованы в коде; additive schema описана и проверена в изолированных БД, к рабочей БД не применялась. Google-only controls заменяют legacy UI; живой Google-вход пока не объявляется рабочим.

## Реализованный config

AppConfig.googleOAuth содержит clientId/clientSecret/webOrigin и фиксированный callbackUrl. GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET обязательны вместе с trusted PUBLIC_WEB_URL, отсутствующая пара не меняет прежний default config shape. Некорректные значения не включаются в ошибки. IdentityModule получает config через GOOGLE_OAUTH_CONFIG, без изменения действующих сессий.

Credentials вне Git/чата; локальный callback после реализации: http://localhost:3000/api/v1/auth/google/callback. Реальная приёмка зависит от Google OAuth client владельца, fake provider tests её не заменяют. Подробности setup — [backend README](../../backend/README.md#google-oauth-конфигурация-реализация-по-шагам).

[Единственный план](../../openspec/changes/restore-google-oauth/tasks.md) и [результаты проверок](../verification-history.md). Новые Google API endpoints реализованы в ветке, локальный runtime пока прежний; рабочая миграция/runtime/actual .env/CI не менялись.

## Схема27.12

0029_google_oauth.sql добавляет google_identities (unique Google subject и local account FK) и google_oauth_intents (state/browser/nonce hashes, ephemeral verifier, locale, TTL/stage/link-attempt constraints). Accounts/passwords/profiles/sessions не меняются. Intent хранит server-only proof, не provider access/refresh tokens. SQL/schema и existing schema contract проверены на isolated PostgreSQL; generated snapshot сохранён для Drizzle и не читался в обычном review. Runtime migration/backup выполняются только перед фактическим применением после итогового review.

## Provider adapter27.12

GoogleProvider.createAuthorization создаёт PKCE S256/nonce и authorizationUrl для openid/email с fixed callback; exchange передаёт codeVerifier, проверяет ID token через official library с pinned audience, затем nonce/email_verified/sub/azp/validEmail. Возвращает только {sub,email}. Library errors заменяются безопасным public400/503 без cause и raw tokens; transport timeout10s. Provider122строки и183строки тестов образуют отдельную security boundary, ещё не подключённую к HTTP flow. Google network не вызывался; fake library-boundary28кейсoв и scoped ESLint2 прошли.

## Общая выдача сессии27.12

issueSession принимает уже проверенный account внутри транзакции caller. Password login сохраняет прежнюю проверку пароля и блокировку строк; общий helper генерирует случайный secret, хранит только hash, сохраняет TTL90дней и ограниченные metadata. Заменяется только предъявленная прежняя сессия; rollback caller откатывает и выдачу, и отзыв. Google caller ещё не подключён.

## Одноразовые intents27.12

GoogleIntentsService связывает state и browser cookie по hashes, хранит verifier только до однократного atomic consume и проверяет TTL по PostgreSQL clock. Повторный start заменяет только прежний browser flow в одной транзакции. Link proof доступен только связанному браузеру; каждая password-попытка резервируется атомарно, максимум5. Cleanup раз в минуту удаляет до100просроченных строк с SKIP LOCKED и останавливается при shutdown. К HTTP сервис пока не подключён.

## Browser adapters27.12

googleOAuthApi.ts содержит startGoogleSignIn(locale), getPendingGoogleLink() и linkGoogleAccount(password) для same-origin Nest paths. POST передаёт X-CSRF-Protection:1; start допускает только HTTPS accounts.google.com/o/oauth2/v2/auth без userinfo/hash. read возвращает только email, link completion не получает token. parseGoogleOutcome допускает success/link/cancelled/expired/failed, всё неизвестное становится failed. Адаптеры проверены с настоящим baseApi/fakefetch, но ещё не подключены к UI; соответствующие Nest HTTP endpoints пока не зарегистрированы.

## Callback presentation27.12

GoogleCallbackView — чистое представление pending/link/cancelled/expired/failed/retryMe без сетевых запросов и auth-state. Password field, submit/restart/retry и существующие sign-in/recovery ссылки блокируются при busy; пустой пароль не отправляется. Email экранируется React и отображается LTR, status/error объявляются assistive technology. google-oauth.content.ts содержит6локалей. Новый view ещё не заменяет действующую OAuthGooglePage; lifecycle будет подключён отдельным шагом. SCSS существующий, соседний auth layout не меняется.

## Identity resolution27.12

GoogleSigninService.resolve ищет существующую Google identity по sub, затем блокирует локальный account перед intent. Для известного sub email провайдера не меняет локальный email/профиль. Новый canonical email создаёт verified account, username user_<24independent-random-hex>, identity и сессию атомарно, без password credential. Существующий verified/unblocked email создаёт только pending link, без сессии. Named unique races повторяют всю транзакцию до5раз, проигравшие account/profile/session откатываются; TTL проверяется перед финальным изменением intent. Сервис пока не подключён к HTTP.

## Первый пароль27.12

PasswordRecoveryService допускает verified/unblocked аккаунт с password credential или Google binding. Остальные получают прежний нейтральный204 без письма. После recovery proof credential вставляется/обновляется в общей транзакции account→recovery, погашающей ссылку и отзывающей все сессии; Google binding сохраняется. Cooldown/CAPTCHA/TTL/DTO и WS/SSE revoke не меняются. Рабочий runtime ещё не обновлён.

## Browser lifecycle27.12

useOauthLogin вызывает собственный start endpoint с locale, блокирует double-click и переходит по проверенному authorizationUrl; ошибки локализованы. OAuthGooglePage принимает ровно один allowlisted result, не provider code. Callback проверяет me до setAuth(true), при смене actor отменяет запросы/удаляет private cache, отслеживает поздний ответ и unmount. RetryMe повторяет только me, retryLink только GET challenge; POST привязки повторно не вызывается после успеха. Google-only SignIn/SignUp сохраняют формы email/password. Native Google button нужен для keyboard/pending semantics.

Результат ещё не готов к приёмке: при интеграционном чтении найдено чтение error.data.code вместо фактического error.data.error.code в callback hook/test fixtures. Это включено в единый итоговый findings packet для согласования исправлений, код по находке пока не менялся. null-me сохраняет прежний store/cache и отдельно передаётся final security review.

## Подтверждённая паролем привязка27.12

GoogleLinkService.complete сначала резервирует browser-bound попытку, проверяет существующий password hash вне locks (dummy при отсутствии credential), затем блокирует account→credential→intent. Повторно проверяются email/hash/status/proof/binding/TTL и номер попытки. Google identity, session и удаление intent атомарны; существующая иная binding не заменяется. Пятая корректная попытка допустима, шестая429; неверный пароль400 GOOGLE_LINK_PASSWORD_INVALID, изменённый proof400 GOOGLE_FLOW_INVALID, конфликт409 GOOGLE_IDENTITY_CONFLICT. Ни username, ни профиль, ни локальный email при привязке не меняются.

## Nest HTTP27.12

Зарегистрированы POST start, GET callback, GET/POST link под /api/v1/auth/google. POST требует trusted Origin/JSON/X-CSRF-Protection:1, все responses private no-store/nosniff/no-referrer. Start принимает одну из6locale, создаёт intent и HttpOnly Lax cookie на10мин (__Host- +Secure при HTTPS); JSON содержит только authorizationUrl. Callback проверяет single state/code-or-error и browser binding, потребляет proof до remote exchange и возвращает только фиксированный /locale/oauth/google?result=enum. Pending link оставляет flow cookie; success/cancel/provider failure очищает её. Session выдаётся только HttpOnly cookie с прежними metadata/TTL; GET link отдаёт только email. Rate limits отдельные per-process IP keys, shared deployment limiter вне scope. Missing config503 без intent/session writes.

## Legacy cleanup27.12

После tracing удалены только obsolete Google login BFF,3GitHub BFF, GitHub callback route/page/styles и неиспользуемые token types/adapters/start hook. Production consumers старыхOAuth URLs/API exports отсутствуют. Shared sprite и bffFetch/cookies/bffResponse/auth-update сохранены: остаются update, subscriptions/my-payments и public-user callers. Google callback route использует новую реализацию, существующие payment/translation и email/password сценарии не удалялись.
