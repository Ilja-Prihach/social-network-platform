# Design

## Context

Мотивация и границы: [proposal.md](proposal.md); поведение: [spec](specs/direct-messaging/spec.md). Карточка PR01: PVTI_lAHOBX6bH84BtX3zzhPOJeg.
Проверены MessengerPage-заглушка, ProfileDetailsPageClient → ProfileHeader, baseApi, schema accounts и существующая session/Origin-защита ProfilesController. Публичный profileId числовой; внутренний accountId — UUID. Новая переписка не требует изменения DTO профиля. Текущая ветка относится к уже вмерженному PR34; новая реализация требует разрешённого перехода на актуальный origin/main и отдельную ветку.

## Goals / Non-Goals

**Goals:** законченный сценарий PR01 с серверным контролем доступа и устойчивым повтором отправки, в существующем NestJS/Drizzle и web FSD.
**Non-Goals:** реализация PR02–PR10 и будущих карточек. Не создаём заглушки кнопок будущих функций. Сквозное шифрование отложено владельцем.

## Decisions

### Approaches

Владелец выбрал последовательные сквозные этапы, дающие рабочий сценарий в каждом PR. Альтернатива — сначала общая инфраструктура сообщений, затем UI — отложена: дольше до проверяемого результата. Реализацию ведёт координатор, одно независимое итоговое review доступа/приватности; исправления пакетом и повторная проверка только затронутого.

### Хранение

В schema.ts добавить directConversations(id, firstAccountId, secondAccountId, createdAt) и messages(id, conversationId, authorId, clientMessageId, text, createdAt). Пара UUID канонически упорядочена; UNIQUE пары исключает второй диалог при гонке. FK на accounts, проверка first < second. В личном чате отдельная таблица участников пока не нужна: группу в PR09 вводим отдельной согласованной миграцией, не строим абстракцию заранее.
UNIQUE(authorId, clientMessageId) защищает повтор отправки; при конфликте сравниваем диалог и текст. Время/автор от сервера, text 1–10 000 Unicode code points с отклонением пробельного текста; храним исходные переносы и пробелы допустимого сообщения. Автор должен совпадать с одним из участников: сервис проверяет это в транзакции. Индекс истории (conversationId, createdAt, id); список сортируется по последнему сообщению, затем createdAt/id диалога, без N+1.

### API и доступ

Новый backend/src/modules/messaging/: messaging.controller.ts, messaging.service.ts, messaging-reads.service.ts, messaging.validation.ts, messaging.types.ts. Подключить controller/providers в существующем backend/src/app/app.module.ts по образцу posts; отдельный модуль не нужен. Переиспользовать session-http/assertSessionMutation и SessionsService, без собственной авторизации или Next route handler.

Предлагаемые endpoints:
- POST /api/v1/messaging/direct {profileId:number} → Conversation; идемпотентный get-or-create пары, self/недоступный профиль отклоняются.
- GET /api/v1/messaging/conversations?cursor=... → {items:Conversation[],nextCursor:string|null}; по 20.
- GET /api/v1/messaging/conversations/:id → Conversation для прямой ссылки на старый диалог независимо от загруженных страниц списка.
- GET /api/v1/messaging/conversations/:id/messages?cursor=... → {items:Message[],nextCursor:string|null}; по 30 старых сообщений, UI отображает хронологически.
- POST /api/v1/messaging/conversations/:id/messages {clientMessageId:UUID,text:string} → Message; первый/повтор одной отправки возвращает каноническую запись.

Conversation: id, peer{profileId,userName,avatarUrl:null|string}, lastMessage:null|{id,text,createdAt,isOwn}, createdAt. Message: id, conversationId, authorProfileId, clientMessageId, text, createdAt. Секреты сессий/email/account UUID не попадают в DTO. В cursor — проверенные поля сортировки и граница, ограничение длины/формата. Для списка изменение порядка при новых сообщениях лечится дедупликацией по id и обновлением первой страницы; история append-only использует exclusive cursor (createdAt,id), без потери lookahead-записи.

