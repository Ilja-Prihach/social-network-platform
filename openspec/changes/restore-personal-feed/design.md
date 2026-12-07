# Design

## Context

Мотивация и согласованные правила — proposal.md и specs/personal-feed/spec.md. `/feed` использует HomeFeedRoutePage → getHomePageInitialData → HomePage/useHomePosts. SSR и клиент сейчас вызывают public posts. PostsService.page уже сортирует по (createdAt,id), проверяет курсор и пакетно строит DTO. useFollow обновляет признаки и инвалидирует actor-scoped queries; logout удаляет пользовательский кэш.

## Goals / Non-Goals

**Goals:** подключить персональный источник с тем же DTO, сохранить public/detail/profile readers и текущий UI.

**Non-Goals:** ранжирование, рекомендации, новый дизайн, зависимости и инфраструктура; материализация ленты заранее не требуется.

## Decisions

1. Новый session-required GET `/api/v1/posts/feed/:cursor`, с существующими pageSize/validation и ответом `{items,totalCount,pageSize,nextCursor}`. Viewer только из сессии; optional X-Expected-Viewer является precondition, не источником identity: feed/all сравнивают header с session userId (guest для отсутствующей сессии), несовпадение даёт409 VIEWER_CHANGED до чтения posts; путь статический перед `:postId`. Browser → существующий proxy → PostsController → PostsService → PostgreSQL → пакетный views. Новый Next handler не нужен.
2. Фильтр `(posts.accountId = viewer OR exists(userFollows))` вместе с существующим visible применяется к выборке и count. Не загружаем все подписки/посты в JS. Существующая схема достаточна, миграций не планируем. Публичный endpoint сохраняет назначение; параметр viewerId от клиента недопустим.
3. Курсор и сортировка переиспользуются; при INVALID_CURSOR клиент сбрасывает цепочку по явному повтору загрузки. Удаление поста не повод ослабить доступ. Полный snapshot базы между страницами не гарантируется.
4. HomeFeedRoutePage передаёт mode в getHomePageInitialData; вошедший feed вызывает private endpoint через serverApi с forwarding cookies и no-store, preview и подтверждённый гость используют public. В режиме feed SSR ошибки передаются как ошибки, не маскируются пустым результатом; публичный preview загружается независимо от успеха /me. Персональный SSR snapshot не используется как visible initialData/fallback: первая персональная выдача требует успешный browser feed validation с внутренним token текущего mount; завершение ошибкой не считается подтверждением. На mount refetch всегда; public SSR данные остаются initialData. Browser feed readers отправляют expected-viewer header, при409/401 очищают actor feed и сбрасывают /me в unknown перед повторной проверкой: это закрывает смену cookie в соседней вкладке без доверия локальному me cache. useHomePosts выбирает тот же источник и ключ с viewer/mode; поздний SSR результат не становится initialData другого viewer.
5. useFollow после успеха сбрасывает персональную цепочку actor с первой страницы, сохраняя обновление остальных кэшей. Открытый viewer использует независимое чтение detail при исчезновении поста из массива ленты. Ошибка mutation не сбрасывает выдачу. Повторный refresh не должен возвращать старый состав через initialData.
6. Empty/error/retry размещаются в существующем HomePage, строки — Intlayer. Ошибка догрузки сохраняет предыдущие страницы. При смене аккаунта используется существующее удаление кэша и отмена/проверка actor.

## Risks / Trade-offs

- Смешение SSR/public/private → проверить mode, cookies, no-store, hydration и смену viewer.
- Потеря открытого поста после reset → проверить HomePostViewer и его detail fallback до изменения кэша.
- Рефетч всех страниц вместо старта сначала → явно проверить pageParams после follow/unfollow и повторного входа.
- Удалённый курсор → восстановление с первой страницы; неизменные записи проверять при равных датах, не обещать snapshot при изменении данных.

## Migration Plan

Один PR, отдельная ветка feat/personal-feed от origin/main. Три учебных шага/предполагаемых focused commits: backend; SSR/client/cache; состояния и итоговая документация/проверка. Commit/push отдельно требуют разрешения. Frontend меняется для подключения нового API и различения состояний, существующий дизайн сохраняется. Обновить BFF.md до API-кода, затем current-state документы по факту реализации. Чувствительны auth forwarding и HTTP caching: lint/build и узкие контракты обязательны. Ручная приёмка владельцем; независимый review перед готовностью. До реализации план передаётся владельцу по workflow.
