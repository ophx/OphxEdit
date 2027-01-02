import { tocLabels } from './helpers/toc-labels.js'
import { readZipEntryText } from './helpers/zip.js'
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
  expect(button('deleteRow').textContent).toBe('Строки')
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

it('moves focus into the context menu only for a retained cell selection', () => {
  const editor = create()
  editor.view.focus()
  select(0, 1)
  open(1)
  expect(menu()!.contains(document.activeElement)).toBe(true)
  expect(editor.view.dom.querySelectorAll('.selectedCell')).toHaveLength(2)
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(menu()).toBeNull()
  expect(document.activeElement).toBe(editor.view.dom)
  open(2)
  expect(menu()!.contains(document.activeElement)).toBe(false)
  expect(button('mergeCells').disabled).toBe(true)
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
  expect(button('toggleHeaderRow').getAttribute('aria-checked')).toBe('false')
  open(1)
  expect(button('toggleHeaderRow').getAttribute('aria-checked')).toBe('true')
  expect(button('deleteTable').textContent).toBe('Table')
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
  expect(document.activeElement).toBe(button('deleteColumn'))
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

function openEmptyLine() {
  const paragraph = instance.editor.view.dom.querySelectorAll('p')[1]
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
  ;(paragraph.querySelector('br') ?? paragraph).dispatchEvent(event)
  return event.defaultPrevented
}

const emptyLine = '<p>Before</p><p></p><p>After</p>'

it('targets the clicked blank paragraph and inserts code without replacing the old selection', () => {
  const editor = create({ content: emptyLine })
  editor.commands.setTextSelection({ from: 1, to: 5 })
  expect(openEmptyLine()).toBe(true)
  expect(menu()!.dataset.kind).toBe('insert')
  expect(button('copy')).toBeNull()
  expect(button('paste')).not.toBeNull()
  button('pre').click()
  expect(menu()).toBeNull()
  expect(editor.state.doc.child(1).type.name).toBe('codeBlock')
  expect(editor.state.doc.firstChild!.textContent).toBe('Before')
  expect(editor.state.doc.lastChild!.textContent).toBe('After')
})

it('anchors link insertion from an empty paragraph menu to the toolbar', () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const editor = create({ content: emptyLine, toolbar })
  const link = toolbar.querySelector<HTMLButtonElement>('[data-action="link"]')!
  vi.spyOn(link, 'getBoundingClientRect').mockReturnValue(new DOMRect(160, 30, 28, 28))
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect(45, 280, 1, 18))
  expect(openEmptyLine()).toBe(true)
  button('link').click()
  const form = document.querySelector<HTMLFormElement>('.ophx-link-popover:not(.ophx-label-popover)')!
  expect(form.hidden).toBe(false)
  expect([form.style.left, form.style.top]).toEqual(['160px', '62px'])
  expect(document.activeElement).toBe(form.querySelector('input'))
})

it('opens insertion dialogs at the empty line and reuses the configured image picker', () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const onInsertImage = vi.fn()
  const editor = create({ content: emptyLine, toolbar, toolbarOptions: { onInsertImage } })
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect(45, 80, 1, 18))
  expect(openEmptyLine()).toBe(true)
  expect(Array.from(menu()!.querySelectorAll('button'), b => b.dataset.command)).toEqual([
    'glossary', 'table', 'image', 'link', 'toc', 'pre', 'blockquote', 'bullet', 'ordered', 'checklist', 'paste',
  ])
  button('image').click()
  const input = toolbar.querySelector<HTMLInputElement>('input[type=file]')!
  const file = new File(['image'], 'example.png', { type: 'image/png' })
  Object.defineProperty(input, 'files', { value: [file] })
  input.dispatchEvent(new Event('change'))
  expect(onInsertImage).toHaveBeenCalledWith(file)
  openEmptyLine()
  button('table').click()
  const form = document.querySelector<HTMLFormElement>('.ophx-table-popover')!
  expect(form.hidden).toBe(false)
  expect(form.style.left).toBe('45px')
  form.requestSubmit()
  expect(editor.state.doc.child(1).type.name).toBe('table')
  expect(rows()).toHaveLength(3)
})

function openPicker() {
  const toolbar = document.body.appendChild(document.createElement('div'))
  create({ toolbar, content: '<p></p>' })
  toolbar.querySelector<HTMLButtonElement>('[data-action="table"]')!.click()
  return document.querySelector<HTMLFormElement>('.ophx-table-popover')!
}

it('previews columns by rows and exports percentage widths in a single undo step', async () => {
  const form = openPicker()
  const cells = form.querySelectorAll<HTMLButtonElement>('.ophx-table-popover__grid button')
  expect(cells).toHaveLength(80)
  cells[12].dispatchEvent(new MouseEvent('mouseenter'))
  expect(form.querySelector('output')!.value).toBe('3 × 2')
  expect(form.querySelectorAll('.is-active')).toHaveLength(6)
  cells[12].click()
  expect(form.hidden).toBe(true)
  const html = await readZipEntryText(await instance.saveOphx(), 'document.html')
  const table = new DOMParser().parseFromString(html, 'text/html').querySelector('table')!
  expect(table.getAttribute('width')).toBe('100%')
  expect(table.rows).toHaveLength(2)
  expect(table.querySelectorAll('th')).toHaveLength(3)
  for (const row of table.rows) {
    expect(Array.from(row.cells, cell => cell.getAttribute('width'))).toEqual(['33%', '34%', '33%'])
  }
  instance.editor.commands.undo()
  expect(rows()).toHaveLength(0)
})

