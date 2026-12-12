# Design

## Context

Владелец разрешил реализацию сообщением «приступай»; первый schema-шаг подготовлен, остальные впереди. Карточка PVTI_lAHOBX6bH84BtX3zzhPOJvg / DraftIssue DI_lAHOBX6bH84BtX3zzgMBDAg. Ветка feat/messaging-voice-messages от origin/main928a9ab; merge PR40 подтверждён владельцем и повторно не проверялся.

PR06 уже содержит private bounded upload→ready→claim→message associations, защищённый GET/HEAD/Range, retry identity и forward/shared blobs. AttachmentMetadata и SQL ready constraint допускают image/video/file; audio recorder и duration сейчас отсутствуют. Существующий composer/attachment queue сохраняется.

## Goals / Non-Goals

**Goals:** до5минут записи, предпрослушивание/отмена, контролируемая отправка/retry, совместимый плеер и прежняя приватность/lifecycle.

**Non-Goals:** звонки, transcription, шумоподавление, загрузка музыкальной библиотеки, серверный transcoding, background recording, CDN/S3, группы и новые notification events.

## Decisions

### Approaches

Предпочтительно расширить PR06 типом voice и проверенной durationMs: сохраняются ACL, retry и очистка. Отдельный voice storage/API дублировал бы их. Отправка записи как обычного файла дешевле, но не обеспечивает полноценные voice UI/лимит длительности. Подход включён в принятый к реализации план.

### Request and data flow

Browser microphone → recording state → local Blob/preview → существующие reserve/binary PUT → серверная проверка аудиоконтейнера/кодека/длительности → ready upload → существующий atomic send → MessageAttachment DTO → private media URL → плеер. Format выбирается по поддержке браузера; ориентир WebM/Opus и MP4/AAC, точная совместимость требует адресной справки и согласования parser до кода.

Предлагается durationMs nullable для прежних attachments, обязательное1..300000 для voice; ready constraints расширяются additive migration. Backend источники: infrastructure/database/schema.ts, modules/messaging/attachment-{validation,storage}.ts, messaging-uploads.*, messaging-reads.service.ts и forward/delete consumers. Точные mappings и exact-shape assertions найти до DTO-правок. Client entities/message/model/types.ts, features/messaging/model и widgets/messenger: recorder отдельно от upload queue; жизненный цикл переиспользует готовую отправку.

### Recording and playback proposal

Явное включение микрофона; остановка по кнопке или300секундам приводит к предпрослушиванию, никогда к автоотправке. Можно удалить/перезаписать, при ошибке send запись остаётся для retry. Микрофонные tracks/timers/object URLs освобождаются при отмене, выходе из чата, logout/actor swap; позднее разрешение getUserMedia не оставляет скрытую запись. Новая запись не стирает набранный текст/другие вложения. Точные правила совмещения черновиков согласовать перед реализацией.

Плеер: play/pause, elapsed/duration, seek, скорость1/1.5/2, только одна активная запись; keyboard/mobile/RTL и six locales. Неподдерживаемый codec показывает понятную ошибку и download, не притворяется проигранным. Reply/forward/pin/list используют локализованное voice summary, не техническое имя blob. Receipt остаётся прочтением сообщения, отдельный played status не добавляется. Caption/edit semantics PR06 сохраняются.

### Duration validation and dependency gate

Клиентский таймер/переданная duration не являются проверкой длительности на сервере. До backend validator выбрать надёжный ограниченный parser для реальных browser recordings, включая контейнер без duration header; reject invalid/truncated/video-only/over-limit. Предпочтителен готовый parser без transcoding перед собственным общим parser/FFmpeg pipeline. Новая зависимость требует отдельного обоснования и явного разрешения до package.json/lockfile. Пока выбор открыт, validator-код не начинать. Лимит20МиБ и audio allowlist отражены в принятом плане; точный parser требует отдельного dependency approval. Кандидат music-metadata13.3.0: проверены registry version/Node engine/dependency list и документация duration/trackInfo. Это metadata parser, не декодер; неизвестная длительность должна отклоняться, ограничения WebM проверить на реальных fixtures до заявления о совместимости.

## Risks / Trade-offs

Различия browser codecs, permission denial/late resolution, interrupted recording, unknown send result и actor privacy требуют адресных cases. SQL и DTO — migration/contract suites; private route auth/Range/forward/delete — existing security fixtures. Запись только в доверенном browser context; production HTTPS — требование размещения, конфигурацию здесь не меняем.

Один итоговый scoped test/lint pass после реализации, одно полное read-only review; все findings одним списком владельцу, исправления после согласования. Production builds после review, без отдельного эквивалентного typecheck/full suites. Backend runtime/backup/migration/restart — отдельный явно разрешённый шаг при необходимости. При ручной приёмке владелец проверяет микрофон и реальные браузеры.

Справка Context7 для13.3.0 отсутствует: получена текущая документация. Совместимость именно13.3.0 ещё не доказана; после разрешения сверить exports/types и fixtures установленной версии, не переносить master API вслепую.

### Implementation notes

