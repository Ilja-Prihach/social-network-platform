# Tasks

Реализация PR07. Владелец потребовал выполнить задачу целиком и все небольшие commits без остановок; это текущий scope, не только isolated шаг. Карточка PVTI_lAHOBX6bH84BtX3zzhPOJvg; текущий индекс tasks/todo.md. Ветка feat/messaging-voice-messages от928a9ab. Владелец разрешил начать реализацию сообщением «приступай». Шаг schema подготовлен; запуск проверок отложен до итогового прохода. music-metadata13.3.0 отдельно разрешён сообщением «делай» и установлен. Push/PR отдельно.

Коммиты небольшие: ориентир100–250 содержательных строк, не жёсткая квота; при росте самостоятельную часть выносить в следующий коммит. Generated snapshot не считать ручным кодом и не читать. Нужные tests писать вместе с соответствующей логикой, не копить большой финальный test commit. Коммит не означает, что ещё не запущенные tests прошли.

## 1. Decisions before implementation
- [x] 1.1 Согласовать design/defaults, audio formats,20МиБ, поведение existing drafts; выбрать server parser и отдельно получить разрешение на dependency при необходимости. После design approval детализировать implementation через writing-plans в этом же tasks.md, без копии плана.

## 2. Backend commits
- [x] 2.1 Commit1 schema: voice/durationMs, additive SQL и generated metadata; schema boundary cases написаны; migration0023 сгенерирована, не применена; tests не запускались, Git commit не создан.
- [x] 2.2 Commit2 validation: отдельный voice-validation.ts с audio-only codec/metadata-duration/size checks и resource options; synthetic WebM boundary/corrupt cases написаны. Истинная browser/MP4 совместимость и защита от поддельного container timing пока не доказаны; tests не запускались, следующий upload integration ещё не выполнен.
- [x] 2.3 Commit3 uploads/media: подключить validator и status, приватный audio Content-Type/GET/HEAD/Range; access cases. Существующие binary/auth boundaries не дублировать.
- [x] 2.4 Commit4 message contracts: duration/kind DTO/mappings и все exact consumers/assertions, send/retry/forward/delete сохраняют voice.

## 3. Client recording commits
- [x] 3.1 Commit5 recorder lifecycle: разрешение, start/stop/300sec, cleanup late permission/actor/unmount; pure state cases.
- [x] 3.2 Commit6 recording controls: microphone/timer/stop/cancel и состояния в composer, сохранение существующего черновика.
- [x] 3.3 Commit7 preview and send: предпрослушивание/remove/re-record, подключение private queue/progress/retry, сохранение Blob до подтверждения.

## 4. Playback and integration commits
- [x] 4.1 Commit8 player: play/pause/seek/duration/speed и один playing instance, codec fallback/download, cleanup.
- [x] 4.2 Commit9 lifecycle UI: reply/forward/pin/list/copy summaries и privacy cache после hide/delete/actor swap; regression cases.
- [x] 4.3 Commit10 accessibility/locales: six locales, keyboard/mobile/RTL и локальные styles; не перекрашивать соседние компоненты.
- [x] 4.4 Commit11 docs: API/current-state/решения и owner checklist; фактические результаты дополняются в том же завершающем пакете, без коммитов ради статуса.

## 5. Final verification and acceptance
- [ ] 5.1 Один scoped pass: voice parser/recorder state и затронутые media/DTO/lifecycle contracts; scoped lint/style. Не запускать full suites/browser automation/повторные успешные проверки.
- [ ] 5.2 Одно полное read-only review готового diff; собрать review/check findings одним списком с приоритетами, источниками и fixes, показать владельцу и ждать согласования перед кодом по findings.
- [ ] 5.3 Согласованный пакет fixes разделить по причинам, повторить только affected checks. Production builds после review без duplicate typecheck. Результаты/ограничения записать.
- [ ] 5.4 Отдельное разрешение на runtime при необходимости: одна проверенная копия перед реальной миграцией, migrate/restart/targeted smoke; без повторного restart актуального процесса.
- [ ] 5.5 Owner manual QA: два аккаунта, permission/cancel/5min/retry, реальные codecs/mobile/RTL/keyboard, source deletion/forward/private read.
- [ ] 5.6 Push/PR только после явного запроса; merge владельцем, общий messenger parent остаётся открытым.

Исходники завершены в11 предметных commits; проверки пока впереди, чекбоксы кода не означают PASS/приёмку. Voice preview добавляется в обычную очередь явной кнопкой, затем отправляется основным send; текст/другие файлы сохраняются. Новые длительности/attachmentKind в DTO требуют адресных contract cases. Для совпадения media lifecycle нет второго storage/API. Metadata timing/реальная browser совместимость остаются focus итогового review.
