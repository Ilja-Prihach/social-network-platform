# Design

## Context

Базаf221f51, feat/ui-settings-devices; PR52 merged сообщён владельцем, merge не проверялся. Исследованы task08, актуальная карточка и settings-devices-light-dark.png, DevicesSettingsPage/SCSS/content, useDevicesSessions/sessionViewModel и authApi session consumers. Общий frame5tabs UI07 уже оформлен.

Поток: localized settings/devices route → прежний server settings gate → DevicesSettingsPage/useMe → keyed DevicesList(userId) → useDevicesSessions → getSessions/terminateSessionByDeviceId/terminateAllSessions → same-origin Nest sessions. Query ['auth-sessions',userId], sameAccount(), 401/409 и invalidate refresh принадлежат hook. authApi адаптирует id→deviceId, mutation передаёт X-Session-Id. SessionViewModel фильтрует current из others, формирует title/unknown/date fallback. Всё перечисленное read-only.

## Goals / Non-Goals

Goals: композиция референса current/others, читабельные responsive cards, состояния и действия с прежней семантикой. Non-goals: новые endpoints/DTO/privacy rules, изменения session hooks/formatter/parser/retry/refresh, гео/fingerprinting, browser/device logos не подтверждённые данными, общий layout/navbar, backend/deps/env/infra/миграции. Не добавлять меню⋯ вместо настоящего действия без согласованного сценария.

## Decisions

1. Только DevicesSettingsPage.tsx/module.scss и devices-settings.content.ts: header с title22/intro14 и primary bulk справа, на узкой ширине action переносится ниже. Смысл «все другие»/onClick/disabled сохраняется. Новый intro объясняет назначение списка, прежний activityAccuracy не удаляется. Не сужать общий frame из UI07; available width100%/min-width0.
2. В прежнем success guard !isLoading&&!isError&&current: отдельный section current с h3, прежний badge текстом, затем section others с h3/count=filteredothers.length. Card title становится h4; article key/deviceId прежние. Current card без terminate, others с существующей явной кнопкой. Нет product-level online dot. Не менять hook ради отображения.
3. Desktop card grid: minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) auto; current без action-column. Card padding16/gap16/radius12/border и мягкая surface gradient из существующих UI01 tokens, current может иметь accent border/soft badge. Title14–16/meta13 с overflow-wrap:anywhere; metadata columns получают min-width0. До1024 или по local available-width container: строки metadata складываются, action остаётся достижимым; ≤640 карточки одной колонкой и wrap-safe actions. Native RTL logical properties, DOM=visual order. Не пытаться вместить длинные названия через ellipsis как единственный доступ к тексту.
4. Иконки необязательны: для IP/date допустимы existing calendar либо нейтральная inline SVG для IP; для устройства только нейтральная generic session illustration либо существующее надёжное представление. Не парсить UA повторно в UI ради декоративного классификатора, view-model/API read-only. Выбрать существующий symbol либо локальную нейтральную SVG, не менять shared sprite/API.
5. Empty others: новый текст в6локалях только в success guard приothers.length0; current остаётся видимым, disabled bulk прежний. Loading role=status, list/mutation errors role=alert с прежними условиями/сообщениями. Не добавлять Retry/new mutation/pre-confirm dialog, чтобы не менять момент запроса. Unknown formatters сохраняются, их данные не заменяются красивым mock.
6. Docs current-state: architecture/DECISIONS/project-status/README плюс verification-history. BFF не менять без API diff. Один independent итоговый read-only review нужен для риска случайного ослабления current/pending/account gates; findings единым пакетом до fixes. Узкие lint TSX/content/SCSS, strict OpenSpec/diffcheck, один web build после review/согласованных fixes. Backend suites/typecheck/full suites не нужны при read-only contracts; meaningful UI checks вручную без добавления зеркальных tests/новых DOMdeps.

## Risks / Trade-offs

- Широкие карточки/длинные title и IPv6: min-width0/wrapping и локальный breakpoint; не повторять сужение frame UI07.
- Success/error/empty guards и hook мутации чувствительны: preserve exact handlers/gates/current header; review полного diff.
- Screenshot содержит реальные IP/UA: без отдельной безопасной фикстуры не публиковать реальные значения/чужие устройства. Новые screenshots/браузерные действия только после явного разрешения; точный CGWindow capture возможен, blind keys запрещены. Source review/build не означают визуальную приёмку.
- Если требуется новый DTO/изменить обработчик ради макета, остановить затронутый код и пересогласовать этот change. Архитектурных решений, требующих нового backend, сейчас нет.

## Owner correction24.12

Владелец отклонил первоначальную визуальную оценку: текстовые карточки недостаточно близки к reference. Требуется отдельное уточнение плотности и иерархии identity/OS/metadata/icons без сужения общего frame и выдуманных геоданных. По явному указанию владельца activityAccuracy подсказка о погрешности до суток удаляется с экрана; это заменяет прежнее решение сохранять её. Серверный учёт и вывод lastActive остаются прежними.

Уточнение identity presentation: title от существующего toSessionTitle разделяется на имя и OS по его текущему формату, без нового UA parser или model/API изменений. Mobile/Desktop иллюстрации соответствуют уже сформированному title, unknown получает нейтральное окно. IP/date blocks и bulk logout icon оформлены локально; browser brand logos не выдумываются.
