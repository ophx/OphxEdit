import { describe, expect, it } from 'vitest'
import { exportOphx, importOphx, OPHX_SPEC_VERSION } from '../src/editor/ophx-archive.js'
import { createZip, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'
import { buildStoreZip } from './helpers/store-zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const encoder = new TextEncoder()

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

describe('independent OPHX 0.2.0 fixtures', () => {
  it('accepts a hand-built STORE ZIP and round-trips its resources', async () => {
    const html = docHtml(
      '<p>Hello <span class="ophx-field" contenteditable="true" data-ophx-field="name">Иван</span></p><p><img src="image-1.png"></p>',
      '<link rel="stylesheet" href="default.css">',
    )
    const zipBytes = buildStoreZip([
      { name: 'mimetype', data: encoder.encode('application/vnd.ophx') },
      { name: 'ophx.xml', data: encoder.encode(MANIFEST) },
      { name: 'document.html', data: encoder.encode(html) },
      { name: 'default.css', data: encoder.encode('body { color: #111; }') },
      { name: 'image-1.png', data: PNG_BYTES },
    ])
    const file = toOphxFile(new Blob([zipBytes], { type: 'application/zip' }), 'example.ophx')

    const doc = await importOphx(file)
    expect(doc.specVersion).toBe('0.2.0')
    expect(doc.activeStylesheet).toBe('default.css')
    expect(doc.styles['default.css']).toBe('body { color: #111; }')
    expect(doc.assets).toHaveProperty('image-1.png')

    const blob = await exportOphx(doc.html, {
      specVersion: doc.specVersion,
      filename: 'example',
      styles: doc.styles,
      activeStylesheet: doc.activeStylesheet,
      assets: doc.assets,
    })
    const reimported = await importOphx(toOphxFile(blob, 'example.ophx'))
    expect(reimported.specVersion).toBe('0.2.0')
    expect(reimported.styles['default.css']).toBe('body { color: #111; }')
    expect(reimported.assets).toHaveProperty('image-1.png')
  })

  it('reads UTF-8 filenames regardless of percent-encoding', async () => {
    const html = docHtml('<p>Text</p>', '<link rel="stylesheet" href="стиль.css">')
    const zipBytes = buildStoreZip([
      { name: 'mimetype', data: encoder.encode('application/vnd.ophx') },
      { name: 'ophx.xml', data: encoder.encode(MANIFEST) },
      { name: 'document.html', data: encoder.encode(html) },
      { name: 'стиль.css', data: encoder.encode('body { color: red; }') },
    ])
    const doc = await importOphx(toOphxFile(new Blob([zipBytes], { type: 'application/zip' }), 'a.ophx'))
    expect(doc.activeStylesheet).toBe('стиль.css')
    expect(doc.styles['стиль.css']).toBe('body { color: red; }')
  })
})

describe('field underscore prohibition', () => {
  it('accepts a field with plain text', async () => {
    const zip = await ophx20('<p><span class="ophx-field" contenteditable="true" data-ophx-field="x">Иван</span></p>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).resolves.toBeDefined()
  })

  it('allows underscores in the field ID but not in its content', async () => {
    const zip = await ophx20('<p><span class="ophx-field" contenteditable="true" data-ophx-field="a_b">Text</span></p>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).resolves.toBeDefined()
  })

  it('rejects a field with underscore content on import', async () => {
    const zip = await ophx20('<p><span class="ophx-field" contenteditable="true" data-ophx-field="x">foo_bar</span></p>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/подчёркивания/)
  })

  it('rejects a field with underscore content on export', async () => {
    await expect(exportOphx('<p><span class="ophx-field" contenteditable="true" data-ophx-field="x">a_b</span></p>', {}))
      .rejects.toThrow(/подчёркивания/)
  })
})

describe('stylesheet link variants', () => {
  it('rejects two stylesheet links regardless of rel token order', async () => {
    const zip = await ophx20('<p>Text</p>', {
      'a.css': new Uint8Array([1]),
      'b.css': new Uint8Array([2]),
    }, '<link rel="stylesheet" href="a.css"><link rel="alternate stylesheet" href="b.css">')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/не более одного/)
  })

  it('treats rel="stylesheet alternate" as a stylesheet link', async () => {
    const zip = await ophx20('<p>Text</p>', { 'a.css': new Uint8Array([1]) }, '<link rel="stylesheet alternate" href="a.css">')
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.activeStylesheet).toBe('a.css')
  })
})

describe('additional and unknown files', () => {
  it('accepts an archive with an unknown extra file and drops it on re-export', async () => {
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'ophx.xml', content: MANIFEST },
      { name: 'document.html', content: docHtml('<p>Text</p>') },
      { name: 'data.bin', content: new Uint8Array([1, 2, 3]) },
    ])
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.specVersion).toBe('0.2.0')

    const blob = await exportOphx(doc.html, { filename: 'a' })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names).not.toContain('data.bin')
  })
})

describe('producer conformance', () => {
  it('emits a valid OPHX 0.2.0 document.html and 0.2.0 manifest', async () => {
    const blob = await exportOphx('<p>Hi</p>', { specVersion: '0.2.0', filename: 'doc', title: 'Title' })
    const manifest = await readZipEntryText(blob, 'ophx.xml')
    expect(manifest).toContain('version="0.2.0"')
    expect(manifest).not.toContain('0.4.1')

    const html = await readZipEntryText(blob, 'document.html')
    expect(html).toMatch(/^<!doctype html>/i)
    expect(html).toContain('<meta charset="utf-8">')
    expect(html).toContain('<title>Title</title>')
    expect(html).toContain('<body')
  })
})

describe('multi-round-trip stability', () => {
  it('keeps a stable resource set after canonicalization', async () => {
    const zip = await ophx20(
      '<p><img src="photo.png"></p><p><span class="ophx-field" contenteditable="true" data-ophx-field="n">Ivan</span></p>',
      { 'photo.png': PNG_BYTES, 'main.css': encoder.encode('body {}') },
      '<link rel="stylesheet" href="main.css">',
    )
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    const blob1 = await exportOphx(first.html, { filename: 'a', styles: first.styles, activeStylesheet: first.activeStylesheet, assets: first.assets })
    const second = await importOphx(toOphxFile(blob1, 'a.ophx'))
    const blob2 = await exportOphx(second.html, { filename: 'a', styles: second.styles, activeStylesheet: second.activeStylesheet, assets: second.assets })

    const names1 = (await listLocalEntries(blob1)).map((entry) => entry.name).filter((name) => !['mimetype', 'ophx.xml', 'document.html'].includes(name)).sort()
    const names2 = (await listLocalEntries(blob2)).map((entry) => entry.name).filter((name) => !['mimetype', 'ophx.xml', 'document.html'].includes(name)).sort()
    expect(names2).toEqual(names1)

    const third = await importOphx(toOphxFile(blob2, 'a.ophx'))
    expect(third.specVersion).toBe(OPHX_SPEC_VERSION)
    expect(third.assets).toHaveProperty('photo.png')
  })
})

