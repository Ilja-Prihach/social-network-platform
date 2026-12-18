# Design

## Context

База `b94327a`, ветка `feat/ui-messenger`, UI-04/PR49 merged по сообщению владельца. Motivation и границы — proposal.md; требования — specs/web-messenger-presentation/spec.md. Просмотрен `messenger-desktop-light-dark.png`, адресно сверены task05/AUDIT/DEPENDENCIES и актуальная карточка. Изображения — моки, не доказательства runtime.

`MessengerPage` → Suspense → `Messenger` → me/realtime gate → `AuthenticatedMessenger`, keyed по actor. Он владеет conversationId/folder/search/creating и передаёт `ConversationPanel key={actor:id}`. В заголовке уже есть создание группы/папки/обновление, список содержит direct/group, settings, unread и даты. `ConversationPanel` связывает историю/ref, локальный поиск, jump, pins, composer, uploads, replies и VoiceRecorder. Player/menu/dialog components — смежные consumers общего SCSS. API/cache/controllers/providers не цель изменений.

Наблюдения исходников:
- Messenger.module.scss:1–55 — page с padding28/32 и shell min-height480/max980, sidebar30%/min240, высота с фиксированным вычитанием138px. :725–750 уже учитывает occupied-bottom на mobile, но с другим фиксированным вычитанием134px и min240.
- :66–80 и Messenger.tsx — один nowrap heading с четырьмя элементами, хотя минимальная ширина списка240px; длинные локализованные controls требуют wrapping.
- :676–723 уже переключает список/диалог при container≤720, `onBack` сохраняет hidden folder. Переключение нужно адаптировать к выбранной ширине панелей, а не создавать заново.
- :292–344 уже использует тему и вложенные overrides исходящей bubble после UI-01; :1190 `color-scheme: inherit`. Дублировать color migration или менять reference palette не требуется.
- MessageSearch имеет max-height48vh, метаданные с opacity; attachment_queue уже scrollable/max260. Voice errors располагаются абсолютно над recorder. Глобальный overflow на composer может их обрезать.

## Goals / Non-Goals

Предлагается presentation-only реализация на существующем дереве: без новых props/hooks/keys/providers и разделения большого SCSS по файлам ради этого этапа. Сохраняются текущие labels/handlers/refs, group/voice/media actions. Root/app layouts, shared packages/admin, API/auth/DTO/state/cache, новые зависимости/env/infra исключены. Caller-логика и recorder/player TSX остаются read-only. Любая необходимая функциональная правка сначала пересогласуется.

## Decisions

### 1. Available space and panel geometry

Предлагаемый baseline по референсу: page на всю ширину доступного slot без внешних полей и отдельной внешней карточки, shell без внешнего radius/shadow, desktop sidebar minmax(280px,320px) и minmax(0,1fr) для диалога. Контейнер≤800px показывает одну панель прежними selected/sidebar/back rules. CSS container query предпочтительнее viewport: sidebar UI-03 уже уменьшает доступную ширину.

Page получает доступную высоту через `100dvh - header-h - web-bottom-nav-occupied`, flex-column/min-height0; heading и connection-state занимают свою реальную высоту, shell — оставшееся место, без вычитаний138/134 и max980. Длинный title/banner не перекрывает содержимое. В коротком viewport внешняя page допускает вертикальную прокрутку минимально доступного shell; ориентир min-height320px. Значения — предложение геометрии, не измерения браузером. Не дублировать reserve нижней навигации и не менять её переменные.

Список сохраняет nav scroller; search/list heading не сжимаются до обрезанных controls. Thread сохраняет flex-column и history ref. Минимальный доступный участок истории96px; если header/search/composer больше панели, thread допускает вертикальную прокрутку содержимого как fallback. В обычной высоте прокручивается история, composer остаётся под ней в пределах панели. Не переносить history listener на window/thread и не делать composer fixed относительно viewport. Альтернатива с overflow-auto на всём composer отвергнута: она обрезает абсолютные recorder messages.

### 2. List, actions and search

Верх списка — компактный toolbar: существующее создание группы как icon button с прежними aria-label/title и MessageSearch в одной строке; ниже прежние heading/folder/refresh с wrapping. Все labels, disabled и callbacks сохраняются; новых фильтров нет. Ряды списка min-height72px, avatar44px, gap12, title14px и metadata12px; название/preview используют нынешний ellipsis с min-width0, unread/time не вытесняют actions. Selected использует web-accent-soft и видимую границу, unread — текущие accent/on-accent, focus — web-accent-text. Не превращать поисковик сообщений в поиск контактов и не добавлять фильтры из mock.

