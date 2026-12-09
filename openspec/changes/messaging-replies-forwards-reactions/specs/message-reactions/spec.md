# Spec Delta

## Purpose

Позволяет участникам личной переписки ставить одну Unicode emoji реакцию на сообщение, менять или снимать её и видеть сводку и публичный список поставивших.

## ADDED Requirements

### Requirement: One emoji reaction per participant

Система SHALL хранить максимум одну активную reaction actor/message. Установка задаёт выбранное состояние, смена заменяет его, снятие идемпотентно; premium3 не реализуется.

#### Scenario: Set replace and remove

- **WHEN** участник выбирает emoji, меняет её и снимает
- **THEN** counts/myReaction соответствуют серверному состоянию без нескольких реакций actor или двойного toggle при retry

### Requirement: Emoji outside the quick catalog

Система SHALL принимать одну поддерживаемую Unicode emoji sequence вне быстрых вариантов, включая modifiers/ZWJ/flags/keycaps. Текст, несколько emoji и превышение длины отклоняются. Поведение picker comments сохраняется.

#### Scenario: Use a custom emoji

- **WHEN** участник выбирает поддерживаемую emoji в полном каталоге через «+» над меню сообщения
- **THEN** reaction сохраняется и отображается у обеих сторон; не-emoji или несколько emoji получают validation error

### Requirement: Reaction summaries and participants

Каждое доступное сообщение SHALL возвращать counts по emoji и myReaction; публичный paginated список поставивших доступен только участнику диалога. Counts/list одинаково исключают недоступные профили.

#### Scenario: Open reactors list

- **WHEN** участник открывает список выбранной emoji
- **THEN** видит profileId/userName/avatar и корректную пагинацию, без account UUID/email/session данных

### Requirement: Reaction visibility and lifecycle

Только участник SHALL менять/list reactions живого не скрытого у него сообщения. Personal hide не меняет reaction для peer; global deletion очищает reactions и прекращает доступ к списку.

#### Scenario: Hidden or deleted target

- **WHEN** actor обращается к hidden/deleted/foreign target
- **THEN** не получает приватный список и не изменяет reaction, а tombstone не выдаёт прежние reactions

### Requirement: Realtime reaction convergence

Изменения SHALL синхронизировать counts/myReaction между клиентами существующим realtime и восстанавливаться при reconnect, без новых bell notices и перезаписи текста/version/draft.

#### Scenario: React offline recovery

- **WHEN** клиент возвращается после реакции из другой вкладки
- **THEN** получает актуальную summary, late actor response не меняет cache другого аккаунта и не откатывает message lifecycle

### Requirement: Full emoji catalog

Messaging UI SHALL показывать быстрые реакции над меню сообщения и открывать полный каталог по «+», с поиском, категориями и оттенками кожи без ручного ввода emoji. Каталог SHALL загружаться лениво, использовать native Unicode без CDN и не сохранять историю выбора в browser storage.

#### Scenario: Catalog navigation

- **WHEN** участник нажимает «+»
- **THEN** открывается каталог у меню в пределах viewport с локализованным интерфейсом; Escape и клик снаружи закрывают его; фокус возвращается к кнопке меню
- **AND** для he поиск по именам использует английский dataset при переведённых элементах интерфейса
