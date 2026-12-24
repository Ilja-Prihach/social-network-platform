# Proposal

## Why

UI-06 следует после UI-05/PR50, вмерженного по сообщению владельца. На базе `origin/main 3fde77d` создание публикации уже работает через собственные upload/render/create endpoints, но presentation содержит старую высоту header60px, фиксированные размеры564/620/490/503px и мобильные ограничения. Нужно оформить существующий многошаговый маршрут по профильным референсам, не объединяя шаги и не теряя действия.

## What Changes

- Целостная композиция `/create`: карточка выбора фото/черновика, отдельная обрезка, preview+controls для фильтров/описания и доступная последовательная раскладка на узком экране. Шапка и основные действия остаются достижимыми, preview сохраняет пропорции.
- Согласованные роли темы/UI-02 controls, понятные upload/busy/validation/expired-media/draft/close states и локальные диалоги. У загрузки нет действующего drag-and-drop: не добавлять ложную dropzone, видео или аудиторию из mock.
- **По выбору владельца18.12:** явное неблокирующее сообщение ошибки геопоиска вместо «ничего не найдено», с сохранением ручного ввода, debounce/abort и текущего провайдера. Нового API нет.
- Предлагается оживить существующий pin button фокусом поля/открытием текущих подсказок без GPS и заменить mock-avatar fallback нейтральным placeholder. Решения согласованы владельцем вместе с планом18.12.
- Сохранить account-scoped draft/state, crop/filter mappings, refs, upload/render/publish порядок, повтор и блокировку busy, подтверждение выхода и обновление feed/profile после успеха.

## Capabilities

### New Capabilities

- `web-post-creation-presentation`: оформление и доступность существующих шагов создания публикации, черновика и явного состояния ошибки геопоиска.

### Modified Capabilities

Опубликованных specs пока нет (`openspec list --specs`). Существующие functional changes публикаций не заменяются и не архивируются этим change.

## Impact

`widgets/create-post-flow/ui` и используемые `features/create-post/{upload,crop,filters,publish}/ui`, основной SCSS и текущий словарь6языков. Единственное согласованное изменение асинхронного поведения — ошибка геопоиска в `useLocationSuggestions` с передачей `isLocationError` через прежнюю цепочку props. Store/draft storage/upload/render/publish controllers, API/DTO/backend, root/locale/auth/config, admin/packages, env/infra/deps вне scope.

Карточка [UI-06](https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807922) — «В работе» (подготовка). Ветка `feat/ui-create-post` от `3fde77d`; local main обновлён fast-forward. Разрешены ветка, реализация плана, focused commits и screenshot comparison; push/PR отдельно. Чужие AGENTS.md/web/AGENTS.md сохраняются.

Уточнение23.12 согласовано владельцем: основной экран — единый композер по референсу, crop/filters открываются из миниатюры. Это заменяет прежнюю раздельную presentation upload/publish, сохраняя функции, API и draft.
