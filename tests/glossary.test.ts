import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { importOphx, exportOphx } from '../src/editor/ophx-archive.js'

let instance: OphxEditor
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

function create(content = '<p>AB</p>') {
  const panel = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  const toolbar = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ toolbar, panel, element, content, locale: 'ru', editableStorageKey: null })
  const editor = instance.editor
  editor.view.setProps({ handleScrollToSelection: () => true })
  panel.querySelector<HTMLButtonElement>('[data-tab="glossary"]')!.click()
  return editor
}

function buttons() {
  return document.querySelectorAll<HTMLButtonElement>('[data-pane="glossary"] button')
}

function enter() {
  instance.editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}

it('inserts a glossary after the paragraph and lets Enter move through a term, definition and blank pair', () => {
  const editor = create()
  editor.commands.setTextSelection(2)
  buttons()[0].click()
  expect(editor.getHTML()).toContain('<p>AB</p><dl>')
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxTerm')
  editor.commands.insertContent('OPHX')
  enter()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxDefinition')
  editor.commands.insertContent('Format')
  expect(buttons()[1].textContent).toBe('OPHX — Format')
  enter()
  expect(editor.view.dom.querySelectorAll('dt')).toHaveLength(2)
  enter()
  expect(editor.view.dom.querySelectorAll('dt')).toHaveLength(1)
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(editor.getHTML()).toContain('</dl><p></p>')
})

it('lists entries in multiple glossaries and jumps without inserting another section', async () => {
  const editor = create('<dl><dt>A</dt><dd>First</dd></dl><p>Text</p><dl><dt>B</dt><dd><strong>Second</strong></dd></dl>')
  const before = editor.getHTML()
  buttons()[2].click()
  expect(editor.state.selection.$from.parent.textContent).toBe('B')
  buttons()[0].click()
  expect(editor.state.selection.$from.parent.textContent).toBe('A')
  expect(editor.getHTML()).toBe(before)
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(editor.getHTML()).toBe(before)
})

it.each(['edit', 'view'] as const)('aligns the chosen glossary term at the top without selecting text in %s mode', mode => {
  const editor = create('<p>Intro</p><dl><caption>Terms</caption><dthd>Name</dthd><ddhd>Meaning</ddhd>' +
    '<dt>A</dt><dd>First</dd><dt>B</dt><dd>Last</dd></dl>')
  instance.setMode(mode)
  const terms = editor.view.dom.querySelectorAll('dt')
  for (const term of terms) term.scrollIntoView = vi.fn()
  editor.commands.setTextSelection({ from: 1, to: 4 })
  buttons()[2].click()
  expect(terms[1].scrollIntoView).toHaveBeenCalledWith({ block: 'start', inline: 'nearest' })
  expect(editor.state.selection.empty).toBe(true)
  expect(editor.state.selection.$from.parentOffset).toBe(0)
  expect(editor.state.selection.$from.parent.textContent).toBe('B')
  if (mode === 'view') expect(document.activeElement).toBe(terms[1])
  else expect(editor.view.hasFocus()).toBe(true)
  buttons()[0].click()
  expect(terms[0].scrollIntoView).toHaveBeenCalledWith({ block: 'start', inline: 'nearest' })
  expect(instance.isDirty).toBe(false)
})

it('prevents creation in view and fill modes', () => {
  create()
  instance.setMode('view')
  expect(buttons()[0].disabled).toBe(true)
  instance.setMode('fill')
  expect(buttons()[0].disabled).toBe(true)
})

it('rejects unpaired archive entries', async () => {
  create()
  const file = await exportOphx('<dl><dt>A</dt></dl>', { specVersion: '0.4.7' })
  await expect(importOphx(file)).rejects.toThrow(/dt/)
})

it('creates a new glossary after exiting an empty one without leaving a section', () => {
  const editor = create('<p></p>')
  buttons()[0].click()
  enter()
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(editor.view.dom.querySelector('dl')).toBeNull()
  buttons()[0].click()
  expect(editor.view.dom.querySelectorAll('section')).toHaveLength(0)
  expect(editor.view.dom.querySelectorAll('dt')).toHaveLength(1)
})

