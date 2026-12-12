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
- [x] 5.1 Один scoped pass: voice parser/recorder state и затронутые media/DTO/lifecycle contracts; scoped lint/style. Не запускать full suites/browser automation/повторные успешные проверки.
- [x] 5.2 Одно полное read-only review готового diff; собрать review/check findings одним списком с приоритетами, источниками и fixes, показать владельцу и ждать согласования перед кодом по findings.
- [x] 5.3 Согласованный пакет fixes разделить по причинам, повторить только affected checks. Production builds после review без duplicate typecheck. Результаты/ограничения записать.
- [x] 5.4 Отдельное разрешение на runtime при необходимости: одна проверенная копия перед реальной миграцией, migrate/restart/targeted smoke; без повторного restart актуального процесса.
- [ ] 5.5 Owner manual QA: два аккаунта, permission/cancel/5min/retry, реальные codecs/mobile/RTL/keyboard, source deletion/forward/private read.
- [ ] 5.6 Push/PR только после явного запроса; merge владельцем, общий messenger parent остаётся открытым.

Исходники завершены в11 предметных commits; проверки пока впереди, чекбоксы кода не означают PASS/приёмку. Voice preview добавляется в обычную очередь явной кнопкой, затем отправляется основным send; текст/другие файлы сохраняются. Новые длительности/attachmentKind в DTO требуют адресных contract cases. Для совпадения media lifecycle нет второго storage/API. Metadata timing/реальная browser совместимость остаются focus итогового review.

## Final findings — closed after owner approval

HEAD a86637d,11 commits. Backend compile PASS; scoped backend tests42/42 PASS (/private/tmp/pr07-backend-tests.log); web scoped19/19 PASS; backend/web ESLint PASS. Stylelint одна ошибка. Один native reviewer gpt-6.1-sol/medium /root/review_pr07_final завершён read-only, без checks/edits/delegation. Успешные наборы не повторять.

1. P1 voice-validation.ts:32: music-metadata пропускает cluster timing scan при Info.Duration, forged короткая duration позволяет длинную/неполную запись. Предложение: независимая bounded проверка временной шкалы/аудиопакетов WebM и sample tables MP4 плюс forged/truncated fixtures; metadata parser вспомогательный. Изменение validator design согласовать в этом пакете, без новых dependencies/infra автоматически.
2. P1 applyMessageChange.ts:79–93: generic Item не имеет attachments, TS2339. Добавить правильно типизированное поле в constraint и согласовать fixture types/nullability.
3. P2 VoicePlayer.tsx:23–26: native previews не останавливаются, если затем играет другой preview/message. Единый pause-others handler для всех messenger audio.
4. P2 Messenger.module.scss:1518: selector order no-descending-specificity. Перенести base .voice_play_button перед его states, правила не отключать.

Исходники по findings не менялись. Web production build не запускался из-за доказанного TypeScript blocker; после согласованного пакета один build/TypeScript, без дублирующего typecheck. Ручная приёмка/real browser MP4 остаётся впереди; runtime/DB/backup/restart не менялись. Владелец согласовал пакет, все4 findings исправлены; результаты ниже. Runtime и ручная приёмка остаются отдельно.

Пакет5 fix commits завершён: AAC245строк с tests, WebM219строк с tests, отдельные type/playback/CSS. Аудио metadata больше не является источником enforcement duration, independent framing/sample validators с bounds готовы. P1 follow-up исключительно по новому parser дал scale case, он закрыт regression; не запускать повторное full review. Backend compile/unit4/4/voice HTTP1/1 и web affected15/15, scoped lint/style, production web build/TypeScript PASS. После scale case повторены только3affected unit cases/compile/lint. Предыдущие42/19 результаты сохранены; не повторять.

По отдельному запросу «обновляй все под ручную приемку» runtime подготовлен: одна проверенная backup-копия,0023/journal24, один backend restart и /ready healthy; voice web-proxy smoke PASS, page200, fixtures удалены. Frontend restart/build/full checks не повторялись. Следующий шаг5.5 owner microphone/browser QA; PR только по запросу.

Уточнение владельца при ручной подготовке: старт записи только значком микрофона без видимой текстовой надписи. Использован существующий mic-outline,44px control, aria-label/title сохранены; scoped ESLint/Stylelint PASS, app build/runtime не повторять ради этой правки.

