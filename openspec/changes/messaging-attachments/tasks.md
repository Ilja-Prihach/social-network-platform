# Tasks

Карточка PVTI_lAHOBX6bH84BtX3zzhPOJs4; текущий шаг tasks/todo.md. Ветка feat/messaging-attachments от0a1f9bf. План9 commits согласован владельцем, архивы opaque/no inspection подтверждены явно. Реализация/коммиты разрешены; Runtime отдельно разрешён и выполнен:0022/journal23, PNG smoke через web proxy PASS; push/PR отдельно.

## 1. Private storage and schema — commit1
- [x] 1.1 SQL0022 uploads/attachments/immutable fingerprint/payload constraints, private bounded streaming storage, unit cases и generated snapshot (не читать). Scope checks только в финале.

## 2. Upload boundary — commit2
- [x] 2.1 Reserve/status/binary PUT/delete, actor/target/viewer/CSRF before bytes, validation filename/signature20/100MiB, locks/abort/pending quota. No archive inspection.

## 3. Media access — commit3
- [x] 3.1 Protected pending and message-specific media GET/HEAD, single Range206/416, safe Content-Disposition/no-store/CORP, proxy limit105MiB. Access/size/abort tests.

## 4. Send attachments — commit4
- [x] 4.1 Optional caption with1..10ordered media, atomic ownership/claim/identity, DTO batch attachments, every consumer/exact assertion updated with nested fields, ordinary receipt/notification/WS and list summaries. Retry no duplicate or expired upload revalidation.

## 5. Reply and caption edit — commit5
- [x] 5.1 Caption≤10000points, edit4h only text, media quote summaries/visibility and version behavior; tests.

## 6. Forward delete cleanup — commit6
- [x] 6.1 Forward atomic copied associations/new ACL with shared immutable blob, source deletion independence, self-hide gate, global delete link removal, bounded expiry/ref cleanup locks and tests.

## 7. Composer — commit7
- [x] 7.1 Entity API/types, actor queue/captured upload IDs/order/progress/abort/retry/remove, optional caption, objectURL lifecycle and six locales; client state tests.

## 8. Rendering — commit8
- [x] 8.1 Image grid/viewer, native video/playback/download fallback and file cards, mobile/keyboard/RTL; native media viewer URL checks; no new dependencies.

## 9. Integration — commit9
- [x] 9.1 List/quote/forward/pin/notification media fallbacks and cache privacy consistency; docs/BFF/current-state and manual checklist.

## 10. Final pass
- [x] 10.1 Один адресный backend/client/contracts/lint/style pass и необходимый полный security/correctness review, все findings одним списком перед fixes; Findings показаны до исправлений; дальнейшие новые findings требуют согласования владельца. Исправить пакетом, повторить только affected checks. Production build после review, без дублей typecheck.
- [x] 10.2 Actual results/limitations recorded, snapshots excluded; runtime отдельно, без browser automation/full suites/rebuild loops.

## 11. Owner/publication
- [ ] 11.1 Runtime backup→migration0022→restart→PNG smoke выполнен по отдельному «да»; ожидается owner manual QA10mixed/limits/expiry/cross-account/retry/download/forward/delete/mobile/RTL.
- [ ] 11.2 Push/PR только отдельно; owner merge и full messenger parent остаётся незавершённым до всех этапов.
