# Tasks

Карточка: [Social Network Delivery](https://github.com/users/Ilja-Prihach/projects/2), «Восстановить персональную ленту», PVTI_lAHOBX6bH84BtX3zzhMNO5I. Ветка feat/personal-feed. Связь со статусом — tasks/todo.md. Реализация координатором, последовательно, с объяснением до кода и паузой после каждого учебного шага. Подробный план хранится только здесь. Согласованное разбиение на 3 коммита: первый — backend, второй — пункты 2.1–2.3 (SSR/client/cache и документация подключения), третий — 2.4–2.5 и итоговая проверка. В web нет отдельного test runner: узкие проверки используют node:test с имеющимся TypeScript и настоящими QueryClient/InfiniteQueryObserver без новых зависимостей.

## 1. Backend: персональная выборка

- [x] 1.1 Перед кодом объяснить PostsController → сессия → PostsService → SQL → views. Обновить BFF.md описанием нового GET /api/v1/posts/feed/:cursor как планируемого контракта; найти rg всех потребителей PublicPost и exact-shape assertions. Проверка: список затронутых consumers и неизменный DTO.
- [x] 1.2 Добавить сценарии в backend/tests/posts.integration.test.ts: viewer A видит свои и B по подписке, не C; другой viewer имеет другой состав; гость получает 401 private endpoint; blocked/unverified исключены; одинаковые даты проходят две страницы без дублей/пропусков; недоступный курсор даёт INVALID_CURSOR. Выполнить узкий запуск до реализации и подтвердить ожидаемое падение.
- [x] 1.3 В backend/src/modules/posts/posts.controller.ts добавить session-required маршрут перед :postId с no-store и существующей postPage validation. В posts.service.ts расширить выборку персональной областью и переиспользовать isFollowingSql из follows.queries.ts: фильтр применяется к rows/count/cursor; сохранить публичные page/detail и пакетный views. Проверка: новый интеграционный сценарий проходит, public assertions не меняют приватность.
- [x] 1.4 Проверить backend lint/typecheck/build и узкий posts.integration suite с изолированной тестовой БД по существующей инструкции suite; не запускать полный test:integration. Указать фактический результат и ограничения. BFF.md перевести из планируемого в реализованный backend-only контракт. Focused commit только с разрешения, затем пауза для вопросов.

## 2. SSR, клиент и обновление состава

- [x] 2.1 Объяснить разделение preview/public и feed/viewer перед web-кодом. Прочитать актуальные локальные Next guides из web/AGENTS.md. Добавить personal reader в web/src/entities/post/api и экспорт index.ts с тем же PublicPostsPageDto; использовать существующий same-origin API. Проверка: browser и SSR paths совпадают, нет нового BFF handler и клиентского viewerId в запросе.
- [x] 2.2 Изменить web/app/[locale]/_shared/HomeFeedRoutePage.tsx, web/src/pages/home/model/getHomePageInitialData.ts и useHomePosts.ts: mode выбирает источник, private SSR передаёт cookies с no-store, ошибка сессии отделена от guest/empty. Ключ viewer-scoped; initialData и поздние ответы не переносятся между viewer. Проверка: направленные тесты SSR/client выбора private/public, смены viewer и ошибки сессии на существующем тестовом механизме проекта.
- [x] 2.3 В web/src/entities/profile/model/useFollow.ts сбрасывать actor-specific персональную цепочку до первой страницы после успеха; сохранить public/profile invalidation и защиту sameActor. Проверить web/src/pages/home/ui/HomePostViewer.tsx и его detail reader, при необходимости сохранить открытый пост независимо от состава items. Проверка: follow/unfollow после нескольких страниц, ошибка mutation, смена viewer во время запроса, открытый пост после отписки.
- [ ] 2.4 В HomePage.tsx и существующем home.content.ts добавить empty/error/retry первой страницы и догрузки; INVALID_CURSOR восстанавливается с первой страницы; после закрытия viewer возобновить отменённую первую загрузку, не ожидая interval. Сохранить карточки и комментарии/реакции, различать loading/end/empty/error. Проверка: ошибка догрузки не удаляет страницы, повтор работает, без подписок отображаются свои либо empty, все тексты через Intlayer.
- [ ] 2.5 Обновить docs/project-status.md, docs/architecture.md, docs/DECISIONS.md, BFF.md по реальному поведению. Проверить web lint/build один раз для итоговых web-файлов, затронутые контрактные проверки; SCSS stylelint только если менялся SCSS. Focused commit с разрешения, затем учебная пауза.

## 3. Итоговая проверка и приёмка

- [ ] 3.1 Независимый reviewer Sol/medium: требования → фактические изменения → результаты проверок; особое внимание к HTTP/SSR caching, курсорам и гонкам viewer. Проверка: устранены доказанные находки; повтор команд только после релевантных изменений.
- [ ] 3.2 Подготовить владельцу ручные сценарии: два аккаунта, свои/подписки, guest, отсутствие подписок, follow/unfollow с открытым постом и после догрузки, logout/смена аккаунта, ошибки/retry. Проверка: владелец подтверждает приёмку; агент не запускает browser automation.
- [ ] 3.3 После отдельного разрешения commit/push/PR проверить состав изменений и hooks, открыть один PR; карточка «Проверка», ссылка на PR. Проверка: URL PR и подтверждённый статус доски.
- [ ] 3.4 После сообщения владельца о merge и подтверждения критериев отметить задачу завершённой; merge не перепроверять. Проверка: подтверждение владельца и статус карточки.

## Review Focus

Ошибочная подмена неизвестной сессии гостем (2.2); stale SSR initialData (2.2); refetch старой цепочки после follow (2.3); потеря viewer при отписке (2.3); удалённый курсор и одинаковые даты (1.2, 2.4). Проверки привязаны к соответствующим шагам.

## Workflow follow-up

- Архивирование OpenSpec — только после приёмки, merge и отдельного запроса владельца; не считать наличие артефактов доказательством реализации.