it.each(['0.2.0', '0.3.0', '0.4.6', '0.4.7'])('preserves grouped glossary markup in %s', async specVersion => {
  const html = '<dl width="100%" id="terms"><caption><strong>Terms</strong></caption>' +
    '<dthd width="12%">Term</dthd><ddhd>Description</ddhd><dt width="12%">A</dt><dd>First</dd>' +
    '<dthd width="12%">Other</dthd><ddhd>Meaning</ddhd><dt width="12%">B</dt><dd>Second</dd></dl>'
  const editor = create()
  await instance.loadOphx(await exportOphx(html, { specVersion }))
  for (let i = 0; i < 2; i++) {
    const doc = await instance.loadOphx(await instance.saveOphx())
    expect(doc.specVersion).toBe(specVersion)
    expect(doc.html).toContain('<dlcaption><strong>Terms</strong></dlcaption>')
    const list = editor.view.dom.querySelector('dl#terms')!
    expect(list.getAttribute('width')).toBe('100%')
    expect(list.querySelectorAll('dthd[width="12%"], dt[width="12%"]')).toHaveLength(4)
    expect(list.querySelectorAll('ddhd')).toHaveLength(2)
    expect(buttons()[1].textContent).toBe('A — First')
    expect(buttons()[2].textContent).toBe('B — Second')
  }
  buttons()[1].click()
  enter()
  expect(editor.state.selection.$from.parent.textContent).toBe('First')
  enter()
  expect(editor.state.selection.$from.parent.attrs.width).toBe('12%')
})

it('rejects incomplete glossary headers', async () => {
  create()
  const file = await exportOphx('<dl><dthd>Term</dthd><dt>A</dt><dd>B</dd></dl>')
  await expect(importOphx(file)).rejects.toThrow(/dt/)
})

it('inserts another glossary inside the current section and focuses its first term', async () => {
  const editor = create('<dl><dt>A</dt><dd>First</dd></dl><section><p>Second</p></section><p>Last</p>')
  const book = document.querySelector<HTMLButtonElement>('[data-action="glossary"]')!
  const before = editor.getHTML()
  editor.commands.setTextSelection(editor.view.posAtDOM(editor.view.dom.querySelector('section p')!.firstChild!, 2))
  book.click()
  expect(editor.state.doc.child(1).child(1).type.name).toBe('ophxGlossary')
  expect(editor.state.doc.child(1).child(1).childCount).toBe(2)
  expect(editor.state.selection.$from.index(0)).toBe(1)
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxTerm')
  expect(book.disabled).toBe(true)
  expect(editor.view.dom.querySelectorAll('dl')).toHaveLength(2)
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
  editor.commands.redo()
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.html).not.toContain('data-glossary-hint')
  expect(saved.html).toContain('<p>Second</p><dl><dt></dt><dd></dd></dl></section><p>Last</p>')
})

it('shows localized hints only for empty glossary fields', () => {
  const editor = create('<dl><dthd></dthd><ddhd></ddhd><dt></dt><dd></dd></dl>')
  const hints = () => Array.from(editor.view.dom.querySelectorAll<HTMLElement>('[data-glossary-hint]'),
    el => el.dataset.glossaryHint)
  expect(hints()).toEqual(['Заголовок термина', 'Заголовок описания', 'Термин', 'Описание'])
  buttons()[0].click()
  editor.commands.insertContent('OPHX')
  expect(hints()).not.toContain('Термин')
  expect(editor.getHTML()).not.toContain('Описание')
})

function openRow(selector: string, index = 0) {
  const target = instance.editor.view.dom.querySelectorAll(selector)[index]
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
  target.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  const menu = document.querySelector<HTMLElement>('.ophx-table-menu[data-kind="glossary"]')!
  return (name: string) => menu.querySelector<HTMLButtonElement>(`[data-command="${name}"]`)!
}

