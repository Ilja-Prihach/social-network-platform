# Состояние проекта

Обновлено: 2026-12-28. PR57 регистрации вмержен по сообщению владельца, CI прошёл. Текущая задача — Google-only OAuth, feat/google-oauth от mainbea4a4c. Plan/main update/новая ветка/google-auth-library и небольшие commits разрешены; config/DI/dependency11.4.1, additive schema0029 и проверяющий GoogleProvider добавлены. Config9/9, schema+identity16/16, provider28tests и scoped ESLint PASS. Intents/shared issuance/identity resolution/recovery первого пароля и Google-only UI integration реализованы в коде; password-link и HTTP wiring завершены, obsolete OAuth BFF/GitHub callbacks удалены. Итоговый security review завершён, согласованные lifecycle/style/docs fixes внесены отдельно; production backend/web builds и strict OpenSpec прошли,0029 применена после verified backup, localhost обновлён (backend72834/web parent72629), прежние данные сохранены. Google config подключён из выбранного владельцем JSON, start200/local cancel302 без session cookie; базовый Google login подтверждён владельцем, полная приёмка нового username шага впереди. Google-клиент создан и подключён; полный Google/username сценарий требует ручной приёмки владельца. После подтверждения реального Google login владелец запросил guided username: source schema0030/own mutation/me flag/UI resume готовы, новый ограниченный review завершён, согласованная P2 navigation race исправлена8aaa981; builds/0030verifiedbackup/targetownerflag/runtime готовы, manual нового шага впереди. [План](../openspec/changes/restore-google-oauth/tasks.md), [текущее состояние](features/google-oauth.md).

Уточнение UI-06: владелец согласовал единый composer по референсу. Новый незакоммиченный diff реализует основной экран и вход в photo editor; ESLint3 PASS. Все4findings исправлены после согласования24.12: подтверждение замены черновиком, DOM/tab order, CSS specificity и token. Адресные ESLint/Stylelint/OpenSpec и новая web build PASS; визуальное сравнение нового композера и ручная приёмка ещё не подтверждены. Подробности — verification-history.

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

Личная переписка PR01–PR03 вмержена владельцем (PR35–37), merge/старый CI не перепроверяются. Текущая PR04 feat/messaging-replies-forwards-reactions: replies с bounded context navigation, forwarding с public original attribution, one Unicode reaction/counts/reactors; код реализован7 небольшими commits и ожидает отдельной проверки всей ветки. По прямому указанию владельца app tests/lint/build и independent review отложены до полной реализации.0019 к рабочей БД ещё не применялась, runtime PR04/ручная приёмка не объявляются готовыми. План: [messaging-replies-forwards-reactions](../openspec/changes/messaging-replies-forwards-reactions/tasks.md).

### 2026-12-09 — PR04: проверки и согласованные исправления завершены

Ответы с bounded context, пересылка с публичным исходным авторством и одна Unicode-реакция реализованы. Picker: быстрый ряд над меню и «+» → lazy полный каталог emoji-picker-react@5.1.4 с поиском, категориями и оттенками кожи. Native Unicode16.0, без CDN и истории в browser storage; шесть языков интерфейса, he использует английские имена поиска. Comments сохраняют прежний picker. Пакет явно одобрен владельцем; lockfile добавляет только его и shipstyles, прежние версии не меняются.

Итоговые проверки до последней правки прокрутки: backend integration32/32, web state19/19 и context regression1/1; адресные ESLint/Stylelint, backend build и web production build/TypeScript PASS. Один sandbox web build завис без прогресса и остановлен; тот же код собран вне sandbox. Полное source review завершено: подтверждённая потеря доступа больше не показывает старый context; refs/style исправлены. Владелец одобрил оставшиеся правки: однократный jump вместо повторного центрирования при pagination/снятии подсветки и актуализация документации. Три новых jump-regressions PASS; адресный ESLint затронутых файлов и web TypeScript после последней правки PASS. Предыдущие успешные backend/client/style проверки не повторялись.

Рабочая БД остаётся0018, backend runtime PR03. Миграция0019, резервная копия, перезапуск и runtime smoke не выполнены и требуют отдельного разрешения. Временный PostgreSQL тестов удалён. Ручная проверка keyboard/focus/mobile/RTL и межвкладочных сценариев — владельцем. PR пока не открыт; подготовка не означает публикацию или приёмку.

### PR05: скрытие, мьют и закрепление — код проверен