## 6. Approved UX rework — small commits
- [x] 6.1 Waveform nullable schema0024, bounded immutable reserve metadata + DTO/consumers/contracts, migration snapshot не читать.
- [x] 6.2 Recorder pause/resume/active elapsed/preview и measured waveform, все ресурсы/late permission/epoch cleanup; state cases.
- [x] 6.3 Actor-scoped direct voice send/ACK/retry/cancel и immutable attempt, не использовать общую file queue; targeted cases.
- [x] 6.4 Mic рядом с send, pointer hold/cancel/lock и keyboard/quick click, recording panel вместо textarea без потери черновика.
- [x] 6.5 Custom preview/message waveform player, seek/speed/exclusive playback, six locales/mobile/RTL/a11y.
- [x] 6.6 Один scoped pass и review нового diff, findings одним списком владельцу до fixes; actual results/docs/board. Runtime/owner QA отдельно; PR без запроса не открывать.

UX source commits после1fb34b0: waveform/schema+contract, pause/resume+meter, direct delivery/retry, waveform player, gestures/mic возле send/locales и responsive styles. Tests написаны, запускаются только итоговым scoped pass. Свежий review ограничить этим новым diff, не повторять старый audio parser/full42cases. Новая0024 не применена. Future trim/view-once карточки PVTI_lAHOBX6bH84BtX3zzhQsSpU/PVTI_lAHOBX6bH84BtX3zzhQsSpc.

## 7. UX final findings — 2026-12-12, fixed after owner approval

HEAD2e1ebde, baseline1fb34b0. Source переработки8 небольших commits. После daemon recovery первоначальный reviewer отсутствовал среди live agents, отчёт не получен; выполнен один заменяющий native reviewer6.1-sol/medium fork none только нового diff /private/tmp/pr07-ux-review.diff, без прежних parsers/snapshots/commands. Старые checks не повторялись.

- P1 attachment-validation.ts:64: messageFields третий optional argument не использован; waveform попала в required и ломает legacy reserve. Исправление: required id/name/size, optional waveform, сохранить strict extra-field rejection. Один root cause дал11fail.
- P1 VoiceRecorder.tsx:35/93 и useVoiceMessage.ts:26: ACK уже получен, но Promise ждёт reconcile; в это окно можно начать новый capture, завершение старого handler вызывает cancel новой записи. Исправление: отделить ACK от refresh, operation token после каждого await, общий guarded finish/retry.
- P2 VoiceRecorder.tsx:87: pointercancel после lock оставляет recording/permission epoch живыми. Всегда отменять текущий gesture на pointercancel; обычный release после lock не отменяет.
- P2 useVoiceMessage.ts:12/33 и VoiceRecorder.tsx:21:4 react-hooks/refs errors — render updates/read refs. Перенести синхронизацию callback/latest в effect либо убрать ref; hasAttempt вывести из state/session snapshot, правила не отключать.
- P2 Messenger.module.scss:1707/1717:2 no-descending-specificity. Переставить base error selector/seek input before states, без ослабления Stylelint.

Backend compile/scoped ESLint PASS. Client scoped recorder/delivery/gesture/attachment16/16 PASS. Backend scoped waveform/voice DTO/attachments/schema24:13PASS/11FAIL (/private/tmp/pr07-ux-backend-tests.log); waveform voice integration с переданным полем и schema upgrade успешны, old attachments без поля отвергнуты. Web ESLint4errors, Stylelint2errors. Web production build отложен до agreed fixes известных blockers, без заведомо лишнего прогона.0024 не применена; ручная готовность нового UX не заявляется.

После согласования — единый пакет targeted corrections, повторить только affected failed/backend cases и новые race/cancel regressions, затем web build. Исходные parser/full42cases не гонять.

Все5 UX findings согласованы и исправлены3 focused commits. Failed backend11/11, client affected/new7/7, scoped lint/style, backend compile и первый web production build/TypeScript нового flow PASS. Прежние successful13backend/16client не повторять.0024/journal25 применена по уже данному runtime разрешению: одна verified backup, один backend restart; voice/waveform proxy smoke PASS. Dev PostCSS persistent-cache500 устранён targeted cache invalidation после подтверждённого неуспеха первого frontend restart; второй дал page200. Никаких новых source changes/rebuild ради этого. Owner physical microphone/gestures/browser QA впереди; PR только по запросу.
