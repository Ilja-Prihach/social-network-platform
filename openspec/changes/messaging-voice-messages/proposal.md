# Proposal

## Why

После merge PR40 приватные изображения/видео/файлы доступны, но запись и воспроизведение голосовых в переписке отсутствуют. Следующая готовая карточка PR07 требует полный сценарий голосового сообщения до пяти минут.

## What Changes

- Запись микрофона, остановка, предпрослушивание, удаление и повтор отправки без потери черновика.
- Голосовое вложение с серверно проверенными форматом, размером и длительностью; приватная выдача через механизмы PR06.
- Плеер, перемотка и длительность; существующие reply/forward/reaction/pin/delete и статусы сохраняются.
- Предложения для согласования: остановка на300секундах без автоматической отправки, одна запись за раз, максимум20МиБ, скорость1/1.5/2. Совместимые форматы выбираются до реализации.

## Capabilities

### New Capabilities

- `message-voice`: запись, приватная отправка и воспроизведение голосовых с сохранением lifecycle сообщений.

### Modified Capabilities

Нет опубликованных main specs; действующие контракты PR06 сохраняются и расширяются адресно.

## Impact

Backend messaging storage/validation/schema/reads и DTO consumers, web entities/message, features/messaging, widgets/messenger, six locales, focused tests и API/current-state docs. Предполагается additive SQL0023. Доступ/CSRF/retry/cleanup переиспользуются. Зависимости, env, инфраструктура и рабочий runtime без отдельного разрешения не меняются.

## Approved UX revision

Текущий flow владельцем отклонён. Подтверждена переделка обычного voice UX: микрофон рядом с send, hold/release, quick-click/keyboard locked recording, slide cancel/lock, pause/resume, preview, direct voice send без общей очереди файлов, реальная waveform. Обрезка и view-once — отдельные задачи. Существующий backend private upload/claim/ACL сохраняется; добавляется bounded waveform display metadata.
