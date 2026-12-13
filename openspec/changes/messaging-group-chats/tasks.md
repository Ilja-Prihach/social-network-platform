# Tasks

**Goal:** PR09 — полноценные групповые чаты с согласованными owner/membership/history правилами.
**Architecture:** общий conversation root/members с сохранением direct subtype/UUID; общий private messaging pipeline и actor-scoped WS hints.
**Tech Stack:** NestJS/PostgreSQL/Drizzle, Next.js/React/TypeScript, TanStack Query, Intlayer, SCSS modules; существующий upload/sharp/storage.
**Spec:** design.md и specs/{group-conversations,group-message-receipts}/spec.md.
**Execution:** координатор сам; apply-change/executing-plans; согласованная реализация выполнена. Карточка PVTI_lAHOBX6bH84BtX3zzhPOJ1I; tasks/todo.md — ссылка/шаг, не копия плана.

## Global Constraints

Ветка feat/messaging-group-chats от origin/main1d06415. План/архитектура/реализация и небольшие commits согласованы владельцем; пакет review fixes одобрен отдельно. Push/PR требуют нового owner approval. Ориентир20 commits, обычно100..250 строк ручной реализации плюс нужные tests; крупную ответственность дробить ещё, без формальных status commits. Нельзя копить весь backend/UI до одного коммита. Ни новых dependencies/env/CI/инфраструктуры, ни чтения архивов/snapshots, ни автоматического archive старых change.

Объяснение backend до кода. Тесты добавляются с поведением: во время реализации только необходимый focused RED→GREEN сложной логики; остальные проверки один раз в финале. Одна итоговая review, единый список владельцу до fixes, повторять только упавшее/затронутое. Production web build после review, без отдельного typecheck. Runtime к manual acceptance обновляется по постоянному разрешению; одна проверенная backup только перед реальной migration. PR только после отдельного owner approval.

## Review Focus

- Удаление участника одновременно с send/ACK/media/preview → тесты шагов2/4/8/9/13/14.
- Add100/transfer/leave/delete и idempotent retry после потери owner → concurrency cases шагов3–5.
- Новичок видит старое media, но без unread backlog; receipt join не размножает messages → шаги7/9.
- Group notification/source/Blob cache после removal не раскрывает history → шаги10/14/15/16.
- Сохранение direct UUID, upload/forward references и3 pinned chats → migration/direct contract matrix шагов1/11–13.

## 1. Commit: conversation root and membership schema

Files: backend/src/infrastructure/database/schema.ts; следующая backend/migrations SQL/journal/snapshot; backend/tests/{identity-schema.integration.test.ts,messaging-groups-schema.integration.test.ts}.

- [x] 1.1 Добавить root/members/creator retry fields, backfill direct IDs/двух участников, перенаправить4 FK и direct subtype root FK; avatar reference добавить без потери existing uploads. Критерий — clean+upgrade fixture с messages/receipts/media/reply/forward/preferences сохраняет исходные IDs и strict inventories.
- [x] 1.2 Добавить migration tests/constraints и schema note в docs/architecture.md; commit при действующем Git-разрешении. Snapshot хранить, не читать в обычном review; рабочую БД не мигрировать.

## 2. Commit: common access boundary

Files: backend/src/modules/messaging/messaging-access.service.ts, messaging.types.ts, app/app.module.ts; backend/tests/messaging-group-access.integration.test.ts.
Interface: require(actor,id,client?,mode) → kind/owner/version/active recipients; детали locks в design.

- [ ] 2.1 Реализовать alive/current-member/owner checks и lock ordering; cases direct/group/removed/deleted/foreign, race removal/write и403vs404. Критерий — актуальный member только внутри нужного root transaction, private IDs не выходят в DTO.
- [ ] 2.2 Зафиксировать access+тесты, BFF.md access contract; не заменять SQL visibility предикаты одним early check.

## 3. Commit: group creation and retry

Files: messaging-groups.{validation,service,controller}.ts; backend/tests/messaging-groups.integration.test.ts; BFF.md.

