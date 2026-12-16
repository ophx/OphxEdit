import { afterEach, describe, expect, it } from 'vitest'
import { importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

/**
 * Representative reconstruction of the sent document.html (the real file is not present in the
 * working tree). It covers every element/attribute type the patch must preserve.
 */
const DOCUMENT_HTML = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <title>Спецификация OPHX</title>
  <link rel="stylesheet" href="default.css">
</head>
<body>
<section autonumbers="false">
  <h2 id="intro">Введение</h2>
  <p>Текст введения со <a href="#delivery">ссылкой на раздел</a>.</p>
  <section data-type="toc">
    <h3 id="toc-contents">Содержание</h3>
    <ul data-type="table-of-contents">
      <li><p><a href="#intro">Введение</a></p></li>
      <li><p><a href="#delivery">Условия поставки</a></p></li>
    </ul>
  </section>
</section>
<section autonumbers="false">
  <h2 id="delivery">Условия поставки</h2>
  <p><a href="#table-1" rel="noopener noreferrer nofollow">Таблица 1</a> описывает товары.</p>
  <h3 id="delivery-items">Товары</h3>
  <ul data-type="list-of-tables">
    <li><p><a href="#table-1">Таблица 1</a></p></li>
    <li><p><a href="#table-2">Таблица 2</a></p></li>
  </ul>
  <h4 id="table-example">Пример таблицы</h4>
  <table id="table-1" width="100%">
    <caption>Таблица 1 – товары</caption>
    <thead><tr><th width="50%" style="text-align: left;">Товар</th><th width="50%" style="text-align: left;">Цена</th></tr></thead>
    <tbody><tr><td width="50%">Товар А</td><td width="50%">100</td></tr></tbody>
  </table>
  <table id="table-2" width="100%">
    <caption>Таблица 2 – примеры</caption>
    <thead><tr><th width="30%" style="text-align: left;">Формат</th><th width="70%" style="text-align: left;">Пример</th></tr></thead>
    <tbody><tr><td width="30%">XML</td><td width="70%"><pre><code class="language-xml">&lt;ophx version="0.2.0"/&gt;</code></pre></td></tr></tbody>
  </table>
</section>
<h2 id="examples">Примеры</h2>
<h3 id="examples-markup">Разметка</h3>
<pre><code class="language-html">&lt;section&gt;&lt;h2&gt;Title&lt;/h2&gt;&lt;/section&gt;</code></pre>
<pre><code class="language-css">body { color: #111; }</code></pre>
<pre><code class="language-txt">plain text</code></pre>
</body>
</html>`

function ophx20(body = DOCUMENT_HTML): Promise<Blob> {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: body },
    { name: 'default.css', content: 'body { color: #111; }' },
  ])
}

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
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

describe('OPHX document round-trip', () => {
  async function roundTrip(): Promise<{ html: string }> {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20(), 'spec.ophx'))
    const blob = await editor.saveOphx()
    await editor.loadOphx(toOphxFile(blob, 'spec.ophx'))
    const second = await editor.saveOphx()
    return { html: await readZipEntryText(second, 'document.html') }
  }

  it('loadOphx → saveOphx → loadOphx → saveOphx keeps ids and links', async () => {
    const { html } = await roundTrip()
    const parsed = parseHtml(html)

    const ids = Array.from(parsed.querySelectorAll('[id]')).map((element) => element.getAttribute('id')!)
    expect(ids.length).toBeGreaterThanOrEqual(9)
    expect(new Set(ids).size).toBe(ids.length)

    const links = Array.from(parsed.querySelectorAll('a[href]'))
    expect(links.length).toBeGreaterThanOrEqual(6)
    for (const link of links) {
      const href = link.getAttribute('href')!
      if (href.startsWith('#')) {
        expect(parsed.querySelector(`[id="${href.slice(1)}"]`)).not.toBeNull()
      }
    }
  })

  it('preserves sections, lists, tables, code and head metadata', async () => {
    const { html } = await roundTrip()
    const parsed = parseHtml(html)

    const sections = Array.from(parsed.querySelectorAll('section'))
    expect(sections.filter((section) => section.getAttribute('autonumbers') === 'false')).toHaveLength(2)
    expect(parsed.querySelector('section[data-type="toc"]')).not.toBeNull()

    const lists = Array.from(parsed.querySelectorAll('ul[data-type]'))
    expect(lists.map((ul) => ul.getAttribute('data-type')).sort()).toEqual(['list-of-tables', 'table-of-contents'])
    expect(parsed.querySelectorAll('ul[data-type] input[type="checkbox"]')).toHaveLength(0)

    const tables = Array.from(parsed.querySelectorAll('table'))
    expect(tables).toHaveLength(2)
    for (const table of tables) {
      expect(table.getAttribute('id')).toMatch(/^table-/)
      expect(table.getAttribute('width')).toBe('100%')
      expect(table.querySelector('caption')).not.toBeNull()
    }
    expect(parsed.querySelectorAll('th[width], td[width]').length).toBeGreaterThanOrEqual(6)
    expect(parsed.querySelectorAll('th[style*="text-align: left"]')).toHaveLength(4)

    const codeClasses = Array.from(parsed.querySelectorAll('pre > code')).map((code) => code.getAttribute('class'))
    expect(codeClasses).toEqual(expect.arrayContaining(['language-xml', 'language-html', 'language-css', 'language-txt']))

    expect(parsed.querySelector('a[rel="noopener noreferrer nofollow"]')).not.toBeNull()

    expect(html).toContain('lang="ru"')
    expect(html).toContain('charset="utf-8"')
    expect(html).toContain('href="default.css"')
  })

  it('does not turn code examples into live elements', async () => {
    const { html } = await roundTrip()
    const parsed = parseHtml(html)
    const code = parsed.querySelector('pre > code.language-html')!
    expect(code.querySelector('section, img, video, input')).toBeNull()
    expect(parsed.querySelectorAll('pre > code video, pre > code img, pre > code input')).toHaveLength(0)
  })
})

describe('aggregated preflight diagnostics', () => {
  it('reports all unsupported elements and attributes in one message', async () => {
    const body = '<article data-x="1"><p>One</p></article><section customattribute="y"><h2>T</h2></section><p badattr="z">Two</p>'
    const doc = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Doc</title></head><body>${body}</body></html>`
    const zip = await ophx20(doc)
    let message = ''
    try {
      await importOphx(toOphxFile(zip, 'a.ophx'))
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(message).toContain('article')
    expect(message).toContain('customattribute')
    expect(message).toContain('badattr')
  })
})

