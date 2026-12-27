# Google OAuth

Статус27.12: владелец выбрал Google + email/password, GitHub отложен. Реализация начата в feat/google-oauth от mainbea4a4c. Добавлены только официальная backend dependency и optional config/DI; Google provider/routes/таблицы/UI ещё не реализованы. Существующий legacy UI пока не заменён, реальный Google-вход не объявляется рабочим.

## Реализованный config

AppConfig.googleOAuth содержит clientId/clientSecret/webOrigin и фиксированный callbackUrl. GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET обязательны вместе с trusted PUBLIC_WEB_URL, отсутствующая пара не меняет прежний default config shape. Некорректные значения не включаются в ошибки. IdentityModule получает config через GOOGLE_OAUTH_CONFIG, без изменения действующих сессий.

Credentials вне Git/чата; локальный callback после реализации: http://localhost:3000/api/v1/auth/google/callback. Реальная приёмка зависит от Google OAuth client владельца, fake provider tests её не заменяют. Подробности setup — [backend README](../../backend/README.md#google-oauth-конфигурация-реализация-по-шагам).

[Единственный план](../../openspec/changes/restore-google-oauth/tasks.md) и [результаты проверок](../verification-history.md). Новых Google API endpoints на этом шаге нет; schema/migration/runtime/actual .env/CI не менялись.
