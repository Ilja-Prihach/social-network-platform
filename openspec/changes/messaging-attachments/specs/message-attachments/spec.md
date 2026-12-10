# Spec Delta

## Purpose

Приватные вложения личной переписки с ограниченной загрузкой, согласованным архивным правилом и полным lifecycle сообщения.

## ADDED Requirements

### Requirement: Mixed bounded uploads
Сообщение SHALL содержать до10 упорядоченных mixed attachments, image/document≤20MiB и video≤100MiB каждый. Сервер SHALL проверять upload ownership/ready/expiry, bytes и allowlisted filename/signature; executable/script extensions запрещены.
#### Scenario: Oversized invalid or interrupted upload
- **WHEN** файл превышает лимит, не соответствует формату или загрузка прервана
- **THEN** ready attachment не создаётся, временный файл очищается, повтор/отмена доступны без ложного успеха

### Requirement: Archives are opaque
Архивы SHALL оставаться opaque download-only вложениями: сервер не распаковывает, не сканирует и не анализирует содержимое, не передаёт его внешним сервисам.
#### Scenario: Archive upload
- **WHEN** участник загружает разрешённый ZIP/7Z/RAR
- **THEN** проверяются только сам файл/сигнатура/размер и доступ; содержимое не читается и не обещается отсутствие executable внутри

### Requirement: Private media access
Preview/download/range/head SHALL проверять session/viewer и видимость конкретного сообщения, pending preview — только uploader. Приватные media URLs не становятся публичными и не кэшируются между actor.
#### Scenario: Foreign hidden deleted or swapped actor
- **WHEN** URL запрашивает посторонний, скрывший/удаливший target reader либо сменившаяся session
- **THEN** файл и его metadata не раскрываются, включая Range/HEAD

### Requirement: Attachment send identity
Text optional SHALL допускаться только с attachments; ordered upload IDs фиксируются в попытке. Retry SHALL не создавать новую запись/notice и не подменять вложения.
#### Scenario: Lost result and expired upload
- **WHEN** повторяется canonical уже успешный send после expiry/delete либо изменяется attachment order
- **THEN** canonical retry возвращается безопасно; изменённая identity конфликтует без оживления deleted message

### Requirement: Caption reply forward and lifecycle
Автор SHALL менять только caption в существующие4h. Reply/forward/pin/history/list поддерживают media, forward сохраняет собственный доступ после удаления source. Self-hide не меняет peer copy; global delete скрывает media и освобождает только unreferenced blobs.
#### Scenario: Forward survives source deletion
- **WHEN** участник переслал media и original удаляется
- **THEN** forward остаётся доступен target через собственные association IDs, source URL/ACL не раскрываются

### Requirement: Attachment composer and rendering
UI SHALL поддерживать10mixed previews/progress/cancel/retry/order/remove, optional caption, изображения/video/download, понятные ошибки и six locales. Unknown result сохраняет original attempt, новые edits draft не теряются.
#### Scenario: Actor swap and failed send
- **WHEN** actor меняется либо send теряет результат после upload
- **THEN** private previews/late responses не переходят другому actor; корректный retry сохраняет файл/порядок/подпись и не дублирует send