it('moves the initial grid focus to the hovered size and continues from there with arrows', () => {
  const form = openPicker()
  const cells = form.querySelectorAll<HTMLButtonElement>('.ophx-table-popover__grid button')
  expect(document.activeElement).toBe(cells[22])
  cells[44].dispatchEvent(new MouseEvent('mouseenter'))
  expect(document.activeElement).toBe(cells[44])
  expect(form.querySelectorAll('[tabindex="0"]')).toHaveLength(1)
  cells[44].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
  expect(document.activeElement).toBe(cells[45])
  expect(form.querySelector('output')!.value).toBe('6 × 5')
})

it('allows larger custom tables without a header and rejects invalid dimensions', () => {
  const form = openPicker()
  form.querySelector<HTMLButtonElement>('.ophx-table-popover__toggle')!.click()
  const [cols, count, header] = form.querySelectorAll('input')
  cols.value = '21'
  count.value = '9'
  expect(form.checkValidity()).toBe(false)
  cols.value = '11'
  header.checked = false
  form.requestSubmit()
  expect(rows()).toHaveLength(9)
  expect(rows()[0]).toHaveLength(11)
  expect(instance.getHTML()).not.toContain('<th>')
})

it('uses the picker without a toolbar and keeps single-row tables editable as data', () => {
  const editor = create({ content: emptyLine })
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect(45, 80, 1, 18))
  openEmptyLine()
  button('table').click()
  document.querySelectorAll<HTMLButtonElement>('.ophx-table-popover__grid button')[3].click()
  expect(rows()).toEqual([['', '', '', '']])
  expect(editor.state.doc.child(1).firstChild!.firstChild!.type.name).toBe('tableCell')
  expect(document.querySelector('.ophx-table-popover')).toBeNull()
})

it('keeps the native menu on a blank line when context menus are disabled', () => {
  create({ content: emptyLine, contextMenu: false })
  expect(openEmptyLine()).toBe(false)
  expect(menu()).toBeNull()
})

function openHeading(index = 0) {
  const title = instance.editor.view.dom.querySelectorAll('.ophx-heading__content')[index]
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
  title.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  menu()!.querySelector<HTMLButtonElement>('[aria-haspopup]')!.click()
}

it('wraps a heading through its subsections, stopping at an existing peer section', () => {
  const editor = create({ content: '<p>Intro</p><h2>A</h2><p>Body</p><h3>B</h3><p>More</p><section><h2>C</h2></section>' })
  const before = editor.getHTML()
  openHeading()
  expect(button('section').getAttribute('aria-checked')).toBe('false')
  expect(button('autonumbers').disabled).toBe(true)
  expect(button('includeToc').disabled).toBe(true)
  button('section').click()
  expect(editor.state.doc.child(1).type.name).toBe('ophxSection')
  expect(editor.state.doc.child(1).textContent).toBe('ABodyBMore')
  openHeading()
  expect(button('section').getAttribute('aria-checked')).toBe('true')
  expect(button('autonumbers').getAttribute('aria-checked')).toBe('true')
  button('section').click()
  expect(editor.getHTML()).toBe(before)
  editor.commands.undo()
  expect(editor.state.doc.child(1).type.name).toBe('ophxSection')
})

it('counts OPHX 0.4.7 headings after disabling numbering on two introductory sections', async () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const panel = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, panel, content: '<p></p>' })
  const css = `:root { --numbered: 1 }
    section[data-autonumbers="false"] { --numbered: 0 }
    section[data-autonumbers="true"] { --numbered: 1 }
    body { counter-reset: chapter }
    h2 { counter-increment: chapter var(--numbered); counter-reset: part }
    h3 { counter-increment: part var(--numbered) }
    h2::before { content: counter(chapter) ". " }
    h3::before { content: counter(chapter) "." counter(part) " " }`
  instance.setContent('<p>Start</p><section><h2>Аннотация</h2></section>' +
    '<section><h2>Копирайт</h2></section><h2>Введение</h2><h3>Цели</h3><h2>Термины</h2><h3>Определения</h3>',
    { styles: { 'default.css': css } })
  const numbers = (root: HTMLElement) => Array.from(root.querySelectorAll('[data-heading-number]'),
    node => node.getAttribute('data-heading-number'))
  expect(numbers(editor.view.dom)).toEqual(['1.', '2.', '3.', '3.1', '4.', '4.1'])
  for (const index of [0, 1]) {
    openHeading(index)
    button('autonumbers').click()
  }
  editor.commands.setTextSelection(1)
  toolbar.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  function check() {
    const expected = ['1.', '1.1', '2.', '2.1']
    expect(numbers(editor.view.dom)).toEqual(expected)
    expect(numbers(panel)).toEqual(expected)
    expect(tocLabels(editor.view.dom)).toEqual([null, null, ...expected])
  }
  check()
  await instance.loadOphx(await instance.saveOphx())
  check()
})

