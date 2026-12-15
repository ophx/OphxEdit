import { afterEach, expect, it, vi } from 'vitest'
import { TableMap } from '@tiptap/pm/tables'
import { OphxEditor, type OphxEditorOptions } from '../src/editor/ophx-editor.js'

const table = '<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table><p>After</p>'
let instance: OphxEditor

function create(options: Partial<OphxEditorOptions> = {}) {
  // jsdom has no layout engine for ProseMirror's scroll calculations.
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => [] },
    getBoundingClientRect: { configurable: true, value: () => new DOMRect() },
  })
  if (!globalThis.ClipboardEvent) vi.stubGlobal('ClipboardEvent', Event)
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, locale: 'ru', content: table, editableStorageKey: null, ...options })
  return instance.editor
}

function open(index = 0, x = 97, y = 81) {
  const target = instance.editor.view.dom.querySelectorAll('td, th')[index]
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

function menu() {
  return document.querySelector<HTMLElement>('.ophx-table-menu')
}

function button(name: string) {
  return menu()!.querySelector<HTMLButtonElement>(`[data-command="${name}"]`)!
}

function rows() {
  const doc = new DOMParser().parseFromString(instance.getHTML(), 'text/html')
  return Array.from(doc.querySelectorAll('tr'), row => Array.from(row.cells, cell => cell.textContent))
}

function select(a: number, b: number) {
  const map = TableMap.get(instance.editor.state.doc.firstChild!)
  instance.editor.commands.setCellSelection({ anchorCell: 1 + map.map[a], headCell: 1 + map.map[b] })
}

function mockClipboard(clipboard: object) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard })
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(navigator, 'permissions')
  Reflect.deleteProperty(Range.prototype, 'getClientRects')
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('opens under the pointer and targets the clicked cell rather than the old caret', () => {
  create()
  expect(open(3)).toBe(true)
  expect(menu()!.style.left).toBe('97px')
  expect(menu()!.style.top).toBe('81px')
  expect(button('deleteRow').textContent).toBe('Удалить строку')
  button('deleteRow').click()
  expect(rows()).toEqual([['A', 'B']])
  expect(menu()).toBeNull()
  open()
  expect(button('deleteRow').disabled).toBe(true)
  button('deleteTable').click()
  expect(instance.getHTML()).toContain('After')
  expect(rows()).toHaveLength(0)
})

it.each([
  ['addRowBefore', [['A', 'B'], ['', ''], ['C', 'D']]],
  ['addRowAfter', [['A', 'B'], ['C', 'D'], ['', '']]],
  ['addColumnBefore', [['A', '', 'B'], ['C', '', 'D']]],
  ['addColumnAfter', [['A', 'B', ''], ['C', 'D', '']]],
  ['deleteColumn', [['A'], ['C']]],
] as const)('runs %s on the last cell', (action, expected) => {
  create()
  open(3)
  button(action).click()
  expect(rows()).toEqual(expected)
  expect(instance.undo()).toBe(true)
  expect(rows()).toEqual([['A', 'B'], ['C', 'D']])
})

it('retains the range inside a selection and resets it on another cell', () => {
  create()
  select(0, 1)
  open(0)
  expect(button('mergeCells').disabled).toBe(false)
  expect(button('deleteColumn').disabled).toBe(true)
  open(2)
  expect(button('mergeCells').disabled).toBe(true)
  select(0, 1)
  open(1)
  button('mergeCells').click()
  expect(rows()[0]).toEqual(['AB'])
  open(0)
  button('splitCell').click()
  expect(rows()[0]).toEqual(['AB', ''])
})

it('updates the header checkbox and closes on Escape or an outside pointer', () => {
  create({ locale: 'en' })
  open()
  expect(button('toggleHeaderRow').getAttribute('aria-checked')).toBe('false')
  button('toggleHeaderRow').click()
  open(3)
  expect(button('toggleHeaderRow').getAttribute('aria-checked')).toBe('true')
  expect(button('deleteTable').textContent).toBe('Delete table')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(menu()).toBeNull()
  open()
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  expect(menu()).toBeNull()
})

it('keeps native context menus in view and fill modes and outside the table', () => {
  const editor = create()
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  editor.view.dom.lastElementChild!.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
  open()
  for (const mode of ['view', 'fill'] as const) {
    instance.setMode(mode)
    expect(menu()).toBeNull()
    expect(open()).toBe(false)
  }
})

it('honors contextMenu: false', () => {
  create({ contextMenu: false })
  expect(open()).toBe(false)
})

