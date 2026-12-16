import { afterEach, describe, expect, it } from 'vitest'
import { importOphx, OPHX_SPEC_VERSION_020 } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const CORE_ENTRIES = ['mimetype', 'ophx.xml', 'document.html']

function docHtml(body: string, head = ''): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title>${head}</head><body>${body}</body></html>`
}

function ophx20(body: string, files: Record<string, Uint8Array> = {}, head = '') {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: docHtml(body, head) },
    ...Object.entries(files).map(([name, content]) => ({ name, content })),
  ])
}

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

async function assetBytes(asset: Blob | Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  if (asset instanceof Uint8Array) return asset
  if (asset instanceof Blob) return new Uint8Array(await asset.arrayBuffer())
  return new Uint8Array(asset)
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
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

describe('OPHX HTML5 structures', () => {
  it('preserves a section container', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<section><h2>Title</h2><p>Text</p></section>'), 'a.ophx'))
    const section = parseHtml(editor.getHTML()).querySelector('section')
    expect(section).not.toBeNull()
    expect(section!.querySelector('h2')?.textContent).toBe('Title')
    expect(section!.querySelector('p')?.textContent).toBe('Text')
  })

  it('keeps only the title in hgroup when a section heading follows it', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<hgroup><h1>Title</h1><h2>Subtitle</h2></hgroup>'), 'a.ophx'))
    const hgroup = parseHtml(editor.getHTML()).querySelector('hgroup')
    expect(hgroup).not.toBeNull()
    expect(hgroup!.querySelector('h1')?.textContent).toBe('Title')
    expect(hgroup!.nextElementSibling?.tagName).toBe('H2')
    expect(hgroup!.nextElementSibling?.textContent).toBe('Subtitle')
  })

  it('preserves the ins mark', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<p>Text <ins>inserted</ins></p>'), 'a.ophx'))
    expect(parseHtml(editor.getHTML()).querySelector('ins')?.textContent).toBe('inserted')
  })

  it('preserves a checklist with checked state and order', async () => {
    const editor = createEditor()
    const body = '<ul data-type="checklist"><li><p><input type="checkbox" checked> First</p></li><li><p><input type="checkbox"> Second</p></li></ul>'
    await editor.loadOphx(toOphxFile(await ophx20(body), 'a.ophx'))
    const checklist = parseHtml(editor.getHTML()).querySelector('ul[data-type="checklist"]')
    expect(checklist).not.toBeNull()
    const boxes = checklist!.querySelectorAll('input[type="checkbox"]')
    expect(boxes).toHaveLength(2)
    expect(boxes[0].hasAttribute('checked')).toBe(true)
    expect(boxes[1].hasAttribute('checked')).toBe(false)
    expect(checklist!.textContent).toContain('First')
    expect(checklist!.textContent).toContain('Second')
  })

  it('keeps a regular ul as a plain bullet list', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<ul><li><p>Item</p></li></ul>'), 'a.ophx'))
    const parsed = parseHtml(editor.getHTML())
    expect(parsed.querySelector('ul')).not.toBeNull()
    expect(parsed.querySelector('ul[data-type="checklist"]')).toBeNull()
  })

  it('preserves code blocks with a language class', async () => {
    const editor = createEditor()
    const body = '<pre><code class="language-sql">SELECT * FROM t;</code></pre>'
    await editor.loadOphx(toOphxFile(await ophx20(body), 'a.ophx'))
    const code = parseHtml(editor.getHTML()).querySelector('pre code')
    expect(code?.textContent).toContain('SELECT * FROM t')
  })
})

const FULL_EXAMPLE_HEAD = '<link rel="stylesheet" href="default.css">'

const FULL_EXAMPLE_BODY = `<hgroup><h1>Пример документа</h1></hgroup>
<h2>Раздел первый</h2>
<p>Обычный абзац текста с <a href="https://example.com">внешней ссылкой</a>, <strong>важным фрагментом</strong> и условием, которое <del>больше не актуально</del> – вместо него действует <ins>новая формулировка</ins>.</p>
<ul><li><p>Общие требования к поставке</p><ol><li><p>Соответствие товара техническому заданию</p></li><li><p>Наличие сертификата соответствия</p></li></ol></li><li><p>Порядок приёмки товара</p></li></ul>
<table><thead><tr><th>Наименование</th><th>Количество</th><th>Цена</th></tr></thead><tbody><tr><td>Товар А</td><td>10</td><td>1 000 ₽</td></tr><tr><td>Товар Б</td><td>5</td><td>2 500 ₽</td></tr></tbody></table>
<figure><img src="image-1.png" alt="Иллюстрация" width="400"><figcaption>Рис. 1 – схема поставки</figcaption></figure>
<section><h2>Раздел второй</h2><p>Автор решил обернуть именно этот раздел в <code>section</code> – например, ради отдельной стилизации; граница обёртки – весь раздел целиком.</p></section>
<p>Чеклист перед отгрузкой:</p>
<ul data-type="checklist"><li><p><input type="checkbox" checked> Подготовить документы</p></li><li><p><input type="checkbox"> Согласовать с юристом</p></li></ul>
<p>Статус заказа запрашивается технической интеграцией поставщика:</p>
<pre>GET /api/v1/orders?status=pending</pre>
<p>Запрос к базе данных на стороне поставщика:</p>
<pre><code class="language-sql">SELECT * FROM orders WHERE status = 'pending';</code></pre>
<p>Исполнитель: <span class="ophx-field" contenteditable="true" data-ophx-field="contractor">Иванов</span></p>`

function fullExampleArchive() {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: docHtml(FULL_EXAMPLE_BODY, FULL_EXAMPLE_HEAD) },
    { name: 'default.css', content: 'body { color: #111; }' },
    { name: 'print.css', content: 'body { font-size: 12pt; }' },
    { name: 'image-1.png', content: PNG_BYTES },
  ])
}

describe('OPHX full example round-trip', () => {
  it('preserves structure, attributes and resources through load/save/load', async () => {
    const editor = createEditor()
    const first = await editor.loadOphx(toOphxFile(await fullExampleArchive(), 'example.ophx'))
    expect(first.specVersion).toBe(OPHX_SPEC_VERSION_020)
    expect(first.activeStylesheet).toBe('default.css')
    expect(Object.keys(first.styles).sort()).toEqual(['default.css', 'print.css'])
    expect(first.assets).toHaveProperty('image-1.png')

    const blob = await editor.saveOphx()
    const doc = await importOphx(toOphxFile(blob, 'example.ophx'))
    expect(doc.specVersion).toBe(OPHX_SPEC_VERSION_020)
    expect(Object.keys(doc.styles).sort()).toEqual(['default.css', 'print.css'])
    expect(doc.activeStylesheet).toBe('default.css')
    expect(Object.keys(doc.assets)).toEqual(['image-1.png'])
    expect(bytesEqual(await assetBytes(doc.assets['image-1.png']), PNG_BYTES)).toBe(true)

    const exported = await readZipEntryText(blob, 'document.html')
    const parsed = parseHtml(exported)

    expect(parsed.querySelector('hgroup h1')?.textContent).toBe('Пример документа')
    expect(parsed.querySelector('section h2')?.textContent).toBe('Раздел второй')
    expect(parsed.querySelector('ins')?.textContent).toBe('новая формулировка')
    expect(parsed.querySelector('figure img')?.getAttribute('alt')).toBe('Иллюстрация')
    expect(parsed.querySelector('figure img')?.getAttribute('width')).toBe('400')
    expect(parsed.querySelector('figcaption')?.textContent).toBe('Рис. 1 – схема поставки')
    expect(parsed.querySelector('table')).not.toBeNull()
    expect(parsed.querySelector('pre code.language-sql')?.textContent).toContain('SELECT * FROM orders')
    expect(exported).toContain('внешней ссылкой')
    expect(exported).toContain('больше не актуально')

    const checklist = parsed.querySelector('ul[data-type="checklist"]')
    expect(checklist).not.toBeNull()
    const boxes = checklist!.querySelectorAll('input[type="checkbox"]')
    expect(boxes).toHaveLength(2)
    expect(boxes[0].hasAttribute('checked')).toBe(true)
    expect(boxes[1].hasAttribute('checked')).toBe(false)
    expect(checklist!.textContent).toContain('Подготовить документы')

    expect(parsed.querySelector('[data-ophx-field="contractor"]')?.textContent).toBe('Иванов')
    expect(exported).not.toContain('data-ophx-source')

    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => !CORE_ENTRIES.includes(name))
    expect(names.sort()).toEqual(['default.css', 'image-1.png', 'print.css'])
  })
})