music-metadata13.3.0 отдельно разрешён владельцем («делай»), установлен только backend; lockfile добавил3 недостающих пакета без обновления остальных. Actual package types/exports изучены; один диагностический parse synthetic WebM без Duration header на Node24 показал40мс и audio-only OPUS. Это не доказательство browser playback/MP4 и не полноценная проверка codec frames. Отдельный voice-validation.ts пока не подключён к upload boundary, расширение общих DTO остаётся следующим шагом.

Fixture tooling: локальный ffmpeg не запустился из-за отсутствующей libx265; системный afconvert также не принял AAC encoder. Системные зависимости не ремонтировались/не устанавливались, дальнейшие попытки прекращены. Для boundary cases используется один source-generated synthetic WebM в tests/voice-fixtures.ts, без дублирующих binary copies. Реальный MP4/AAC и реальный browser WebM остаются обязательной проверкой до заявления совместимости.

Metadata parser может сохранять container/header duration и оценивать WebM timestamps; он не является декодером. Перед подключением к upload нужно закрыть риск forged duration и truncated payload на реальных fixtures, не заявлять строгую проверку5минут лишь по metadata. При необходимости изменить подход — сначала согласовать design, не добавлять второй parser/FFmpeg автоматически.

Состояние после требования владельца выполнить задачу полностью: backend/upload/DTO, recorder/queue/player/summaries/locales/styles реализованы. Предпрослушивание → «Добавить к сообщению» → обычная отправка с caption/reply и сохранением retry identity; без автоотправки. WebM/Opus запись использует filename.weba для отличия от прежних video.webm, AAC — filename.m4a. Новые lastMessage.attachmentKind и replyTo.attachmentKind nullable дают локализованный voice summary только без caption; unavailable/deleted quotes скрывают kind вместе с text/author. durationMs nullable у прежних вложений. Дальше финальные scoped checks и одно review, findings владельцу до правок.

### Approved findings fixes

Владелец согласовал весь пакет исправлений. Authoritative duration теперь вычисляют voice-webm.ts/voice-mp4.ts; metadata используется только для распознавания. WebM поддерживает один Opus track, lacing и streaming Segment/Cluster; non1 TrackTimestampScale/nonzero TrackOffset и неоднозначные timestamp fields отвергаются. Packet framing/sum/presentation span проверяются независимо от Info.Duration/DefaultDuration/CodecDelay. MP4 поддерживает AAC-LC, ordinary sample tables и fragments; sample offsets/size должны попадать в mdat без overlap, sample timing и минимум AAC frame samples определяют bound независимо от mdhd. ASC должен соответствовать sample rate/channels. Parser не декодирует entropy payload и не гарантирует качество звука; реальная browser compatibility остаётся ручной проверкой.

Item generic корректно типизирует optional attachments для partial cache records, все voice audio используют pauseOtherVoice и data marker. CSS selector order исправлен без отключения правил. Итоговые builds/tests/lint прошли, подробности verification-history.md. Runtime отдельно.

## Approved Telegram-style flow revision

Владелец подтвердил «делай», затем исключил trim/view-once в отдельные задачи и потребовал микрофон возле send. Этот раздел заменяет прежний preview→file queue UX, историю backend fixes не отменяет.

В пустом/обычном composer микрофон расположен перед send. Удержание более200мс с последующим release завершает запись и напрямую отправляет отдельное голосовое. Quick click/keyboard включает hands-free locked запись. Drag к inline-start отменяет, вверх фиксирует; release не отправляет locked запись. Пока ожидается permission, release длительного hold отменяет запрос по epoch, не запускает скрытую запись позже. Pointer cancellation/unmount/actor change отменяют capture. В locked режиме доступны pause/resume, удаление и send. Pause даёт предпрослушивание; до5мин активной записи без учёта пауз. Deadline приводит к preview без автоотправки.

Voice отправляется отдельно, с текущим reply selection; текст и общая file queue не затрагиваются. Собственный actor/conversation-scoped attempt хранит immutable uploadId/clientMessageId/replyToId/Blob/waveform до ACK. Unknown outcome retry использует те же IDs; confirmed terminal unavailable upload можно резервировать заново. Отмена upload чистит только unclaimed resource, во время message request discard недоступен. Media remains session protected.

Реальная waveform измеряется Web Audio input без destination/audio loopback. Набор64целых0..1000 — только display metadata, не доказательство duration/содержимого. Optional waveform в upload reservation имеет immutable idempotency comparison; integer[] nullable в message_uploads (0024) и upload/attachment DTO. Валидация длины/диапазона и voice-only boundary на сервере; old uploads получают null. Forward сохраняет waveform через общий upload; tombstones/hidden gate не раскрывают данные. Конкретный server duration enforcement PR07 неизменен.

Recording/paused/preview/message используют общие custom voice controls/waveform seek, без native audio controls в видимом UI. Hidden native audio остаётся playback engine. Остальной composer возвращается с прежним черновиком после send/cancel. Keyboard controls/title/aria/six locales/mobile/RTL обязательны.

Минимальные проверки после кода: recorder gesture/pause/late permission/time/cleanup и direct-attempt retry state; waveform validation/DB/DTO/private forward. Один review только нового UX/metadata diff; unchanged packet validators/full42 suites не повторять. Runtime после verification — необходимая миграция отдельно в пределах разрешений.
