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
  return panel.querySelector<HTMLSelectElement>('[data-pane="style"] select')!
}

function style(select: HTMLSelectElement, value: string) {
  select.value = value
  select.dispatchEvent(new Event('change'))
}

function edit(index = 0) {
  const cell = instance.editor.view.dom.querySelectorAll('td')[index]
  cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  document.querySelector<HTMLButtonElement>('[data-command="tableCaption"]')!.click()
  return document.querySelector<HTMLInputElement>('.ophx-table-menu input')!
}

it('adds plain text to the targeted table and removes it', () => {
  create(table + table)
  const input = edit(1)
  input.value = '  <A> & B  '
  input.form!.requestSubmit()
  expect(instance.editor.view.dom.querySelectorAll('table')[1].caption?.textContent).toBe('<A> & B')
  expect(instance.getHTML()).toContain('<caption>&lt;A&gt; &amp; B</caption>')
  edit(1).form!.querySelector<HTMLButtonElement>('button[type=button]')!.click()
  expect(instance.getHTML()).not.toContain('caption')
})

it('preserves rich content on unchanged submission and restores it on undo', () => {
  create(table.replace('<tbody>', '<caption><strong>Title</strong></caption><tbody>'))
  edit().form!.requestSubmit()
  expect(instance.getHTML()).toContain('<strong>Title</strong>')
  const input = edit()
  input.value = 'New'
  input.form!.requestSubmit()
  expect(instance.getHTML()).toContain('<caption>New</caption>')
  instance.editor.commands.undo()
  expect(instance.getHTML()).toContain('<strong>Title</strong>')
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