Guest/отозванная сессия → 401, неверные поля/cursor → 400, чужой/отсутствующий диалог → одинаковый 404, повтор ключа с другим содержимым → 409. Мутации проверяют Origin/CSRF. Все запросы требуют X-Expected-Viewer (account UUID текущего me); сервер сравнивает его с сессией, а не использует как источник прав; mismatch → 409. Это предотвращает показ приватного ответа другого аккаунта при смене cookie в соседней вкладке. Заголовок не возвращается в DTO. Приватные ответы Cache-Control:no-store.

### Web и поток данных

entities/message/api и model: типы/API/query keys с actor, без импорта widgets/features. features/messaging: начало диалога и отправка. widgets/messenger: список, история, composer; pages/messenger подключает widget и состояние сессии. widgets/profile-header/ui/ProfileMeta.tsx получает работающую кнопку из features/messaging, существующие действия профиля сохраняются. Предлагаемый URL: /[locale]/messenger?conversationId=UUID.

Широкий экран: список слева, история справа, поле внизу; узкий: список или выбранный чат с кнопкой назад. Intlayer/SCSS modules, существующие кнопки/поля и API-client переиспользуем. До web-кода читаем соответствующие локальные Next guides.
Первое чтение приватной истории в браузере после me; не сериализуем приватную историю в SSR. В cache key входят actor+conversation. При 401/mismatch очищаем actor cache, возвращаем me в unknown. Позднее подтверждение старого экрана не отменяет initial GET нового mount: invalidate/refetch с cancelRefetch=false, затем patch текущего cache с повторной проверкой actor. Mutation хранит clientMessageId на попытку; retry не меняет его, новая отправка получает новый. Запоздалые ответы старого actor игнорируются. Черновик в памяти текущего actor/диалога; при logout удаляется, в browser storage не сохраняется. Поле очищается только после канонического успеха и лишь если пользователь не успел набрать новый текст. После успеха обновляются история/список, сохраняется возможность подгрузить старые сообщения.

### Проверки

Узкие backend integration/HTTP contract: пара при гонке, доступ постороннего, сессия/Origin/mismatch, пагинация с одинаковыми timestamps, предел 10 000/10 001, повтор и конфликт clientMessageId. Frontend model tests: retry, actor change/late response, новый текст во время pending, страницы истории без дублей. Lint затронутых workspace, stylelint для SCSS; итоговый build после review-исправлений. Не повторять успешные неизменённые проверки, CI вручную не дублировать. Ручная приёмка владельцем двумя аккаунтами плюс третий для запрета доступа.

## Risks / Trade-offs

- Утечка приватного кэша при смене cookie → expected-viewer сервером, actor keys, no-store, сброс при 401/409.
- Дубликат отправки/диалога → уникальные ограничения и транзакция, тест параллельных запросов.
- PR01 пока без realtime → обновление после собственной отправки/открытия, последующая доставка в PR02; не показывать фиктивные статусы доставки.
- Спам при «все всем» → использовать существующий limiter pattern: стартовое предложение 30 отправок/минуту и 10 созданий диалога/минуту на actor, с 429 и понятным retry; параметры включены в согласование этого дизайна.

## Migration Plan

После разрешения ветка feat/direct-messaging от актуального origin/main. Добавочная миграция в backend/migrations (номер после проверки актуального main), без изменения существующих данных. Генерация миграции не устанавливает зависимости. Применение к локальной базе отдельно после backup и разрешения, без чтения секретов. При rollback кода сохраняем новые таблицы/историю; разрушительный down автоматически не выполняем. Sensitive области API/auth затрагиваются только в рамках согласованного сценария; .env/CI/infra/lockfile не меняются.

Дополнение владельца: общий мобильный layout адаптируется отдельным коммитом, все действия sidebar сохраняются в горизонтально прокручиваемой нижней навигации. Полноценный messenger получает ширину экрана без фиксированного бокового отступа 280px.
