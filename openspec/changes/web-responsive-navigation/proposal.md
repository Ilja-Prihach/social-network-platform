# Proposal

## Why

После merge UI-02/PR47 по сообщению владельца начинаем UI-03 на origin/main806210a. Header имеет фиксированные60px боковые отступы без адаптивности, sidebar хранит220/280px и734px отдельно, мобильная панель прокручивается по горизонтали. Sidebar сравнивает pathname с нелокализованным href, поэтому выбранность неверна в locale routes и после redirect /my-profile на собственный /profile/:id. Требуется восстановить согласованное оформление оболочки и доступность всех существующих действий на360/768/1440px.

## What Changes

- Шапка/меню по theme-screens.png и design-overview-mobile-desktop.png, используя темы UI-01 и контролы UI-02. Сохранить logo, язык, тему, уведомления, auth actions,7переходов меню, unread badge и выход.
- Владелец согласовал мобильную нижнюю панель5+3 в два ряда при≤760px, без скрытых пунктов/горизонтального скролла. Safe-area и согласованный резерв контента/composer сохраняются.
- Web-маркер оболочки и единые CSS metrics: sidebar240px desktop, header72px (mobile guest auth row124px), bottom nav144px плюс safe-area. Общие layout/i18n CSS получают только web-scoped ветки; admin сохраняет прежний DOM/API/оформление.
- Локализованная выбранность с boundary matching, вложенными маршрутами и собственным profileId; aria-current и независимые selected/focus states.
- Compact язык/тема и viewport-bounded notifications на узком экране; skeleton той же геометрии, без изменения auth/cache/realtime lifecycle.
- Только необходимые поправки occupied-height в Messenger/ProfileDetails/ProfileFollows; компоновка этих экранов не редизайнится.

## Capabilities

### New Capabilities

- `web-shell-layout`: responsive shell, mobile5+3, safe-area/offsets, utilities и изоляция admin.
- `web-navigation-state`: маршруты/выбранность/auth-loading и сохранение действующих переходов.

### Modified Capabilities

Опубликованных specs нет; темы UI-01 и контролы UI-02 сохраняются без изменения их требований. Предыдущие changes автоматически не архивировать.

## Impact

AppShell presentation wrapper/styles; Header/Sidebar и их SCSS; три CSS общих layout shells; два CSS common language/select; ThemeSwitcher/notifications presentation; узкий route helper/tests; три occupied-height consumers. Public API shared packages не расширяется. Root/locale layouts, API/DTO/backend/auth/session/cache/providers, dependencies, .env/CI/infra и новые макетные search/avatar/actions вне scope.

Ветка feat/ui-navigation создана от актуального origin/main806210a. Карточка UI-03: https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807918. Владелец отдельно разрешил после составления плана сразу начать реализацию; повторное подтверждение плана не требуется. Исправления итоговых findings и PR остаются отдельными согласованиями.
