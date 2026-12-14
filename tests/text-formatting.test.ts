import { afterEach, expect, it } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, readZipEntryText } from './helpers/zip.js'

const options = { specVersion: '0.4.7' }
const toolbar = document.createElement('div')
let instance: OphxEditor

function create(content = '<p>Text</p>') {
  const element = document.createElement('div')
  document.body.append(toolbar, element)
  instance = new OphxEditor({ element, toolbar, content, locale: 'ru' })
  return instance.editor
}

afterEach(() => {
  instance?.destroy()
  document.body.replaceChildren()
})

async function roundTrip(body: string) {
  create()
  await instance.loadOphx(await exportOphx(body, options))
  const saved = await instance.saveOphx()
  await instance.loadOphx(saved)
  return new DOMParser().parseFromString(instance.getHTML(), 'text/html')
}

it('keeps plain pre, wrapped code and language classes distinct with whitespace intact', async () => {
  const text = '  SELECT  1;\n\t-- test\n  '
  const doc = await roundTrip(`<pre>${text}</pre><pre><code>${text}</code></pre>
    <pre><code class="language-sql">${text}</code></pre><p>After</p>`)
  const blocks = doc.querySelectorAll('pre')
  expect(blocks).toHaveLength(3)
  for (const block of blocks) expect(block.textContent).toBe(text)
  expect(blocks[0].childElementCount).toBe(0)
  expect(blocks[1].querySelector('code')?.hasAttribute('class')).toBe(false)
  expect(blocks[2].querySelector('code')?.className).toBe('language-sql')
  expect(doc.querySelector('p')?.textContent).toBe('After')
})

it('round-trips inline meaning, title and language through the editor', async () => {
  const doc = await roundTrip('<p>H<sub>2</sub>O m<sup>3</sup> <small>note</small> <q>words</q> ' +
    '<abbr title="A &amp; B">AB</abbr> <code class="language-js">a &lt; b</code></p>')
  for (const [tag, text] of Object.entries({ sub: '2', sup: '3', small: 'note', q: 'words', abbr: 'AB' })) {
    expect(doc.querySelector(tag)?.textContent).toBe(text)
  }
  expect(doc.querySelector('abbr')?.title).toBe('A & B')
  expect(doc.querySelector('code.language-js')?.textContent).toBe('a < b')
})

it('does not extend an abbreviation when typing at its end', () => {
  const editor = create('<p><abbr title="Definition">ABC</abbr></p>')
  editor.commands.setTextSelection(4)
  editor.commands.insertContent(' text')
  expect(instance.getHTML()).toContain('ABC</abbr> text')
})

it('toggles strike across inline code and exports semantic marks only in 0.4.7', async () => {
  const editor = create('<p>one <code>two</code> three</p>')
  editor.commands.setTextSelection({ from: 1, to: 14 })
  expect(editor.commands.toggleStrike()).toBe(true)
  expect(instance.getHTML()).toContain('<s>one <code>two</code> three</s>')
  const saved = await instance.saveOphx(options)
  expect(await readZipEntryText(saved, 'document.html')).toContain('<del>one <code>two</code> three</del>')
  await instance.loadOphx(saved)
  editor.commands.setTextSelection({ from: 1, to: 14 })
  editor.commands.toggleStrike()
  expect(instance.getHTML()).toContain('one <code>two</code> three')
})

it('normalizes presentation tags for 0.4.7 without losing nested content', async () => {
  const html = '<p><b>A<i>B</i></b><u>C</u><strike>D</strike></p>'
  const doc = await importOphx(await exportOphx(html, options))
  expect(doc.html).toContain('<strong>A<em>B</em></strong><ins>C</ins><del>D</del>')
})

it('switches script position and changes paragraph style from the toolbar', () => {
  const editor = create()
  editor.commands.setTextSelection({ from: 1, to: 5 })
  const click = (selector: string) => toolbar.querySelector<HTMLButtonElement>(selector)!.click()
  click('[data-action="sub"]')
  expect(instance.getHTML()).toContain('<sub>Text</sub>')
  click('[data-action="sup"]')
  expect(instance.getHTML()).toContain('<sup>Text</sup>')
  expect(instance.getHTML()).not.toContain('<sub>')
  click('[data-value="pre"]')
  expect(instance.getHTML()).toContain('<pre>Text</pre>')
  expect(toolbar.querySelector('.ophx-toolbar__style-label')?.textContent).toBe('Технический текст')
  expect(toolbar.querySelector<HTMLButtonElement>('[data-action="code"]')?.disabled).toBe(true)
  click('[data-value="p"]')
  expect(instance.getHTML()).toContain('<p>Text</p>')
})

it('preserves quote sources and change metadata', async () => {
  const doc = await roundTrip('<blockquote cite="https://example.org"><p><q cite="#a">word</q> <cite>book</cite> ' +
    '<del cite="old" datetime="2026-01-01">A</del><ins cite="new" datetime="2026-01-02">B</ins></p></blockquote>')
  expect(doc.querySelector('blockquote')?.getAttribute('cite')).toBe('https://example.org')
  expect(doc.querySelector('q')?.getAttribute('cite')).toBe('#a')
  expect(doc.querySelector('cite')?.textContent).toBe('book')
  expect(doc.querySelector('del[cite="old"]')?.getAttribute('datetime')).toBe('2026-01-01')
  expect(doc.querySelector('ins[cite="new"]')?.getAttribute('datetime')).toBe('2026-01-02')
})

it.each(['<p><code class="other">x</code></p>', '<pre><strong>x</strong></pre>', '<pre>x<code>y</code></pre>', '<p><abbr>AB</abbr></p>'])(
  'rejects markup that would lose structure: %s', async html => {
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'ophx.xml', content: '<ophx version="0.4.7"/>' },
      { name: 'meta.xml', content: '<metadata/>' },
      { name: 'document.html', content: `<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body>${html}</body></html>` },
    ])
    await expect(importOphx(zip)).rejects.toThrow(/pre|title|language-/)
    await expect(exportOphx(html, options)).rejects.toThrow(/pre|title|language-/)
  },
)
