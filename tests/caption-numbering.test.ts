import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { importOphx } from '../src/editor/ophx-archive.js'

const table = '<table><tbody><tr><td>A</td></tr></tbody></table>'
let instance: OphxEditor
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

function create(content = table) {
  const panel = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, panel, locale: 'ru', content, editableStorageKey: null })
  instance.editor.view.setProps({ handleScrollToSelection: () => true })
  panel.querySelector<HTMLButtonElement>('[data-tab="style"]')!.click()
  return panel.querySelector<HTMLSelectElement>('[data-pane="style"] select[name="captionStyle"]')!
}

function style(select: HTMLSelectElement, value: string) {
  select.value = value
  select.dispatchEvent(new Event('change'))
}

function edit(index = 0) {
  const cell = instance.editor.view.dom.querySelectorAll('td')[index]
  cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  document.querySelector<HTMLButtonElement>('[data-command="tableCaption"]')!.click()
  expect(document.querySelector('.ophx-table-menu')).toBeNull()
  const field = instance.editor.view.dom.querySelectorAll('td')[index].closest('table')!.caption!
    .querySelector<HTMLElement>('.ophx-caption-text')!
  expect(document.activeElement).toBe(field)
  const range = document.getSelection()!.getRangeAt(0)
  expect(range.collapsed).toBe(true)
  expect(range.startContainer).toBe(field)
  expect(range.startOffset).toBe(field.childNodes.length)
  return field
}

it('creates an inline caption on the targeted table and updates it while typing', async () => {
  create(table + table)
  const field = edit(1)
  expect(field.textContent).toBe('Таблица.')
  expect(instance.editor.view.dom.querySelector('table')!.caption).toBeNull()
  field.textContent += ' <A> & B'
  field.dispatchEvent(new Event('input', { bubbles: true }))
  expect(document.activeElement).toBe(field)
  expect(instance.getHTML()).toContain('<caption>Таблица. &lt;A&gt; &amp; B</caption>')
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.html).toContain('<caption>Таблица. &lt;A&gt; &amp; B</caption>')
  expect(saved.styles['default.css']).toContain('body table > caption { text-align: right')
  field.textContent = ''
  field.dispatchEvent(new Event('input', { bubbles: true }))
  field.blur()
  expect(instance.getHTML()).not.toContain('caption')
})

it('preserves rich content when appending text and restores it on undo', () => {
  create(table.replace('<tbody>', '<caption><strong>Title</strong></caption><tbody>'))
  const field = edit()
  expect(instance.getHTML()).toContain('<strong>Title</strong>')
  field.append(' more')
  field.dispatchEvent(new Event('input', { bubbles: true }))
  expect(instance.getHTML()).toContain('<caption><strong>Title</strong> more</caption>')
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(instance.editor.view.hasFocus()).toBe(true)
  instance.editor.commands.undo()
  expect(instance.getHTML()).toContain('<caption><strong>Title</strong></caption>')
})

it('disables direct caption editing outside edit mode', () => {
  create()
  edit()
  for (const mode of ['view', 'fill', 'edit'] as const) {
    instance.setMode(mode)
    expect(instance.editor.view.dom.querySelector<HTMLElement>('.ophx-caption-text')!.contentEditable)
      .toBe(String(mode === 'edit'))
  }
})

it('round trips the selected style without duplicating prefixes or changing other CSS', async () => {
  const select = create(table.replace('<tbody>', '<caption>Title</caption><tbody>'))
  style(select, 'upper-roman')
  expect(instance.editor.view.dom.dataset.captionStyle).toBe('ru-upper-roman')
  const styles = { 'a.css': 'body {}', 'b.css': 'p {}' }
  const file = await instance.saveOphx({ specVersion: '0.4.7', styles, activeStylesheet: 'b.css' })
  style(select, '')
  await instance.loadOphx(file)
  expect(select.value).toBe('upper-roman')
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.styles['a.css']).toBe(styles['a.css'])
  expect(saved.styles['b.css'].match(/counter-reset/g)).toHaveLength(1)
  expect(saved.styles['b.css']).toContain('counter(ophx-figure, upper-roman)')
  expect(saved.html).toContain('<caption>Title</caption>')
  style(select, '')
  expect((await importOphx(await instance.saveOphx())).styles).toEqual(styles)
})

it('supports undo and respects fill and view modes', () => {
  const select = create()
  style(select, 'decimal')
  expect(instance.editor.state.doc.attrs.captionStyle).toBe('ru-decimal')
  instance.editor.commands.undo()
  expect(select.value).toBe('')
  instance.setMode('fill')
  expect(select.disabled).toBe(true)
  instance.setMode('view')
  expect(select.disabled).toBe(true)
})

it('retains the style in JSON, resets it for plain HTML and honors disabled CSS', async () => {
  const select = create()
  style(select, 'decimal')
  const json = instance.getJSON()
  const file = await instance.saveOphx({ specVersion: '0.4.7', activeStylesheet: null })
  expect((await importOphx(file)).activeStylesheet).toBeNull()
  instance.setContent(table)
  expect(select.value).toBe('')
  instance.setContent(json)
  expect(select.value).toBe('decimal')
})

it('uses the automatic table prefix only once for new table and glossary captions', () => {
  const select = create(table + '<dl><dt>A</dt><dd>B</dd></dl>')
  style(select, 'decimal')
  expect(edit().textContent).toBe('')
  const editor = instance.editor
  editor.view.dom.querySelector('dt')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  document.querySelector<HTMLButtonElement>('[data-command="glossaryCaption"]')!.click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxGlossaryCaption')
  editor.commands.insertContent('Словарь')
  expect(instance.getHTML()).toContain('<dl><caption>Словарь</caption>')
})