- [ ] 3.1 POST groups(title/clientGroupId/memberProfileIds),1..99 peers; atomic owner/members, public IDs resolution, unique attempt/hash. Cases repeated canonical create/different payload409/foreign-or-blocked profile/no orphan rows/creator removed retry404; критерий — одна группа на попытку.
- [ ] 3.2 Подключить session/Origin/CSRF/expected-viewer/rate checks, exact DTO assertions и API docs; отдельный create commit.

## 4. Commit: add and remove members

Files: messaging-groups.service/controller/validation; backend/tests/messaging-group-members.integration.test.ts; BFF.md.

- [ ] 4.1 GET members20/page, owner batch add/remove с root lock, epoch/join timestamp, no duplicate, active cap100. Cases99+concurrent adds/atomic invalid batch/owner self-removal403/foreign403+404; повтор add/delete идемпотентен.
- [ ] 4.2 Добавить revocation recipients/control invalidation и rejoin: full history, hidden reset, mute сохранён, старые notices не оживают. Тесты+docs и focused commit.

## 5. Commit: ownership, leave and group deletion

Files: messaging-groups.service/controller/validation; backend/tests/messaging-group-lifecycle.integration.test.ts; BFF.md.

- [ ] 5.1 Transfer(expectedVersion) только active target, leave только nonowner, delete group owner-only tombstone. Cases owner alone→delete, transfer/remove race, stale409, retry не оживляет удалённую группу; остаётся ровно один active owner.
- [ ] 5.2 Инвалидировать группы всех затронутых actors после commit, очистить group notices/unread при revoke; сохранить независимые forwarded copies. Tests/docs и отдельный lifecycle commit.

## 6. Commit: group metadata and private photo

Files: messaging-groups.service/controller, messaging-uploads.service.ts, attachment-cleanup.ts; backend/tests/messaging-group-avatar.integration.test.ts; BFF.md.

- [ ] 6.1 Owner PATCH title/avatar с expectedVersion, claim существующего ready image upload group/owner/unclaimed, avatar GET с current membership/expected-viewer/no-store. Cases foreign/shared upload/stale owner/replace/remove/revoked GET; безопасные bounded JPEG/PNG/WebP без SVG/animation.
- [ ] 6.2 Адаптировать cleanup reference checks для root.avatar_upload_id, не удалять используемый blob; docs+tests/commit, новые storage/env/dependencies не добавлять.

## 7. Commit: conversation list and historical reads

Files: messaging-reads.service.ts, messaging.types.ts; backend/tests/{messaging,messaging-replies,messaging-group-history}.integration.test.ts; BFF.md.

- [ ] 7.1 List/detail/history/context/quotes/visibleMessages используют shared root/current membership и discriminated Conversation; direct peer сохраняется только в kind direct. Проверки pagination, join full old history, no receipt row multiplication, private profile allowlist и lost membership404.
- [ ] 7.2 Обновить affected exact shapes nested/nullability для direct и group вместе с mappings/docs; focused read commit.

## 8. Commit: group sends and notification fanout

Files: messaging.service.ts; backend/tests/{messaging-group-send,messaging}.integration.test.ts; BFF.md.

- [ ] 8.1 Append/root+membership locks, audience receipts/no-self, per-recipient mute/hidden bell, sorted account locks; source/upload checks/retry identity прежние. RED→GREEN concurrent send/remove/retry и multi-recipient exactly-once с4actors.
- [ ] 8.2 Сохранить direct getOrCreate pair uniqueness/root lifecycle и прежний send contract; tests/docs и отдельный fanout commit, без отдельной group send реализации.

## 9. Commit: group read counts and reader list

Files: messaging-receipts.service.ts, messaging-reads.service.ts, новые messaging-readers.{service,controller}.ts; backend/tests/messaging-group-receipts.integration.test.ts; BFF.md.

- [ ] 9.1 ACK проверяет membership/live/hides, old-history receipt UPSERT, автор исключён, counts/list согласованы, historical readers сохраняются; unread учитывает current joined_at, direct semantics прежние. Cases join/rejoin without backlog, former reader, duplicate ACK, removed/own/foreign ACK и reader pagination/privacy.
- [ ] 9.2 Message group singleton read/delivery=null, readCount actual, reader profiles only; direct exact contracts/update tests/docs и receipt commit.

