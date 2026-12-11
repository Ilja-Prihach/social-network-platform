# Spec Delta

## Purpose

Приватные голосовые сообщения дополняют переписку записью микрофона, проверенной отправкой, предпрослушиванием и доступным воспроизведением без потери существующих действий.

## ADDED Requirements

### Requirement: Recording and preview
Система SHALL предоставлять запись до300секунд, остановку, предпрослушивание/удаление, hold-release прямую отправку и фиксацию записи для явной отправки.

#### Scenario: Maximum duration
- **WHEN** запись достигает300секунд
- **THEN** запись останавливается и доступна для предпрослушивания, сообщение автоматически не отправляется.

#### Scenario: Permission or cancellation
- **WHEN** микрофон недоступен либо пользователь отменяет запись/меняет аккаунт
- **THEN** показывается применимая ошибка, tracks освобождаются, прежний черновик не теряется и данные между аккаунтами не переходят.

### Requirement: Validated private voice
Система SHALL проверять формат, размер и длительность сервером, использовать прежние session/participant/CSRF boundaries и atomic retry сообщения.

#### Scenario: Invalid recording
- **WHEN** запись повреждена, не содержит допустимого аудио либо превышает согласованные лимиты
- **THEN** сервер отклоняет её без ready/send и без доверия длительности клиента.

#### Scenario: Unauthorized media
- **WHEN** посторонний запрашивает voice media или actor не совпадает с текущей сессией
- **THEN** содержимое недоступно, включая GET/HEAD/Range.

#### Scenario: Unknown send outcome
- **WHEN** результат отправки неизвестен и пользователь повторяет попытку
- **THEN** сохранённая identity исключает дубликат, а запись не теряется до подтверждения.

### Requirement: Playback and message lifecycle
Система SHALL предоставлять воспроизведение/паузу/перемотку/длительность и сохранять существующие reply/forward/reaction/pin/delete, receipt и caption semantics.

#### Scenario: Forward after original deletion
- **WHEN** голосовое переслано и оригинал удалён глобально
- **THEN** пересланная копия остаётся доступной её участникам, оригинал недоступен; blob удаляется только без оставшихся ссылок.

#### Scenario: Browser codec limitation
- **WHEN** браузер не воспроизводит codec записи
- **THEN** пользователь видит понятную ошибку и может скачать доступный ему файл.

### Requirement: Integrated voice composer
Система SHALL размещать микрофон возле send, отправлять voice непосредственно и сохранять текстовый черновик/общую очередь вложений.

#### Scenario: Hold release and locked recording
- **WHEN** пользователь удерживает микрофон и отпускает его после начала записи
- **THEN** отправляется отдельное голосовое без «Добавить к сообщению»; жест отмены удаляет запись, жест lock или quick click оставляет запись под явным управлением pause/resume/send.

#### Scenario: Paused preview and active-time limit
- **WHEN** locked запись приостановлена
- **THEN** доступны предпрослушивание/продолжение/удаление/send, пауза не расходует лимит активной записи.

#### Scenario: Recording waveform
- **WHEN** voice содержит валидную waveform metadata
- **THEN** preview и полученное сообщение показывают измеренную волну и seek; metadata не влияет на server duration или права доступа.

#### Scenario: Unknown direct send result
- **WHEN** результат voice send неизвестен и пользователь повторяет попытку
- **THEN** повтор сохраняет upload/message identity и reply snapshot, а текст и другие файлы черновика не очищаются.
