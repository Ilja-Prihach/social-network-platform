# Proposal

## Why

UI-07 продолжает принятый редизайн после merge PR51, сообщённого владельцем. Текущие настройки работают, но композиция расходится с профильным референсом: нет блока «Личные данные», имя/фамилия размещены отдельными строками, форма смещена margin-left20, avatar/modal сохраняют старую геометрию.

## What Changes

- Цельная композиция general-information по settings-profile-light-dark.png: avatar слева, заголовок и форма справа, name pair и country/city rows; узкий экран — последовательная колонка.
- Общий каркас пяти существующих route links с доступным active/focus/aria-current, без замены маршрутной навигации панелями.
- Темы, локальные ошибки, ожидание, avatar picker/crop/delete, календарь и save остаются достижимыми; декоративные данные референса не подменяют данные пользователя.
- Сохранение формы, валидация, API, owner/account gates и межэкранное обновление аватара сохраняются.

## Capabilities

### New Capabilities

- `web-profile-settings-presentation`: адаптивная композиция настроек профиля и навигации с сохранением существующих сценариев.

### Modified Capabilities

Опубликованных specs пока нет; функциональные changes профиля/аватара этим change не архивируются.

## Impact

Карточка UI-07 item339807923, ветка feat/ui-settings-profile от origin/main a3d8812. Разрешены Git setup и подготовка плана; реализация, commits/push/PR отдельно. Presentation: pages/my-profile/settings/ui, general-information/ui, существующие словари6локалей. Model/API/auth/server layout/shared controls read-only. Devices/notifications contents, недоступные account-management/payments, backend/deps/env/infra вне scope. Чужие AGENTS.md/web/AGENTS.md сохраняются.

Уточнение24.12: владелец согласовал сужение формы и более точное оформление icons/avatar/controls по референсу вместе с P2 calendar breakpoint1024; design/tasks дополнены, shared API/controllers не меняются.