function tab(backwards = false) {
  const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: backwards, bubbles: true, cancelable: true })
  instance.editor.view.dom.dispatchEvent(event)
  return event.defaultPrevented
}

const glossary = '<dl><dt width="25%"><strong>Term</strong></dt><dd>Meaning</dd><dt width="25%">A</dt><dd>First</dd></dl>'

it('converts whole glossary rows without losing marks or creating orphan headers', async () => {
  const editor = create(glossary)
  const before = editor.getHTML()
  openRow('strong')('toggleGlossaryRowHeader').click()
  expect(editor.getHTML()).toContain('<dthd width="25%"><strong>Term</strong></dthd><ddhd>Meaning</ddhd>')
  const actions = openRow('dd')
  expect(actions('toggleGlossaryRowHeader').disabled).toBe(true)
  expect(actions('deleteGlossaryRow').disabled).toBe(true)
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  const toggle = openRow('ddhd')('toggleGlossaryRowHeader')
  expect(toggle.getAttribute('aria-checked')).toBe('true')
  toggle.click()
  expect(editor.getHTML()).toBe(before)
})

it('creates one editable caption and returns to its end after reload', async () => {
  const editor = create(glossary)
  const menu = openRow('dd', 1)
  expect(menu('glossaryCaption').textContent).toBe('Подпись глоссария')
  expect(menu('deleteGlossaryList').textContent).toBe('Удалить глоссарий')
  for (const name of ['mergeCells', 'splitCell', 'addColumnBefore', 'addColumnAfter', 'deleteColumn']) {
    expect(menu(name)).toBeNull()
  }
  menu('glossaryCaption').click()
  expect(editor.state.selection.$from.parent.textContent).toBe('Глоссарий.')
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxGlossaryCaption')
  expect(editor.state.selection.$from.parentOffset).toBe('Глоссарий.'.length)
  editor.commands.insertContent(' Словарь')
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  openRow('dt')('glossaryCaption').click()
  expect(editor.view.dom.querySelectorAll('dl > dlcaption')).toHaveLength(1)
  expect(editor.state.selection.$from.parentOffset).toBe('Глоссарий. Словарь'.length)
})

it('inserts and removes paired cells above and below the clicked row', () => {
  const editor = create(glossary)
  const before = editor.getHTML()
  openRow('dd', 1)('insertGlossaryRowBefore').click()
  expect(editor.state.selection.$from.index(-1)).toBe(2)
  expect(editor.state.selection.$from.parent.attrs.width).toBe('25%')
  openRow('dt', 1)('deleteGlossaryRow').click()
  expect(editor.getHTML()).toBe(before)
  openRow('dt', 1)('insertGlossaryRowAfter').click()
  expect(editor.state.selection.$from.index(-1)).toBe(4)
  openRow('dd', 2)('deleteGlossaryRow').click()
  expect(editor.getHTML()).toBe(before)
  editor.state.doc.check()
})

it('deletes the only glossary as a unit and supports undo', () => {
  const editor = create('<dl><dt>A</dt><dd>B</dd></dl>')
  const actions = openRow('dt')
  expect(actions('deleteGlossaryRow').disabled).toBe(true)
  actions('deleteGlossaryList').click()
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(editor.getHTML()).not.toContain('<dl>')
  editor.commands.undo()
  expect(editor.getHTML()).toContain('<dl>')
})

it('tabs through headers and values, skipping the caption and creating a final row', () => {
  const editor = create('<dl><caption>Title</caption><dthd>Term</dthd><ddhd>Description</ddhd><dt>A</dt><dd>B</dd></dl>')
  editor.commands.setTextSelection(editor.view.posAtDOM(editor.view.dom.querySelector('dthd')!, 0))
  for (const name of ['ophxDefinitionHeader', 'ophxTerm', 'ophxDefinition', 'ophxTerm']) {
    expect(tab()).toBe(true)
    expect(editor.state.selection.$from.parent.type.name).toBe(name)
  }
  expect(editor.view.dom.querySelectorAll('dt')).toHaveLength(2)
  for (const text of ['B', 'A', 'Description', 'Term']) {
    expect(tab(true)).toBe(true)
    expect(editor.state.selection.$from.parent.textContent).toBe(text)
  }
  expect(tab(true)).toBe(false)
})

