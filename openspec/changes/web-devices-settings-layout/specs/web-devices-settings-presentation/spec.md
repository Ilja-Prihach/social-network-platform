# Spec Delta

## Purpose

Оформить существующий экран устройств по референсу, различая текущую/остальные сессии и состояния операций, сохраняя авторизацию и действия.

## ADDED Requirements

### Requirement: Current and other sessions presentation
Экран SHALL показывать текущую сессию отдельной группой с текстовой отметкой «Текущая» и без действия завершения. Остальные SHALL иметь собственный заголовок с фактическим количеством и существующее действие завершения каждой сессии.

#### Scenario: Several sessions
- **WHEN** успешная выдача содержит текущую и другие сессии
- **THEN** текущая отделена, счётчик равен отфильтрованному others.length и текущая сессия не повторяется среди остальных

### Requirement: Empty and loading error states
Система SHALL различать ожидание, ошибку списка, ошибку мутации и отсутствие других сессий. Пустое состояние SHALL появляться только после успешной выдачи с текущей сессией; bulk SHALL оставаться disabled при отсутствии других.

#### Scenario: No other sessions
- **WHEN** загружена текущая сессия и others пуст
- **THEN** отображается понятное сообщение, текущая сессия сохраняется, bulk недоступен

#### Scenario: Request failure
- **WHEN** список или завершение/обновление после мутации завершается ошибкой
- **THEN** прежние сообщения и gates сохраняются, ошибка не подменяется пустым успешным списком

### Requirement: Preserve termination semantics
Завершение одной и всех других сессий SHALL сохранять прежние callbacks, момент запроса, disabled/mutation gates и X-Session-Id текущей сессии. UI SHALL не добавлять действие завершения текущей либо фиктивное меню.

#### Scenario: Termination pending
- **WHEN** идёт one/bulk mutation
- **THEN** прежние pending блокировки предотвращают повтор, одна операция адресует выбранную другую сессию, bulk сохраняет текущую

### Requirement: Preserve account privacy
Экран SHALL сохранять keyed userId lifecycle, account-scoped query и sameAccount/401/409 обработку. API, ID и current-session header SHALL не меняться ради оформления.

#### Scenario: Session changes
- **WHEN** аккаунт сменился, получен401 либо409
- **THEN** действует прежний auth/cache flow, данные другого пользователя не остаются в UI и поздняя мутация не обновляет чужой кеш

### Requirement: Responsive and accessible session cards
На360/768/1440 и коротком экране в light/dark/RTL все существующие controls и title/IP/lastActive SHALL оставаться читаемыми. Длинные metadata SHALL переноситься, keyboard focus SHALL быть виден, визуальный и DOM порядок SHALL совпадать.

#### Scenario: Long unknown metadata
- **WHEN** название длинное либо браузер/ОС/IP/дата неизвестны
- **THEN** прежние formatter fallbacks показаны, карточка/страница не расширяются горизонтально и действия доступны

### Requirement: Real data and localization
UI SHALL использовать только существующие session title/IP/lastActive и новые локализованные строки6языков. Геолокация, расстояния, fingerprint/online-индикаторы SHALL не выводиться без источника данных; mock logos/actions SHALL не подменять поведение.

#### Scenario: Reference contains extra metadata
- **WHEN** референс показывает гео/расстояние/ellipsis, отсутствующие в существующем сценарии
- **THEN** экран сохраняет честные metadata и явную кнопку завершения без новых запросов/фиктивных controls
