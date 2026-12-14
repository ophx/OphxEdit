import { describe, expect, it } from 'vitest'
import { exportOphx, importOphx, OPHX_SPEC_VERSION } from '../src/editor/ophx-archive.js'
import { createZip, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

function docHtml(links: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title>${links}</head><body><h1>Hello</h1></body></html>`
}

function ophx20(html: string, cssFiles: Record<string, string> = {}) {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: html },
    ...Object.entries(cssFiles).map(([name, content]) => ({ name, content })),
  ])
}

function stylesheetLinkCount(html: string): number {
  return (html.match(/<link rel="stylesheet"/g) ?? []).length
}

describe('importOphx stylesheets (OPHX 0.2.0)', () => {
  it('reads a single active stylesheet', async () => {
    const zip = await ophx20(docHtml('<link rel="stylesheet" href="main.css">'), { 'main.css': 'body { color: red; }' })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.activeStylesheet).toBe('main.css')
    expect(doc.styles).toEqual({ 'main.css': 'body { color: red; }' })
  })

  it('returns null activeStylesheet when there is no CSS', async () => {
    const zip = await ophx20(docHtml(''))
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.activeStylesheet).toBeNull()
    expect(doc.styles).toEqual({})
  })

  it('keeps CSS in styles but sets activeStylesheet to null when nothing is linked', async () => {
    const zip = await ophx20(docHtml(''), { 'main.css': 'a', 'print.css': 'b' })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.activeStylesheet).toBeNull()
    expect(doc.styles).toHaveProperty('main.css')
    expect(doc.styles).toHaveProperty('print.css')
  })

  it('links one active stylesheet while alternatives stay unlinked', async () => {
    const zip = await ophx20(docHtml('<link rel="stylesheet" href="main.css">'), {
      'main.css': 'main',
      'print.css': 'print',
      'dark.css': 'dark',
    })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.activeStylesheet).toBe('main.css')
    expect(Object.keys(doc.styles).sort()).toEqual(['dark.css', 'main.css', 'print.css'])
  })

  it('includes unlinked alternatives in styles', async () => {
    const zip = await ophx20(docHtml('<link rel="stylesheet" href="main.css">'), {
      'main.css': 'main',
      'dark.css': 'dark',
    })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.activeStylesheet).toBe('main.css')
    expect(doc.styles['dark.css']).toBe('dark')
  })

  it('stores the decoded archive filename, not the encoded href', async () => {
    const zip = await ophx20(docHtml('<link rel="stylesheet" href="main%20file.css">'), {
      'main file.css': 'body { color: red; }',
    })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.activeStylesheet).toBe('main file.css')
    expect(doc.styles).toHaveProperty('main file.css')
  })

  it('rejects two stylesheet links', async () => {
    const zip = await ophx20(
      docHtml('<link rel="stylesheet" href="main.css"><link rel="stylesheet" href="print.css">'),
      { 'main.css': 'a', 'print.css': 'b' },
    )
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/не более одного/)
  })

  it('rejects an external stylesheet link', async () => {
    const zip = await ophx20(docHtml('<link rel="stylesheet" href="https://example.com/style.css">'))
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/встроенным/)
  })

  it('rejects a non-flat stylesheet link', async () => {
    const zip = await ophx20(docHtml('<link rel="stylesheet" href="styles/main.css">'), { 'main.css': 'a' })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/плоский/)
  })

  it('rejects a stylesheet link pointing to a missing file', async () => {
    const zip = await ophx20(docHtml('<link rel="stylesheet" href="missing.css">'))
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/отсутствует/)
  })
})

describe('exportOphx active stylesheet', () => {
  it('links the explicitly selected activeStylesheet', async () => {
    const blob = await exportOphx('<p>Hi</p>', {
      filename: 'doc',
      styles: { 'main.css': 'a', 'print.css': 'b' },
      activeStylesheet: 'print.css',
    })
    const html = await readZipEntryText(blob, 'document.html')
    expect(html).toContain('href="print.css"')
    expect(html).not.toContain('main.css')
  })

  it('keeps other CSS in the archive without linking them', async () => {
    const blob = await exportOphx('<p>Hi</p>', {
      styles: { 'main.css': 'a', 'print.css': 'b' },
      activeStylesheet: 'main.css',
    })
    await expect(readZipEntryText(blob, 'print.css')).resolves.toBe('b')
    const html = await readZipEntryText(blob, 'document.html')
    expect(html).toContain('href="main.css"')
    expect(html).not.toContain('print.css')
  })

  it('links nothing when activeStylesheet is null', async () => {
    const blob = await exportOphx('<p>Hi</p>', { styles: { 'main.css': 'a' }, activeStylesheet: null })
    const html = await readZipEntryText(blob, 'document.html')
    expect(html).not.toContain('<link rel="stylesheet"')
    await expect(readZipEntryText(blob, 'main.css')).resolves.toBe('a')
  })

  it('falls back to the first stylesheet when activeStylesheet is omitted', async () => {
    const blob = await exportOphx('<p>Hi</p>', { styles: { 'main.css': 'a', 'print.css': 'b' } })
    const html = await readZipEntryText(blob, 'document.html')
    expect(html).toContain('href="main.css"')
    expect(html).not.toContain('print.css')
  })

  it('allows an empty styles map in 0.2.0', async () => {
    const blob = await exportOphx('<p>Hi</p>', { specVersion: '0.2.0', styles: {} })
    const html = await readZipEntryText(blob, 'document.html')
    expect(html).not.toContain('<link rel="stylesheet"')
  })

  it('rejects an activeStylesheet that is not among the styles', async () => {
    await expect(exportOphx('<p>Hi</p>', { styles: { 'main.css': 'a' }, activeStylesheet: 'nope.css' }))
      .rejects.toThrow(/не найден/)
  })

  it('percent-encodes and restores names with spaces and Unicode', async () => {
    const blob = await exportOphx('<p>Hi</p>', {
      styles: { 'основной.css': 'a', 'второй file.css': 'b' },
      activeStylesheet: 'второй file.css',
    })
    const html = await readZipEntryText(blob, 'document.html')
    expect(html).toContain('href="%D0%B2%D1%82%D0%BE%D1%80%D0%BE%D0%B9%20file.css"')
    const doc = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(doc.activeStylesheet).toBe('второй file.css')
    expect(doc.styles).toHaveProperty('основной.css')
    expect(doc.styles).toHaveProperty('второй file.css')
  })
})

describe('OPHX 0.2.0 stylesheet round-trip', () => {
  it('preserves three stylesheets with print.css active through export/import', async () => {
    const zip = await ophx20(docHtml('<link rel="stylesheet" href="print.css">'), {
      'main.css': 'main content',
      'print.css': 'print content',
      'dark.css': 'dark content',
    })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(first.activeStylesheet).toBe('print.css')

    const blob = await exportOphx(first.html, {
      filename: first.filename,
      styles: first.styles,
      activeStylesheet: first.activeStylesheet,
    })
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))

    expect(second.activeStylesheet).toBe('print.css')
    expect(second.styles).toEqual({
      'main.css': 'main content',
      'print.css': 'print content',
      'dark.css': 'dark content',
    })
    const html = await readZipEntryText(blob, 'document.html')
    expect(stylesheetLinkCount(html)).toBe(1)
    const cssNames = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name.endsWith('.css'))
    expect(cssNames.length).toBe(3)
  })

  it('keeps no active stylesheet when none was linked', async () => {
    const zip = await ophx20(docHtml(''), { 'main.css': 'a', 'print.css': 'b' })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(first.activeStylesheet).toBeNull()

    const blob = await exportOphx(first.html, { styles: first.styles, activeStylesheet: first.activeStylesheet })
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(second.activeStylesheet).toBeNull()
    expect(second.styles).toHaveProperty('main.css')
    expect(second.styles).toHaveProperty('print.css')
    const html = await readZipEntryText(blob, 'document.html')
    expect(html).not.toContain('<link rel="stylesheet"')
  })
})

describe('legacy stylesheet migration', () => {
  it('opens a legacy document with several links, making the first active', async () => {
    const html = docHtml('<link rel="stylesheet" href="main.css"><link rel="stylesheet" href="print.css">')
    const zip = await createZip([
      { name: 'agreement.html', content: html },
      { name: 'main.css', content: 'main' },
      { name: 'print.css', content: 'print' },
    ])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.specVersion).toBeNull()
    expect(doc.activeStylesheet).toBe('main.css')
    expect(doc.styles).toEqual({ 'main.css': 'main', 'print.css': 'print' })

    const blob = await exportOphx(doc.html, {
      filename: 'agreement',
      styles: doc.styles,
      activeStylesheet: doc.activeStylesheet,
    })
    const html2 = await readZipEntryText(blob, 'document.html')
    expect(stylesheetLinkCount(html2)).toBe(1)
    expect(html2).toContain('href="main.css"')
    await expect(readZipEntryText(blob, 'print.css')).resolves.toBe('print')
    expect((await importOphx(blob)).specVersion).toBe(OPHX_SPEC_VERSION)
  })
})

describe('OPHX 0.4 document styles', () => {
  it.each(['0.4.6', '0.4.7'])('generates default.css on %s export when no CSS exists', async specVersion => {
    const doc = await importOphx(await exportOphx('<p>T</p>', { specVersion }))
    expect(Object.keys(doc.styles)).toEqual(['default.css'])
    expect(doc.activeStylesheet).toBe('default.css')
    expect(doc.css).toContain('@media print')
  })

  it('keeps an unlinked empty CSS file and switches styles without rewriting either file', async () => {
    const styles = { 'empty.css': '', 'Печать 1.css': '@media print { body { color: black } }' }
    const original = await exportOphx('<p>T</p>', { specVersion: '0.4.7', styles, activeStylesheet: null })
    const first = await importOphx(original)
    expect(first.styles).toEqual(styles)
    expect(first.activeStylesheet).toBeNull()
    const next = await exportOphx(first.html, { ...first, activeStylesheet: 'Печать 1.css' })
    const second = await importOphx(next)
    expect(second.activeStylesheet).toBe('Печать 1.css')
    expect(second.styles).toEqual(styles)
  })
})
