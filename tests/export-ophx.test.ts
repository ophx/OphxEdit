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

