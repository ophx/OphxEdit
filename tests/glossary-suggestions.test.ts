import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

const terms = '<dl><dt>АБ</dt><dd>Первая</dd><dt>Пусто</dt><dd></dd></dl>' +
  '<dl><dt>АВ</dt><dd>Вторая &amp; третья</dd></dl>'
let instance: OphxEditor

function create(html = '<p></p>', container?: HTMLElement) {
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, content: html + terms, editableStorageKey: null, popoverContainer: container })
  const editor = instance.editor
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect(30, 50, 1, 16))
  editor.view.setProps({ handleScrollToSelection: () => true })
  editor.commands.setTextSelection(1)
  return editor
}

function options() {
  return document.querySelectorAll<HTMLButtonElement>('.ophx-glossary-suggestions [role="option"]')
}

function key(key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  instance.editor.view.dom.dispatchEvent(event)
  return event.defaultPrevented
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

it('filters named entries from all lists and inserts an abbreviation and a plain space', async () => {
  const editor = create()
  editor.commands.insertContent('#')
  expect(options()).toHaveLength(3)
  editor.commands.insertContent('в')
  expect(options()).toHaveLength(1)
  options()[0].click()
  expect(options()).toHaveLength(0)
  editor.commands.insertContent('далее')
  expect(editor.getHTML()).toContain('<p><abbr title="Вторая &amp; третья">АВ</abbr> далее</p>')
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(editor.view.dom.querySelector('abbr')?.title).toBe('Вторая & третья')
})

it('uses arrows and Enter, reuses an existing space and undoes the replacement in one step', () => {
  const editor = create('<p>До после</p>')
  editor.commands.setTextSelection(3)
  editor.commands.insertContent(' #')
  expect(key('ArrowUp')).toBe(true)
  expect(options()[2].getAttribute('aria-selected')).toBe('true')
  expect(key('Enter')).toBe(true)
  expect(editor.view.dom.querySelector('p')?.textContent).toBe('До АВ после')
  editor.commands.undo()
  expect(editor.view.dom.querySelector('p')?.textContent).toBe('До # после')
  expect(options()).toHaveLength(0)
})

it('dismisses the menu with Escape without eating later input', () => {
  const editor = create()
  editor.commands.insertContent('#')
  expect(key('Escape')).toBe(true)
  editor.commands.insertContent('А')
  expect(options()).toHaveLength(0)
  expect(editor.view.dom.querySelector('p')?.textContent).toBe('#А')
})

it('does not open inside a URL, a definition or code', () => {
  const editor = create()
  editor.commands.insertContent('https://example.org/#')
  expect(options()).toHaveLength(0)
  editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize + 2)
  editor.commands.insertContent('#')
  expect(options()).toHaveLength(0)
  editor.commands.setTextSelection(1)
  editor.commands.setCode()
  editor.commands.insertContent('#')
  expect(options()).toHaveLength(0)
})

it('uses the host container and removes the list on mode changes and destroy', () => {
  const host = document.body.appendChild(document.createElement('aside'))
  const editor = create('<p></p>', host)
  editor.commands.insertContent('#')
  expect(host.querySelector('[role=listbox]')).not.toBeNull()
  instance.setMode('fill')
  expect(options()).toHaveLength(0)
  instance.setMode('edit')
  editor.commands.insertContent(' #')
  expect(options()).toHaveLength(3)
  instance.destroy()
  expect(host.childElementCount).toBe(0)
})

it('restores matches on backspace and closes when the cursor moves away', () => {
  const editor = create()
  editor.commands.insertContent('#А')
  expect(options()).toHaveLength(2)
  editor.commands.insertContent('я')
  expect(document.querySelector('.ophx-glossary-suggestions [role=status]')?.textContent).toBe('No matches found')
  expect(editor.view.dom.hasAttribute('aria-activedescendant')).toBe(false)
  expect(options()).toHaveLength(0)
  editor.commands.deleteRange({ from: 3, to: 4 })
  expect(options()).toHaveLength(2)
  editor.commands.setTextSelection(1)
  expect(options()).toHaveLength(0)
})

it('offers a term with no definition and preserves its empty title in OPHX', async () => {
  const editor = create()
  editor.commands.insertContent('#пуст')
  expect(options()).toHaveLength(1)
  key('Enter')
  expect(editor.getHTML()).toContain('<abbr title="">Пусто</abbr>')
  await instance.loadOphx(await instance.saveOphx())
  expect(editor.view.dom.querySelector('abbr')?.getAttribute('title')).toBe('')
})

it('closes the empty state with Escape without replacing the query', () => {
  const editor = create()
  editor.commands.insertContent('#xyz')
  expect(document.querySelector('[role=status]')).not.toBeNull()
  expect(key('Escape')).toBe(true)
  expect(document.querySelector('.ophx-glossary-suggestions')).toBeNull()
  expect(editor.view.dom.querySelector('p')?.textContent).toBe('#xyz')
})

it.each(['edit', 'view', 'fill'] as const)('shows a real definition tooltip on hover in %s mode', async mode => {
  const host = document.body.appendChild(document.createElement('div'))
  const editor = create('<p></p>', host)
  editor.commands.insertContent('#АВ')
  options()[0].click()
  await instance.loadOphx(await instance.saveOphx())
  instance.setMode(mode)
  const term = editor.view.dom.querySelector('abbr')!
  const before = editor.getHTML()
  const target = term.firstElementChild ?? term
  target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
  expect(host.querySelector('[role="tooltip"]')?.textContent).toBe('Вторая & третья')
  expect(editor.getHTML()).toBe(before)
  term.dispatchEvent(new MouseEvent('mouseleave'))
  expect(host.querySelector('[role="tooltip"]')).toBeNull()
})

it('looks up missing titles and handles empty definitions without modifying the document', () => {
  const editor = create('<p><abbr title="">АБ</abbr> <abbr title="">Пусто</abbr></p>')
  const [first, second] = editor.view.dom.querySelectorAll('abbr')
  first.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
  expect(document.querySelector('.ophx-term-tooltip')?.textContent).toBe('Первая')
  second.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
  expect(document.querySelector('.ophx-term-tooltip')?.textContent).toBe('No definition provided')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(document.querySelector('.ophx-term-tooltip')).toBeNull()
  expect(editor.getHTML()).toContain('<abbr title="">АБ</abbr>')
})
