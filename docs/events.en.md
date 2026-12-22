# OphxEditor event API

[Русская версия](./events.ru.md)

## Overview

The event API lets the host application react to editor state changes without
reaching into the underlying Tiptap instance. It is framework-agnostic: it works
the same in plain JavaScript, React, Vue, and a desktop WebView.

The API is versioned: `apiVersion: 1` (`OPHX_API_VERSION`). This is unrelated to
`OPHX_SPEC_VERSION` (`'0.4.7'`), the default version for new `.ophx` archives.

All event payloads are JSON-serializable and never contain `OphxEditor`, Tiptap
`Editor`, or `Error` instances.

## Subscribing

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

- `on(event, handler)` returns an `Unsubscribe` function. Registering the same
  handler twice is ignored.
- `off(event, handler)` is idempotent; calling it for an already-removed handler
  does not throw.
- `once(event, handler)` removes the handler after the first call.
- After `destroy()` all subscriptions are cleared.
- The model is per-instance: two editors on a page never receive each other's
  events.

## Events

### `ready`

Fired once after the editor is fully initialized.

```ts
editor.on('ready', ({ apiVersion }) => {
  console.log('editor ready, api version', apiVersion)
})
```

Payload: `{ apiVersion: number }`.

If you subscribe after `ready` has already fired, the handler is called
asynchronously (via `queueMicrotask`).

### `change`

Fired on every document change.

```ts
editor.on('change', ({ revision, origin, dirty }) => {
  console.log('change', revision, origin, dirty)
})
```

Payload: `{ revision: number, origin: 'user' | 'api' | 'undo' | 'redo', dirty: boolean }`.

- `revision` increments on every content change.
- `origin` is `'user'` for typing/paste/delete/formatting, `'undo'`/`'redo'` for
  the wrapper methods `undo()`/`redo()`, and `'api'` for
  `setContent(content, { emitUpdate: true })`.
- `dirty` is whether the document has unsaved changes.
- HTML and JSON are not included.
- `setContent()` without `emitUpdate` does not emit `change`.
- `loadOphx()` emits `documentLoaded`, not `change`.

### `dirtyChange`

Fired only when the dirty state changes (not on every keystroke).

```ts
editor.on('dirtyChange', ({ dirty }) => console.log('dirty', dirty))
```

Payload: `{ dirty: boolean }`. `dirty = revision !== savedRevision`.

### `modeChange`

During import, `isLoading` is true and `mode` temporarily reads `view` without emitting `modeChange`. A failed import restores the previous mode. From edit mode, a template selects `fill` and the next ordinary file restores `edit`. Explicit host restrictions (`view` or `fill`) persist. A `setMode()` request during import takes effect when the load finishes.

Fired when the mode actually changes.

```ts
editor.on('modeChange', ({ mode, previousMode, origin }) => {
  console.log('mode', previousMode, '→', mode, origin)
})
```

Payload: `{ mode, previousMode, origin: 'user' | 'api' | 'document' }`.

`origin` is `'document'` when the mode switches automatically on document open
(a template switches to `fill`). No event is emitted when the mode is unchanged.

### `saveRequest`

Fired when the host application should save.

```ts
editor.on('saveRequest', ({ origin }) => console.log('save requested', origin))
editor.requestSave('toolbar')
```

Payload: `{ origin: 'shortcut' | 'toolbar' | 'api' }`.

`Ctrl+S` / `Cmd+S` while the editor is focused calls `preventDefault()` (the
browser save dialog does not open) and emits `saveRequest` with
`origin: 'shortcut'`. The editor itself never saves.

### `documentLoaded`

Fired after `loadOphx()` succeeds.

```ts
editor.on('documentLoaded', ({ title, filename, mode, fieldsCount }) => {
  console.log('loaded', title, filename, mode, fieldsCount)
})
```

Payload: `{ title?: string, filename?: string, mode, fieldsCount: number }`.

After a successful load the document is not dirty (`dirty === false`).

### `fieldChange`

Fired when a template field's value changes.

```ts
editor.on('fieldChange', ({ id, label, required, value, valid }) => {
  console.log('field', id, value, valid)
})
```

Payload: `{ id, label?, required, value, valid }`. A `fieldChange` is always
accompanied by a `change`.

### `validityChange`

Fired when overall validity or the list of missing required fields changes.

```ts
editor.on('validityChange', ({ valid, missingRequired }) => {
  console.log('valid', valid, missingRequired)
})
```

Payload: `{ valid: boolean, missingRequired: Array<{ id, label? }> }`. Not
emitted again when nothing changes.

### `historyChange`

Replacing the document with `setContent()`, `clearContent()`, `loadOphx()` or `loadOphxBytes()` clears undo and redo history regardless of `emitUpdate`.

Fired when undo/redo availability changes.

```ts
editor.on('historyChange', ({ canUndo, canRedo }) => {
  console.log('history', canUndo, canRedo)
})
```

Payload: `{ canUndo: boolean, canRedo: boolean }`.

### `error`

Fired when an operation fails. The `Error` object and stack are not passed.

```ts
editor.on('error', ({ operation, code, message }) => {
  console.error(operation, code, message)
})
```

Payload: `{ operation: 'load' | 'export' | 'image' | 'runtime', code, message }`.

The operation still throws for backward compatibility.

### `destroyed`

Fired as the last event when `destroy()` is called. No payload.

```ts
editor.on('destroyed', () => console.log('destroyed'))
```

## Properties and methods

- `isDirty: boolean` — whether the document has unsaved changes.
- `currentRevision` is local to the editor instance. Replacing the document also advances it.
- `markSaved(revision?)` clears `isDirty` only if the revision is still current. Without an argument it acknowledges the current revision. Exporting alone does not persist data.
- `requestSave(origin = 'api'): void` — emits `saveRequest`.

If the document revision changes while reading an archive, `loadOphx()` and `loadOphxBytes()` reject with `name === "AbortError"` and `reason === "documentChanged"`. The editor keeps the current content, metadata and history and emits neither `documentLoaded` nor `error`. Offer to save edits before retrying. The host remains responsible for checking unsaved changes before starting a load.

Calling `loadOphx()`, `loadOphxBytes()`, `setContent()` or `destroy()` supersedes a pending load. When parsing succeeds, the superseded promise rejects with `AbortError`. Serialize writes to the same file in the host. Revision checks protect the dirty indicator while the host controls write order.

## Full example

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

## Backward compatibility

The existing `onUpdate` option keeps working as before. New integrations should
use `on('change', ...)`; both are independent.

## Limitations

- Image processing failures emit `error` with `operation: 'image'` and code `IMAGE_PASTE_FAILED` for clipboard paste or `IMAGE_DROP_FAILED` for drag and drop.
- The built-in toolbar has no save button; the host app calls
  `requestSave('toolbar')` from its own button.
- `origin: 'undo'` / `'redo'` is detected only through the wrapper methods
  `undo()` / `redo()`; calling `editor.editor.commands.undo()` directly yields
  `origin: 'user'`.

## Out of scope

`selectionChange`, `focus`/`blur`, `fieldFocus`/`fieldBlur`, `linkClick`, image
events, and `documentExported` are not part of this stage.

## Changelog

- Added the event API (`apiVersion: 1`): `ready`, `change`, `dirtyChange`,
  `modeChange`, `saveRequest`, `documentLoaded`, `fieldChange`,
  `validityChange`, `historyChange`, `error`, `destroyed`.
- Added `on`, `off`, `once`, `isDirty`, `markSaved()`, `requestSave()`.
- `onUpdate` remains backward compatible.