it('keeps excluded annotation and copyright sections navigable and starts numbering at the introduction', async () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const panel = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, panel, content: '<p>Start</p><h2>Аннотация</h2><p>Описание</p>' +
    '<h2>Копирайт</h2><p>Автор</p><h2>Введение</h2>' })
  for (const index of [0, 1]) {
    for (const action of ['section', 'autonumbers', 'includeToc']) {
      openHeading(index)
      button(action).click()
    }
  }
  editor.commands.setTextSelection(1)
  toolbar.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  function check() {
    const root = editor.view.dom
    expect(Array.from(root.querySelectorAll('section[data-type="toc"] a'), a => a.textContent)).toEqual(['Введение'])
    expect(tocLabels(root)).toEqual(['1.'])
    const outline = Array.from(panel.querySelectorAll('.ophx-panel__heading'), el => el.textContent)
    expect(outline).toContain('Введение')
    expect(outline).toContain('Аннотация')
    expect(outline).toContain('Копирайт')
    expect(Array.from(root.querySelectorAll('h2[data-heading-number]'),
      el => [el.textContent, el.getAttribute('data-heading-number')])).toEqual([['Введение', '1.']])
  }
  check()
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  check()
})

it('keeps nested headings in navigation when excluded from the TOC across reload', async () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const panel = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, panel, content: '<section><h2>A</h2><section data-autonumbers="true" data-include-toc="true"><h3>B</h3></section></section><h2>C</h2>' })
  openHeading(1)
  expect(button('autonumbers').getAttribute('aria-checked')).toBe('true')
  button('autonumbers').click()
  expect(editor.view.dom.querySelector('h3')!.hasAttribute('data-heading-number')).toBe(false)
  openHeading(1)
  button('includeToc').click()
  expect(Array.from(panel.querySelectorAll('.ophx-panel__heading'), el => el.textContent)).toEqual(['A', 'B', 'C'])
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  openHeading(1)
  expect(button('includeToc').getAttribute('aria-checked')).toBe('false')
  expect(button('autonumbers').getAttribute('aria-checked')).toBe('false')
  button('includeToc').click()
  toolbar.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(Array.from(editor.view.dom.querySelectorAll('section[data-type="toc"] a'), a => a.textContent)).toEqual(['A', 'B', 'C'])
})

it('creates a standalone glossary from the blank line menu without a toolbar', () => {
  const editor = create({ content: emptyLine })
  openEmptyLine()
  button('glossary').click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxTerm')
  expect(editor.getHTML()).toContain('<p>Before</p><dl><dt></dt><dd></dd></dl><p>After</p>')
})

it('inserts standalone contents from a blank line without a toolbar or headings', () => {
  const editor = create({ content: emptyLine })
  openEmptyLine()
  button('toc').click()
  const toc = editor.view.dom.querySelector('section[data-type="toc"]')!
  expect(toc.querySelector('h2')).toBeTruthy()
  expect(toc.previousElementSibling?.textContent).toBe('Before')
  expect(toc.nextElementSibling?.textContent).toBe('After')
  expect(editor.view.dom.querySelector('ul')).toBeNull()
})

it('refreshes section inclusion only on the contents command', async () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const panel = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, panel, content: '<section data-include-toc="false"><h2>Title</h2></section>' +
    '<section data-type="toc"><h2>Contents</h2></section><h3>Intro</h3>' })
  const labels = () => Array.from(editor.view.dom.querySelectorAll('section[data-type="toc"] a'), a => a.textContent)
  openHeading()
  button('includeToc').click()
  expect(labels()).toEqual([])
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(labels()).toEqual(['Title', 'Intro'])
  expect(panel.querySelector('.ophx-panel__heading')?.textContent).toBe('Title')
  const id = editor.view.dom.querySelector('h2')!.id
  expect(id).toBeTruthy()
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(labels()).toEqual(['Title', 'Intro'])
  editor.view.dom.querySelector<HTMLAnchorElement>(`a[href="#${id}"]`)!.click()
  expect(editor.state.selection.$from.parent.textContent).toBe('Title')
  openHeading()
  button('includeToc').click()
  expect(labels()).toEqual(['Title', 'Intro'])
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(labels()).toEqual(['Intro'])
  const excluded = panel.querySelector<HTMLButtonElement>('.ophx-panel__heading')!
  expect(excluded.textContent).toBe('Title')
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  excluded.click()
  expect(editor.state.selection.$from.parent.textContent).toBe('Title')
  editor.commands.undo()
  expect(labels()).toEqual(['Title', 'Intro'])
})

it('numbers an explicitly enabled H2 and its children in the document and both outlines', async () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const panel = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, panel, content: '<section data-include-toc="true"><h2>Title</h2>' +
    '<h3>A</h3><h4>B</h4></section><h2>C</h2><p></p>' })
  toolbar.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  const check = (expected: string[]) => {
    const numbers = (container: HTMLElement) => Array.from(container.querySelectorAll('[data-heading-number]'),
      el => el.getAttribute('data-heading-number'))
    expect(numbers(editor.view.dom)).toEqual(expected)
    expect(numbers(panel)).toEqual(expected)
    toolbar.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
    expect(tocLabels(editor.view.dom).filter(Boolean)).toEqual(expected)
  }
  check(['1.', '1.1', '1.1.1', '2.'])
  openHeading()
  expect(button('autonumbers').getAttribute('aria-checked')).toBe('true')
  button('autonumbers').click()
  check(['1.'])
  openHeading()
  button('autonumbers').click()
  check(['1.', '1.1', '1.1.1', '2.'])
  const select = panel.querySelector<HTMLSelectElement>('select[name="headingNumbering"]')!
  select.value = 'upper-roman'
  select.dispatchEvent(new Event('change'))
  check(['I.', 'I.I', 'I.I.I', 'II.'])
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  check(['I.', 'I.I', 'I.I.I', 'II.'])
  openHeading()
  button('autonumbers').click()
  check(['I.'])
})

