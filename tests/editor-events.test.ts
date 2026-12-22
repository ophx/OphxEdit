import { afterEach, describe, expect, it, vi } from 'vitest'
import { OPHX_API_VERSION, OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

function docHtml(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title></head><body>${body}</body></html>`
}

function ophx20(body: string): Promise<Blob> {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: docHtml(body) },
  ])
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

const editors: OphxEditor[] = []

function createEditor(): OphxEditor {
  const element = document.createElement('div')
  document.body.appendChild(element)
  const editor = new OphxEditor({ element })
  editors.push(editor)
  return editor
}

afterEach(() => {
  for (const editor of editors) editor.destroy()
  editors.length = 0
  document.body.innerHTML = ''
  localStorage.clear()
})

it('leaves storage to the host even when a legacy mode key is supplied', async () => {
  localStorage.setItem('ophx-editor-editable', 'view')
  const read = vi.spyOn(Storage.prototype, 'getItem')
  const write = vi.spyOn(Storage.prototype, 'setItem')
  try {
    const editor = createEditor()
    expect(editor.mode).toBe('edit')
    editor.setMode('view')
    const second = new OphxEditor({ element: document.createElement('div'), mode: 'fill', editableStorageKey: 'legacy' })
    editors.push(second)
    expect(second.mode).toBe('fill')
    second.setMode('edit')
    await second.loadOphx(await ophx20('<p>Example</p>'))
    second.editor.commands.insertContent('Text')
    await second.saveOphx()
    expect(read).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
  } finally {
    read.mockRestore()
    write.mockRestore()
  }
})

describe('OphxEditor event model', () => {
  it('emits ready with apiVersion', async () => {
    const editor = createEditor()
    const events: Array<{ apiVersion: number }> = []
    editor.on('ready', (payload) => events.push(payload))
    await flush()
    expect(events).toEqual([{ apiVersion: OPHX_API_VERSION }])
  })

  it('calls a late ready subscriber asynchronously', async () => {
    const editor = createEditor()
    await flush()
    let calls = 0
    editor.on('ready', () => { calls += 1 })
    expect(calls).toBe(0)
    await flush()
    expect(calls).toBe(1)
  })

  it('cancels late ready notifications on unsubscribe, off and destruction', async () => {
    const editor = createEditor()
    await flush()
    const cancelled = vi.fn()
    const removed = vi.fn()
    const late = vi.fn()
    editor.on('ready', cancelled)()
    editor.on('ready', removed)
    editor.off('ready', removed)
    editor.on('ready', late)
    editor.on('ready', late)
    await flush()
    expect(cancelled).not.toHaveBeenCalled()
    expect(removed).not.toHaveBeenCalled()
    expect(late).toHaveBeenCalledOnce()
    editor.once('ready', late)
    editor.destroy()
    editor.on('ready', late)
    await flush()
    expect(late).toHaveBeenCalledOnce()
  })

  it('allows destruction from a destroyed listener without re-entering cleanup', () => {
    const editor = createEditor()
    const save = vi.fn()
    editor.on('saveRequest', save)
    const destroyed = vi.fn(() => {
      editor.requestSave()
      editor.destroy()
    })
    editor.on('destroyed', destroyed)
    editor.destroy()
    expect(save).not.toHaveBeenCalled()
    expect(destroyed).toHaveBeenCalledOnce()
  })

  it('on/off/once and unsubscribe', () => {
    const editor = createEditor()
    let calls = 0
    const handler = () => { calls += 1 }
    const unsubscribe = editor.on('change', handler)
    editor.on('change', handler) // duplicate registration is ignored
    editor.editor.commands.insertContent('a')
    expect(calls).toBe(1)
    unsubscribe()
    editor.editor.commands.insertContent('b')
    expect(calls).toBe(1)

    let onceCalls = 0
    editor.once('change', () => { onceCalls += 1 })
    editor.editor.commands.insertContent('c')
    editor.editor.commands.insertContent('d')
    expect(onceCalls).toBe(1)
  })

  it('emits change with origin=user on user input', () => {
    const editor = createEditor()
    const events: Array<{ origin: string; revision: number; dirty: boolean }> = []
    editor.on('change', (payload) => events.push(payload))
    editor.editor.commands.insertContent('Hello')
    expect(events).toEqual([{ origin: 'user', revision: 1, dirty: true }])
    expect(editor.isDirty).toBe(true)
  })

  it('setContent() without emitUpdate does not emit change', () => {
    const editor = createEditor()
    const events: unknown[] = []
    editor.on('change', (payload) => events.push(payload))
    editor.setContent('<p>New</p>')
    expect(events).toEqual([])
  })

  it('setContent({ emitUpdate: true }) emits change with origin=api', () => {
    const editor = createEditor()
    const events: Array<{ origin: string; revision: number; dirty: boolean }> = []
    editor.on('change', (payload) => events.push(payload))
    editor.setContent('<p>New</p>', { emitUpdate: true })
    expect(events).toEqual([{ origin: 'api', revision: 1, dirty: true }])
  })

  it('loadOphx emits documentLoaded and resets dirty', async () => {
    const editor = createEditor()
    editor.editor.commands.insertContent('x')
    expect(editor.isDirty).toBe(true)
    const events: Array<{ mode: string; fieldsCount: number }> = []
    editor.on('documentLoaded', (payload) => events.push(payload))
    await editor.loadOphx(toOphxFile(await ophx20('<p>Loaded</p>'), 'a.ophx'))
    expect(events.length).toBe(1)
    expect(events[0]).toMatchObject({ mode: 'edit', fieldsCount: 0 })
    expect(editor.isDirty).toBe(false)
  })

  it('emits error and not documentLoaded on load failure', async () => {
    const editor = createEditor()
    const errors: Array<{ operation: string; code: string }> = []
    const loaded: unknown[] = []
    editor.on('error', (payload) => errors.push(payload))
    editor.on('documentLoaded', (payload) => loaded.push(payload))
    const bad = await ophx20('<article><p>Bad</p></article>')
    await expect(editor.loadOphx(toOphxFile(bad, 'a.ophx'))).rejects.toThrow(/article/)
    expect(errors.length).toBe(1)
    expect(errors[0]).toMatchObject({ operation: 'load', code: 'LOAD_FAILED' })
    expect(loaded).toEqual([])
  })

  it('emits modeChange on setMode', () => {
    const editor = createEditor()
    const events: Array<{ mode: string; previousMode: string; origin: string }> = []
    editor.on('modeChange', (payload) => events.push(payload))
    editor.setMode('view', 'api')
    expect(events).toEqual([{ mode: 'view', previousMode: 'edit', origin: 'api' }])
  })

  it('emits fieldChange when a field value changes', async () => {
    const editor = createEditor()
    const field = '<p><span class="ophx-field" contenteditable="true" data-ophx-field="name">Иван</span></p>'
    await editor.loadOphx(toOphxFile(await ophx20(field), 'a.ophx'))
    const events: Array<{ id: string; value: string; valid: boolean }> = []
    editor.on('fieldChange', (payload) => events.push(payload))
    editor.setContent('<p><span class="ophx-field" contenteditable="true" data-ophx-field="name">Пётр</span></p>', { emitUpdate: true })
    expect(events.length).toBe(1)
    expect(events[0]).toMatchObject({ id: 'name', value: 'Пётр', valid: true })
  })

  it('emits validityChange only when validity changes', async () => {
    const editor = createEditor()
    const field = '<p><span class="ophx-field" contenteditable="true" data-ophx-field="name" data-ophx-required="true"></span></p>'
    await editor.loadOphx(toOphxFile(await ophx20(field), 'a.ophx'))
    const events: Array<{ valid: boolean; missingRequired: unknown[] }> = []
    editor.on('validityChange', (payload) => events.push(payload))

    editor.setContent('<p><span class="ophx-field" contenteditable="true" data-ophx-field="name" data-ophx-required="true">Иван</span></p>', { emitUpdate: true })
    expect(events.length).toBe(1)
    expect(events[0]).toMatchObject({ valid: true, missingRequired: [] })

    editor.setContent('<p><span class="ophx-field" contenteditable="true" data-ophx-field="name" data-ophx-required="true">Пётр</span></p>', { emitUpdate: true })
    expect(events.length).toBe(1)
  })

  it('emits saveRequest on Ctrl+S and prevents default', () => {
    const editor = createEditor()
    const events: Array<{ origin: string }> = []
    editor.on('saveRequest', (payload) => events.push(payload))
    const event = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })
    editor.editor.view.dom.dispatchEvent(event)
    expect(events).toEqual([{ origin: 'shortcut' }])
    expect(event.defaultPrevented).toBe(true)
  })

  it('requestSave() emits saveRequest with origin', () => {
    const editor = createEditor()
    const events: Array<{ origin: string }> = []
    editor.on('saveRequest', (payload) => events.push(payload))
    editor.requestSave('toolbar')
    expect(events).toEqual([{ origin: 'toolbar' }])
  })

  it('markSaved() resets dirty and emits dirtyChange', () => {
    const editor = createEditor()
    editor.editor.commands.insertContent('x')
    const events: Array<{ dirty: boolean }> = []
    editor.on('dirtyChange', (payload) => events.push(payload))
    editor.markSaved()
    expect(editor.isDirty).toBe(false)
    expect(events[events.length - 1]).toEqual({ dirty: false })
  })

  it('emits destroyed and ignores emits after destroy', () => {
    const editor = createEditor()
    let destroyed = 0
    let saves = 0
    editor.on('destroyed', () => { destroyed += 1 })
    editor.on('saveRequest', () => { saves += 1 })
    editor.destroy()
    editor.destroy()
    editor.requestSave('api')
    expect(destroyed).toBe(1)
    expect(saves).toBe(0)
  })

  it('isolates events between editor instances', () => {
    const a = createEditor()
    const b = createEditor()
    let aChanges = 0
    let bChanges = 0
    a.on('change', () => { aChanges += 1 })
    b.on('change', () => { bChanges += 1 })
    a.editor.commands.insertContent('x')
    expect(aChanges).toBe(1)
    expect(bChanges).toBe(0)
  })

  it('emits historyChange when undo/redo availability changes', () => {
    const editor = createEditor()
    const events: Array<{ canUndo: boolean; canRedo: boolean }> = []
    editor.on('historyChange', (payload) => events.push(payload))
    editor.editor.commands.insertContent('x')
    expect(events.some((event) => event.canUndo === true)).toBe(true)
  })
})

it('isolates undo and redo when a host reuses the editor for another archive', async () => {
  const editor = createEditor()
  editor.editor.commands.insertContent('Previous')
  await editor.loadOphx(await ophx20('<p>Current</p>'))
  expect(editor.canUndo()).toBe(false)
  expect(editor.canRedo()).toBe(false)
  expect(editor.undo()).toBe(false)
  expect(editor.getText()).toBe('Current')
})

it('opens a binary view with an offset and exports the revision captured before the host write', async () => {
  const editor = createEditor()
  const archive = new Uint8Array(await (await ophx20('<p>Start</p>')).arrayBuffer())
  const padded = new Uint8Array(archive.length + 4)
  padded.set(archive, 2)
  const doc = await editor.loadOphxBytes(padded.subarray(2, -2), 'Договор.ophx')
  expect(doc.filename).toBe('Договор')
  editor.editor.commands.insertContent('First')
  const revision = editor.currentRevision
  const pending = editor.saveOphxBytes()
  editor.editor.commands.insertContent('Second')
  const bytes = await pending
  editor.markSaved(revision)
  expect(editor.isDirty).toBe(true)
  const reader = createEditor()
  expect((await reader.loadOphxBytes(bytes.buffer)).specVersion).toBe('0.2.0')
  expect(reader.getText()).toContain('First')
  expect(reader.getText()).not.toContain('Second')
  editor.markSaved(editor.currentRevision)
  expect(editor.isDirty).toBe(false)
})

it('rejects invalid binary input without clearing previous edits or history', async () => {
  const editor = createEditor()
  editor.editor.commands.insertContent('Keep')
  const revision = editor.currentRevision
  await expect(editor.loadOphxBytes(new Uint8Array([0]))).rejects.toThrow()
  expect(editor.getText()).toBe('Keep')
  expect(editor.canUndo()).toBe(true)
  expect(editor.currentRevision).toBe(revision)
  editor.setContent('<p>Replacement</p>')
  editor.markSaved(revision)
  expect(editor.isDirty).toBe(true)
})

it('discards a pending load when the host replaces the content or detaches the editor', async () => {
  const editor = createEditor()
  const file = await ophx20('<p>Old</p>')
  const loaded = vi.fn()
  const error = vi.fn()
  editor.on('documentLoaded', loaded)
  editor.on('error', error)
  const pending = editor.loadOphx(file)
  editor.setContent('<p>New</p>')
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(editor.getText()).toBe('New')
  expect(loaded).not.toHaveBeenCalled()
  expect(error).not.toHaveBeenCalled()
  const last = editor.loadOphx(file)
  editor.destroy()
  await expect(last).rejects.toMatchObject({ name: 'AbortError' })
})

it.each([false, true])('starts a new history at setContent (emitUpdate=%s)', async emitUpdate => {
  const editor = createEditor()
  editor.editor.view.setProps({ handleScrollToSelection: () => true })
  editor.editor.commands.insertContent('Alpha')
  const history = vi.fn()
  const change = vi.fn(() => editor.canUndo())
  editor.on('historyChange', history)
  editor.on('change', change)
  editor.setContent('<p>Beta</p>', { title: 'Beta', emitUpdate })
  expect(history.mock.calls).toEqual([[{ canUndo: false, canRedo: false }]])
  expect(change).toHaveBeenCalledTimes(emitUpdate ? 1 : 0)
  if (emitUpdate) expect(change).toHaveReturnedWith(false)
  expect(editor.undo()).toBe(false)
  editor.editor.commands.insertContent('X')
  expect(editor.undo()).toBe(true)
  expect(editor.getText()).toBe('Beta')
  expect(editor.undo()).toBe(false)
  expect(editor.redo()).toBe(true)
  editor.undo()
  const reader = createEditor()
  const saved = await reader.loadOphx(await editor.saveOphx())
  expect(saved.title).toBe('Beta')
  expect(reader.getText()).toBe('Beta')
})

it('clears redo on replacement and prevents undo across clearContent', () => {
  const editor = createEditor()
  editor.editor.view.setProps({ handleScrollToSelection: () => true })
  editor.editor.commands.insertContent('Alpha')
  editor.undo()
  expect(editor.canRedo()).toBe(true)
  editor.setContent('<p>Beta</p>')
  expect(editor.redo()).toBe(false)
  editor.clearContent()
  expect(editor.undo()).toBe(false)
  expect(editor.getText()).toBe('')
})

it.each(['file', 'bytes'])('keeps edits made during a pending load (%s)', async source => {
  const editor = createEditor()
  editor.editor.view.setProps({ handleScrollToSelection: () => true })
  editor.setContent('<p>Before</p>', { title: 'Original' })
  const file = await ophx20('<p>After</p>')
  const loaded = vi.fn()
  const error = vi.fn()
  editor.on('documentLoaded', loaded)
  editor.on('error', error)
  const pending = source === 'file' ? editor.loadOphx(file) : editor.loadOphxBytes(await file.arrayBuffer())
  editor.editor.commands.setTextSelection(1)
  editor.editor.commands.insertContent('EDIT')
  const revision = editor.currentRevision
  await expect(pending).rejects.toMatchObject({ name: 'AbortError', reason: 'documentChanged' })
  expect(editor.getText()).toBe('EDITBefore')
  expect(editor.currentRevision).toBe(revision)
  expect(editor.isDirty).toBe(true)
  expect(loaded).not.toHaveBeenCalled()
  expect(error).not.toHaveBeenCalled()
  const reader = createEditor()
  expect((await reader.loadOphx(await editor.saveOphx())).title).toBe('Original')
  expect(reader.getText()).toBe('EDITBefore')
  expect(editor.undo()).toBe(true)
  expect(editor.getText()).toBe('Before')
  await editor.loadOphx(file)
  expect(editor.getText()).toBe('After')
  expect(loaded).toHaveBeenCalledTimes(1)
})

it('detects an edit during import even when the host already saved it', async () => {
  const editor = createEditor()
  const pending = editor.loadOphx(await ophx20('<p>After</p>'))
  editor.editor.commands.insertContent('Saved')
  editor.markSaved()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError', reason: 'documentChanged' })
  expect(editor.isDirty).toBe(false)
  expect(editor.getText()).toBe('Saved')
})

it('allows changing selection during a pending load', async () => {
  const editor = createEditor()
  editor.editor.commands.insertContent('Before')
  const pending = editor.loadOphx(await ophx20('<p>After</p>'))
  editor.editor.commands.setTextSelection(1)
  await pending
  expect(editor.getText()).toBe('After')
})

it.each(['edit', 'fill', 'view'] as const)('locks input and restores %s after a failed load', async mode => {
  const editor = createEditor()
  editor.setContent('<p>Keep</p>')
  editor.setMode(mode)
  const changes = vi.fn()
  editor.on('modeChange', changes)
  const pending = editor.loadOphxBytes(new Uint8Array([0]))
  expect(editor.isLoading).toBe(true)
  expect(editor.mode).toBe('view')
  expect(editor.editor.view.dom.getAttribute('contenteditable')).toBe('false')
  expect(editor.editor.view.dom.hasAttribute('inert')).toBe(true)
  await expect(pending).rejects.toThrow()
  expect(editor.getText()).toBe('Keep')
  expect(editor.mode).toBe(mode)
  expect(editor.isLoading).toBe(false)
  expect(editor.editor.view.dom.hasAttribute('inert')).toBe(false)
  expect(changes).not.toHaveBeenCalled()
})

it('only the last pending load can unlock the editor', async () => {
  const editor = createEditor()
  const file = await ophx20('<p>Latest</p>')
  let resume!: () => void
  const gate = new Promise<void>(resolve => { resume = resolve })
  const read = file.arrayBuffer.bind(file)
  vi.spyOn(file, 'arrayBuffer').mockImplementation(async () => { await gate; return read() })
  const first = editor.loadOphx(await ophx20('<p>First</p>'))
  const last = editor.loadOphx(file)
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  expect(editor.isLoading).toBe(true)
  expect(editor.isEditable).toBe(false)
  resume()
  await last
  expect(editor.mode).toBe('edit')
  expect(editor.getText()).toBe('Latest')
  expect(editor.isLoading).toBe(false)
})

it('preserves host view restrictions and defers explicit mode requests during import', async () => {
  const editor = createEditor()
  const file = await ophx20('<p>New</p>')
  editor.setMode('view')
  await editor.loadOphx(file)
  expect(editor.mode).toBe('view')
  const pending = editor.loadOphx(file)
  editor.setMode('edit')
  expect(editor.mode).toBe('view')
  await pending
  expect(editor.mode).toBe('edit')
})

it('does not grant editing when the host explicitly restricts the editor to fill mode', async () => {
  const editor = createEditor()
  editor.setMode('fill')
  await editor.loadOphx(await ophx20('<p>Text</p>'))
  expect(editor.mode).toBe('fill')
})

it('preserves undo and redo in a live editor when another editor is destroyed', () => {
  const active = createEditor()
  const other = createEditor()
  active.setContent('<p>Start</p>')
  active.editor.view.dispatch(active.editor.state.tr.insertText('!', 6))
  other.editor.commands.insertContent('Other')
  other.destroy()
  expect(active.undo()).toBe(true)
  expect(active.getText()).toBe('Start')
  expect(active.redo()).toBe(true)
  expect(active.getText()).toBe('Start!')
})
