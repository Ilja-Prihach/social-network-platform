# Design

## Context

Мотивация и принятый V1 — [proposal.md](proposal.md), карточка `PVTI_lAHOBX6bH84BtX3zzhMNPpA`. Сейчас StatisticsPage и metadata содержат placeholder; существующих statistics API/callers нет. Источники расчёта: posts, post_likes, post_comments, user_follows, accounts; events просмотров/охвата и исторической аналитики не используются. Схема и миграции не нужны.

В `design-overview-mobile-desktop.png` и `screens-overview.png` есть общий стиль и пункт статистики, но отдельного экрана статистики нет. Поэтому ниже предложена новая узкая композиция из существующих UI-примитивов, а не заявлено совпадение с отсутствующим макетом.

## Goals / Non-Goals

**Goals:** четыре достоверных текущих числа своего автора, один snapshot чтения, приватный API, понятные состояния существующего маршрута, маленькие independently reviewable commits.

**Non-Goals:** периоды/история/рост, графики/экспорт, DAU/MAU, просмотры/охват, чужая статистика, админка, новый сбор событий, зависимости/env/инфраструктура/миграции. Не изменять существующие public counters ради этой задачи.

## Decisions

### 1. Точные значения

Это текущее состояние, не «всё, что когда-либо было». Количество может уменьшиться после удаления/отмены действия.

| Поле | Что считаем | Совместимость |
| --- | --- | --- |
| postsCount | Все существующие опубликованные posts с account_id текущего автора | Драфты не являются строками posts; удалённые post rows отсутствуют |
| followersCount | user_follows с followed_id автора, follower account подтверждён и не заблокирован | Правило followCounts в follows.queries.ts |
| likesCount | Все существующие post_likes к существующим постам автора, включая собственные лайки | Как числовой likesCount PostLikesService.states: там нет фильтра статуса автора лайка; статус влияет на раскрытие имён/аватаров, которых здесь нет |
| commentsCount | Все неудалённые комментарии и ответы к своим существующим постам; автор комментария подтверждён и не заблокирован | visibleComment/commentCount в post-comments.queries.ts; удалённый родитель не исключает оставшийся видимый ответ |

Пример: у автора2поста; на первом2лайка и3видимых комментария, на втором1лайк/0комментариев;3видимых подписчика → `{postsCount:2,followersCount:3,likesCount:3,commentsCount:3}`. Это не6лайков/комментариев от перемножения join. После удаления первого поста остаётся `{postsCount:1,followersCount:3,likesCount:1,commentsCount:0}`. При отсутствии данных все четыре поля равны0; ошибки не заменяются нулями.

### 2. NestJS и API

Новые `backend/src/modules/statistics/statistics.service.ts` и `statistics.controller.ts`, подключение к существующему AppModule. Service.getForAuthor(accountId) возвращает DTO из одного SQL SELECT с отдельными aggregate subqueries/CTE на одном snapshot. Опираться на существующие индексы account/post/followed_id; не делать общий join likes×comments×followers. Raw SQL/Drizzle по существующим API проекта, без абстракций на будущее.

`GET /api/v1/statistics` →200 exact `{postsCount,followersCount,likesCount,commentsCount}`; обязательные неотрицательные целые числа, без UUID, email, списков людей, процентов и фиктивных трендов. Author берётся из SessionsService.me и HttpOnly session cookie; `ownerId` и другие query-параметры не принимаются (400). Гость, истёкшая/отозванная сессия или недопущенный аккаунт →401 по существующему auth контракту; отсутствие session origin →503. При переданном X-Expected-Viewer mismatch →409 VIEWER_MISMATCH до чтения метрик. Заголовки private,no-store и nosniff устанавливаются и на ошибки.

Использовать существующие session-http helpers и SessionsService, без переноса чужого NotificationsGuard или ослабления auth. GET не требует CSRF-mutation заголовка; CORS/auth/cookies не меняются. Запрос не создаёт/продлевает сессию. Никакого Next route handler: browser вызывает same-origin rewrite.

### 3. Web и приватность

Новый typed adapter в `web/src/entities/statistics/` принимает actorId и AbortSignal, передаёт X-Expected-Viewer, валидирует четыре числовых поля. Некорректный ответ — ошибка, не zero fallback. Страница использует существующий useMe; до подтверждения actor metrics query выключен. Query key включает userId; не использовать previousData от другого actor. При выходе/смене actor отменять и удалять его stats cache; поздний ответ не обновляет новый экран.

401/409 от metrics запускает переопределение me и удаление scoped stats, не превращает старые данные в статистику нового аккаунта. При временной ошибке me не объявлять logout: показать ошибку identity и retry. При metrics error показать alert/retry, не нули и не статистику другого пользователя. Авто retry/polling не нужны; свежий вход на страницу и «Обновить» читают данные заново. Refresh pending блокирует повторную отправку.

Гость видит заголовок и локализованное действие входа. На загрузке — доступный status/skeleton, без фиктивных значений; успешный zero — четыре0 и пояснение текущих итогов. Статистика не SSR-гидратируется чужим profile DTO и не попадает в public/shared cache. Next route сохраняется, metadata больше не называется stub. Шесть существующих локалей, localised number formatting/ссылки, light/dark/RTL и reduced motion по существующим правилам. FSD: page→features/entities/shared; entity API не импортирует features.

### 4. Композиция

В текущем AppShell: заголовок «Статистика», короткое пояснение «Текущие показатели», действие «Обновить» и сетка4карточек. На широком экране4в ряд, на среднем2×2, на узком1колонка без горизонтального overflow. Карточка — подпись, число, существующая спокойная иконка; цвета/границы/радиусы/отступы из текущих tokens и UI kit. Проценты/кривые/переключатели периодов не рисуются. Проверка владельцем по сценарию и экрану; browser automation не запускается проактивно.

## Risks / Trade-offs

- Fan-out в SQL → независимые aggregates и фиксированный пример2×3 плюс сравнение после delete/unlike/soft-delete.
- Различие публичных правил likes/comments → точные определения выше и проверка на hidden actors; не менять post DTO counters в этом PR.
- Actor swap/logout/409 → actor-scoped query, cancellation/removal и тест позднего ответа/временного сбоя me.
- Неизвестный отдельный reference → согласовать описанную композицию до кода; другой макет меняет только затронутый единственный план после согласования.

## Migration Plan

После согласования — актуальный origin/main и отдельная ветка `feat/author-statistics` по явному Git-разрешению. DB schema/runtime migrations не требуются; backup не создаётся. Перед ручной приёмкой проверить версию запущенного backend и обновить только устаревшие процессы по постоянному разрешению. Один PR на весь сценарий; rollback — предыдущий рабочий релиз собственного кода без изменения данных. Merge и archive — по отдельным правилам владельца.