it.each(['0.2.0', '0.3.0', '0.4.7'])('preserves %s document properties and resources across an edit and two saves', async specVersion => {
  const styles = { 'print.css': 'p { color: black }', 'screen.css': 'p { color: navy }' }
  const metaXml = '<metadata><!--keep--><meta property="author">Writer</meta><custom/></metadata>'
  const bytes = new Uint8Array([137, 80, 78, 71, 0, 255])
  const file = await createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST.replace('0.2.0', specVersion) },
    ...(specVersion === '0.2.0' ? [] : [{ name: 'meta.xml', content: metaXml }]),
    { name: 'document.html', content: `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
      <title>Report &amp; notes</title><link rel="stylesheet" href="screen.css"></head>
      <body><h2 id="intro">Introduction</h2><p><a href="#intro">Back</a></p>
      <img src="logo%20blue.png" alt="Logo"><p>Notes</p></body></html>` },
    ...Object.entries(styles).map(([name, content]) => ({ name, content })),
    { name: 'logo blue.png', content: bytes },
  ])
  const instance = createEditor()
  await instance.loadOphx(file)
  instance.editor.commands.insertContentAt(instance.editor.state.doc.content.size - 1, ' edited')
  const first = await instance.saveOphx()
  const reopened = await instance.loadOphx(first)
  const html = await readZipEntryText(first, 'document.html')
  const doc = parseHtml(html)
  expect(doc.documentElement.lang).toBe('en-GB')
  expect(doc.querySelector('h2')?.id).toBe('intro')
  expect(doc.querySelector('a')?.getAttribute('href')).toBe('#intro')
  expect(doc.querySelector('img')?.getAttribute('src')).toBe('logo%20blue.png')
  expect(doc.body.lastElementChild?.textContent).toBe('Notes edited')
  expect(reopened).toMatchObject({ specVersion, title: 'Report & notes', activeStylesheet: 'screen.css' })
  expect(reopened.styles).toEqual(styles)
  expect(reopened.assets).toEqual({ 'logo blue.png': bytes })
  expect(reopened.metaXml).toBe(specVersion === '0.2.0' ? undefined : metaXml)
  const second = await instance.saveOphx()
  expect(await readZipEntryText(second, 'document.html')).toBe(html)
  expect(parseHtml(await readZipEntryText(await instance.saveOphx({ language: 'fr' }), 'document.html')).documentElement.lang).toBe('fr')
  expect(await readZipEntryText(await instance.saveOphx(), 'document.html')).toBe(html)
})
