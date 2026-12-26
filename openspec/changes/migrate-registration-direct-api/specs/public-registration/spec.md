# Spec Delta

## Purpose

Сохранить полный существующий сценарий регистрации и подтверждения почты при прямом обращении браузера к собственному API вместо промежуточного Next.js BFF.

## ADDED Requirements

### Requirement: Direct registration API
Клиент SHALL отправлять регистрацию, подтверждение и resend на same-origin `/api/v1/auth/registration`, `/api/v1/auth/registration-confirmation` и `/api/v1/auth/registration-email-resending`. Эти запросы SHALL обслуживаться собственным backend без Next.js BFF-обработчика.

#### Scenario: Register and resend
- **WHEN** пользователь отправляет корректную форму с новым email или запрашивает повторное письмо
- **THEN** соответствующий прямой POST получает прежний202 {ok:true}, форма сохраняет ожидание письма и состояние pending

### Requirement: Explicit confirmation and session preservation
Подтверждение email SHALL выполняться только явным действием пользователя и сохранять204 без body при успехе. Регистрация, resend и подтверждение MUST NOT автоматически создавать, продлевать или заменять пользовательскую сессию.

#### Scenario: Visit and confirm
- **WHEN** пользователь открывает ссылку из письма и затем нажимает кнопку подтверждения
- **THEN** сама загрузка страницы не подтверждает email, POST содержит confirmationCode, успех показывает прежний результат без автологина

### Requirement: Existing errors and mail rules
Система SHALL сохранять прежние field/code ошибки, ошибку занятого username,429 и503, neutral ответы resend, cooldown и одноразовость/срок действия ссылки. Ошибки MUST NOT превращаться в успешную регистрацию или подтверждение.

#### Scenario: Invalid or obsolete link
- **WHEN** пользователь подтверждает неверный, использованный, заменённый resend или просроченный код
- **THEN** получает прежнюю ошибку и возможность повторной отправки; email не подтверждается этим запросом

#### Scenario: Temporary failure
- **WHEN** backend возвращает429/503 либо сеть недоступна
- **THEN** существующая форма показывает ошибку, остаётся доступен предусмотренный повтор, автоматического входа нет

### Requirement: Complete bounded BFF removal
После переключения consumers система SHALL удалить только три заменённых registration BFF routes. Остальные действующие сценарии и необходимые им shared BFF helpers SHALL оставаться работоспособными до собственной миграции.

#### Scenario: Existing UI after removal
- **WHEN** три registration Next handlers удалены и пользователь проходит регистрацию/подтверждение/resend
- **THEN** UI использует прямой backend без запросов к удалённым адресам, а посторонние OAuth/payment/translation callers сохраняются

### Requirement: Explicit duplicate email feedback
При регистрации существующего email система SHALL возвращать409 с code EMAIL_ALREADY_REGISTERED и fields.email. Форма SHALL показывать локализованную ошибку email/уведомление вместо перехода на ожидание письма. Ответ MUST NOT раскрывать идентификатор или состояние аккаунта. Прежняя ошибка занятого username SHALL сохраняться.

#### Scenario: Existing pending or confirmed account
- **WHEN** корректный запрос с доступным username использует email существующего аккаунта, включая прежнюю эквивалентность регистра домена
- **THEN** возвращается409 EMAIL_ALREADY_REGISTERED; пароль/профиль/сессии прежнего аккаунта не меняются, новое письмо/аккаунт не создаются

#### Scenario: Stay on the form
- **WHEN** frontend получает409 EMAIL_ALREADY_REGISTERED
- **THEN** существующая форма показывает понятное сообщение в текущей локали и сохраняет введённые данные без перехода на страницу ожидания письма