it('locks the contents section and its flags across refresh and reload', async () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, content: '<p>Start</p><h2>Intro</h2>' })
  const insert = toolbar.querySelector<HTMLButtonElement>('[data-action="toc"]')!
  insert.click()
  function check() {
    expect(editor.view.dom.querySelectorAll('section[data-type="toc"]')).toHaveLength(1)
    expect(editor.view.dom.querySelector('nav, section section')).toBeNull()
    expect(editor.view.dom.querySelector('section a')?.textContent).toBe('Intro')
    openHeading()
    for (const key of ['section', 'autonumbers', 'includeToc']) {
      expect(button(key).disabled).toBe(true)
      expect(button(key).getAttribute('aria-checked')).toBe(String(key === 'section'))
    }
  }
  check()
  insert.click()
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  check()
})

it('shows effective numbering and contents defaults before creating a section', () => {
  const panel = document.body.appendChild(document.createElement('div'))
  const editor = create({ panel, content: '<h2>Title</h2><h3>Part</h3>' })
  const style = panel.querySelector<HTMLSelectElement>('select[name="headingNumbering"]')!
  for (const value of ['decimal', '', 'upper-roman']) {
    style.value = value
    style.dispatchEvent(new Event('change'))
    openHeading()
    expect(button('section').getAttribute('aria-checked')).toBe('false')
    expect(button('autonumbers').getAttribute('aria-checked')).toBe(String(!!value))
    expect(button('includeToc').getAttribute('aria-checked')).toBe('true')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  }
  expect(editor.getHTML()).not.toContain('<section')
  openHeading()
  button('section').click()
  openHeading()
  expect(button('includeToc').getAttribute('aria-checked')).toBe('true')
  button('includeToc').click()
  openHeading()
  expect(button('includeToc').getAttribute('aria-checked')).toBe('false')
})

const picture = '<img src="https://example.org/map.png" alt="Map" width="240">'
function imageMenu(editor: OphxEditor['editor'], index = 0) {
  const img = editor.view.dom.querySelectorAll('img[src]')[index]
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
  img.dispatchEvent(event)
  return event.defaultPrevented
}

it('opens image controls only on right click and edits the clicked image', () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, content: picture + '<p>After</p>' + picture })
  editor.commands.setNodeSelection(0)
  expect(document.querySelector('.ophx-image-popover')).toBeNull()
  expect(menu()).toBeNull()
  expect(imageMenu(editor, 1)).toBe(true)
  expect(menu()?.dataset.kind).toBe('image')
  expect(menu()?.textContent).toContain('240 px')
  expect(menu()?.querySelectorAll('[role=menuitemradio] svg')).toHaveLength(3)
  expect(menu()?.querySelector('[role=menuitemcheckbox]')).toBeNull()
  expect(menu()?.querySelector('[data-command^="wrap-"]')).toBeNull()
  expect(button('align-left').getAttribute('aria-checked')).toBe('true')
  expect(button('align-center').title).toBe('По центру')
  button('align-left').focus()
  button('align-left').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  expect(document.activeElement).toBe(button('align-center'))
  expect(button('figureCaption').textContent).toBe('Подпись рисунка')
  button('align-center').click()
  const figure = editor.view.dom.querySelector('figure[data-align="center"]')!
  expect(figure.querySelector('.ophx-image-node')).not.toBeNull()
  expect(editor.view.dom.firstElementChild?.classList.contains('ophx-image-node')).toBe(true)
  expect(editor.view.dom.querySelectorAll('figure')).toHaveLength(1)
  instance.undo()
  expect(editor.view.dom.querySelector('figure')).toBeNull()
})

it('creates an editable figure caption, restores its caret and preserves it on export', async () => {
  const editor = create({ content: picture + '<p>After</p>' })
  const before = editor.getHTML()
  imageMenu(editor)
  button('figureCaption').click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxFigcaption')
  expect(editor.state.selection.$from.parent.textContent).toBe('')
  expect(editor.state.selection.$from.parentOffset).toBe(0)
  instance.undo()
  expect(editor.getHTML()).toBe(before)
  instance.redo()
  imageMenu(editor)
  button('figureCaption').click()
  editor.commands.insertContent('Карта')
  imageMenu(editor)
  button('align-right').click()
  await instance.loadOphx(await instance.saveOphx())
  expect(editor.view.dom.querySelector('figure')?.dataset.align).toBe('right')
  expect(editor.view.dom.querySelector('figure img')?.getAttribute('alt')).toBe('Map')
  expect(editor.view.dom.querySelector('figcaption')?.textContent).toBe('Карта')
  imageMenu(editor)
  button('figureCaption').click()
  expect(editor.state.selection.$from.parentOffset).toBe('Карта'.length)
  expect(editor.view.dom.querySelectorAll('figcaption')).toHaveLength(1)
})

it('focuses an existing formatted caption before the image without rewriting it', () => {
  const editor = create({ content: '<figure id="map"><figcaption><strong>Title</strong></figcaption>' + picture + '</figure><p></p>' })
  const before = editor.getHTML()
  imageMenu(editor)
  button('figureCaption').click()
  expect(editor.getHTML()).toBe(before)
  expect(editor.state.selection.$from.parentOffset).toBe(5)
  expect(editor.view.hasFocus()).toBe(true)
})