MessageSearch сохраняет props, query и callbacks. Отступы12px, поле min-height40px, результаты занимают доступную часть панели с собственной прокруткой; длинные heading/snippet переносятся или используют существующее preview truncation. Secondary metadata используют semantic text-secondary без дополнительного opacity, focus виден. Локальный поиск и список результатов проверяются как два consumers одного компонента.

### 3. Messages and composer

Входящие surface-raised/secondary без подчёркнутой рамки, исходящие accent/on-accent и уже согласованные nested overrides UI-01 сохраняются. Bubble radius14, padding8px12px, max-width min(80%,540px) с резервом40px для menu / calc(100% - 40px) compact, text14/line-height1.5, metadata12 inline после обычного текста; logical углы/выравнивание сохраняют визуальное направление RTL. Не заменять текущую палитру вычисленными новыми оттенками. Не терять различие pending/read receipts, selected reactions и voice progress.

Composer в нормальной высоте остаётся последним flex-child, controls min40px; базовый ввод однострочный (textarea rows1, ручной resize до120px сохранён), attach icon расположен рядом с textarea/record/send, очередь и ошибка файла занимают полную строку выше ввода; текст, attach/record/send и caption/error/reply обёртки имеют min-width0 и wrapping там, где он не ломает recorder gestures. Textarea сохраняет Enter/IME/resize/submit behavior. Queue сохраняет собственную прокрутку с ограничением max-height min(180px,25dvh), textarea max-height120px; небольшие экраны используют thread fallback, не скрытие controls. Voice controls остаются единым существующим компонентом, touch-action/handler order/active/locked state не меняются.

Message attachments, filenames, player320px и link preview380px ограничены available width100%/min-width0. Картинки/видео сохраняют пропорции и callbacks; preview URL/media loading/privacy не меняются. Portals, fixed message menus, dialog focus и recorder tooltips не оборачиваются в новые containing blocks/overflow clips.

### 4. Visual correction approved after screenshot

18.12 владелец явно разрешил screenshot/compare и затем согласовал пакет визуальных правок. Снимок `/private/tmp/ui05-current-messenger.png` содержит реальные локальные данные и в Git/доску не публикуется. Исходная реализация оставила прежнюю композицию: hero-like page heading, наружные поля, высокий list heading, metadata/menu отдельной строкой и attach над двухстрочной textarea. Lint/build/source review не подтверждали визуальное сходство.

Согласованное уточнение: сохранить title/subtitle/icon в компактной строке высотой около40–48px, без изменения глобального header UI-03; shell занимает всю ширину slot без внешних полей/карточки. Toolbar/list actions размещаются по предыдущему пункту. У входящих используется уже существующий surface-raised. Обычный текст bubble и metadata располагаются inline, rich content сохраняет свои блоки. Trigger меню32×32 без переноса символов выводится рядом с bubble у её нижнего края (bottom0), появляется при hover/focus-within/aria-expanded, а при hover:none остаётся видимым; резерв40px оставляет его внутри history. Menu portal и callbacks не меняются.

AttachmentComposer переносится внутрь composer_input как прежний компонент с теми же props/ref; его нейтральная div-обёртка display:contents, очередь и ошибка размещаются полными строками CSS grid. File input/button остаются прежними. Текст attach становится доступным именем/title и sr-only подписью при видимой paperclip icon. voice_mode скрывает attach/textarea/send теми же условиями, активный recorder занимает всю строку. Нет новых props или контролов. Pointer gestures/keyboard/send/queue/attempt/refs сохраняются.

Дополнение владельца18.12: реакции в компактных округлых плашках. Emoji17px, count12px/tabular, общий pill background/selected border вместо квадратного selected inset первого button. Оба действия — toggle reaction и просмотр участников — остаются отдельными нативными кнопками с прежними aria-label/callbacks; details24px с горизонтальным ⋯. Selected оформление применяется ко всей плашке через aria-pressed дочерней кнопки и существующие roles/reaction overrides, без изменения reaction state/API.

