# Tasks — Web UI kit Implementation Plan

> **For agentic workers:** использовать superpowers:executing-plans для согласованных шагов; делегирование не требуется. Один канонический план здесь, без docs/superpowers/plans и дополнительных ledger.

**Goal:** привести существующие web-примитивы к референсам UI-02 и сохранить их сценарии/контракты.
**Architecture:** небольшие web geometry tokens поверх цветовых ролей UI-01; существующие контролы и два адресных icon consumers; native dialog внутри прежнего showModal API. Ни новой UI-библиотеки, ни нового provider.
**Tech Stack:** текущие Next/React/TypeScript/SCSS/Intlayer, npm; зависимости не меняются.
**Spec:** [design](design.md), [controls](specs/web-control-states/spec.md), [feedback](specs/web-dialog-feedback/spec.md).
**Card:** https://github.com/users/Ilja-Prihach/projects/2?pane=issue&itemId=339807916
**Branch:** feat/ui-kit от origin/main876bc19; краткий индекс текущего шага — tasks/todo.md.

## Global Constraints

Планирование отдельно от реализации. Геометрия40px/radius8px/dialog12px, native dialog и optional rightIconLabel предложены к согласованию до кода. Сохранить props/handlers/Intlayer/FSD и оба режима UI-01; никакой повторной миграции палитры. Shared packages/admin, layouts, backend/API/DTO/auth, .env/CI/infra и зависимости не менять. Tab без consumer — согласованное ограничение, showcase/подключение к settings links не создавать. Существующие user data и callbacks не подменять моками.

Группы1—8 — предполагаемые focused commits после разрешения Git-операций. Не копить правки нескольких контролов в один большой commit; при необходимости отдельно делить visual и semantic части группы. Проверка в описании шага — критерий завершения, не требование запускать lint/build на каждый commit. Компонентные README/локализация обновляются с соответствующим шагом, не в конце ради формальности.

## Review Focus

- Disabled href и native submit: нет вызова callback у disabled, обычная форма по-прежнему отправляется.
- Повторные label, ReactNode errors, readonly и правые icon actions: уникальные связи и локализованные имена, прежние значения и handlers.
- Select empty/dynamic options и disabled while open: корректный active option, нет ложного onChange; keyboard focus не теряется.
- Modal focus/callbacks: открытие из реального consumer, confirm/cancel/cross/Escape, один вызов и возврат фокуса; специальный messenger dialog не затронут.
-360px/RTL/long labels и два способа открытия календаря: нет перекрытий; Tab runtime limitation не скрыта.

## 1. Кнопки и общая геометрия — commit1

- [x] 1.1 Добавить shared/styles/tokens/controls.scss и импорт в globals.scss; применить согласованные размеры к shared/ui/Button/{Button.tsx,Button.module.scss}, сохранив text/sidebar variants и overrides. Исправить только disabled href activation, сохранив5variants/getLocalizedUrl/native props; убрать затронутый BTN debug log. Завершение: source contract сохранён; native submit и disabled href/callback включены в ручной checklist, focus/hover/active/disabled имеют явные стили и нет новой runtime зависимости. Согласованные geometry decisions записать в docs/DECISIONS.md в этом же commit.

## 2. Input и встроенные icon actions — commit2

- [x] 2.1 Обновить shared/ui/Input/{Input.tsx,Input.module.scss}: геометрия, text/focus/error/disabled, уникальный generated id с приоритетом explicit id и связанные invalid/error attributes. Добавить только optional rightIconLabel. Обновить features/auth/input-password/ui/InputPassword.tsx и pages/my-profile/settings/general-information/ui/date-of-birth/DateOfBirthField.tsx: смысловые названия правых кнопок из6locales в соответствующих *.content.ts. Завершение: экспорт InputProps совместим, value/onChange/readonly/dir сохранены; repeated labels/ReactNode error/password toggle/calendar/disabled прописаны в manual matrix. Никаких левых icon props про запас.

## 3. Textarea — commit3

- [x] 3.1 Обновить shared/ui/Textarea/{Textarea.tsx,Textarea.module.scss,README.md}: единая поверхность/радиус/состояния, сохранённые useId/helper/aria/native attrs; error выражен текстом и локализованным либо невербальным marker без CSS English Error:. Завершение: длинный helper/error переносится на360px, focus остаётся видимым при invalid, min-height/resizing/value сохраняются; README соответствует контракту.

## 4. Web Select — commit4

