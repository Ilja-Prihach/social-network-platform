# Tasks

Архитектура и начало реализации согласованы владельцем 25.12.2026, включая отдельную ветку и focused commits; push/PR отдельно. Согласованный продуктовый объём — proposal.md; устройство — design.md; поведение — specs/password-recovery/spec.md. Один ответственный за запись каждого файла, один итоговый independent review чувствительного готового diff. Каждый учебный шаг: объяснение потока до кода → targeted TDD сложной логики → необходимая узкая проверка → focused commit только при разрешении. Успешные проверки неизменённого кода переиспользуются; CI не дублировать.

## 1. Согласование и начало

- [x] 1.1 Подтвердить архитектуру/API/schema/mail/CAPTCHA и план; получить явное разрешение обновить main, создать ветку от актуального origin/main и делать focused commits. Проверка: ответ владельца и сохранность чужих AGENTS изменений; карточка «В работе» до реализации.
- [x] 1.2 Прочитать web/AGENTS.md, frontend соглашения, BFF.md и адресные auth/mail lessons; собрать rg consumers двух старых API, URL параметров, password validation, DTO assertions и revoke/realtime hooks. Проверка: краткий inventory источников в текущей задаче; согласовать необходимую конфигурацию CAPTCHA до изменения кода её интеграции.

## 2. Запрос и надёжная доставка

- [x] 2.1 Добавить recovery schema и additive migration с ограничениями/FK/indexes и outbox, обновить identity-schema inventory. Проверка: SQL/schema review и targeted identity-schema; generated snapshot сохраняется без обычного чтения; успешные результаты использовать в итоговом проходе.
- [x] 2.2 TDD запроса: нейтральные 204, eligibility/email/cooldown/account locks, IP limiter, trusted URL/locale, токен и outbox одной транзакцией. Добавить controller/service и BFF.md/API документацию по факту. Проверка: red→green validation и recovery request integration, foreign Origin/недоступная очередь/состояния аккаунта/конкурентный resend; секреты не логируются.
- [x] 2.3 Подключить purpose-bound mail payload и recovery worker на существующих SMTP-настройках; lease, expiry, retry и shutdown. Проверка: targeted тестовый транспорт transient failure→retry, тот же токен, stale job не отправляется, forged payload/URL отклонён; регистрационная доставка сохраняется при затронутом общем коде. Документировать ограничения at-least-once и конфигурацию без изменения .env/инфраструктуры.

## 3. Одноразовое завершение

- [x] 3.1 TDD завершения: общая password policy/PasswordHasher, account→credentials→recovery locks, атомарные hash update/consume/revoke всех recovery/sessions. Проверка: targeted integration success, expired/reused/revoked/foreign code, account/email changed, rollback, concurrent reset/login и неизменность другого аккаунта; документировать endpoint/коды ошибок.
- [x] 3.2 Подключить существующий механизм потери доступа realtime/cache/cookie; не затрагивать чужой текущий session actor. Проверка: узкие затронутые session/realtime cases подтверждают отказ старой HTTP/WS/SSE сессии после reset, новый login успешен, cookie другого аккаунта сохраняется. Обновить описание session revocation по факту.

## 4. Существующий web-сценарий

- [x] 4.1 Подключить auth adapters к Nest same-origin; сохранить request/create/expired/resend формы и CAPTCHA, унифицировать пароль с регистрацией, локализовать нейтральные тексты и coded errors, pending/retry. Проверка: узкие web tests payload/neutral/invalid code/Unicode policy/error retry/late actor responses; scoped lint/style только изменённых файлов. Документировать consumer mapping.
- [x] 4.2 После переключения всех consumers удалить только password-recovery/new-password BFF handlers; адресная политика referrer не раскрывает ссылку. Проверка: rg отсутствия старых callers, контрактные проверки и affected web build после итогового review; bffFetch/прочие unmigrated auth routes сохранены. Обновить BFF.md, api-inventory, architecture/project-status/DECISIONS по реальному результату.

## 5. Итог и ручная приёмка

- [x] 5.1 Один independent review готового согласованного diff, findings всех проверок одним приоритетным списком владельцу до правок. Проверка: evidence/source/fix packet и согласие; после исправлений повторяются только непосредственно затронутые/упавшие проверки, без review/fix циклов.
- [x] 5.2 Итоговый минимальный проход по фактическим изменениям: targeted TS compilation/recovery tests/schema inventory плюс затронутые существующие contract suites; scoped lint/style, strict OpenSpec/diffcheck. Production backend/web build только по необходимости изменённой области после review, без отдельного эквивалентного typecheck/full CI. Проверка: сохранённые результаты и явные пропуски в verification-history.
- [x] 5.3 Перед ручной приёмкой сверить версию локального backend без browser automation; если нужна миграция, одна проверенная backup, затем обновить только устаревший runtime. Проверка: ready и тестовый почтовый сценарий для владельца; никакой реальной внешней рассылки без разрешения.
- [x] 5.4 Владелец проверяет запрос→тестовое письмо→ссылка→новый пароль→вход, старый пароль/сессии, resend/expired/pending/network, существующую регистрацию и обе темы/mobile. Проверка: фактическое подтверждение и ограничения; PR/push отдельно по разрешению, карточка «Проверка» при PR и «Завершено» только после merge и подтверждения критериев.

## Workflow follow-up

- Смена известного пароля остаётся отдельным согласуемым этапом.
- OpenSpec archive — после приёмки, merge и отдельного разрешения; не выполнять автоматически.