it('uses automatic numbering without a duplicate figure prefix and respects read-only modes', () => {
  const editor = create({ content: '<section data-autonumbers="true"><figure>' + picture + '</figure></section>' })
  imageMenu(editor)
  button('figureCaption').click()
  editor.commands.insertContent('Map')
  expect(editor.view.dom.querySelector('figcaption')?.textContent).toBe('Map')
  for (const mode of ['view', 'fill'] as const) {
    instance.setMode(mode)
    expect(imageMenu(editor)).toBe(false)
    expect(menu()).toBeNull()
  }
})

const grid = '<table><caption>Grid</caption><tbody>' +
  ['ABCD', 'EFGH', 'IJKL', 'MNOP'].map(row => '<tr><td>' + row.split('').join('</td><td>') + '</td></tr>').join('') +
  '</tbody></table><p>After</p>'

it.each([
  ['addRowBefore', ['ABCD', '----', 'EFGH', 'IJKL', 'MNOP']],
  ['addRowAfter', ['ABCD', 'EFGH', 'IJKL', '----', 'MNOP']],
  ['addColumnBefore', ['A-BCD', 'E-FGH', 'I-JKL', 'M-NOP']],
  ['addColumnAfter', ['ABC-D', 'EFG-H', 'IJK-L', 'MNO-P']],
  ['deleteRow', ['ABCD', 'MNOP']],
  ['deleteColumn', ['AD', 'EH', 'IL', 'MP']],
] as const)('applies %s to a reversed range as a single undo step', (action, expected) => {
  const editor = create({ content: grid })
  const before = editor.getHTML()
  select(10, 5)
  open(6)
  expect(button('deleteTable').disabled).toBe(true)
  expect(button(action).textContent).not.toContain('×')
  button(action).click()
  const result = () => rows().map(row => row.map(value => value || '-').join(''))
  expect(result()).toEqual(expected)
  expect(editor.getHTML()).toContain('<caption>Grid</caption>')
  expect(instance.undo()).toBe(true)
  expect(editor.getHTML()).toBe(before)
  expect(instance.redo()).toBe(true)
  expect(result()).toEqual(expected)
})

it.each([
  ['columns', 1, 14, 'deleteColumn'],
  ['rows', 4, 11, 'deleteRow'],
  ['table', 0, 15, 'deleteTable'],
] as const)('enables only the matching delete command for selected %s', (_, from, to, enabled) => {
  create({ content: grid })
  select(from, to)
  open(from)
  const commands = Array.from(button('deleteColumn').parentElement!.querySelectorAll('button'))
  expect(commands.map(command => command.textContent)).toEqual(['Столбцы', 'Строки', 'Таблицу'])
  expect(commands.filter(command => !command.disabled)).toEqual([button(enabled)])
})

it('allows deleting either axis but not the whole table from a partial range', () => {
  const editor = create({ content: grid })
  select(0, 9)
  expect(editor.commands.deleteTable()).toBe(false)
  open()
  expect(button('deleteRow').disabled).toBe(false)
  expect(button('deleteColumn').disabled).toBe(false)
  expect(button('deleteTable').disabled).toBe(true)
  button('addRowAfter').click()
  expect(rows()).toHaveLength(5)
  select(0, 19)
  open()
  expect(button('deleteColumn').disabled).toBe(true)
  expect(button('deleteRow').disabled).toBe(true)
  expect(button('deleteTable').disabled).toBe(false)
  button('deleteTable').click()
  expect(rows()).toHaveLength(0)
  instance.undo()
  expect(rows()).toHaveLength(5)
  instance.undo()
  expect(rows()).toHaveLength(4)
})

it('extends crossing spans for each inserted column and row', () => {
  const editor = create({ content: '<table><tr><td colspan="3">Top</td></tr>' +
    '<tr><td rowspan="3">Side</td><td>B</td><td>C</td></tr>' +
    '<tr><td>D</td><td>E</td></tr><tr><td>F</td><td>G</td></tr></table><p></p>' })
  const before = editor.getHTML()
  select(7, 11)
  open(4)
  button('addColumnBefore').click()
  expect(TableMap.get(editor.state.doc.firstChild!)).toMatchObject({ width: 4, height: 4, problems: null })
  expect(editor.getHTML()).toContain('colspan="4"')
  instance.undo()
  expect(editor.getHTML()).toBe(before)
  open(4)
  button('addRowBefore').click()
  expect(TableMap.get(editor.state.doc.firstChild!)).toMatchObject({ width: 3, height: 5, problems: null })
  expect(editor.getHTML()).toContain('rowspan="4"')
  instance.undo()
  expect(editor.getHTML()).toBe(before)
})

it.each(['deleteRow', 'deleteColumn'] as const)('preserves crossing spans and captions after %s and export', async action => {
  const editor = create({ content: '<table><caption>Spans</caption><tr><td colspan="4">Top</td></tr>' +
    '<tr><td rowspan="4">Side</td><td>A</td><td>B</td><td>C</td></tr>' +
    '<tr><td>D</td><td>E</td><td>F</td></tr><tr><td>G</td><td>H</td><td>I</td></tr>' +
    '<tr><td>J</td><td>K</td><td>L</td></tr></table><p>End</p>' })
  select(9, 14)
  open(5)
  button(action).click()
  const check = () => {
    const row = action === 'deleteRow'
    expect(TableMap.get(editor.state.doc.firstChild!)).toMatchObject({
      width: row ? 4 : 2, height: row ? 3 : 5, problems: null,
    })
    expect(editor.getHTML()).toContain(row ? 'rowspan="2"' : 'colspan="2"')
    expect(editor.getHTML()).toContain('<caption>Spans</caption>')
    expect(rows().flat()).toContain('Side')
    expect(rows().flat()).toContain('Top')
  }
  check()
  await instance.loadOphx(await instance.saveOphx())
  check()
})

