# Proposal

## Why

После принятого PR56 следующий согласованный шаг отказа от BFF — регистрация, подтверждение email и повторная отправка письма. Их NestJS endpoints уже работают, но три browser adapters всё ещё обращаются к Next.js handlers, которые только пересылают запросы.

## What Changes

- Переключить signUp, confirmRegistration и resendVerification на существующие same-origin `/api/v1/auth/*` через rewrite прямо в NestJS.
- После проверки всех consumers удалить только три заменённых Next route handlers.
- Сохранить UI, DTO shape, явное подтверждение кнопкой, почтовый cooldown и отсутствие автоматического входа. По уточнению владельца26.12 повторная регистрация существующего email возвращает409 EMAIL_ALREADY_REGISTERED с fields.email вместо нейтрального202; форма показывает локализованную ошибку, оставаясь на месте.
- Проверить точные URL/payload/status/error adapters и сохранить действующий email workflow; обновить current-state документы в том же PR.

## Capabilities

### New Capabilities

- `public-registration`: прямой browser→Nest контракт существующей публичной регистрации и подтверждения email, без промежуточного Next BFF и без выдачи сессии.

### Modified Capabilities

Нет: поддерживаемых specs пока нет (`openspec list --specs`). Это описание существующего сценария с новым транспортом, без новых продуктовых функций.

## Impact

Два adapter-файла web, новый узкий mjs-тест, удаление трёх `web/app/api/auth/registration*/route.ts`, BFF.md и затронутые документы. Уточнение26.12 («добавляй»): узкая правка RegistrationService duplicate-email branch, соответствующего public-registration contract suite, useSignUpForm и шести переводов; backend validation/worker, schema, dependencies, env и инфраструктура не меняются. Нейтральный resend сохраняется. OAuth и остальные handlers/shared BFF helpers сохраняются до миграции их consumers. Main update, отдельная ветка и focused commits согласованы26.12; push/PR отдельно.