PR38 merged по сообщению владельца. Ветка feat/messaging-chat-settings-pins от fa47859, карточка В работе. Семь функциональных коммитов: персональные hidden/mute/до3 chat pins и общие message pins, UI six locales и protected HTTP/WS cache. SQL0020/0021 подготовлены и проверены на изолированной БД. Backend:37/37 исходных integration cases и15/15 адресных регрессий после review (из них одна новая mute/send гонка); client:21/21 исходных cases и обе новые регрессии cache/forward PASS. Scoped lint/style, backend build и web production build/TypeScript PASS. Все findings полного source review исправлены; результаты/ограничения — verification-history.md.

По отдельному запросу владельца локальный runtime подготовлен: одна приватная backup-копия проверена через pg_restore --list, миграции0019–0021 применены (journal22), актуальный backend перезапущен, /ready healthy. HTTP/WS smoke через web proxy PASS, временные accounts/sessions/messages/notices удалены; /ru/messenger HTTP200. Владелец подтвердил ручную проверку сообщением «все ок» и разрешил открыть PR05. Push/PR не выполнялись; они требуют отдельного указания. План/критерии: openspec/changes/messaging-chat-settings-pins/tasks.md.

### PR06: private attachments — код проверен, runtime подготовлен

Ветка feat/messaging-attachments от0a1f9bf, карточка В работе. Девять функциональных этапов готовы: private uploads/media, atomic sends/caption/reply/forward/delete/cleanup, actor composer, rendering/summaries six locales. Архивы opaque/download-only. Полное read-only review выполнено, исправлены compiler blocker, повторное занятие pool connection и mixed rendering order. Адресные backend/client tests, lint/style, backend и web production builds прошли; подробности и первоначальные ошибки — verification-history.md.

По отдельному разрешению владельца создана одна проверенная backup-копия, применена0022 (journal23), backend перезапущен, /ready healthy. PNG upload/send/native read/range/foreign denial и forward после source delete через localhost:3000 PASS; временные данные удалены, messenger page HTTP200. Ручная приёмка владельца, push/PR ещё не выполнены. План/критерии: openspec/changes/messaging-attachments/tasks.md.

### PR07: voice — новый flow готов к ручной приёмке

feat/messaging-voice-messages. Владелец подтвердил ordinary Telegram-style flow: mic рядом с send, hold/release, quick-click/keyboard hands-free, cancel/lock gestures, pause/resume/preview и measured waveform, direct voice send без общей file queue; текст/вложения сохраняются. Trim/view-once созданы отдельно в Идеи.8 rework source commits и3 согласованных focused fix commits готовы, все5 findings закрыты.

Проверки: initial client16/16, backend13/24; после fixes только failed11/11 и новые/affected client7/7 PASS. Scoped lint/style, backend compile, web production build/TypeScript PASS; подробности verification-history.md. Runtime0024/journal25 обновлён по ранее данному разрешению, одна verified backup, backend /ready и voice/waveform proxy smoke PASS. Dev PostCSS persistent-cache500 устранён точечным сбросом dev cache, messenger page200. Owner real microphone/codecs/mobile/RTL/gestures QA впереди; PR не открыт.
## PR08 — поиск и карточки ссылок

PR41 merged; текущая ветка feat/messaging-search-link-previews. План принят, server search/HTTP и global/local UI добавлены, result context/jump переиспользован. Добавлены безопасный серверный preview loader и приватные растровые изображения, lazy карточки/кликабельный текст. Полное review завершено,6 согласованных findings исправлены, scoped tests/lint/builds PASS. Локальный backend обновлён одним перезапуском: ready200/search401 через backend и proxy, messenger page200; ручная приёмка впереди. Без migrations/dependencies/env/CI/infra changes. Единый план openspec/changes/messaging-search-link-previews/.


## PR09 — группы готовы к ручной проверке

Ветка feat/messaging-group-chats, принятый план openspec/changes/messaging-group-chats/. Group lifecycle/access/history/media/receipts/WS и UI реализованы. Одно полное review завершено, согласованный пакет findings исправлен (099fd3d); affected tests/lint/backend compile и один web production build PASS. Локальная0025/journal26 применена после одной проверенной резервной копии, устаревшие backend/frontend обновлены; authenticated proxy smoke PASS. Результаты/ошибки — verification-history.md. Перечень функций и manual checklist — features/messaging.md. Ручная приёмка владельцем и разрешение PR впереди.

## PR10 — Web Push принят локально владельцем, подготовка PR

