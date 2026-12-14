# Proposal

## Why

После merge UI-01 по сообщению владельца начинаем UI-02. На origin/main876bc19 контролы уже используют web-темы, но имеют разные радиусы/высоты, неполные accessible labels и состояния. Input не связывает ошибку с полем; disabled Button-link вызывает внешний onClick; глобальный showModal показывает div без модальной семантики. Требуется привести существующие примитивы к профильным референсам, сохраняя работающие сценарии.

## What Changes

- Единая визуальная геометрия Button, Input, Textarea, Tab, web Select, DatePicker, Alert, ModalWindow и встроенных icon buttons по theme-system.png/settings-profile-light-dark.png; цвета переиспользуются из UI-01, не мигрируются повторно.
- Различимые normal/hover/focus-visible/active/disabled, selected и invalid; ошибка и выбранность не обозначаются только цветом. Длинные подписи/ошибки читаемы на360px и в RTL.
- Сохранение текущих public props, вариантов и callbacks. Единственное предлагаемое optional расширение — rightIconLabel в Input: два доказанных icon-only потребителя требуют смысловых названий (пароль/календарь).
- Предлагается native dialog внутри существующего ModalWindow с прежним showModal API: focus containment/return, Escape, backdrop, неизменные confirm/cancel callbacks. Это часть плана, не применённое изменение.
- Владелец согласовал ограничение: Tab сейчас не имеет живых потребителей; не подключать его искусственно и не создавать showcase. Контракт/оформление Tab проверяются по коду, runtime-приёмка отмечается как ограниченная. Ссылки вкладок настроек не заменяются Tab.
- Контрольные потребители — настройки общей информации/устройств, формы входа/пароля, существующие диалоги выхода/удаления аватара. Никаких новых продуктовых действий.

## Capabilities

### New Capabilities

- `web-control-states`: согласованное оформление, состояния, доступные поля/выбор и совместимость существующих web-контролов.
- `web-dialog-feedback`: модальная семантика существующего глобального диалога и читаемая обратная связь без изменения callbacks/таймингов.

### Modified Capabilities

Нет опубликованных specs в openspec/specs; контракт UI-01 сохраняется без изменения требований. Предыдущий change не архивируется автоматически.

## Impact

Web shared ui перечисленных примитивов; небольшой controls.scss, импортируемый существующим globals.scss; точечные consumers InputPassword/DateOfBirthField и их словари. Существующие состояния цветов UI-01 и message-specific overrides сохраняются. Общие packages/layout-ui, auth-ui и i18n-ui, root/locale layouts, Icon/SvgSprite целиком, shell/sidebar, компоновка экранов UI-03—UI-08, API/DTO/backend, зависимости, .env и инфраструктура вне задачи.

Карточка UI-02: https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807916. Ветка feat/ui-kit создана от актуального origin/main876bc19 по разрешению владельца. Это план; реализация, commit/push/PR этим документом не разрешаются.