Дополнение владельца18.12 после просмотра: реакции вынесены из потока сообщения с нахлёстом на нижний край БЛИЖЕ К ЦЕНТРУ диалога — справа у входящих, слева у исходящих. Подложка и рамка убраны: emoji toggle + count/details как две прежние native buttons без отдельного ⋯. По следующему уточнению владельца одиночная реакция не показывает лишнюю1: виден только emoji, count/details выводится от2участников. Просмотр участников всегда доступен в существующем MessageMenu. По следующему явному указанию владельца подчёркивание полностью убрано: selected count выделяется accent/weight, emoji — лёгким масштабом1.1; aria-pressed сохранён. message_edge объединяет прежние реакции и MessageMenu: incoming end−36px, own start−36px/row-reverse, bottom−12px; menu margin-end12px сохраняет menu у нижнего края пузыря. Max-width calc(100% + 28px) ограничивает полосу размером пузыря с резервом внешнего menu, без дополнительных containers/cqw. Реакции не занимают строку тела, padding-bottom20px и row margin24px предотвращают пересечение с metadata/следующим сообщением. При множестве реакций strip прокручивается горизонтально с сохранением всех buttons. History DOM/ref/listeners и menu portal не меняются.

Владелец также попросил самостоятельно пересмотреть и внести UI/UX замечания диалога. В этот пакет входят прежнее замечание CSS shorthand позиции (эквивалентное inset-inline), монохромная paperclip icon вместо emoji, компактный native button счётчика прочтений в группах и hover affordance для menu trigger. Новых действий/запросов нет. Screenshot остаётся отложенным по последнему указанию владельца; source checks не означают визуальную приёмку.

Последнее поручение владельца: весь диалог в стиле Telegram, без подчёркивания реакций. Последнее уточнение владельца отменяет центрирование сообщений: rows full-width, входящие слева/исходящие справа; composer остаётся ограниченным760px. CSS-only пакет задаёт общую центральную ширину760px для composer/его reply/error; по последнему уточнению владельца строки сообщений занимают всю панель, incoming у левого/own у правого края, max bubble520px, мягкие bubbles radius16 без own outline, text15/1.45, timestamps11 и компактную peer header64. Page heading40/16 сохраняет текущие title/subtitle, global UI03 не меняется. Поле ввода radius18/current surface, send40 circular, mono attach secondary/hover accent. Только существующие palette roles и события; не добавляются Telegram-specific calls/stickers/gestures. Внешний визуальный ориентир дополнительно сверялся с официальным telegram.org/faq и blog/reactions-spoilers-translations; это не заявление pixel-identical clone. Runtime screenshot по-прежнему отложен.

### 5. States and documentation

Существующие welcome, gate, list/thread loading/error/empty, search и reconnect сообщения остаются в прежних условиях. Только выравнивание, spacing, surface/border и focus; не добавлять fake contacts/messages или новые lifecycle actions. Ненужных новых строк не вводить; если название существующего icon action требует доступного имени, использовать текущий dictionary, расширение в6языках отдельно показать до правки.

В реализации current-state документы обновляются в соответствующих шагах: architecture — рамка/scroll; DECISIONS — preservation; features/messaging, project-status и docs/README — итог и manual acceptance. BFF/API docs не переписываются без API изменений.

## Risks / Trade-offs

- 800px breakpoint/320px sidebar и высокий composer → ручная360/768/1440/короткий viewport, ограничение очереди и scroll fallback вместо обрезания.
- Большой общий SCSS → точечные hunks в существующих selectors, без форматирования/перемещения остального файла; review всех reverse consumers вложений/voice/group/dialog.
- History min-height/fallback scroll → не менять ref/handlers/keys; проверить раннюю историю, jump вне страницы и position после подгрузки.
- Исходящая bubble и вложенные роли → переиспользовать UI-01 corrections; проверить file/link/reaction/voice/error в обеих темах, RTL и фокус.
- Тема/reconnect/actor change → provider и cache read-only; ручная регрессия не заменяется успешным build.

## Migration Plan

Миграций/новых API/зависимостей нет. Пять focused commits после согласования, один итоговый review/findings packet до fixes, один scoped lint и один web build после review. Runtime не перезапускать без доказанной необходимости; сохранить API_URL и прежние локальные mail/VAPID/storage. Откат — возврат узких presentation hunks в рамках Git-разрешений, без удаления данных. Ручная приёмка/PR/merge отдельно.
