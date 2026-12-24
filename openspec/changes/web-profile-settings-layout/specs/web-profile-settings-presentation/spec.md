# Spec Delta

## Purpose

Оформить существующие настройки профиля по согласованному референсу, сохранив навигацию, приватность, редактирование данных и аватара.

## ADDED Requirements

### Requirement: Existing settings route navigation
Система SHALL сохранять все пять существующих локализованных ссылок, включая notifications; active link SHALL иметь aria-current=page и видимый focus. Account-management/payments SHALL сохранять ProfileUnavailable; устройства и уведомления SHALL открываться прежними маршрутами.

#### Scenario: Navigate settings
- **WHEN** пользователь переходит по вкладкам клавиатурой на ru либо RTL
- **THEN** URL и active link соответствуют странице, ссылки доступны прокруткой, существующие доступные/недоступные направления не меняются

### Requirement: Reference form composition
Страница SHALL показывать реальный avatar слева и блок личных данных справа на широком экране. Имя/фамилия и страна/город SHALL располагаться парами, на узком экране — последовательно. Действие сохранения и ошибки SHALL быть доступны при360/768/1440 и коротком viewport в обеих темах.

#### Scenario: Compact form
- **WHEN** пользователь открывает общую информацию на360px
- **THEN** поля/подписи/ошибки/календарь/сохранение доступны без горизонтального выхода и перекрытия нижней навигацией

### Requirement: Preserve profile validation and saving
Система SHALL сохранять существующие поля, лимиты, date/age rules, country→city зависимости, payload и pending/disabled gates. Ошибка обновления данных после успешной записи SHALL отличаться от ошибки самой записи.

#### Scenario: Validation and errors
- **WHEN** страна меняется, дата невалидна, username занят, сеть недоступна либо refetch после успешной записи падает
- **THEN** работают прежние зависимые значения/валидация/ошибки; UI не сообщает о неуспешной записи после выполненного сохранения

### Requirement: Avatar editing and propagation
Система SHALL сохранять настоящий picker JPEG/PNG≤10MiB, crop pointer flow, upload/delete/cancel/error/busy и обновление avatar в профиле, ленте и композере поста. Presentation SHALL не менять crop→output512 mappings и не обещать неподдерживаемые форматы.

#### Scenario: Change or delete avatar
- **WHEN** пользователь выбирает допустимое фото, обрезает и сохраняет либо удаляет avatar
- **THEN** прежний API и cache invalidation обновляют связанные представления; отмена сохраняет прежний avatar, ошибки не маскируются

### Requirement: Account privacy and state distinction
Система SHALL сохранять server owner gate и account-scoped query/form lifecycle; pending/error/guest SHALL различаться. Новое оформление SHALL не показывать данные прошлого аккаунта.

#### Scenario: Account switch
- **WHEN** сессия потеряна либо пользователь сменил аккаунт
- **THEN** данные предыдущего пользователя не остаются в форме/аватаре, прежние auth/error действия доступны

### Requirement: Localized accessible presentation
Новые тексты SHALL храниться в существующих словарях6локалей; реальные labels/errors SHALL сохранять связь с полями. Визуальный и DOM/tab order SHALL совпадать, язык/тема SHALL не менять действия.

#### Scenario: Keyboard and RTL
- **WHEN** пользователь проходит tabs/form/select/date/avatar modal клавиатурой в RTL и light/dark
- **THEN** focus виден, controls/ошибки читаемы, содержимое не обрезано и положительный tabindex не требуется
