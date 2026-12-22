# Событийный API OphxEditor

[English version](./events.en.md)

## Обзор

Событийный API позволяет приложению реагировать на изменение состояния
редактора, не обращаясь к внутреннему инстансу Tiptap. Он не привязан к
фреймворку: работает одинаково в обычном JavaScript, React, Vue и в десктопном
WebView.

API версионируется: `apiVersion: 1` (`OPHX_API_VERSION`). Это не связано с
`OPHX_SPEC_VERSION` (`'0.4.7'`) — версией по умолчанию для новых архивов `.ophx`.

Все payload — JSON-сериализуемы и никогда не содержат экземпляры `OphxEditor`,
Tiptap `Editor` или `Error`.

## Подписка

```ts
const editor = new OphxEditor({ element })

// Subscribe; returns an unsubscribe function.
const unsubscribe = editor.on('change', (payload) => {
  console.log(payload.revision, payload.origin, payload.dirty)
})

// One-off subscription.
editor.once('ready', ({ apiVersion }) => console.log('ready', apiVersion))

// Unsubscribe (idempotent — calling it again is a no-op).
unsubscribe()
// or
editor.off('change', handler)
```

- `on(event, handler)` возвращает функцию `Unsubscribe`. Повторная регистрация
  того же обработчика игнорируется.
- `off(event, handler)` идемпотентен; вызов для уже удалённого обработчика не
  бросает ошибку.
- `once(event, handler)` удаляет обработчик после первого вызова.
- После `destroy()` все подписки очищаются.
- Модель изолирована по экземплярам: два редактора на странице не получают
  события друг друга.

## События

### `ready`

Срабатывает один раз после полной инициализации редактора.

```ts
editor.on('ready', ({ apiVersion }) => {
  console.log('editor ready, api version', apiVersion)
})
```

Payload: `{ apiVersion: number }`.

Если подписаться после того, как `ready` уже сработало, обработчик вызывается
асинхронно (через `queueMicrotask`).

### `change`

Срабатывает при каждом изменении документа.

```ts
editor.on('change', ({ revision, origin, dirty }) => {
  console.log('change', revision, origin, dirty)
})
```

Payload: `{ revision: number, origin: 'user' | 'api' | 'undo' | 'redo', dirty: boolean }`.

- `revision` увеличивается при каждом изменении содержимого.
- `origin` — `'user'` для ввода/вставки/удаления/форматирования, `'undo'`/`'redo'`
  для методов-обёрток `undo()`/`redo()`, `'api'` для
  `setContent(content, { emitUpdate: true })`.
- `dirty` — есть ли несохранённые изменения.
- HTML и JSON не передаются.
- `setContent()` без `emitUpdate` не эмитит `change`.
- `loadOphx()` эмитит `documentLoaded`, а не `change`.

### `dirtyChange`

Срабатывает только при смене состояния dirty (не на каждый символ).

```ts
editor.on('dirtyChange', ({ dirty }) => console.log('dirty', dirty))
```

Payload: `{ dirty: boolean }`. `dirty = revision !== savedRevision`.

### `modeChange`

Во время чтения файла `isLoading` равно `true`, а `mode` временно равен `view`. Временная блокировка не вызывает `modeChange`. При ошибке восстанавливается предыдущий режим. Из режима редактирования шаблон открывается в `fill`, следующий обычный файл — в `edit`. Библиотека сохраняет явно заданные приложением ограничения `view` и `fill`. Вызов `setMode()` во время чтения применяется после завершения загрузки.

Срабатывает, когда режим реально меняется.

```ts
editor.on('modeChange', ({ mode, previousMode, origin }) => {
  console.log('mode', previousMode, '→', mode, origin)
})
```

Payload: `{ mode, previousMode, origin: 'user' | 'api' | 'document' }`.

`origin` равен `'document'`, когда режим меняется автоматически при открытии
документа (шаблон переключается в `fill`). Без смены режима событие не
эмитится.

### `saveRequest`

Срабатывает, когда приложению следует сохранить документ.

```ts
editor.on('saveRequest', ({ origin }) => console.log('save requested', origin))
editor.requestSave('toolbar')
```

Payload: `{ origin: 'shortcut' | 'toolbar' | 'api' }`.

`Ctrl+S` / `Cmd+S` при фокусе в редакторе вызывает `preventDefault()` (диалог
сохранения браузера не открывается) и эмитит `saveRequest` с
`origin: 'shortcut'`. Сам редактор ничего не сохраняет.

### `documentLoaded`

Срабатывает после успешного `loadOphx()`.

```ts
editor.on('documentLoaded', ({ title, filename, mode, fieldsCount }) => {
  console.log('loaded', title, filename, mode, fieldsCount)
})
```

Payload: `{ title?: string, filename?: string, mode, fieldsCount: number }`.

После успешной загрузки документ не считается изменённым (`dirty === false`).

### `fieldChange`

Срабатывает при изменении значения поля шаблона.

