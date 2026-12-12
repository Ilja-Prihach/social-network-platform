# Design

## Context

См. proposal.md. Проверено: MessagingReadsService фильтрует membership/message_hides, разделяет main/hidden; messagingActor обеспечивает session/expected-viewer/no-store. useMessageContext + createMessageJump уже открывают старую историю и подсвечивают сообщение. Messenger/ConversationPanel пока не имеют поиска; message.text рендерится текстом. Готового SSRF loader/preview нет. Serena messaging/context устарела (PR01); для PR08 источники — актуальные код и BFF.md.

## Goals / Non-Goals

**Goals:** два сценария карточки PR08, переиспользование authorization/context, небольшие независимые части реализации.

**Non-Goals:** поиск по файлам/архивам/расшифровкам, внешняя поисковая система, группы PR09, rich embeds/iframe, предпросмотр до отправки, изменение WS/сессий, новые зависимости или инфраструктура. Пользовательские архивы остаются opaque.

## Decisions

### Search contract and storage

Предлагается GET `/api/v1/messaging/search?q=...&conversationId=...&cursor=...`. Exact allowlist query, trim 2..200 Unicode code points; 20 результатов, порядок created_at DESC,id DESC с сохранением микросекунд. Page<{messageId,conversationId,authorProfileId,peer:{profileId,userName,avatarUrl},text,createdAt}>; text — актуальный полный текст до существующего лимита сообщения, не сохранённый snippet. Курсор связан с actor/query/scope и границей; изменение параметров →400. Доступ проверяется в SQL до LIMIT, чужой explicit conversation →404, session/expected-viewer/no-store и существующий limiter обязательны (search30/min/actor).

Поиск параметризованной буквальной ILIKE-подстрокой с экранированием `%`, `_`, escape; текущие индексы/таблицы без новой миграции. Альтернативы: FTS меняет семантику подстроки и языков; pg_trgm требует расширения/инфраструктурного решения. Ограничить query statement_timeout=1500ms внутри read-only transaction; timeout → контролируемая повторяемая ошибка. Если измерения выявят проблему масштабирования — отдельное согласование индекса, без тихого добавления расширения.

### Search UI and navigation

Поле общего поиска в sidebar; иконка поиска в заголовке диалога открывает локальную панель, как в Telegram. Debounce300ms, минимум2 символа, abort старого запроса, ключ actor/query/conversation, gcTime0; пустая строка возвращает обычный список. Результат: собеседник/автор, дата, текст с безопасной подсветкой. Loading/empty/error/retry/load more, Escape закрывает поиск. Выбор задаёт conversationId + messageId в существующей locale URL; ConversationPanel валидирует UUID и открывает context через текущий jump. Поиск не вызывает read ACK; прочтение открытого сообщения — по существующему visibility tracker. Редактирование/удаление/hide и actor change инвалидируют/очищают выдачу без старого placeholderData. Общая выдача не включает скрытые чаты; локальная внутри явно открытого скрытого чата работает без его восстановления.

### Preview access and lifecycle

Отдельные GET `.../conversations/:id/messages/:messageId/link-preview` и `.../link-preview/image?version=N`. URL берётся сервером из текущего текста, не из произвольного query. До cache hit и выдачи image повторно проверить membership, live message, message_hides, version. Metadata DTO `{version,url,title,imagePath:string|null}|null`; raw image URL не отправляется клиенту. Message DTO/отправка/WS неизменны. Карточка запрашивается лениво для видимых сообщений; изменение версии сбрасывает результат. Только первая HTTP(S)-ссылка до2048 символов, остальные кликабельны. Метаданные не загружаются в транзакции отправки.

Ограниченный process-local LRU: до128 entries и16MiB суммарно, TTL10min, negative TTL60sec; ключ actor/message/version/url. Авторизация всегда отдельно. Один in-flight на ключ; максимум4 внешних загрузки на процесс и30 preview requests/min/actor. Перезапуск лишь теряет cache; постоянного хранилища и миграции нет. Ссылку получает внешний сайт от сервера, содержимое переписки, cookies и IP читателя туда не передаются. Серверный запрос всё же сообщает сайту факт загрузки URL — это ограничение превью.

