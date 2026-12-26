# Proposal

## Why

После принятого PR56 следующий согласованный шаг отказа от BFF — регистрация, подтверждение email и повторная отправка письма. Их NestJS endpoints уже работают, но три browser adapters всё ещё обращаются к Next.js handlers, которые только пересылают запросы.

## What Changes

- Переключить signUp, confirmRegistration и resendVerification на существующие same-origin `/api/v1/auth/*` через rewrite прямо в NestJS.
- После проверки всех consumers удалить только три заменённых Next route handlers.
- Сохранить UI, DTO, ошибки, явное подтверждение кнопкой, почтовый cooldown и отсутствие автоматического входа.
- Проверить точные URL/payload/status/error adapters и сохранить действующий email workflow; обновить current-state документы в том же PR.

## Capabilities

### New Capabilities

- `public-registration`: прямой browser→Nest контракт существующей публичной регистрации и подтверждения email, без промежуточного Next BFF и без выдачи сессии.

### Modified Capabilities

Нет: поддерживаемых specs пока нет (`openspec list --specs`). Это описание существующего сценария с новым транспортом, без новых продуктовых функций.

## Impact

Два adapter-файла web, новый узкий mjs-тест, удаление трёх `web/app/api/auth/registration*/route.ts`, BFF.md и затронутые документы. Backend validation/service/worker, формы/локализация, schema, dependencies, env и инфраструктура не меняются. OAuth и остальные handlers/shared BFF helpers сохраняются до миграции их consumers. Main update, отдельная ветка и focused commits согласованы26.12; push/PR отдельно.
