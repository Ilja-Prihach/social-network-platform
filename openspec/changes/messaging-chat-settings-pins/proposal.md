# Proposal

## Why

Карточка PR05 (PVTI_lAHOBX6bH84BtX3zzhPOJq8) продолжает merged PR38 по подтверждению владельца. Текущий Messenger показывает общий список без персональных hide/mute/pin настроек и закреплённых сообщений. Владелец согласовал Telegram-подобные взаимодействия и семь функциональных коммитов, разрешил реализацию/коммиты без дополнительных апрувов.

## What Changes

Персональные скрытые чаты с возвратом; новые сообщения не раскрывают их и не создают уведомлений. Мьют на час/сутки/навсегда/до даты и снятие, с сохранением unread. До трёх персональных закреплённых чатов сверху. Несколько общих закреплённых сообщений в direct, доступных обоим участникам, с навигацией к оригиналу.

## Capabilities

### New Capabilities

- `chat-preferences`: персональные hide/mute/chat pins, список и уведомления.
- `pinned-messages`: общие message pins, lifecycle и bounded navigation.

### Modified Capabilities

Нет: предыдущие messaging changes пока не archived, существующие сценарии сохраняются.

## Impact

NestJS messaging schema/services/controllers/DTO, notifications eligibility для обычной отправки и forwarding, actor WS hints, web entities/features/widgets и шесть локалей, BFF.md/current-state docs. Новые зависимости/env/CI/infra не нужны. Группы, медиа, push, sounds и обновление рабочей БД не входят.