### Network and metadata boundary

Отдельные pure URL/IP policy + bounded transport. Разрешать только HTTP(S) с80/443 без credentials, локальных имён и непубличных literal/DNS A/AAAA. Проверять все ответы DNS; соединяться только с проверенным IP при сохранении исходного hostname/SNI и TLS validation. Повторять проверку на каждом redirect, не использовать автоматические redirects/proxy из environment. Не пересылать cookies/auth/referrer. До3 redirects; общий deadline5sec на ресурс с учётом DNS/connect/read; HTML максимум512KiB, image2MiB, без сжатых ответов (reject Content-Encoding кроме identity). Не доверять Content-Length; считать фактически прочитанные байты. Ошибки →null/fallback, без утечки внутренних адресов в ответ/логи.

Из ограниченного HTML извлекать только meta og:title/og:image и title, декодировать entities, ограничить title200 символами; никакого HTML rendering/JS. Небольшой изолированный tokenizer поддерживает quotes/comments, не загружает документы/ресурсы; при неоднозначности fallback. При необходимости полноценного parser сначала отдельно согласовать dependency, не добавлять автоматически. Изображение разрешается относительно финального URL и идёт через тот же transport; существующий sharp валидирует raster/pixels<=16MP и выдаёт WebP<=640x360. SVG/анимации/неподдерживаемые изображения →карточка без изображения. Не использовать прямой внешний src/Next image remote config. Проверить image route Content-Type/nosniff/no-store и fixed response bounds.

### Files and reuse

- backend/src/modules/messaging/: новые messaging-search.{validation,service,controller}.ts; link-preview-policy.ts, link-preview-fetch.ts, link-preview-metadata.ts, messaging-link-previews.{service,controller}.ts. Регистрация в существующем messaging module; узкое переиспользование reads/actor, без рефакторинга всего reads/service.
- web/src/entities/message/{model/types.ts,api/messagingApi.ts,index.ts}: дополнительные типы/API; link/search content в существующем Intlayer pattern.
- web/src/features/messaging/model/{useMessageSearch.ts,useMessageLinkPreview.ts}: приватные запросы и lifecycle; shared link parsing pure helper в entities/message/model/messageLinks.ts.
- web/src/widgets/messenger/ui/{MessageSearch.tsx,MessageText.tsx,MessageLinkPreview.tsx,Messenger.tsx,ConversationPanel.tsx,Messenger.module.scss}: UI, безопасный текст/links, связь с jump; никаких импортов против FSD.
- backend/tests/messaging-search.integration.test.ts, messaging-link-previews.integration.test.ts и link-preview-{policy,fetch,metadata}.test.ts; web/tests/message-search-state.test.mjs, message-links.test.mjs. Использовать текущие fixtures/Node runner.

## Risks / Trade-offs

- [SSRF/ресурсы] → isolated transport, table-driven IPv4/IPv6/redirect/rebinding tests с fake DNS/connector; один итоговый independent review focused на новом diff.
- [Изменение прав во время запроса] → проверка перед cache и после загрузки до выдачи; client actor/version guard, no-store.
- [Substring scan на большой истории] → минимальная длина, page bounds, rate/statement timeout; не обещать производительность без измерений.
- [Динамические/защищённые сайты, неизвестная кодировка] → fallback на адрес; не внедрять headless browser.
- [Объём] →10 небольших implementation commits, тесты рядом с соответствующим поведением; не один общий backend/UI commit и не формальные status commits.

## Migration Plan

DB migration не планируется. Развёртывание совместимо со старыми Message DTO. Runtime/backup/restart не нужны для планирования и проверок; необходимое обновление устаревшего локального backend перед ручной приёмкой по постоянному разрешению владельца. Rollback — предыдущая версия приложения без отката данных. Новые env/CI/dependencies запрещены без отдельного согласования.