it('supports a shadow root and removes the menu on destroy', () => {
  const shadow = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' })
  create({ element: shadow.appendChild(document.createElement('div')) })
  open()
  expect(shadow.querySelector('.ophx-table-menu')).not.toBeNull()
  instance.destroy()
  expect(shadow.querySelector('.ophx-table-menu')).toBeNull()
})

it('keeps the document unchanged if the clipboard denies a cut', async () => {
  const writeText = vi.fn().mockRejectedValue(new Error('Denied'))
  mockClipboard({ writeText })
  const editor = create()
  const error = vi.fn()
  instance.on('error', error)
  editor.commands.setTextSelection({ from: 4, to: 5 })
  open()
  button('cut').click()
  await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 'CLIPBOARD_UNAVAILABLE' })))
  expect(writeText).toHaveBeenCalledWith('A')
  expect(rows()[0][0]).toBe('A')
})

it('cuts only after successful copy and pastes text into the targeted cell', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  mockClipboard({ writeText, readText: async () => 'Z' })
  const editor = create()
  editor.commands.setTextSelection({ from: 4, to: 5 })
  open()
  button('cut').click()
  await vi.waitFor(() => expect(rows()[0][0]).toBe(''))
  open(3)
  button('paste').click()
  await vi.waitFor(() => expect(rows()[1][1]).toBe('ZD'))
})

it('disables paste when permitted clipboard inspection reports no text', async () => {
  mockClipboard({ read: async () => [] })
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'granted' }) } })
  create()
  open()
  await vi.waitFor(() => expect(button('paste').disabled).toBe(true))
})

it('keeps the menu inside the viewport after resize', () => {
  create()
  open()
  vi.stubGlobal('innerWidth', 80)
  vi.stubGlobal('innerHeight', 60)
  window.dispatchEvent(new Event('resize'))
  expect(menu()?.style.left).toBe('74px')
  expect(menu()?.style.top).toBe('54px')
})

it('shows only the context menu and switches between the three flyouts', () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar })
  select(0, 1)
  expect(document.querySelector('.ophx-table-context')).toBeNull()
  expect(menu()).toBeNull()
  open(1)
  const entries = Array.from(menu()!.querySelectorAll<HTMLButtonElement>(':scope > button'))
  expect(entries.map(entry => entry.textContent)).toEqual([
    'Копировать (Ctrl+C)', 'Вырезать (Ctrl+X)', 'Вставить (Ctrl+V)',
    'Строка заголовка', 'Подпись таблицы', 'Ячейки', 'Вставить', 'Удалить',
  ])
  const cells = button('mergeCells').parentElement!
  const insert = button('addRowBefore').parentElement!
  expect(cells.hidden).toBe(true)
  entries[5].dispatchEvent(new MouseEvent('mouseenter'))
  expect(cells.hidden).toBe(false)
  expect(insert.hidden).toBe(true)
  entries[6].dispatchEvent(new MouseEvent('mouseenter'))
  expect(insert.hidden).toBe(false)
  expect(cells.hidden).toBe(true)
  expect(editor.view.dom.querySelectorAll('.selectedCell')).toHaveLength(2)
})

it('navigates into and out of a submenu with the keyboard', () => {
  const editor = create()
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect())
  const key = (target: EventTarget, key: string) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key, cancelable: true }))
  key(editor.view.dom, 'ContextMenu')
  key(document.activeElement!, 'End')
  const trigger = document.activeElement!
  expect(trigger.textContent).toBe('Удалить')
  key(trigger, 'ArrowRight')
  expect(document.activeElement).toBe(button('deleteRow'))
  key(document.activeElement!, 'ArrowLeft')
  expect(document.activeElement).toBe(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  key(trigger, 'Escape')
  expect(menu()).toBeNull()
})

it('offers only clipboard actions for selected text and preserves the range', async () => {
  const editor = create({ content: '<p>Hello world</p>' })
  const writeText = vi.fn().mockResolvedValue(undefined)
  mockClipboard({ writeText, readText: async () => 'Hi' })
  const show = () => {
    editor.commands.setTextSelection({ from: 1, to: 6 })
    editor.view.dom.querySelector('p')!.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, button: 2,
    }))
  }
  show()
  expect(Array.from(menu()!.children, el => el.textContent)).toEqual([
    'Копировать (Ctrl+C)', 'Вырезать (Ctrl+X)', 'Вставить (Ctrl+V)',
  ])
  button('copy').click()
  expect(writeText).toHaveBeenCalledWith('Hello')
  expect(menu()).toBeNull()
  show()
  button('paste').click()
  await vi.waitFor(() => expect(editor.getText()).toBe('Hi world'))
  show()
  button('cut').click()
  await vi.waitFor(() => expect(editor.getText()).toBe('rld'))
})