it('inserts one column after a merged cell and keeps the header', () => {
  const editor = create({ content: '<table><thead><tr><th colspan="2">Title</th><th>End</th></tr></thead>' +
    '<tbody><tr><td>A</td><td>B</td><td>C</td></tr></tbody></table><p></p>' })
  open()
  button('addColumnAfter').click()
  expect(rows()).toEqual([['Title', '', 'End'], ['A', 'B', '', 'C']])
  expect(editor.getHTML()).toContain('<thead>')
  expect(TableMap.get(editor.state.doc.firstChild!)).toMatchObject({ width: 4, problems: null })
})

it('copies reversed cell ranges as spreadsheet rows from both clipboard paths', () => {
  const writeText = vi.fn()
  mockClipboard({ writeText })
  const editor = create()
  select(3, 0)
  const { text, dom } = editor.view.serializeForClipboard(editor.state.selection.content())
  expect(text).toBe('A\tB\nC\tD')
  expect(dom.querySelectorAll('td')).toHaveLength(4)
  open(1)
  button('copy').click()
  expect(writeText).toHaveBeenCalledWith(text)
})

it('pastes a spreadsheet from the cursor, expands the grid and undoes in one step', () => {
  const editor = create()
  editor.commands.setTextSelection(4)
  editor.view.pasteText('X\tY\tZ\r\n"one\n""two"""\t\t3\r\n')
  expect(rows()).toEqual([['X', 'Y', 'Z'], ['one"two"', '', '3']])
  expect(editor.view.serializeForClipboard(editor.state.selection.content()).text)
    .toBe('X\tY\tZ\n"one\n""two"""\t\t3')
  instance.undo()
  expect(rows()).toEqual([['A', 'B'], ['C', 'D']])
})

it('pastes a single spreadsheet column via the menu without touching adjacent cells', async () => {
  mockClipboard({ readText: async () => '1\r\n2\r\n' })
  create()
  select(1, 3)
  open(1)
  button('paste').click()
  await vi.waitFor(() => expect(rows()).toEqual([['A', '1'], ['C', '2']]))
})

it('keeps merged cells aligned in plain text and preserves HTML formatting on paste', () => {
  const editor = create({ content: table.replace('<td>A</td><td>B</td>', '<td colspan="2"><strong>A</strong></td>') })
  select(0, 3)
  const { text, dom } = editor.view.serializeForClipboard(editor.state.selection.content())
  expect(text).toBe('A\t\nC\tD')
  editor.commands.setTextSelection(4)
  editor.view.pasteHTML(dom.innerHTML)
  expect(editor.view.dom.querySelector('td[colspan="2"] strong')?.textContent).toBe('A')
  expect(rows()).toEqual([['A'], ['C', 'D']])
})

it('retains the header row when pasting plain spreadsheet data', () => {
  const editor = create({ content: table.replace('<tbody><tr><td>A</td><td>B</td></tr>',
    '<thead><tr><th>A</th><th>B</th></tr></thead><tbody>') })
  editor.commands.setTextSelection(4)
  editor.view.pasteText('Title\tValue\nA\t1')
  expect(rows()).toEqual([['Title', 'Value'], ['A', '1']])
  expect(editor.view.dom.querySelectorAll('th')).toHaveLength(2)
})

it('copies a partial column as a new table outside the source grid', () => {
  const editor = create()
  select(1, 3)
  const { dom } = editor.view.serializeForClipboard(editor.state.selection.content())
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  editor.view.pasteHTML(dom.innerHTML)
  expect(rows()).toEqual([['A', 'B'], ['C', 'D'], ['B'], ['D']])
  expect(editor.view.dom.querySelectorAll('table')).toHaveLength(2)
})

it('repeats a smaller block within a selected range and leaves text outside tables alone', () => {
  const editor = create()
  select(0, 3)
  editor.view.pasteText('X\tY')
  expect(rows()).toEqual([['X', 'Y'], ['X', 'Y']])
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  editor.view.pasteText('a\tb')
  expect(editor.state.doc.lastChild?.textContent).toBe('Aftera\tb')
  expect(editor.view.dom.querySelectorAll('table')).toHaveLength(1)
})

it('targets the right-clicked row inside a multi-row selection', () => {
  const editor = create()
  select(0, 3)
  open(3)
  button('toggleHeaderRow').click()
  const rows = editor.view.dom.querySelectorAll('tr')
  expect(rows[0].querySelectorAll('td')).toHaveLength(2)
  expect(rows[1].querySelectorAll('th')).toHaveLength(2)
  open(2)
  expect(button('toggleHeaderRow').getAttribute('aria-checked')).toBe('true')
  button('toggleHeaderRow').click()
  expect(editor.view.dom.querySelectorAll('th')).toHaveLength(0)
})

const sizedTable = '<table width="75%"><caption>Test</caption><thead><tr>' +
  '<th colspan="2" width="50%">AB</th><th width="50%">C</th></tr></thead>' +
  '<tbody><tr><td width="20%">D</td><td width="30%">E</td><td width="50%">F</td></tr></tbody></table>'