it.each([
  [0, '<dl><dt></dt><dd></dd></dl><p><strong>AB</strong></p>'],
  [1, '<p><strong>AB</strong></p><dl><dt></dt><dd></dd></dl>'],
  [2, '<p><strong>AB</strong></p><dl><dt></dt><dd></dd></dl>'],
] as const)('inserts around a formatted paragraph at offset %i without splitting it', (offset, expected) => {
  const editor = create('<p><strong>AB</strong></p><p>Next</p>')
  editor.commands.setTextSelection(1 + offset)
  const book = document.querySelector<HTMLButtonElement>('[data-action="glossary"]')!
  book.click()
  book.click()
  expect(editor.getHTML()).toBe(expected + '<p>Next</p>')
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxTerm')
  instance.undo()
  expect(editor.getHTML()).toBe('<p><strong>AB</strong></p><p>Next</p>')
})

it('replaces only the blank paragraph in the innermost section', async () => {
  const editor = create('<section><p>A</p><section><p></p><p>B</p></section></section><p>C</p>')
  editor.commands.setTextSelection(editor.view.posAtDOM(editor.view.dom.querySelector('section section p')!, 0))
  buttons()[0].click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxTerm')
  editor.commands.insertContent('OPHX')
  await instance.loadOphx(await instance.saveOphx())
  expect(editor.getHTML()).toContain('<section><p>A</p><section><dl><dt>OPHX</dt><dd></dd></dl><p>B</p></section></section>')
})

it('inserts a final glossary without creating a trailing paragraph, even after reopening', async () => {
  const editor = create('<p>Before</p>')
  editor.commands.setTextSelection(7)
  buttons()[0].click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxTerm')
  expect(editor.getHTML()).toBe('<p>Before</p><dl><dt></dt><dd></dd></dl>')
  editor.commands.insertContent('Term')
  await instance.loadOphx(await instance.saveOphx())
  expect(editor.getHTML()).toBe('<p>Before</p><dl><dt>Term</dt><dd></dd></dl>')
})

it.each([40, 180])('creates a paragraph only on a click above or below a glossary at y=%i', y => {
  const editor = create('<dl><dt>A</dt><dd>B</dd></dl>')
  const root = editor.view.dom
  const dl = root.querySelector('dl')!
  dl.getBoundingClientRect = () => new DOMRect(30, 60, 400, 100)
  const press = (clientX: number, clientY: number) => root.dispatchEvent(
    new MouseEvent('mousedown', { clientX, clientY, bubbles: true, cancelable: true }))
  const before = editor.getHTML()
  expect(press(10, 90)).toBe(false)
  expect(press(450, 90)).toBe(false)
  expect(editor.getHTML()).toBe(before)
  expect(press(80, y)).toBe(false)
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(root.querySelector('.ProseMirror-gapcursor')).toBeNull()
  editor.commands.insertContent('Text')
  expect(editor.getHTML()).toBe(y === 40 ? '<p>Text</p>' + before : before + '<p>Text</p>')
})

it('migrates legacy glossary grid styles without changing table captions', async () => {
  create()
  const css = `dl > caption { grid-column: 1 / -1; }
dl:not(:has(> caption))::before { content: ""; grid-row: 1; grid-column: 1; }
table > caption { text-align: right; }`
  const html = '<dl><caption>Terms</caption><dt>A</dt><dd>B</dd></dl>'
  const doc = await importOphx(await exportOphx(html, { styles: { 'old.css': css } }))
  expect(doc.styles['old.css']).toContain('dl > dlcaption { grid-column: 1 / -1; }')
  expect(doc.styles['old.css']).not.toContain('grid-row: 1')
  expect(doc.styles['old.css']).toContain('table > caption { text-align: right; }')
})
