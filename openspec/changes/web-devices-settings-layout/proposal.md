# Proposal

## Why

После принятого владельцем UI-07/PR52 общий каркас настроек готов. Экран устройств уже получает и завершает сессии, но показывает текущую и остальные одним списком, без заголовков групп и пустого состояния; radius2, nowrap действий и длинные metadata расходятся с профильным референсом и создают риск переполнения.

## What Changes

- Заголовок/пояснение/массовое действие, отдельная текущая сессия и группа остальных с количеством; существующая отметка «Текущая» остаётся текстовой.
- Адаптивные карточки с реальными title/IP/lastActive, читаемыми длинными значениями и локальными surface/border/radius; общий frame5tabs из UI07 не сужается и не переписывается.
- Явные current/others/empty/loading/error/mutation-error состояния, новые тексты6локалей и keyboard/RTL styling.
- Сохранение действий завершения одной/всех других сессий, disabled gates, sameAccount/query/cache/401/409 и current-session header. Без геолокации/дистанций/онлайн-статусов/фиктивных меню из mock.

## Capabilities

### New Capabilities

- `web-devices-settings-presentation`: оформление существующего списка активных сессий и его действий с сохранением account privacy.

### Modified Capabilities

Опубликованных specs пока нет; функциональные session changes не заменяются и не архивируются.

## Impact

Карточка UI-08 item339807925, ветка feat/ui-settings-devices отf221f51, local main обновлён. Разрешены Git setup/подготовка плана; app/commits/push/PR отдельно. Основной scope: devices/ui/DevicesSettingsPage.tsx, module.scss, devices-settings.content.ts и current-state docs/OpenSpec. Hook/view-model/API/backend/auth/общий settings frame read-only. Без deps/env/infra/миграций. Чужие AGENTS.md/web/AGENTS.md сохраняются.