it.each([
  ['addColumnBefore', ['15%', '25%', '23%', '37%'], 3, '63%'],
  ['addColumnAfter', ['15%', '23%', '25%', '37%'], 2, '38%'],
] as const)('redistributes widths including spanning headers on %s', async (action, widths, span, total) => {
  const editor = create({ content: sizedTable })
  const before = instance.getHTML()
  open(3)
  button(action).click()
  function check() {
    const table = new DOMParser().parseFromString(instance.getHTML(), 'text/html').querySelector('table')!
    expect(table.width).toBe('75%')
    expect(table.caption!.textContent).toBe('Test')
    expect(table.rows[0].cells[0].colSpan).toBe(span)
    expect(table.rows[0].cells[0].width).toBe(total)
    expect(Array.from(table.rows[1].cells, cell => cell.width)).toEqual(widths)
    expect(TableMap.get(editor.state.doc.firstChild!).problems).toBeNull()
  }
  check()
  instance.undo()
  expect(instance.getHTML()).toBe(before)
  instance.redo()
  await instance.loadOphx(await instance.saveOphx())
  check()
})

it('extends the head above its first row and keeps the row below it in tbody', async () => {
  create({ content: sizedTable })
  open(0)
  button('addRowBefore').click()
  open(3)
  button('addRowAfter').click()
  await instance.loadOphx(await instance.saveOphx())
  const table = new DOMParser().parseFromString(instance.getHTML(), 'text/html').querySelector('table')!
  expect(table.tHead!.rows).toHaveLength(2)
  expect(table.tBodies[0].rows).toHaveLength(2)
  expect(table.rows[0].querySelectorAll('th')).toHaveLength(3)
  expect(table.rows[2].querySelectorAll('td')).toHaveLength(3)
  for (const i of [0, 2]) expect(Array.from(table.rows[i].cells, c => c.width)).toEqual(['20%', '30%', '50%'])
})

it('retains the inferred header and rounded percentages of a table from the picker', () => {
  const form = openPicker()
  form.requestSubmit()
  open(0)
  button('addRowBefore').click()
  const table = new DOMParser().parseFromString(instance.getHTML(), 'text/html').querySelector('table')!
  expect(table.tHead!.rows).toHaveLength(2)
  expect(Array.from(table.rows[0].cells, c => c.width)).toEqual(['33%', '34%', '33%'])
})

it.each([
  [2, ['38%', '62%']],
  [3, ['29%', '71%']],
  [4, ['40%', '60%']],
] as const)('normalizes the grid and spanning header after deleting cell %i’s column', async (index, widths) => {
  const editor = create({ content: sizedTable })
  const before = instance.getHTML()
  open(index)
  button('deleteColumn').click()
  function check() {
    const table = new DOMParser().parseFromString(instance.getHTML(), 'text/html').querySelector('table')!
    expect(table.width).toBe('75%')
    expect(table.caption!.textContent).toBe('Test')
    expect(Array.from(table.rows[1].cells, c => c.width)).toEqual(widths)
    expect(Array.from(table.tHead!.rows[0].cells, c => c.width)).toEqual(index === 4 ? ['100%'] : widths)
    expect(table.rows[0].cells[0].colSpan).toBe(index === 4 ? 2 : 1)
    expect(TableMap.get(editor.state.doc.firstChild!).problems).toBeNull()
  }
  check()
  instance.undo()
  expect(instance.getHTML()).toBe(before)
  instance.redo()
  await instance.loadOphx(await instance.saveOphx())
  check()
})

it('removes covered rows and shortens every crossing rowspan in one undoable column deletion', async () => {
  const editor = create({ content: '<table><tbody>' +
    '<tr><td rowspan="4" width="20%">A</td><td rowspan="3" width="30%">B</td><td width="50%">C</td></tr>' +
    '<tr><td>D</td></tr><tr><td>E</td></tr><tr><td>F</td><td>G</td></tr></tbody></table><p>After</p>' })
  const before = instance.getHTML()
  open(3)
  button('deleteColumn').click()
  function check() {
    expect(rows()).toEqual([['A', 'B'], ['F']])
    expect(TableMap.get(editor.state.doc.firstChild!)).toMatchObject({ width: 2, height: 2, problems: null })
    const cells = editor.view.dom.querySelectorAll('td')
    expect(Array.from(cells, c => c.rowSpan)).toEqual([2, 1, 1])
    expect(Array.from(cells, c => c.width)).toEqual(['40%', '60%', '60%'])
    expect(editor.state.doc.lastChild!.textContent).toBe('After')
  }
  check()
  instance.undo()
  expect(instance.getHTML()).toBe(before)
  instance.redo()
  const file = await instance.saveOphx()
  expect(await readZipEntryText(file, 'document.html')).not.toContain('<tr></tr>')
  await instance.loadOphx(file)
  check()
})

it('converts an inline icon to a figure between formatted paragraphs and back', async () => {
  const editor = create({ content: '<p><strong>Before</strong>' + picture + '<em>After</em></p>' })
  const before = editor.getHTML()
  expect(imageMenu(editor)).toBe(true)
  expect(menu()!.querySelector('[data-command=figureCaption]')).toBeNull()
  button('convertToFigure').click()
  expect(editor.getHTML()).toMatch(/<p><strong>Before<\/strong><\/p><figure><img .*<\/figure><p><em>After<\/em><\/p>/)
  expect(imageMenu(editor)).toBe(true)
  button('convertToIcon').click()
  expect(editor.state.selection.$from.nodeBefore?.type.name).toBe('inlineImage')
  const icon = editor.view.dom.querySelector('p img[src]')!
  expect(icon.hasAttribute('width')).toBe(false)
  expect(icon.getAttribute('height')).toBe('16')
  expect(icon.getAttribute('alt')).toBe('Map')
  instance.undo()
  expect(editor.getHTML()).toContain('<figure>')
  instance.undo()
  expect(editor.getHTML()).toBe(before)
})

