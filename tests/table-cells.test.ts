import { afterEach, expect, it } from 'vitest'
import { TableMap } from '@tiptap/pm/tables'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { readZipEntryText } from './helpers/zip.js'

const table = `<table><caption>Test</caption><tbody>
  <tr><td width="20%"><strong>A</strong></td><td width="30%">B</td><td width="50%">C</td></tr>
  <tr><td width="20%">D</td><td width="30%"><em>E</em></td><td width="50%">F</td></tr>
  <tr><td width="20%">G</td><td width="30%">H</td><td width="50%">I</td></tr>
</tbody></table>`
let instance: OphxEditor

function create(content = table, locale: 'ru' | 'en' = 'ru') {
  const toolbar = document.createElement('div')
  const element = document.createElement('div')
  document.body.append(toolbar, element)
  instance = new OphxEditor({ toolbar, element, content, locale, editableStorageKey: null })
  instance.editor.view.coordsAtPos = () => new DOMRect()
  return instance.editor
}

function select(anchor: number, head: number) {
  const { editor } = instance
  const map = TableMap.get(editor.state.doc.firstChild!)
  editor.commands.setCellSelection({ anchorCell: map.map[anchor] + 1, headCell: map.map[head] + 1 })
}

function button(name: string) {
  if (!document.querySelector('.ophx-table-menu')) {
    instance.editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
  }
  const group = document.querySelector<HTMLButtonElement>('.ophx-table-menu [aria-haspopup]')!
  if (group.getAttribute('aria-expanded') === 'false') group.click()
  return document.querySelector<HTMLButtonElement>(`.ophx-table-menu [data-command="${name}"]`)!
}

