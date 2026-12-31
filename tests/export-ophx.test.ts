import { describe, expect, it } from 'vitest'
import { exportOphx, importOphx, OPHX_SPEC_VERSION } from '../src/editor/ophx-archive.js'
import { getEntryCompression, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'

describe('exportOphx (OPHX 0.4.7)', () => {
  it('writes mimetype, ophx.xml, meta.xml and document.html first, in order', async () => {
    const blob = await exportOphx('<h1>Hello</h1><p>World</p>', { filename: 'agreement', title: 'Hello doc' })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names.slice(0, 4)).toEqual(['mimetype', 'ophx.xml', 'meta.xml', 'document.html'])
  })

  it('stores mimetype uncompressed with exact content', async () => {
    const blob = await exportOphx('<p>Hi</p>', { filename: 'doc' })
    await expect(getEntryCompression(blob, 'mimetype')).resolves.toBe('STORE')
    await expect(readZipEntryText(blob, 'mimetype')).resolves.toBe('application/vnd.ophx')
  })

  it('writes ophx.xml with version 0.4.7', async () => {
    const blob = await exportOphx('<p>Hi</p>', { filename: 'doc' })
    const manifest = await readZipEntryText(blob, 'ophx.xml')
    expect(manifest).toContain('version="0.4.7"')
    expect(manifest).toContain('<ophx')
  })

  it('no longer creates an HTML file named after the document', async () => {
    const blob = await exportOphx('<p>Hi</p>', { filename: 'agreement' })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names).not.toContain('agreement.html')
    expect(names).toContain('document.html')
  })

  it('keeps CSS and other resources', async () => {
    const blob = await exportOphx('<p>Hi</p>', { filename: 'doc', styles: { 'main.css': 'body { color: red; }' } })
    await expect(readZipEntryText(blob, 'main.css')).resolves.toBe('body { color: red; }')
  })

  it('produces a ZIP that importOphx() reads back as OPHX 0.4.7', async () => {
    const blob = await exportOphx('<h1>Hello</h1>', { filename: 'agreement', title: 'Agreement' })
    const doc = await importOphx(toOphxFile(blob, 'agreement.ophx'))
    expect(doc.specVersion).toBe(OPHX_SPEC_VERSION)
    expect(doc.html).toContain('<h1>Hello</h1>')
    expect(doc.filename).toBe('agreement')
  })
})


describe('empty paragraphs in exported document.html', () => {
  async function body(html: string, specVersion = OPHX_SPEC_VERSION) {
    const file = await exportOphx(html, { specVersion })
    const saved = await readZipEntryText(file, 'document.html')
    const body = new DOMParser().parseFromString(saved, 'text/html').body
    // Compare the exported structure independently of indentation between blocks.
    for (const parent of [body, ...body.querySelectorAll('hgroup, section, blockquote, td')]) {
      for (const node of Array.from(parent.childNodes)) {
        if (node.nodeType === 3 && !node.textContent?.trim()) node.remove()
      }
    }
    return body
  }

  it.each(['0.2.0', '0.3.0', '0.4.6', '0.4.7'] as const)('omits blank lines in %s', async version => {
    const saved = await body('<p></p><p>A</p><p> \t&nbsp;</p><p><br></p><p>B</p><p></p>', version)
    expect(saved.innerHTML).toBe('<p>A</p><p>B</p>')
  })

  it('retains the last body block, empty cells, list structure and empty sections', async () => {
    expect((await body('<p></p><p></p>')).innerHTML).toBe('<p></p>')
    const title = '<hgroup><h1>Title</h1></hgroup>'
    expect((await body('<hgroup><h1>Title</h1><p></p></hgroup><p></p>')).innerHTML).toBe(title + '<p></p>')
    const saved = await body('<section><p></p></section><section><p>A</p><p></p></section>' +
      '<table><tbody><tr><td><p></p></td><td><p></p><p>B</p></td></tr></tbody></table>' +
      '<ul><li><p></p><ul><li><p>C</p></li></ul></li></ul><blockquote><p>D</p><p></p></blockquote>')
    expect(saved.querySelector('section')!.innerHTML).toBe('<p></p>')
    expect(saved.querySelectorAll('section p')).toHaveLength(2)
    expect(saved.querySelector('td')!.innerHTML).toBe('<p></p>')
    expect(saved.querySelectorAll('td p')).toHaveLength(2)
    expect(saved.querySelector('li')!.firstElementChild?.localName).toBe('p')
    expect(saved.querySelector('blockquote')!.innerHTML).toBe('<p>D</p>')
  })

  it('preserves fields, anchors, protected blocks, code and paragraphs with inline media', async () => {
    const html = '<p id="anchor"></p><p contenteditable="false"></p>' +
      '<p class="ophx-field" contenteditable="true" data-ophx-field="name"></p>' +
      '<p><span class="ophx-field" contenteditable="true" data-ophx-field="address"></span></p>' +
      '<p><img src="https://example.org/icon.png" alt="icon"></p><pre>A\n\n  B</pre>'
    expect((await body(html + '<p></p>')).innerHTML).toBe(html)
  })
})

it('indents structural HTML without reformatting inline text or escaped code', async () => {
  const prose = '<p>До <strong>текста</strong>! <em>A</em><em>B</em></p>'
  const code = '<pre><code class="language-html">&lt;ul&gt;\n  &lt;li&gt;A&lt;/li&gt;\n&lt;/ul&gt;\n</code></pre>'
  const source = '<section>' + prose + code + '</section>'
  const first = await exportOphx(source)
  const html = await readZipEntryText(first, 'document.html')
  expect(html).toContain('    <section>\n      ' + prose + '\n      ' + code + '\n    </section>')
  const loaded = await importOphx(first)
  expect(loaded.html).toBe(source)
  expect(await readZipEntryText(await exportOphx(loaded.html), 'document.html')).toBe(html)
})