it.each([true, false])('keeps caption text and lists the converted figure until refresh (caption first: %s)', async first => {
  const caption = '<figcaption><strong>Map</strong></figcaption>'
  const toolbar = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, content: '<p>Start</p><figure>' + (first ? caption + picture : picture + caption) + '</figure>' })
  toolbar.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(editor.getHTML()).toContain('list-of-figures')
  expect(imageMenu(editor)).toBe(true)
  button('convertToIcon').click()
  expect(editor.getHTML()).toContain('list-of-figures')
  expect(editor.getHTML()).toContain('<p><strong>Map</strong></p>')
  expect(editor.state.selection.$from.nodeBefore?.type.name).toBe('inlineImage')
  await instance.loadOphx(await instance.saveOphx())
  expect(editor.getHTML()).toContain('list-of-figures')
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(editor.getHTML()).not.toContain('list-of-figures')
  expect(editor.view.dom.querySelector('p img[src]')?.getAttribute('alt')).toBe('Map')
  expect(editor.getHTML()).not.toContain('<figure')
})

it('preserves the first paragraph of a list when converting its leading icon', () => {
  const editor = create({ content: '<ul><li><p>' + picture + 'After</p></li></ul>' })
  expect(imageMenu(editor)).toBe(true)
  button('convertToFigure').click()
  expect(editor.getHTML()).toMatch(/<li><p><\/p><figure>.*<\/figure><p>After<\/p><\/li>/)
})

it.each(['left', 'center', 'right'])('keeps OPHX figure alignment %s on the figure alone', async alignment => {
  const editor = create({ content: '<figure id="map" data-align="center"><figcaption>Map</figcaption>' +
    picture.replace('<img ', '<img data-ophx-align="right" ') + '</figure>' })
  imageMenu(editor)
  expect(button('align-center').getAttribute('aria-checked')).toBe('true')
  button('align-' + alignment).click()
  const file = await instance.saveOphx({ specVersion: '0.4.7' })
  const html = await readZipEntryText(file, 'document.html')
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const figure = doc.querySelector('figure#map')!
  expect(figure.getAttribute('data-align')).toBe(alignment)
  expect(figure.firstElementChild?.localName).toBe('figcaption')
  expect(figure.querySelector('img')?.hasAttribute('data-ophx-align')).toBe(false)
  await instance.loadOphx(file)
  expect(editor.view.dom.querySelector('figure#map')?.getAttribute('data-align')).toBe(alignment)
  imageMenu(editor)
  expect(button('align-' + alignment).getAttribute('aria-checked')).toBe('true')
})

it('drops illustration dimensions when converting to an icon with fallback CSS', async () => {
  const editor = create({ content: '<figure><img src="https://example.org/a.png" width="280" height="280"></figure>' })
  imageMenu(editor)
  button('convertToIcon').click()
  const file = await instance.saveOphx({ activeStylesheet: null })
  const html = await readZipEntryText(file, 'document.html')
  const doc = new DOMParser().parseFromString(html, 'text/html')
  expect(doc.querySelector('link[rel=stylesheet]')?.getAttribute('href')).toBe('default.css')
  const icon = doc.querySelector('p > img')!
  expect(icon.getAttribute('height')).toBe('16')
  expect(icon.hasAttribute('width')).toBe(false)
  await instance.loadOphx(file)
  imageMenu(editor)
  button('convertToFigure').click()
  const image = editor.view.dom.querySelector('figure img')!
  expect(image.hasAttribute('height')).toBe(false)
})

it('discards legacy wrapping but keeps the figure alignment and caption', async () => {
  const editor = create({ content: '<figure data-align="right">' +
    picture.replace('<img ', '<img data-ophx-wrap="left" ') +
    '<figcaption>Map</figcaption></figure><p>After</p>' })
  expect(editor.view.dom.querySelector('[data-ophx-wrap]')).toBeNull()
  imageMenu(editor)
  expect(button('align-right').getAttribute('aria-checked')).toBe('true')
  const file = await instance.saveOphx()
  const html = await readZipEntryText(file, 'document.html')
  expect(html).not.toContain('data-ophx-wrap')
  expect(html).toContain('<figure data-align="right">')
  expect(html).toMatch(/<figcaption>Map<\/figcaption>\s*<\/figure>\s*<p>After<\/p>/)
  expect(await readZipEntryText(file, 'default.css')).not.toContain('data-ophx-wrap')
})

it('inserts a separate table in the empty paragraph created before another table', () => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, content: '<p>Text</p>' + table })
  const original = editor.state.doc.child(1)
  editor.commands.setTextSelection(5)
  editor.view.focus()
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  expect(editor.state.doc.child(1).type.name).toBe('paragraph')
  toolbar.querySelector<HTMLButtonElement>('[data-action="table"]')!.click()
  document.querySelectorAll<HTMLButtonElement>('.ophx-table-popover__grid button')[12].click()
  const { doc, selection } = editor.state
  expect(doc.child(1).type.name).toBe('table')
  expect(doc.child(1).firstChild!.childCount).toBe(3)
  expect(doc.child(2).eq(original)).toBe(true)
  expect(selection.$from.index(0)).toBe(1)
})
