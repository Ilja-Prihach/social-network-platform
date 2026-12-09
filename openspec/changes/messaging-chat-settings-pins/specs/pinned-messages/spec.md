# Spec Delta

## Purpose

Общие закреплённые сообщения direct диалога с безопасной bounded навигацией.

## ADDED Requirements

### Requirement: Shared direct message pins
Любой участник direct SHALL закреплять и откреплять несколько доступных живых сообщений; повтор операции идемпотентен, peer видит тот же общий список через существующий realtime.
#### Scenario: Shared pin
- **WHEN** один участник закрепляет сообщение
- **THEN** оба видят его в bounded списке и могут открепить без нового bell notice

### Requirement: Pin visibility and lifecycle
Message pins SHALL сохранять актуальный текст, скрывать self-hidden source от читателя и очищаться при global delete. Личные hides не меняют pin peer.
#### Scenario: Hidden deleted or edited pin
- **WHEN** исходное сообщение меняется, скрывается у читателя либо удаляется для всех
- **THEN** pin показывает текущий текст либо исчезает согласно видимости, не раскрывая старое приватное содержимое

### Requirement: Bounded pin navigation
Pinned panel SHALL переходить к original через bounded context без потери compose draft и без подтверждения read от одного fetch.
#### Scenario: Old pinned original
- **WHEN** пользователь выбирает pin вне загруженной истории
- **THEN** original загружается ограниченным окном и выделяется одним явным jump, paging не возвращает к старому anchor