- [x] 4.1 Обновить только shared/ui/Select/{Select.tsx,Select.module.scss}: размеры, selected marker, active state, label/listbox ids и keyboard/focus. Сохранить props/options/onChange. Не менять packages/i18n-ui/select или LanguageSelect. Завершение: продуман/зафиксирован manual checklist initial selection/first option/empty/dynamic options/disabled/ArrowUp/Down/Enter/Space/Escape/Tab/click-outside; onChange только при выборе. Если для нетривиального keyboard transition нужен самостоятельный pure helper, добавить узкий node:test с empty/bounds/selected cases в этом же commit; не создавать DOM infrastructure или helper только ради теста.

## 5. DatePicker — commit5

- [x] 5.1 Обновить shared/ui/DatePicker/{DatePicker.tsx,DatePicker.module.scss,README.ru.md}: согласованная геометрия trigger/popup, viewport bounds, label/error binding и различимые today/range/selected/focus/disabled. Сохранить всю date arithmetic, locale/first weekday, range/single/presets/min/max и controlled open/renderTrigger=false. Завершение: DateOfBirthField с текстовым вводом и icon opening, а также существующий DatePickerPreview с trigger входят в manual matrix; исходная validation/model не менялась. README описывает актуальные клавиши/границы popup.

## 6. Tab — commit6

- [x] 6.1 Обновить shared/ui/Tab/{Tab.tsx,Tab.module.scss,README.md}: typography/underline/focus/disabled и tabs_container class binding; type=button без изменения public props/activation. Завершение: selected underline не исчезает на focus, native disabled сохранён, нет нового router/panel API. В README прямо указать отсутствие живого consumer и ограничение runtime verification; настройки не подключать искусственно.

## 7. Глобальный ModalWindow — commit7

- [x] 7.1 После согласования native dialog обновить shared/ui/ModalWindow/{ModalWindow.tsx,ModalWindow.module.scss}; создать colocated modal.content.ts для default/close accessible labels6locales. Сохранить showModal options/callbacks и AppShell mount. Native close до удаления DOM, cleanup binding, header/description/actions/backdrop/viewport. Завершение: ручные сценарии sign-out confirm/cancel, avatar delete/cancel, password reset dialog, cross/Escape/focus return; callback вызывается только своим действием и один раз. Не менять messenger MessageDialog и специальные overlays; фактическое архитектурное решение описать в docs/architecture.md.

## 8. Alert и завершение интеграции — commit8

- [x] 8.1 Обновить shared/ui/Alert/{Alert.tsx,Alert.module.scss}; добавить colocated alert.content.ts для именованного закрытия6locales. Сохранить showAlert и4сек/variants; сделать текст/status marker/close доступными, ширину/перенос подходящими360px. Завершение: manual checklist для success/error/notification и AvatarUploadModal alertStyles consumer; нет новой очереди/timer framework. Обновить docs/project-status.md/docs/README.md по факту, отделяя готовый код от review/приёмки.

## 9. Один итоговый проход

- [x] 9.1 Полный review готового diff, при необходимости один независимый read-only reviewer для конкретного риска modal lifecycle/keyboard contracts. Завершение: единый список всех находок с приоритетом/источником/исправлением показан владельцу ДО правок; никаких review/fix циклов и дублирования findings в карточке.
- [x] 9.2 Один scoped ESLint/Stylelint по фактическому diff и tests только для реально изменённой логики. После согласованных fixes один web production build из-за изменений общих TSX/modal semantics; не добавлять второй typecheck/admin build/full suites. Завершение: результаты/ограничения в существующем docs/verification-history.md; успешные UI-01 checks не повторены без новой причины, после исправлений повторены только затронутые проверки.

## 10. Ручная приёмка, PR и merge

- [ ] 10.1 Подготовить актуальный web runtime без ненужных restart/backup; дать владельцу checklist: обе темы/360/768/1440/RTL/long Russian; реальные Button/Input/Select/DatePicker/Textarea формы; native submit/disabled href/password/calendar; select keyboard; modal confirm/cancel/cross/Escape/focus; Alert long text/close. Завершение: владелец подтверждает результат либо даёт находки; Tab runtime limitation явно сохранена, browser automation/screenshots агентом не запускаются.
- [ ] 10.2 Открыть PR только после явного разрешения, дать ссылку и перевести UI-02 в «Проверка». Завершение: PR создан и статус применён; подробные findings в карточку не перенесены.
- [ ] 10.3 Merge выполняет владелец; закрыть карточку только после его сообщения о merge и подтверждения критериев. Завершение: «Завершено» применено без повторной проверки сообщённого merge.

## Workflow follow-up

- OpenSpec archive — только после приёмки/merge и явного разрешения; UI-01 автоматически не архивировать. Следующая реализация — UI-03 после merge UI-02.

14.12: четыре findings исправлены по разрешению владельца; source/lint/build доказательства — docs/verification-history.md. Web runtime подготовлен (dev сохранён, HTTP200), шаг10.1 остаётся открытым до ручного подтверждения. Подробные findings в карточку не дублировать.
