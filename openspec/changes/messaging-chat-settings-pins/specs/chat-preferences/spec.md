# Spec Delta

## Purpose

Персональные настройки чатов с сохранением доставки и приватности участников.

## ADDED Requirements

### Requirement: Personal hidden conversations
Участник SHALL скрывать/восстанавливать чат только у себя. Incoming не раскрывает hidden чат и не создаёт новый bell notice; скрытие не удаляет историю и не отмечает read.
#### Scenario: Hidden incoming
- **WHEN** скрывший чат участник получает новое сообщение
- **THEN** история и WS доставка сохраняются, чат остаётся в hidden, global unread не увеличивается, внутри hidden unread виден

### Requirement: Timed mute
Участник SHALL выбирать1h/24h/forever/future deadline и выключать mute. Mute подавляет только новые bell notices, сохраняя unread/доставку; после deadline применяется server time.
#### Scenario: Deadline and forward
- **WHEN** в muted чат приходит обычное сообщение либо forward, затем срок истекает
- **THEN** до срока notice отсутствует, сообщения сохранены и синхронизированы; после срока новый notice снова создаётся

### Requirement: At most three personal chat pins
Участник SHALL иметь максимум3 закреплённых чата суммарно по папкам, независимо от peer. Они отображаются сверху, hide сохраняет pin.
#### Scenario: Concurrent fourth pin
- **WHEN** разные вкладки одновременно пытаются превысить3 pin
- **THEN** сервер сохраняет максимум3, возвращает понятный conflict и корректную canonical выдачу

### Requirement: Scoped lists and protected preferences
Настройки SHALL проверять session/viewer/CSRF/membership и изолироваться по actor. Main/hidden cursors несовместимы; pagination не дублирует pins.
#### Scenario: Actor swap and pagination
- **WHEN** меняется session actor или используется cursor другой папки
- **THEN** данные предыдущего actor не показываются; чужой cursor отклоняется без утечки