function cells() {
  const doc = new DOMParser().parseFromString(instance.getHTML(), 'text/html')
  return Array.from(doc.querySelectorAll('td,th'))
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

it('merges a reverse rectangle from the context menu and splits into four cells', () => {
  const editor = create()
  select(4, 0)
  expect(editor.view.dom.querySelectorAll('.selectedCell')).toHaveLength(4)
  expect(button('mergeCells').textContent).toBe('Объединить ячейки')
  expect(button('mergeCells').disabled).toBe(false)
  expect(button('splitCell').disabled).toBe(true)
  button('mergeCells').click()
  const merged = cells()[0]
  expect(merged.colSpan).toBe(2)
  expect(merged.rowSpan).toBe(2)
  expect(merged.textContent).toBe('ABDE')
  expect(merged.querySelector('strong')?.textContent).toBe('A')
  expect(merged.querySelector('em')?.textContent).toBe('E')
  expect(merged.getAttribute('width')).toBe('50%')
  expect(button('mergeCells').disabled).toBe(true)
  expect(button('splitCell').disabled).toBe(false)
  button('splitCell').click()
  expect(cells().map(cell => cell.textContent)).toEqual(['ABDE', '', 'C', '', '', 'F', 'G', 'H', 'I'])
  expect(cells().map(cell => cell.getAttribute('width'))).toEqual(Array(3).fill(['20%', '30%', '50%']).flat())
  expect(TableMap.get(editor.state.doc.firstChild!).problems).toBeNull()
})

it('does not merge a single cell or split a regular cell', () => {
  const editor = create(table, 'en')
  select(0, 0)
  expect(button('splitCell').textContent).toBe('Split cell')
  expect(button('mergeCells').disabled).toBe(true)
  expect(button('splitCell').disabled).toBe(true)
  expect(editor.commands.mergeOrSplit()).toBe(false)
})

it('undoes and redoes merge and split as separate operations', () => {
  const editor = create()
  select(0, 1)
  expect(editor.commands.mergeCells()).toBe(true)
  expect(editor.commands.splitCell()).toBe(true)
  expect(instance.undo()).toBe(true)
  expect(cells()[0].colSpan).toBe(2)
  expect(instance.undo()).toBe(true)
  expect(cells()[1].textContent).toBe('B')
  expect(instance.redo()).toBe(true)
  expect(cells()[0].textContent).toBe('AB')
  expect(instance.redo()).toBe(true)
  expect(cells()[1].textContent).toBe('')
})

it('preserves spans and formatting on disk and splits from the caret after reload', async () => {
  const editor = create()
  select(0, 4)
  editor.commands.mergeCells()
  const blob = await instance.saveOphx({ specVersion: '0.4.7' })
  const html = await readZipEntryText(blob, 'document.html')
  expect(html).not.toContain('splitWidths')
  await instance.loadOphx(blob)
  expect(cells()[0].rowSpan).toBe(2)
  expect(cells()[0].colSpan).toBe(2)
  editor.commands.setTextSelection(4)
  expect(editor.commands.splitCell()).toBe(true)
  expect(cells()[0].querySelector('em')?.textContent).toBe('E')
  expect(cells()[1].getAttribute('width')).toBe('30%')
  const saved = await instance.saveOphx()
  expect(await readZipEntryText(saved, 'document.html')).not.toMatch(/rowspan|colspan/)
})

it('keeps headers and body separate and permits merging within a header', () => {
  const editor = create('<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>C</td><td>D</td></tr></tbody></table>')
  select(0, 2)
  expect(editor.can().mergeCells()).toBe(false)
  expect(editor.commands.mergeCells()).toBe(false)
  select(0, 1)
  expect(editor.commands.mergeCells()).toBe(true)
  expect(cells()[0].localName).toBe('th')
  expect(cells()[0].colSpan).toBe(2)
})

it.each(['view', 'fill'] as const)('prevents commands in %s mode', mode => {
  const editor = create()
  select(0, 1)
  instance.setMode(mode)
  expect(editor.can().mergeCells()).toBe(false)
  expect(editor.commands.mergeCells()).toBe(false)
  expect(cells()).toHaveLength(9)
  expect(document.querySelector('.ophx-table-menu')).toBeNull()
})

it('rejects a selection that cuts through an existing span', () => {
  const editor = create()
  select(1, 4)
  editor.commands.mergeCells()
  select(0, 2)
  expect(editor.can().mergeCells()).toBe(false)
  expect(editor.commands.mergeCells()).toBe(false)
  expect(cells()[1].rowSpan).toBe(2)
})

it('round-trips a full-table merge and splits all covered rows', async () => {
  const editor = create()
  select(0, 8)
  expect(editor.commands.mergeCells()).toBe(true)
  expect(cells()).toHaveLength(1)
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(cells()[0].rowSpan).toBe(3)
  expect(cells()[0].colSpan).toBe(3)
  select(0, 0)
  expect(editor.commands.splitCell()).toBe(true)
  expect(cells()).toHaveLength(9)
  expect(cells()[0].textContent).toBe('ABCDEFGHI')
  expect(cells().slice(1).every(cell => !cell.textContent)).toBe(true)
})

it('retains pixel widths from a resized row on split and exports the merged total', async () => {
  const editor = create('<table><tbody><tr><td colwidth="120">A</td><td colwidth="200">B</td></tr></tbody></table>')
  select(0, 1)
  expect(editor.commands.mergeCells()).toBe(true)
  const blob = await instance.saveOphx({ specVersion: '0.4.7' })
  const html = await readZipEntryText(blob, 'document.html')
  expect(new DOMParser().parseFromString(html, 'text/html').querySelector('td')?.width).toBe('320')
  expect(editor.commands.splitCell()).toBe(true)
  expect(cells().map(cell => cell.getAttribute('colwidth'))).toEqual(['120', '200'])
})

it('clears marks in a selected column without touching intervening cells', () => {
  const editor = create(table.replace('>D</td>', '><strong>D</strong></td>')
    .replace('>B</td>', '><em>B</em></td>'), 'en')
  select(3, 0)
  const clear = document.querySelector<HTMLButtonElement>('[data-action="clearFormatting"]')!
  expect(clear.title).toBe('Clear formatting')
  clear.click()
  expect(cells()[0].querySelector('strong')).toBeNull()
  expect(cells()[1].querySelector('em')?.textContent).toBe('B')
  expect(cells()[3].querySelector('strong')).toBeNull()
  expect(cells()[4].querySelector('em')?.textContent).toBe('E')
  expect(editor.view.dom.querySelectorAll('.selectedCell')).toHaveLength(2)
})

it.each([
  [1, 0, ['top bottom left', 'top right bottom']],
  [0, 3, ['top right left', 'right bottom left']],
  [4, 0, ['top left', 'top right', 'bottom left', 'right bottom']],
] as const)('outlines only the outer edges of a selection from %i to %i', (anchor, head, sides) => {
  const editor = create()
  const before = instance.getHTML()
  select(anchor, head)
  const cells = editor.view.dom.querySelectorAll('.selectedCell')
  expect(Array.from(cells, cell => cell.getAttribute('data-ophx-selection'))).toEqual(sides)
  expect(instance.getHTML()).toBe(before)
  editor.commands.setTextSelection(4)
  expect(editor.view.dom.querySelector('[data-ophx-selection]')).toBeNull()
})

it('shares one selection outline across a spanning header and two body cells', () => {
  const editor = create('<table><thead><tr><th colspan="2">AB</th></tr></thead>' +
    '<tbody><tr><td>A</td><td>B</td></tr></tbody></table>')
  select(0, 3)
  expect(Array.from(editor.view.dom.querySelectorAll('.selectedCell'),
    cell => cell.getAttribute('data-ophx-selection'))).toEqual([
    'top right left', 'bottom left', 'right bottom',
  ])
})
