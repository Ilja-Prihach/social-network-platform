# Tasks — Responsive Navigation Implementation Plan

> **For agentic workers:** использовать superpowers:executing-plans по согласованным шагам, без делегирования реализации и второго плана.

**Goal:** web shell по референсам UI-03, все действия доступны на360/768/1440 и mobile5+3 без horizontal scroll.
**Architecture:** нейтральный data-web-shell внутри существующих providers; scoped shared CSS без public API изменений; единые metrics и pure route helper.
**Tech Stack:** текущие Next/React/TypeScript/SCSS/Intlayer, npm; никаких dependencies.
**Spec:** [design](design.md), [layout](specs/web-shell-layout/spec.md), [navigation](specs/web-navigation-state/spec.md).
**Card:** https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807918
**Branch:** feat/ui-navigation от origin/main806210a. Индекс — tasks/todo.md.

## Global Constraints

План7focused commits; владелец отдельно разрешил после плана сразу реализовывать. Mobile5+3 согласован. Сохранить routes/handlers/auth/provider keys/theme contracts; root/locale/backend/config/.env/infra/deps не менять. Общие CSS — только web-scoped branch с прежними admin rules. Не переносить UI-04—UI-08 или макетные search/avatar/actions. Проверки один раз в конце; after fixes только затронутое. Пункт проверки шага задаёт критерий, не отдельный запуск lint/build на каждом commit.

## Review Focus

-759/760/761,360/768/1440, две темы/RTL: нет horizontal nav scroll, одинаковые slot/content metrics.
- Guest/auth/loading, короткая высота, длинные русские подписи и99+: ни скрытых действий, ни leaking protected routes.
- Свой/чужой profileId, locale и route boundaries: выбранность без изменения реальных href.
- Popup языка/уведомлений и клавиатура: full accessible label в compact trigger, viewport bounds и focus.
- Admin без web marker и mobile safe-area/composer/Save: исходные общие styles остаются работоспособными.

## 1. Web boundary и метрики — commit1

- [x] 1.1 В web/src/app/providers/{AppShell.tsx,AppShell.module.scss} добавить нейтральный display:contents/data-web-shell и data-sidebar, не меняя providers/hooks/keys/me resolution. Определить metrics72/124 header,240 sidebar,144+safe bottom; только scoped branch в packages/layout-ui/src/app-frame/AppFrame.module.scss. Завершение: один источник offsets, guest без nav имеет occupied0, admin baseline rules/DOM/API не менялись. Решение записать в docs/DECISIONS.md.

## 2. Header — commit2

- [x] 2.1 Обновить web/src/widgets/header/ui/Header/{Header.tsx,Header.module.scss} и только scoped CSS в packages/layout-ui/src/header-shell/HeaderShell.module.scss: brand existing icon/text, utility group, mobile grid и guest auth row/skeleton. Header выставляет presentation marker для общего header-h без новой auth policy. Завершение: guest/auth/loading branches и все прежние controls сохранены, нет новых search/account actions, длинные labels не переполняют шапку.

## 3. Compact utilities и панели — commit3

- [x] 3.1 В packages/i18n-ui/src/{language-select/LanguageSelect.module.scss,select/Select.module.scss} добавить только web/header scoped compact≤1024: visible flag, accessible clipped label, full menu180px/logical end. ThemeSwitcher.module.scss принимает shell control-size с fallback. HeaderNotifications.module.scss заменяет magic right offsets логическими/viewport bounds, без изменения query/mutations/events. Завершение: на360/768 и RTL язык/тема/notification targets доступны; admin baseline не затронут, public props неизменны.

## 4. Sidebar 5+3 — commit4

- [x] 4.1 Обновить packages/layout-ui/src/sidebar-shell/SidebarShell.module.scss только web branch и web/src/widgets/sidebar/ui/Sidebar/Sidebar.module.scss: desktop240/16px padding, selected/hover/focus; mobile semantic ul5+2+1 в grid areas5+3, height144+safe, wrapping labels/min-width0. Завершение: все8пунктов видны без horizontal scroll, unread99+ не толкает label, selected marker остаётся при focus, logout в прежней группе.

## 5. Активный маршрут — commit5

- [x] 5.1 Добавить web/src/widgets/sidebar/model/navigation.ts; подключить в Sidebar.tsx useLocale/aria-current и optional profileId из resolvedMe AppShell. Сохранить href и Button localization. Добавить web/tests/navigation-state.test.mjs: locale/default/root feed/nested/boundaries/trailing slash/own-vs-other id. Завершение: pure helper покрывает эти случаи; новый API query/router не добавлен, свои/чужие профили не смешаны. Тест запускается в итоговом проходе.

## 6. Skeleton — commit6

- [x] 6.1 Привести AppShell skeleton кdesktop240 и mobile5+3 с теми же metrics; Header skeleton к40/44px targets и auth row. Завершение: skeleton aria-hidden и не содержит реальные protected actions, смена loading state не вызывает независимых offsets/remount providers. Не трогать auth/cache logic.

## 7. Height consumers и документы — commit7

- [x] 7.1 Только mechanical occupied-height интеграция в web/src/widgets/messenger/ui/Messenger.module.scss, pages/profile-id/ui/ProfileDetailsPage.module.scss и pages/profile-follows/ui/ProfileFollowsPage.module.scss; Settings Save использует AppFrame bottom reserve. Завершение: composer/scrollers учитывают новую bottom height/safe один раз, короткая высота допускает vertical scroll; компоновка экранов UI-04/05/07 не менялась. Обновить docs/{architecture,project-status,README}.md по факту, план отделён от приёмки.

## 8. Итоговый review и узкие проверки

- [x] 8.1 Один полный final review, при необходимости один независимый read-only reviewer для common CSS/admin isolation/auth presentation/geometry. Завершение: все findings одним списком владельцу с priority/source/proposal ДО fixes, без дублирования в карточке и review/fix циклов.
- [x] 8.2 Один итоговый route suite + scoped ESLint/Stylelint по diff. После review/согласованных fixes один web build и один admin build из-за общих CSS, сразу вне sandbox по UI-02 lesson. Завершение: результаты/ограничения в существующем docs/verification-history.md; ни отдельного typecheck/full suites/browser automation, ни повторов successful checks неизменённого кода.

## 9. Ручная приёмка, PR, merge

- [ ] 9.1 Подготовить актуальный runtime без формальных restart/backup; дать владельцу checklist: обе темы/360/768/1440/759/760/761/RTL, guest/auth/loading, все8пунктов/99+/selected/focus, popup языка/notifications, composer/Save/profile scrollers/safe-area, admin header/menu. Завершение: владелец подтверждает либо сообщает находки; неизвестные browser/iOS cases отмечены отдельно.
- [ ] 9.2 Открыть PR только после явного апрува, дать ссылку, UI-03 → «Проверка». Завершение: PR/статус реально применены без переноса подробных findings.
- [ ] 9.3 Merge только владельцем; после его сообщения и критериев UI-03 → «Завершено», не перепроверяя сообщённый merge.

## Workflow follow-up

- OpenSpec archive только после приёмки/merge и явного разрешения; UI-01/02 автоматически не архивировать. Следующая реализация — профиль UI-04 по согласованному порядку.

15.12: согласованные Stylelint fixes завершены, web runtime подготовлен. Полный admin build не прошёл из-за отсутствующего legacy API env; compile/TypeScript прошли. Владелец указал будущий REST; fake/temp GraphQL config не добавлять. Шаг9.1 остаётся открытым до ручного подтверждения, admin limitation явно передана владельцу.
