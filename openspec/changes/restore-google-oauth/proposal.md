# Proposal

## Why

Владелец27.12 выбрал Google + email/password и отложил GitHub. Кнопки/callback pages существуют, но NestJS OAuth не реализован; текущие Google/GitHub consumers опираются на legacy BFF/token flow. Нужен полный Google-вход на действующих серверных сессиях без создания дубля текущего аккаунта.

## What Changes

- Сохранить Google на sign-in/sign-up, убрать GitHub по решению владельца; после трассировки удалить относящиеся к исключённому GitHub legacy consumers/handlers.
- Google authorization code flow через собственный NestJS, browser-bound одноразовый state, PKCE и nonce; серверная проверка ID token официальной google-auth-library, текущая HttpOnly session cookie вместо provider tokens в клиенте.
- Новый Google subject создаёт verified аккаунт с внутренним временным username и обязательным пошаговым выбором собственного username перед обычным UI; незавершённый шаг возобновляется по серверному флагу. Совпавший email не объединяет аккаунты автоматически: привязка требует явного ввода пароля существующего подтверждённого аккаунта.
- Google-only аккаунт может через существующий recovery email flow задать первый локальный пароль; это необходимая совместимость видимого сценария, без фиктивного пароля.
- Callback использует существующий экран с состояниями завершения/привязки/ошибки в6локалях; отказ/ошибка сохраняют прежнюю сессию. Старый Google BFF удаляется только после замены consumers.

## Capabilities

### New Capabilities

- `google-authentication`: Google-вход, явная привязка к локальному аккаунту и совместимость методов входа на собственных сессиях.

### Modified Capabilities

Нет поддерживаемой main spec этой функции; текущие изменения остаются в openspec/changes без archive.

## Impact

Identity config/provider/SQL/controller/session issuance, две additive таблицы identities/intents и миграция, дополнительно profiles.username_setup_required для согласованного username onboarding, bounded recovery compatibility; web adapters/OAuth hook/callback/sign-in/sign-up/content; удаление traced legacy OAuth consumers и затронутые docs. Предлагается одна новая backend dependency google-auth-library, без ручной JWT-верификации. Library/main update/new branch требуют явного разрешения перед кодом; небольшие commits уже запрошены владельцем. Actual .env/CI/infra не меняются, credentials остаются у владельца вне Git. Реальная приёмка требует настроенного тестового Google OAuth client, чего пока не подтверждено.

27.12 владелец подтвердил реальный Google вход и уточнил сценарий: явный выбор username, проверка занятости, возврат к шагу после закрытия и переход в профиль после сохранения. Архитектура server flag + username-only mutation подтверждена «да давай». Текущий уже созданный локальный Google profile также проходит этот шаг; существующие выбранные usernames сохраняются.