```ts
editor.on('fieldChange', ({ id, label, required, value, valid }) => {
  console.log('field', id, value, valid)
})
```

Payload: `{ id, label?, required, value, valid }`. `fieldChange` всегда
сопровождается `change`.

### `validityChange`

Срабатывает при изменении общей валидности или списка незаполненных
обязательных полей.

```ts
editor.on('validityChange', ({ valid, missingRequired }) => {
  console.log('valid', valid, missingRequired)
})
```

Payload: `{ valid: boolean, missingRequired: Array<{ id, label? }> }`. Повторно
без изменения состояния не эмитится.

### `historyChange`

При полной замене документа через `setContent()`, `clearContent()`, `loadOphx()` или `loadOphxBytes()` история отмены и повтора очищается независимо от `emitUpdate`.

Срабатывает при изменении доступности отмены/повтора.

```ts
editor.on('historyChange', ({ canUndo, canRedo }) => {
  console.log('history', canUndo, canRedo)
})
```

Payload: `{ canUndo: boolean, canRedo: boolean }`.

### `error`

Срабатывает при ошибке операции. Объект `Error` и стек не передаются.

```ts
editor.on('error', ({ operation, code, message }) => {
  console.error(operation, code, message)
})
```

Payload: `{ operation: 'load' | 'export' | 'image' | 'runtime', code, message }`.

Операция по-прежнему бросает исключение для обратной совместимости.

### `destroyed`

Срабатывает последним событием при вызове `destroy()`. Payload отсутствует.

```ts
editor.on('destroyed', () => console.log('destroyed'))
```

## Свойства и методы

- `isDirty: boolean` — есть ли у документа несохранённые изменения.
- `currentRevision` — номер ревизии в текущем экземпляре. Замена документа также меняет номер.
- `markSaved(revision?)` сбрасывает `isDirty`, только если ревизия всё ещё текущая. Без аргумента подтверждает текущую ревизию. Экспорт сам по себе ничего не записывает.
- `requestSave(origin = 'api'): void` — эмитит `saveRequest`.

Если во время чтения архива изменилась ревизия документа, `loadOphx()` и `loadOphxBytes()` отменяют замену и отклоняют промис с `name === "AbortError"` и `reason === "documentChanged"`. Текст, метаданные и история остаются в редакторе. События `documentLoaded` и `error` не отправляются. Предложите сохранить правки перед повторным открытием. Изменения, сделанные до начала загрузки, приложение проверяет самостоятельно.

Если до окончания загрузки вызвать `loadOphx()`, `loadOphxBytes()`, `setContent()` или `destroy()`, результат предыдущей загрузки не применяется. При завершении чтения такого архива промис отклоняется с `AbortError`. Для записи одного файла выполняйте запросы последовательно. Проверка ревизии защищает индикатор изменений в редакторе, а порядок записи контролирует приложение.

## Полный пример

```ts
const editor = new OphxEditor({ element })

editor.on('ready', ({ apiVersion }) => console.log('ready', apiVersion))
editor.on('change', ({ revision, dirty }) => console.log('changed', revision, dirty))
editor.on('saveRequest', async ({ origin }) => {
  const revision = editor.currentRevision
  const bytes = await editor.saveOphxBytes()
  await upload(bytes) // Resolve only after the host has written the archive.
  editor.markSaved(revision)
})

// load → edit → save
await editor.loadOphxBytes(await file.arrayBuffer(), file.name)
editor.editor.commands.insertContent('Hello')
editor.requestSave('toolbar')
```

## Обратная совместимость

Существующая опция `onUpdate` продолжает работать как раньше. Новым интеграциям
следует использовать `on('change', ...)`; оба механизма независимы.

## Ограничения

- При ошибке обработки изображения редактор отправляет `error` с `operation: 'image'`. Код `IMAGE_PASTE_FAILED` означает сбой вставки из буфера, а `IMAGE_DROP_FAILED` — сбой при перетаскивании.
- Во встроенном тулбаре нет кнопки сохранения; приложение само вызывает
  `requestSave('toolbar')` из своей кнопки.
- `origin: 'undo'` / `'redo'` определяется только через методы-обёртки
  `undo()` / `redo()`; прямой вызов `editor.editor.commands.undo()` даст
  `origin: 'user'`.

## Что не входит в этап

`selectionChange`, `focus`/`blur`, `fieldFocus`/`fieldBlur`, `linkClick`,
события изображений и `documentExported` не входят в этот этап.

## Changelog / Изменения

- Добавлен событийный API (`apiVersion: 1`): `ready`, `change`, `dirtyChange`,
  `modeChange`, `saveRequest`, `documentLoaded`, `fieldChange`,
  `validityChange`, `historyChange`, `error`, `destroyed`.
- Добавлены `on`, `off`, `once`, `isDirty`, `markSaved()`, `requestSave()`.
- `onUpdate` сохранён для обратной совместимости.

