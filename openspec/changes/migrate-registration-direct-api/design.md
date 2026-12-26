# Design

## Context

Карточка `PVTI_lAHOBX6bH84BtX3zzhVShIE` (BE-03); владелец выбрал сценарий после merge PR56. `RegistrationController` уже обслуживает три POST. `authApi.ts` и `features/emailVerification/api/resendVerification.ts` используют `/api/auth/*`; соответствующие handlers только фильтруют body и вызывают bffFetch с withAuth:false. Последний CI51960331221 проверил существующий backend, включая PostgreSQL registration suites. Мотивация — [proposal.md](proposal.md).

## Goals / Non-Goals

**Goals:** browser→same-origin rewrite→NestJS для полного существующего сценария; сохранение ошибок/форм/писем; удаление трёх заменённых handlers в одном PR.

**Non-Goals:** новые endpoints/DTO/security policies, backend validation/service/worker, UI redesign, OAuth, recovery, общая refresh-cookie логика, зависимости/schema/env/CI/инфраструктура. Общие BFF-хелперы остаются для действующих consumers.

## Decisions

### 1. Переиспользовать текущий прямой API

| Adapter | Новый URL | Body | Успех |
| --- | --- | --- | --- |
| signUp | /api/v1/auth/registration | userName,email,password | 202 {ok:true} |
| confirmRegistration | /api/v1/auth/registration-confirmation | confirmationCode из data.code | 204 без body |
| resendVerification | /api/v1/auth/registration-email-resending | email | 202 {ok:true} |

Сохраняем baseApi и текущие типы. Backend самостоятельно конструирует command из допустимых полей и строит письмо из доверенного PUBLIC_WEB_URL; клиент не задаёт redirect/baseUrl. Новый helper/BFF/Next rewrite не нужен: `/api/v1/*` уже направлен в Nest. Не меняем существующие Origin/CORS/CSRF policies, сессии или почтовые ограничения ради транспорта.

Consumers: useSignUpMutation → SignUpForm; RegistrationConfirmationHandler используется на email-verification и HomeQueryBridge; useResendVerification → useEmailVerificationResend. Подтверждение остаётся явным действием, загрузка ссылки не отправляет POST. Поля ошибок, neutral resend и existing cooldown/error UI сохраняются.

### 2. Удалить только заменённые обёртки

После переключения и тестов всех трёх adapters повторно найти точные `/api/auth/registration*` consumers, включая suites/packages. Удалить только `web/app/api/auth/{registration,registration-confirmation,registration-email-resending}/route.ts`. Они больше не должны обслуживать запросы UI. bffFetch, cookies, bffResponse, auth/update и OAuth/payment/translation handlers сохраняются до миграции последних consumers. Не заменять удалённые маршруты новыми заглушками.

### 3. Проверки и маленькие commits

Первый шаг: три URL и meaningful `web/tests/registration-direct-api.test.mjs` с настоящими adapters/baseApi и fake fetch; проверить payloads,202/204,400 field/code errors,409username,429,503 и отсутствие token/session/storage действий. Использовать loadedModule в VM harness. Адресный ESLint включает TS и mjs.

Второй шаг: удаление handlers после доказательства consumers + актуализация BFF/API/current-state docs. Один итоговый независимый review чувствительного удаления/auth контракта; единый список findings владельцу до fixes. Затем один web production build, без повторных зелёных suites/backend build. Backend не меняется: его действующие registration tests и CI переиспользуются; browser email flow принимает владелец через Mailpit. При подтверждённой несовместимости backend остановить затронутую работу и пересогласовать scope.

## Risks / Trade-offs

- Потерять прежний error shape/204 → tests реального baseApi и точные DTO assertions; UI остаётся прежним.
- Раньше BFF скрывал лишние поля/обрабатывал cookies → Nest validation уже выбирает только command fields, endpoints не создают/не продлевают сессии; проверить отсутствие auth side effects.
- Удалить route с оставшимся consumer → точный поиск до удаления и scoped diff review; shared helpers не удалять.
- Ошибочно считать HTTP/build ручной приёмкой → отдельно проверить письмо, resend, неверный/использованный/просроченный код владельцем.

## Migration Plan

После согласования — разрешённые main update и отдельная ветка `refactor/registration-direct-api` от актуального origin/main. Focused commits: adapter+tests; затем route removal+docs. Объяснять поток до каждого шага. Перед ручной приёмкой проверить актуальность web runtime, обновить только устаревший процесс по постоянному разрешению. DB migrations/backup не нужны. Rollback — предыдущий рабочий релиз собственного кода без изменения данных. Push/PR/merge/archive отдельно; main update, отдельная ветка и focused commits согласованы26.12; base main1efc412, push/PR отдельно.