PR44 merged по сообщению владельца; ветка feat/messaging-push-notifications отd577f38. Реализованы transport/config,0026 storage, session device API и preview preferences, transactional append/forward outbox, lease/retry worker, private display/click API, receive/navigation SW, guarded browser consent/account lifecycle и новая вкладка настроек6locales. Одно full review завершено, оба согласованных findings исправлены; scoped checks и первый web production build178pagesPASS. Локальная0026/journal27 применена после одной verified backup, backend code9790758 обновлён с разрешёнными local VAPID keys вне Git; API/settings/worker HTTP smoke PASS. Владелец подтвердил реальную локальную работу в Chrome/macOS и разрешил PR; UI tabs/SSE исправлены9fa9313/56abf61, runtime обновлён на56abf61 с прежними ключами. Другие браузеры/платформы не объявляются проверенными. План openspec/changes/messaging-push-notifications/. После PR10 — UI backlog; iOS/PWA вынесены отдельно.

UI-06 приёмка24.12: владелец подтвердил «да, все окей» после a00f237. Ручная приёмка принята; screenshot comparison агентом не завершён. Владелец отдельно разрешил push/PR; публикация подготавливается. Merge выполняет владелец.

UI-07 последнее указание: широкая форма восстановлена, reference appearance применяется к полям; красный avatar delete-cross заменён нейтральной текстовой кнопкой. Сходство после последней коррекции и обе темы ещё не приняты владельцем.

UI-07 приёмка24.12: владелец ответил «отлично открывай пр» после последней коррекции ширины/полей/удаления. Текущий результат принят владельцем, push/PR разрешены. Агент не заявляет полного screenshot сравнения обеих тем/всех размеров.

UI-08 latest: после замечания владельца identity/OS/иконки карточек переработаны; служебная accuracy подсказка удалена по запросу. Владелец сообщил «окей открывай пр» — публикация разрешена. Адресные lint нового diff PASS, предыдущая production build предшествует последнему JSX уточнению; обе темы/все состояния агентом не подтверждены.

UI-09:24.12 владелец согласовал полный design feed/search/recommendations/tags/saved и реализацию подробными небольшими коммитами. Реализация backend начинается с validation/cursor; новые endpoints, schema и UI ещё не реализованы. Обложка — отдельная зарегистрированная задача после текущего PR.

UI09 полная реализация в ветке: Nest feed tabs/tags/recommendations/search/saved API, additive0027 и actor-bound isSavedDTO; web composition/search/favorites/save/share/commonviewer подключены. Локальная0027 и перезапуск backend пока впереди; finalreview/checks/build/screenshots/manual ещё не завершены. Не считать текущий код ручной приёмкой.


## UI-09 — актуальное состояние25.12

В `feat/ui-feed-viewer` реализована полная согласованная лента: три URL-вкладки, поиск, рекомендации с подпиской и пагинацией, теги за7дней, серверные фильтры, share/save и реальное избранное. Работают прежние посты, комментарии, лайки и общий viewer. Read-only счётчик видимых участников восстановлен; новые labels и даты локализованы. Обложка профиля остаётся отдельной зарегистрированной задачей.

Один independent review завершён, находки показаны владельцу и исправлены после согласования. Backend contracts42/42, отдельный counter1/1 и frontend31/31 прошли; адресные lint/stylelint и обе affected сборки успешны. Локальная0027 применена после одной резервной копии, проверенной восстановлением; данные и прежние mail/VAPID/storage сохранены. Backend74781 и web74872 запущены, localhost:3000/ru/feed актуален.

Сняты и просмотрены обе темы на360/768/1440, дополнительно multi-photo viewer desktop/mobile и поиск. Исправлен согласованный пакет реальных визуальных расхождений; root overflow на этих размерах отсутствует. Снимки показывают гостевую ленту с настоящими seed posts; authenticated desktop снимался отдельно до последней компактной коррекции. Ручная приёмка владельцем всех действий/RTL/keyboard/Back остаётся открытой. PR/merge и OpenSpec archive не выполнены, карточка остаётся «В работе».

Последнее уточнение владельца: общий likesCount показан отдельной жирной строкой под actions в стиле Instagram, а не формулой «имя и ещёN». Source435781e, frontend31/31 и affected web build PASS; desktop/mobile feed/viewer снимки этого блока повторены и просмотрены. Runtime не перезапускался, backend не менялся.

UI09 приёмка25.12: владелец подтвердил текущий результат после ea1091e («да проверил, открывай пр») и разрешил push/PR. Backend/source checks переиспользуются; документальная фиксация приёмки не требует повторной сборки. PR подготавливается, merge/архивирование впереди. Отдельные устройства и каждый RTL/keyboard сценарий владелец не перечислял.
