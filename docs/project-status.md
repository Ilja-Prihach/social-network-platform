# Состояние проекта

Обновлено: 2026-12-07. Текущая задача — персональная лента, ветка feat/personal-feed. Backend GET /api/v1/posts/feed/:cursor реализован: свои посты и посты подписок, прежние DTO/пакетная загрузка/курсор, обязательная сессия и private no-store. Backend lint/typecheck/build и узкий posts-suite (18/18) прошли. SSR и клиент /feed подключены к персональному источнику, guest/preview сохраняют public. Подписки сбрасывают actor-specific цепочку страниц; detail viewer независим. Состояния loading/empty/end/error/retry и восстановление курсора подключены; web21/21, lint и production build/TypeScript прошли. Ручная приёмка, push/PR и merge впереди. Карточка остаётся «В работе». План — [OpenSpec tasks](../openspec/changes/restore-personal-feed/tasks.md), результаты — [история проверок](verification-history.md).

## Что реализовано

В монорепозитории есть web, admin, общие пакеты и собственный NestJS backend с PostgreSQL/Drizzle, health/ready, регистрацией, подтверждением email и почтовым outbox. Login/logout/me/renew используют постоянную серверную сессию: HttpOnly-cookie, SHA-256 секрета в БД, проверка отзыва/срока/аккаунта. Продление при активности записывается не чаще раза в сутки, срок —90дней с погрешностью idle до суток. Запуск — в [backend README](../backend/README.md), правила — в [регистрации](features/registration.md) и [сессиях](features/session-auth.md).

Свой профиль открывается по `/profile/<числовой ID>` и использует исходные шапку и область публикаций; username/описание владельца читаются из нашего API, остальные недоступные данные имеют явные состояния. UUID остаётся внутренним ключом, `/me.profileId` — публичный номер. Вошедший пользователь может открыть чужой доступный профиль; отсутствующий —404, гость видит предложение войти. Новый session API идёт через same-origin rewrite, три старых auth BFF удалены.

## Текущая задача и граница готового

PR26 комментариев вмержен по подтверждению владельца: чтение/отправка до2000, реальные счётчики, гостевой просмотр публикации над лентой с возвратом и уведомления владельцу поста через SSE/колокольчик/toast. Ранее в PR24/25 приняты подписки и их списки.

PR27 редактирования/удаления комментариев вмержен по подтверждению владельца. Меню⋯, редактор и подтверждение подключены; сервер проверяет права, сохраняет историю уведомлений, защищает повторные запросы и курсоры. Локальная0012 применена после резервной копии.

PR28 ответов одной веткой и SSE-уведомлений вмержен по подтверждению владельца после ручной приёмки. Доступны раскрытие ветки, ответ на ответ, прежние edit/delete, нейтральные anchors и target-author notifications. Реакции и переходы из уведомлений остаются отдельными задачами.

PR30 переходов из уведомлений и исправлений hydration/read-by-click вмержен по подтверждению владельца. Адресный просмотр комментариев/ответов, их история, клик прочтения и изолированный SSR cache включены в main.

Этап реакций: feat/comment-emoji-reactions от mainf4949df. Реакции👍❤️😂😮😢🔥 подключены к корням/ответам/exact context через общий renderer: выбрать/заменить/снять, positive counters и выделение своей. Shared EmojiPicker не зависит от comments/auth/API и пригоден для будущих сообщений. Backend PUT/DELETE идемпотентны, batch summaries и optional viewer сохраняют гостевое чтение/нет renewal. Reaction notice атомарна, одна actor/comment, self/retry/replace/remove-readd без нового unread, existing SSE/bell/toast/source links/read-click сохранены. Schema12/12, feature15/15, notification HTTP7/7, backend lint/build и web lint--max-warnings0/build/stylelint PASS; read-only review без blockers.0015 локально после private backup, backend ready; owner manual acceptance до push впереди. Parent comments открыт до merge/приёмки этой задачи.

## Проверки и ограничения

Релевантные backend lint/build, проверки миграции, валидации и HTTP/session пройдены по этапам. Web прошёл lint/types, production-сборку и локальные Chrome-сценарии; перед PR выполнены целевое ревью и узкая проверка его исправлений. Уже успешные проверки неизменённого кода повторно не запускаются. Подробные результаты и версии — в [истории](verification-history.md).

Локальная БД владельца обновлена после частной резервной копии, прежние аккаунты сохранены. Production-развёртывание и внешняя почта не проверены. Миграция требует блокировки profiles; для большой базы нужен план применения. Limiter процессный, за текущим прокси IP общий; доверенная proxy-топология и распределённые лимиты — отдельная задача.

Задачи — на [доске](https://github.com/users/Ilja-Prihach/projects/2); полный объём — в [карте функций](feature-inventory.md), решения — в [DECISIONS.md](DECISIONS.md).

В PR15 восстановлены все действия существующей вкладки «Устройства»: просмотр действующих сессий, завершение выбранной другой сессии и всех остальных с сохранением текущей. IP/User-Agent сохраняются при новых входах; GET не продлевает сессии. Три старых sessions BFF перенесены в NestJS и удалены, срок/схема/зависимости не менялись. Backend/web проверки, узкая Chrome-приёмка и ревью пройдены; merge подтверждён владельцем.

В `fix/restore-profile-interface` сохранённый ProfileDetailsPageClient снова подключён через прежний auth-gate: header, grid, viewer, клавиатура и URL-обработчики на месте. Presentation props шапки принимают доступные данные без ослабления общего PublicProfile DTO. Счётчики пока `—`, аватар без URL — иконка, ошибки публикаций/выбранного поста не ломают профиль. Backend этих данных не объявляется готовым, ничего из исходных компонентов не удаляется.

Во время приёмки переходов владелец сообщил hydration mismatch и unread badge. Исправлен module-level SSR QueryClient (per-provider useState, SSR regression proof PASS); по уточнению владельца click подтверждает прочтение через existing API, passive75%/3сек сохранено. Scoped ESLint/TypeScript/stylelint PASS; эти исправления вошли в PR30, merge подтверждён владельцем.


Личная переписка PR01 в работе (`feat/direct-messaging`): реализованы хранение, открытие единственного диалога пары, список, история с пагинацией и HTTP-отправка с session/CSRF/expected-viewer, доступом участников и защитой от дублей. Узкие проверки хранения/API 20/20, backend lint/build PASS. UI подключён в коде: профиль → диалог, список/история/composer, повтор отправки и адаптация доступной ширины; client models7/7 и backend HTTP13/13, lint/stylelint/production build PASS. Рабочая БД обновлена миграцией0016 после проверенного private backup, backend перезапущен; /ready200 и web-proxy messaging401 без сессии подтверждены. Ручная приёмка владельцем впереди. План: [personal-messaging](../openspec/changes/personal-messaging/tasks.md). Остальные PR мессенджера — отдельные задачи доски; текущий PR ещё не открыт/не принят.