## 10. Commit: group realtime and revocation

Files: messaging.gateway.ts, messaging-events.service.ts, messaging-receipts.service.ts; backend/tests/messaging-websocket.integration.test.ts.

- [ ] 10.1 Typing fanout только current members, завершается при leave/remove/delete; ACK и sync повторно авторизуются. Cases old socket/no future group hints after remove/reconnect/new member fanout/session revoke unchanged; post-commit hints без содержания сообщений.
- [ ] 10.2 Сохранить existing socket limits и direct presence, docs/features/messaging.md realtime section+tests, отдельный commit.

## 11. Commit: replies, forward, reactions and moderation

Files: messaging.service.ts, messaging-forward.service.ts, messaging-reactions.service.ts, messaging-reaction-queries.ts; affected forward/reply/reaction/lifecycle tests.

- [ ] 11.1 Group↔direct source/target authorize, stored forward independence и retry, reaction1/actor, reply privacy/hides. Owner delete everyone чужого сообщения без4h, чужой edit запрещён; tombstone/attachments/preview privacy прежние. Parametrized direct/group cases входят в этот commit.
- [ ] 11.2 Обновить BFF.md permissions/forward/reaction contracts; при diff>ориентира разделить moderation и forward/reactions, без общего огромного commit.

## 12. Commit: group pins and personal preferences

Files: messaging-pins.service.ts, messaging-preferences.service.ts; backend/tests/{messaging-pins,messaging-preferences}.integration.test.ts.

- [ ] 12.1 Group message pins owner-only, personal hide/mute/pinned chats для любого active member; cap3 учитывает direct+group вместе. Cases transfer updates pin permission, hidden/unread/mute expiry/current membership, existing direct pin permissions сохранены; docs+tests и отдельный commit.

## 13. Commit: group media and voice authorization

Files: messaging-uploads.service.ts, messaging-media.service.ts, attachment-cleanup.ts; affected attachments/voice integration tests.

- [ ] 13.1 Upload/reserve/finalize/private GET/HEAD/Range используют root/membership, old member media недоступно, newcomer old files/voice доступно; races claim/remove и cleanup safe references. Existing MIME/size/waveform/codecs не переписывать, архивы не распаковывать; tests+media BFF docs и commit.

## 14. Commit: group search and link previews

Files: messaging-search.service.ts, messaging-link-previews.service.ts, messaging-reads.service.ts; affected search/preview integration tests.

- [ ] 14.1 SearchHit conversation summary direct/group, hidden scope прежний, current membership до LIMIT. Metadata/image cached access recheck group version/liveness/member, revoke during fetch. Cases newcomer old result/remove stale cursor/preview/image404; старый SSRF parser/transport без изменений и повторных тестов, если не затронуты. Docs+tests/commit.

## 15. Commit: notification targets and unread privacy

Files: backend/src/modules/notifications/notifications.service.ts, message notice guards/mappings; backend/tests/{notifications,notifications-http}.integration.test.ts; BFF.md.

- [ ] 15.1 Group title/avatar/author summary и link target выдаются только current member живого сообщения; removed/deleted не раскрывают старые preview/target и не оставляют group unread. Cases outgoing muted vs recipient hidden, leave/rejoin notices, exact nested DTO и direct target compatibility; docs+tests и commit.

## 16. Commit: client group contracts and access lifecycle

