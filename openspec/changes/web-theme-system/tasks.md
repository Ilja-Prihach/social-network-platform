# Tasks

**Goal:** обе web-темы по профильным референсам UI-01, с system/light/dark и без потери существующих сценариев.
**Architecture:** web-only семантические роли, shared CSS с legacy fallback, предпочтение вне auth/provider lifecycle, раннее восстановление на html. Подробности и карта файлов — design.md.
**Stack:** существующие Next.js/React/TypeScript/SCSS/Intlayer, без новых зависимостей.
**Card:** https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807914
**Branch:** feat/ui-themes от origin/main5cf0ae3. tasks/todo.md содержит только ссылку и текущий шаг.

Каждый раздел 1—14 — предполагаемый небольшой focused commit при разрешении Git-операций. Если группа оказывается большой, разделить по существующим компонентам, не добавляя пустые коммиты. Новые тесты добавляются с соответствующей логикой; автоматические проверки не запускаются на каждый commit. Один финальный адресный проход; во время разработки только необходимая диагностика. Перед кодом кратко объяснять цель шага.

## 1. Семантические цвета

- [x] 1.1 Добавить web/src/shared/styles/tokens/themes.scss и импорт в globals.scss, сохранив colors.scss; составить fixture семантических пар для обеих тем. Завершение: роли сопоставлены theme-system.png, спорные пары показаны владельцу до их изменения; критерии fixture отражают согласованные решения. Документировать словарь в существующей frontend-документации.

## 2. Предпочтение темы

- [x] 2.1 Реализовать shared/lib/theme model/hook и источник bootstrap без подключения к root: system/light/dark, storage, media/storage events, blocked/invalid storage. Добавить узкие тесты приоритета, возврата к system и ошибок хранения. Завершение: тестовые сценарии покрывают требования web-theme-preference без сброса providers.

## 3. Общая оболочка и язык

- [x] 3.1 Перевести packages/layout-ui/src/{header-shell,sidebar-shell,app-frame} и packages/i18n-ui/src/select на web-role CSS с прежними fallback. Завершение: diff не меняет public props, геометрию и значения admin fallback; web-only roles не импортируются в admin.

## 4. Авторизация

- [x] 4.1 Перевести packages/auth-ui/src/{auth-page-shell,credentials-form} и web-формы входа/регистрации/восстановления. Завершение: цвета парные в обеих схемах, существующие ошибки/disabled/focus сохранены, auth-логика не изменена.

## 5. Общие поля и кнопки

- [x] 5.1 Перевести существующие shared Button/Input/Textarea/Select/DatePicker и связанные color helpers. Завершение: текст, поля, фокус, hover/active/disabled используют роли; сигнатуры и действия контролов сохранены.

## 6. Модалки и emoji

- [x] 6.1 Перевести ModalWindow/Alert/EmojiPicker, включая FullEmojiPickerClient resolved theme и --epr-*; сохранить локализацию, поиск и skin selection. Завершение: нет принудительной Theme.DARK, порталы наследуют effective theme; сами emoji/медиа не перекрашены.

## 7. Web shell

- [ ] 7.1 Перевести существующие header/sidebar/notifications/AppShell цвета и состояния. Завершение: обе схемы соответствуют профильному референсу в пределах цветовой задачи, auth/уведомления/навигация сохранены; полная перестройка шапки не включена.

## 8. Профиль

- [ ] 8.1 Перевести профиль, статистику и галерею. Завершение: поверхности, текст, границы и skeleton согласованы с темой; размеры/компоновка остаются для UI-04, изображения не изменены.

## 9. Лента и просмотр публикации

- [ ] 9.1 Перевести feed/posts/comments/viewer и состояния взаимодействий. Завершение: цвета соответствуют теме, лайки/комментарии и media overlays сохраняют поведение; фиксированные media-цвета имеют явную роль.

## 10. Настройки

- [ ] 10.1 Перевести general/devices/push settings и существующие вкладки. Завершение: обе схемы читаемы, структура вкладок/сессии/push-поведение не изменены; не включён полный редизайн UI-07/UI-08.

## 11. Основной мессенджер

- [ ] 11.1 Перевести shell/list/bubbles/unread/selected/presence и состояния загрузки. Завершение: роли собственных/чужих сообщений и разделителей заданы для обеих тем; данные и соединения не затронуты.

## 12. Поверхности мессенджера

- [ ] 12.1 Перевести menus/reactions/groups/readers/search/composer/media/voice и native color-scheme. Завершение: порталы/ошибки/контролы читаемы в обеих темах, фиксированные media backgrounds оправданы, сообщения и файлы не меняются.

## 13. Редактор и оставшиеся потребители

- [ ] 13.1 Перевести create-post/editor/crop/upload и оставшиеся color consumers из ограниченного поиска web/src, web/app и трёх shared packages. Завершение: каждый остаточный literal/legacy token объяснён как media/brand/декоративное исключение либо заменён ролью; нет пропущенного нечитаемого сценария. Полный поиск репозитория и generated snapshots не нужны.

## 14. Подключение темы

- [ ] 14.1 После отдельного согласования изменить только web/app/layout.tsx: data-web-theme, статический ранний script и html-only suppressHydrationWarning. Подключить features/theme ThemeSwitcher возле LanguageSelect для гостя и пользователя, подписи 6 locales. Завершение: public switch появляется только после миграции цветов; bootstrap/storage/media тесты покрывают первый выбор, нет cookie/cache/auth/locale изменений и remount приложения.
- [ ] 14.2 Обновить затронутые docs/project-status.md, docs/architecture.md и docs/DECISIONS.md по фактическому diff, без новых дублирующих руководств. Завершение: реализованное отделено от планируемых UI-02—UI-08; BFF.md не менять без API-изменений.

## 15. Итоговое review и проверка

- [ ] 15.1 Выполнить один полный review готового diff; независимый reviewer только для конкретного риска root/shared admin isolation, read-only без проверок. Завершение: все находки собраны одним списком с приоритетом, источником и предлагаемым исправлением и показаны владельцу ДО правок.
- [ ] 15.2 Один раз выполнить узкие новые theme/contrast tests и lint/style затронутых файлов существующими командами workflow. После review и согласованных исправлений — один web production build, без отдельного дублирующего typecheck/full suites/browser automation. Admin-проверку добавлять только по фактическому shared diff. Завершение: результаты и ограничения сохранены; после исправлений повторяются лишь обесцененные проверки, причина названа.

## 16. Ручная приёмка и PR

- [ ] 16.1 Подготовить актуальный локальный web runtime без ненужного backend restart/backup и дать владельцу checklist: сверка с референсами обеих тем; гость/auth; system/manual/OS change/reload/cross-tab/blocked storage; язык/RTL/keyboard/narrow width; portals/native/emoji; profile/feed/editor/settings/devices/push/groups; сохранение draft/socket; admin unchanged. Завершение: владелец подтверждает результат либо сообщает находки.
- [ ] 16.2 Открыть PR только после явного разрешения владельца; приложить scope, результаты и ограничения, карточку перевести в «Проверка». Завершение: получена ссылка на PR, статус доски применён.
- [ ] 16.3 Merge выполняет владелец. Завершение: получено сообщение о merge и подтверждены критерии, лишь затем карточка «Завершено».

## Workflow follow-up

- Архивировать OpenSpec change только после явной приёмки, merge и отдельного разрешения владельца; не закрывать соседние UI-карточки.
