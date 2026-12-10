# Proposal

## Why

PR06 (PVTI_lAHOBX6bH84BtX3zzhPOJs4) продолжает merged PR39 по сообщению владельца. Текущий Messenger принимает только непустой текст; согласованы изображения, видео и документы с Telegram-подобными взаимодействиями.

## What Changes

До10 mixed вложений; image/document20MiB, video100MiB каждый. Приватные upload/read/download, caption optional и edit4h, reply/forward/delete и текущие receipt/reaction/pin/hidden/mute сценарии сохраняются. Архивы по явному решению владельца не распаковываются и не анализируются, только скачиваются. Direct executable/script uploads запрещены по расширению/типу, содержимое разрешённых архивов не проверяется.

## Capabilities

### New Capabilities
- `message-attachments`: приватные загрузки, отправка и lifecycle медиа в личных сообщениях.

### Modified Capabilities
Нет: прежние неархивированные messaging changes сохраняются.

## Impact

NestJS messaging schema/storage/HTTP/services/DTO, web composer/rendering/cache, шесть локалей, BFF/current-state docs и один существующий Next proxy limit21→105MiB. Новые packages/env/CI/infra не нужны. Группы, voice/stickers, антивирус/архивный scanner, transcoding и runtime upgrade вне scope.
