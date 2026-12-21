import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { readZipEntryText } from './helpers/zip.js'

const table = `<table id="items"><caption>Prices</caption><tbody>
  <tr><td colspan="2" width="100%" align="center"><strong>Title</strong></td></tr>
  <tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>`
let instance: OphxEditor

function create(content = table) {
  const toolbar = document.createElement('div')
  const element = document.createElement('div')
  document.body.append(toolbar, element)
  instance = new OphxEditor({ toolbar, element, content, locale: 'ru', editableStorageKey: null })
  instance.editor.view.coordsAtPos = () => new DOMRect()
  return instance.editor
}

function toggle() {
  if (!document.querySelector('.ophx-table-menu')) {
    instance.editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
  }
  return document.querySelector<HTMLButtonElement>('[data-command="toggleHeaderRow"]')!
}

function parsed(html: string) {
  return new DOMParser().parseFromString(html, 'text/html')
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

it('toggles the first row and keeps content, widths, spans and alignment', async () => {
  const editor = create()
  editor.commands.setTextSelection(4)
  const pos = editor.state.selection.from
  expect(toggle().getAttribute('aria-checked')).toBe('false')
  expect(toggle().disabled).toBe(false)
  toggle().click()
  expect(toggle().getAttribute('aria-checked')).toBe('true')
  expect(editor.state.selection.from).toBe(pos)
  const blob = await instance.saveOphx({ specVersion: '0.4.7' })
  const doc = parsed(await readZipEntryText(blob, 'document.html'))
  expect(doc.querySelector('table#items > caption + thead th[colspan="2"][width="100%"][align="center"] strong')?.textContent).toBe('Title')
  expect(doc.querySelectorAll('tbody tr')).toHaveLength(2)
  await instance.loadOphx(blob)
  editor.commands.setTextSelection(4)
  expect(toggle().getAttribute('role')).toBe('menuitemcheckbox')
  expect(toggle().getAttribute('aria-checked')).toBe('true')
  toggle().click()
  expect(toggle().getAttribute('aria-checked')).toBe('false')
  const result = parsed(instance.getHTML())
  expect(result.querySelector('thead, th')).toBeNull()
  expect(result.querySelectorAll('tbody tr')).toHaveLength(3)
  expect(result.querySelector('td strong')?.textContent).toBe('Title')
})

it('updates checkbox state on undo and redo without changing body header cells', () => {
  create('<table><tbody><tr><td>A</td><td>B</td></tr><tr><th>Label</th><td>Value</td></tr></tbody></table>')
  toggle().click()
  expect(parsed(instance.getHTML()).querySelectorAll('thead th')).toHaveLength(2)
  instance.undo()
  expect(toggle().getAttribute('aria-checked')).toBe('false')
  instance.redo()
  expect(toggle().getAttribute('aria-checked')).toBe('true')
  expect(parsed(instance.getHTML()).querySelector('tbody th')?.textContent).toBe('Label')
})

function rowMenu(index: number) {
  const cell = instance.editor.view.dom.querySelectorAll('tr')[index].cells[0]
  cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
  return toggle()
}

it('round trips non-contiguous headers and keeps a body when every row is marked', async () => {
  create()
  rowMenu(2).click()
  rowMenu(0).click()
  const archive = await instance.saveOphx({ specVersion: '0.4.7' })
  const saved = parsed(await readZipEntryText(archive, 'document.html'))
  expect(saved.querySelectorAll('thead tr')).toHaveLength(1)
  expect(saved.querySelectorAll('tbody tr:first-child td')).toHaveLength(2)
  expect(saved.querySelectorAll('tbody tr:last-child th')).toHaveLength(2)
  await instance.loadOphx(archive)
  expect(rowMenu(2).getAttribute('aria-checked')).toBe('true')
  rowMenu(1).click()
  const all = await instance.saveOphx()
  await instance.loadOphx(all)
  const result = parsed(instance.getHTML())
  expect(result.querySelectorAll('thead tr')).toHaveLength(2)
  expect(result.querySelectorAll('tbody tr')).toHaveLength(1)
  expect(result.querySelectorAll('td')).toHaveLength(0)
  rowMenu(0).click()
  const changed = parsed(instance.getHTML())
  expect(changed.querySelector('thead')).toBeNull()
  expect(changed.querySelectorAll('tbody th')).toHaveLength(4)
  expect(Array.from(changed.querySelectorAll('tr'), row => row.textContent)).toEqual(['Title', 'AB', 'CD'])
})

it('allows a single header row inside the required tbody', () => {
  const editor = create('<table><tbody><tr><td>One row</td></tr></tbody></table>')
  expect(editor.commands.toggleHeaderRow()).toBe(true)
  expect(parsed(instance.getHTML()).querySelector('tbody th')?.textContent).toBe('One row')
  toggle().click()
  expect(parsed(instance.getHTML()).querySelector('tbody td')?.textContent).toBe('One row')
})

it('never cuts a rowspan at the header boundary', () => {
  create('<table><tbody><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr><tr><td>D</td><td>E</td></tr></tbody></table>')
  rowMenu(0).click()
  expect(parsed(instance.getHTML()).querySelector('thead')).toBeNull()
  rowMenu(1).click()
  const result = parsed(instance.getHTML())
  expect(result.querySelectorAll('thead tr')).toHaveLength(2)
  expect(result.querySelector('thead th[rowspan="2"]')?.textContent).toBe('A')
  rowMenu(1).click()
  expect(parsed(instance.getHTML()).querySelector('thead')).toBeNull()
})

it.each(['view', 'fill'] as const)('protects table structure in %s mode', mode => {
  const editor = create()
  instance.setMode(mode)
  expect(editor.commands.toggleHeaderRow()).toBe(false)
  expect(instance.getHTML()).not.toContain('<thead>')
})

it('prepares one print table, leaving the live rows and selection intact, and cleans up on destroy', () => {
  const editor = create()
  editor.commands.toggleHeaderRow()
  const before = instance.getHTML()
  const selection = editor.state.selection
  const root = editor.view.dom
  window.dispatchEvent(new Event('beforeprint'))
  window.dispatchEvent(new Event('beforeprint'))
  expect(root.querySelectorAll('.ophx-print-table')).toHaveLength(1)
  expect(root.querySelector('.ophx-print-table thead th')?.textContent).toBe('Title')
  expect(root.querySelectorAll('.ophx-print-table tbody tr')).toHaveLength(2)
  expect(editor.state.selection.eq(selection)).toBe(true)
  expect(instance.getHTML()).toBe(before)
  window.dispatchEvent(new Event('afterprint'))
  expect(root.querySelector('.ophx-print-table')).toBeNull()
  window.dispatchEvent(new Event('beforeprint'))
  instance.destroy()
  window.dispatchEvent(new Event('beforeprint'))
  expect(root.querySelector('.ophx-print-table')).toBeNull()
})