Files: web/src/entities/message/{model/types.ts,api/*,index.ts}; web/src/features/messaging/model/{useConversation,useConversationList,useMessageContext,...}.ts и realtime provider; web/tests/message-group-state.test.mjs.

- [ ] 16.1 Discriminated conversation/message/search/forward/notice types и group API, actor guards; conversation-specific invalidation при removal, Blob/draft/old async response lifecycle, role refresh/reconnect. Tests actual QueryClient/Observer на removed group и role transfer; typed consumers без fake peer/unsafe cast. API note и focused commit; при объёме DTO и cache lifecycle разделить.

## 17. Commit: group creation interface

Files: web/src/widgets/messenger/ui/{GroupCreateDialog,GroupMemberPicker}.tsx и style modules; новый entities/message/groups.content.ts; feature creation hook; docs/features/messaging.md.

- [ ] 17.1 Action create в списке, title + bounded group-candidate search/multiselect (узкий GET groups/candidates: готового user-search API нет), clientGroupId retry и capacity errors, все6 языков/mobile/keyboard/RTL. Client state tests duplicate submit/unknown response; checklist owner acceptance и UI commit.

## 18. Commit: group details and owner controls

Files: GroupDetails/GroupMembers/GroupAvatar UI/hooks/content; ConversationPanel header; docs/features/messaging.md.

- [ ] 18.1 Фото/title/member list, add/remove/rename/photo/transfer/leave/delete только по роли, отдельные подтверждения; Blob avatar private fetch и cleanup. Client state tests stale transfer/removal/avatar abort/owner alone; UI checklist, небольшие commits details и destructive controls при росте diff.

## 19. Commit: group message authors and read list

Files: ConversationPanel.tsx, новый MessageReadersDialog.tsx, message entity content, feature reader hook; web/tests/message-group-state.test.mjs.

- [ ] 19.1 Author/avatar в bubble, readCount и paginated public reader list; без fake peer online/единственного delivery check. Tests reader query scope/removed access/late response и author/direct type narrowing,6locales/mobile/RTL; checklist и focused commit.

## 20. Commit: connect existing messenger actions to groups

Files: Messenger/ConversationActions/ForwardDialog/MessageSearch/MessageAttachments и соответствующие feature consumers, notification UI target; docs/{project-status,architecture,DECISIONS,features/messaging}.md.

- [ ] 20.1 Подключить group title/avatar к списку/forward/search/navigation, общие upload/voice/reply/reaction/preview/mute/hidden/pins controls; тесты changed selectors/summary mappings и direct regression, без отключённых существующих actions. Обновить current-state docs, ручной checklist и focused integration commit.

## 21. Final verification, runtime and delivery

- [x] 21.1 Один full task-diff independent review (schema SQL/access/transactions/privacy + client lifecycle), без snapshots/reviewer checks/delegation. Все findings и check failures одним списком с приоритетом/источником/fix владельцу до правок.
- [x] 21.2 Один scoped проход: backend build; только новые group suites и затронутые existing DTO/schema/messaging/notification contract cases; targeted web group state; scoped ESLint/Stylelint. Прежние успешные unchanged results переиспользовать, не повторять целые соседние suites ради нескольких cases; results в docs/verification-history.md.
- [x] 21.3 После согласованных fixes повторить только affected/failing checks, затем один production web build с types, OpenSpec strict/diff check. Не запускать отдельный typecheck/full CI/browser automation/reviewer цикл.
- [x] 21.4 По постоянному разрешению owner актуализировать local runtime: проверить process/schema, одна verified backup перед реальной migration, migrate один раз/restart только stale backend. Узкий authenticated group smoke с очищением только созданных fixtures; выдать владельцу manual checklist. Не создавать проектные копии.
- [ ] 21.5 Ручная приёмка владельцем: create/add/full old media/remove-access/transfer/owner alone delete;100cap/readers/live/direct regression и mobile/RTL. Тесты и HTTP smoke не считать приёмкой.
- [ ] 21.6 Push/PR только после явного owner approval, карточка в Проверка; merge владельцем. Завершить карточку после merge и подтверждения критериев, parent остаётся открыт до остальных этапов.

## Workflow follow-up

- Archive только после явной приёмки/merge и отдельного запроса; не архивировать прошлые change в этом PR.

Code phase завершена25 небольшими коммитами; review packet согласован и исправлен099fd3d. Проверки/failing retries и runtime preparation завершены, детали только docs/verification-history.md. Локальная0025/journal26 применена, ручная приёмка и PR впереди. Пункты1–20 описывают реализованный scope, оставшиеся ручные UX/мобильные критерии проверяет владелец; не считать их автоматически принятыми.
