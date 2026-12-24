import { TableMap } from '@tiptap/pm/tables'
import { afterEach, expect, it } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, readZipEntryText } from './helpers/zip.js'

const options = { specVersion: '0.4.7' }
let editor: OphxEditor
afterEach(() => editor?.destroy())

function create(content = '<p></p>') {
  editor = new OphxEditor({ element: document.createElement('div'), content })
  return editor.editor
}

function parse(html: string) {
  return new DOMParser().parseFromString(html, 'text/html')
}

async function archive(body: string) {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: '<ophx version="0.4.7"/>' },
    { name: 'meta.xml', content: '<metadata/>' },
    { name: 'document.html', content: `<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body>${body}</body></html>` },
  ])
}

const complex = `<table id="prices" width="85%">
  <caption>Цена <strong>за <em>год</em></strong> &amp; НДС</caption>
  <thead><tr><th rowspan="2" width="40%">Год</th><th colspan="2">Сумма</th></tr>
    <tr><th width="30%">План</th><th width="30%">Факт</th></tr></thead>
  <tbody><tr><td rowspan="2">2026</td><td align="right">100</td><td>90</td></tr>
    <tr><td colspan="2">Итого</td></tr></tbody></table><p>После таблицы</p>`

it('preserves the grid, inline caption, groups and the following paragraph after editing twice', async () => {
  const tiptap = create()
  await editor.loadOphx(await archive(complex))
  for (let pass = 0; pass < 2; pass++) {
    const table = tiptap.state.doc.firstChild!
    expect(table.type.name).toBe('table')
    expect(table.childCount).toBe(4)
    expect(TableMap.get(table)).toMatchObject({ width: 3, height: 4, problems: null })
    expect(tiptap.view.dom.querySelector('caption strong em')?.textContent).toBe('год')
    tiptap.commands.insertContentAt(4, 'X')
    const blob = await editor.saveOphx()
    const doc = parse(await readZipEntryText(blob, 'document.html'))
    const saved = doc.querySelector('table#prices')!
    expect(Array.from(saved.children, el => el.localName)).toEqual(['caption', 'thead', 'tbody'])
    expect(saved.getAttribute('width')).toBe('85%')
    expect(saved.querySelector('caption')?.textContent).toBe('Цена за год & НДС')
    expect(saved.querySelectorAll('thead tr')).toHaveLength(2)
    expect(saved.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(saved.querySelector('thead th[rowspan="2"]')?.textContent).toBe('X'.repeat(pass + 1) + 'Год')
    expect(saved.querySelector('thead th[colspan="2"]')?.textContent).toBe('Сумма')
    expect(saved.querySelector('tbody td[align="right"]')?.textContent).toBe('100')
    expect(saved.querySelector('tbody td[colspan="2"]')?.textContent).toBe('Итого')
    expect(saved.querySelector('tbody td[rowspan="2"]')?.textContent).toBe('2026')
    expect(saved.nextElementSibling?.textContent).toBe('После таблицы')
    await editor.loadOphx(blob)
  }
})

it('does not promote explicit body headers or borrow a nested caption', async () => {
  create()
  const inner = '<table><caption>Inner</caption><tbody><tr><td>Value</td></tr></tbody></table>'
  await editor.loadOphx(await archive(`<table><tbody><tr><th>Label</th></tr><tr><td>${inner}</td></tr></tbody></table>`))
  const doc = parse(editor.getHTML())
  expect(doc.querySelector('thead')).toBeNull()
  expect(doc.querySelectorAll('caption')).toHaveLength(1)
  expect(doc.querySelector('td table > caption')?.textContent).toBe('Inner')
})

it('writes the header selected when inserting a table and keeps table commands available', async () => {
  const tiptap = create()
  expect(tiptap.commands.insertTable({ rows: 3, cols: 2, withHeaderRow: true })).toBe(true)
  expect(tiptap.commands.addColumnAfter()).toBe(true)
  const doc = parse((await importOphx(await editor.saveOphx(options))).html)
  expect(doc.querySelectorAll('thead th')).toHaveLength(3)
  expect(doc.querySelectorAll('tbody td')).toHaveLength(6)
})

it('maps column widths around spans and converts points to pixels, not percentages', async () => {
  create()
  await editor.loadOphx(await archive(`<table><colgroup><col style="width: 20%"><col width="30%"><col width="50%"></colgroup>
    <tbody><tr><td rowspan="2">A</td><td colspan="2">B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table>
    <table><tbody><tr><td colwidth="180pt">E</td><td colwidth="120">F</td></tr></tbody></table>`))
  const doc = parse(await readZipEntryText(await editor.saveOphx(), 'document.html'))
  expect(Array.from(doc.querySelectorAll('td'), cell => cell.getAttribute('width')))
    .toEqual(['20%', '80%', '30%', '50%', '240', '120'])
  expect(doc.querySelector('colgroup, [colwidth]')).toBeNull()
})

it('serializes alignment and removes editor-only widths in direct 0.4.7 exports', async () => {
  const file = await exportOphx('<table style="min-width: 20px"><tbody><tr><td style="text-align: center" colwidth="45%">T</td></tr></tbody></table>', options)
  const doc = parse(await readZipEntryText(file, 'document.html'))
  expect(doc.querySelector('td[align="center"][width="45%"]')).not.toBeNull()
  expect(doc.querySelector('[style], [colwidth]')).toBeNull()
})

it.each([
  '<caption>One</caption><caption>Two</caption>',
  '<caption><p>Block</p></caption>',
  '<tbody><tr><td>First body</td></tr></tbody>',
])('rejects ambiguous groups or unsupported captions before data is lost: %s', async extra => {
  const html = `<table>${extra}<tbody><tr><td>Value</td></tr></tbody></table>`
  await expect(importOphx(await archive(html))).rejects.toThrow(/caption|tbody/)
  await expect(exportOphx(html, options)).rejects.toThrow(/caption|tbody/)
})

it('normalizes legacy glossary widths on archive import and direct export', async () => {
  const html = '<dl width="360pt"><dt width="180pt">A</dt><dd>B</dd></dl>'
  const imported = await importOphx(await archive(html))
  const exported = await readZipEntryText(await exportOphx(html, options), 'document.html')
  for (const source of [imported.html, exported]) {
    const doc = parse(source)
    expect(doc.querySelector('dl')?.getAttribute('width')).toBe('480')
    expect(doc.querySelector('dt')?.getAttribute('width')).toBe('240')
  }
})
