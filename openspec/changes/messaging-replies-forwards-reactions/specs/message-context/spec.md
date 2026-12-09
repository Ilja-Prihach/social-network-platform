# Spec Delta

## Purpose

Позволяет отвечать на сообщения с доступным контекстом и пересылать текст с исходным публичным авторством, сохраняя приватность диалогов и безопасные повторы отправки.

## ADDED Requirements

### Requirement: Reply to a visible message
Участник SHALL отправлять ответ только на доступное сообщение того же диалога. Ответ содержит текст и автора текущего оригинала либо безопасную пометку недоступности; старый скрытый/удалённый текст не раскрывается.

#### Scenario: Reply and update original
- **WHEN** участник отправляет reply, а оригинал затем редактируется
- **THEN** reply сохраняется, quote показывает актуальный доступный original без истории прежнего текста

#### Scenario: Source is removed or hidden
- **WHEN** оригинал удалён для всех либо скрыт у читающего
- **THEN** quote показывает удаление/недоступность без прежнего текста и приватных данных

### Requirement: Navigate to reply original
Quote action SHALL вести к original с ограниченной загрузкой контекста, даже вне текущих страниц; navigation не стирает composer и сама по себе не подтверждает прочтение.

#### Scenario: Old original is outside loaded history
- **WHEN** пользователь нажимает доступную quote старого сообщения
- **THEN** видит original в bounded context window с навигацией и возвратом к latest, без полной догрузки истории

### Requirement: Forward with original public author
Участник SHALL пересылать доступный живой текст в выбранный доступный диалог; содержимое/исходное авторство определяет сервер. Пересылка не даёт прав читать private source conversation.

#### Scenario: Forward through another conversation
- **WHEN** участник явно пересылает сообщение третьему пользователю
- **THEN** target получает самостоятельный текст с public original author, новым sender/time и обычным message notice, без private quote/source link

#### Scenario: Forward a forward
- **WHEN** пересылается доступная ранее пересланная запись
- **THEN** сохраняется первоначальный public author, а не приписывается промежуточному отправителю

### Requirement: Forward lifecycle and attribution
Отправленная копия SHALL сохраняться независимо от последующего удаления/правки original. Изменение текста копии её отправителем снимает public attribution, не приписывая новый текст исходному автору.

#### Scenario: Original deleted after forwarding
- **WHEN** original удаляется после успешной пересылки
- **THEN** уже отправленная copy остаётся самостоятельной, но новый forward удалённого source запрещён

#### Scenario: Edit forwarded text
- **WHEN** отправитель редактирует свой forwarded текст в разрешённое PR03 окно
- **THEN** версия/пометка изменения обновляются, attribution снимается, retry не возвращает исходный текст

### Requirement: Safe context retries and access
Reply/forward SHALL сохранять original attempt identity и проверять session/expected-viewer/участие/Origin/CSRF. Повтор не меняет reply/source/target, не дублирует запись и не оживляет hidden/deleted target.

#### Scenario: Lost result and changed source
- **WHEN** повторяется прежняя попытка после изменения видимости original
- **THEN** возвращается допустимое canonical ранее созданное сообщение без новой notice; изменённый context попытки конфликтует

#### Scenario: Foreign source or switched account
- **WHEN** запрос выполняет посторонний к source/target либо другой session actor
- **THEN** приватное содержимое не раскрывается и запись не создаётся
