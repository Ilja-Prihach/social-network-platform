# Tasks

Единственные design/spec: [design.md](design.md), [public-registration](specs/public-registration/spec.md). Карточка BE-03 `PVTI_lAHOBX6bH84BtX3zzhVShIE`; tasks/todo.md содержит только ссылку/текущий шаг. Сценарий/план, main update, отдельная ветка и небольшие commits согласованы владельцем26.12 («да»); base main1efc412. Push/PR отдельно. Работа координатором, один independent итоговый review чувствительных route deletions. Небольшие focused commits, без формальной цепочки агентов и повторных зелёных проверок.

## 1. Согласование и подготовка

- [x] 1.1 Согласовать design и разрешить main update, ветку `refactor/registration-direct-api` от актуального origin/main и небольшие commits. Проверка: явный ответ владельца; сохранить чужие AGENTS.md/web/AGENTS.md, merge PR56 повторно не проверять. Push/PR отдельно.
- [x] 1.2 Перед кодом сверить current consumers/exact-shape assertions, web/AGENTS.md, BFF.md и lessons про mjs lint. Проверка: scope2adapters/3handlers известен; минимальные tests/ESLint/документы ниже, без schema/deps/env/infra и backend behavior изменений.

## 2. Прямые adapters и удаление обёрток

- [x] 2.1 Перевести signUp/confirmRegistration/resendVerification на прямые existing `/api/v1/auth/*`; сохранить типы/payloads. Добавить `web/tests/registration-direct-api.test.mjs` с real adapters/baseApi и fake fetch: URL/method/JSON/202/204,400 field/code,409username,429/503/network, без session/storage side effects. Проверка: targeted Node tests и scoped ESLint обоих TS и нового mjs, small adapter+tests commit; consumer/current-state docs отражают переход.
- [x] 2.2 Проверить точные consumers/packages/tests и удалить только `web/app/api/auth/{registration,registration-confirmation,registration-email-resending}/route.ts`. Обновить BFF.md, API inventory, registration guide, project-status/architecture/DECISIONS по факту. Проверка: нет production callers старых URL; остальные shared BFF helpers/handlers сохранены, scoped diffcheck; отдельный removal+docs commit.

## 3. Итоговая проверка и ручная приёмка

- [x] 3.1 Один independent review готового diff по consumers, auth/session purity, payload/error/204 и удалению sensitive routes. Проверка: все findings проверок/review единым списком владельцу до fixes; исправления только после согласования, повторять затронутые проверки.
- [x] 3.2 После review выполнить один web production build и strict OpenSpec/diffcheck, переиспользуя зелёные suites. Проверка: build PASS; backend не менялся, его последний CI51960331221/public-registration tests не дублировать. Runtime проверить и обновить только при устаревании перед ручной приёмкой; без browser automation/migration/backup.
- [x] 3.3 Владелец проверяет существующий sign-up→Mailpit→explicit confirm и resend, неверный/использованный/просроченный код, pending/errors и отсутствие автологина. Проверка: фактический ответ с ограничениями записан в verification-history и карточке, общий ответ не превращать в отдельные непроведённые platform checks.

## Workflow follow-up

- После ручной приёмки запросить отдельное разрешение push/PR; карточка «Проверка» при PR.
- Merge выполняет владелец; после сообщения о merge и подтверждения критериев отметить «Завершено», не проверяя merge повторно. Archive отдельно по явному разрешению.
- Объяснение перед кодом → реализация одного законченного шага → узкая проверка → commit при разрешении. Весь план автоматически не выполнять без поручения владельца; предпочтение100–200ручных строк на independently useful commit, без status-only дробления.

Приёмка26.12: владелец уточнил «нет я проверил все работает». Браузерный прогон агента отменён до запуска; общая ручная приёмка подтверждена без отдельных platform claims. После этой приёмки владелец подтвердил «добавляй» для предложенного duplicate-email409/локализованного сообщения; новый объём отслеживается ниже, прежние7пунктов относятся к принятому транспортному этапу. Push/PR отдельно.

## 4. Согласованное уточнение26.12: занятый email

- [x] 4.1 В RegistrationService заменить нейтральный duplicate-email return на409 EMAIL_ALREADY_REGISTERED/fields.email без новых prechecks. TDD: обновить public-registration.integration.test.ts для pending/confirmed/domain-case conflict, точного shape, неизменности credentials/profile/outbox и отсутствия cookie. Проверка: targeted compile → реальный RED202→409 → GREEN; scoped ESLint service/test; BFF/API/registration docs в этом backend commit.
- [x] 4.2 Локализовать emailAlreadyRegistered в6языках, распознать409/code в useSignUpForm и показать поле/alert без navigation. Сохранить shared getRegistrationError shape, resend и прочие ошибки. Проверка: новый focused hook test с реальным hook/error mapper/content, mocked framework/mutation boundary для6locales/inputs/no navigation/new202success/прочих errors; scoped ESLint hook/content/mjs. Отдельный UI commit.
- [x] 4.3 Один bounded independent review только нового backend contract/privacy/UI scope. Проверка: единый список новых findings владельцу до правок; исходный transport review не повторять.
- [x] 4.4 После review выполнить affected backend/web production builds и обновить только устаревший runtime; указать, какие новые исходники обесценили прежние build результаты. Проверка: tests/lint/review переиспользованы, strict OpenSpec/diffcheck, directHTTP409 без cookie; без browser automation/full suites/migration/backup.
- [ ] 4.5 Владелец проверяет занятый email с новым доступным username: сообщение в поле/alert, форма остаётся, нового письма нет. Проверка: фактическая новая приёмка, затем push/PR отдельно.
