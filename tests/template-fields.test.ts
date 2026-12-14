import { describe, expect, it } from 'vitest'
import { exportOphx, importOphx, OPHX_SPEC_VERSION_020 } from '../src/editor/ophx-archive.js'
import { convertUnderscoresToFields } from '../src/editor/template-fields.js'
import { createZip, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

function fieldHtml(body: string, bodyAttrs = ''): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title></head><body${bodyAttrs}>${body}</body></html>`
}

function ophx20(html: string) {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: html },
  ])
}

describe('importOphx template fields (OPHX 0.2.0)', () => {
  it('accepts a valid span field', async () => {
    const html = fieldHtml('<p>Buyer: <span class="ophx-field" contenteditable="true" data-ophx-field="buyer">Ivanov</span></p>')
    const doc = await importOphx(toOphxFile(await ophx20(html), 'a.ophx'))
    expect(doc.specVersion).toBe(OPHX_SPEC_VERSION_020)
    expect(doc.html).toContain('data-ophx-field="buyer"')
  })

  it('accepts a valid p field', async () => {
    const html = fieldHtml('<p class="ophx-field" contenteditable="true" data-ophx-field="note">Some note</p>')
    const doc = await importOphx(toOphxFile(await ophx20(html), 'a.ophx'))
    expect(doc.html).toContain('data-ophx-field="note"')
  })

  it('rejects a div field', async () => {
    const html = fieldHtml('<div class="ophx-field" contenteditable="true" data-ophx-field="f1"></div>')
    await expect(importOphx(toOphxFile(await ophx20(html), 'a.ophx'))).rejects.toThrow(/div/)
  })

  it('rejects an empty field ID', async () => {
    const html = fieldHtml('<span class="ophx-field" contenteditable="true" data-ophx-field=""></span>')
    await expect(importOphx(toOphxFile(await ophx20(html), 'a.ophx'))).rejects.toThrow(/идентификатор/)
  })

  it('rejects a field ID with invalid characters', async () => {
    const html = fieldHtml('<span class="ophx-field" contenteditable="true" data-ophx-field="bad id!"></span>')
    await expect(importOphx(toOphxFile(await ophx20(html), 'a.ophx'))).rejects.toThrow(/идентификатор/)
  })

  it('accepts dots, hyphens, underscores and digits in IDs', async () => {
    const html = fieldHtml(
      '<p><span class="ophx-field" contenteditable="true" data-ophx-field="client.name"></span>' +
      '<span class="ophx-field" contenteditable="true" data-ophx-field="f-1"></span>' +
      '<span class="ophx-field" contenteditable="true" data-ophx-field="a_b"></span>' +
      '<span class="ophx-field" contenteditable="true" data-ophx-field="123"></span></p>',
    )
    const doc = await importOphx(toOphxFile(await ophx20(html), 'a.ophx'))
    expect(doc.html).toContain('data-ophx-field="client.name"')
    expect(doc.html).toContain('data-ophx-field="f-1"')
    expect(doc.html).toContain('data-ophx-field="a_b"')
    expect(doc.html).toContain('data-ophx-field="123"')
  })

  it('rejects a duplicate field ID', async () => {
    const html = fieldHtml(
      '<p><span class="ophx-field" contenteditable="true" data-ophx-field="dup"></span>' +
      '<span class="ophx-field" contenteditable="true" data-ophx-field="dup"></span></p>',
    )
    await expect(importOphx(toOphxFile(await ophx20(html), 'a.ophx'))).rejects.toThrow(/уникальн/)
  })

  it('rejects nested fields', async () => {
    const html = fieldHtml(
      '<span class="ophx-field" contenteditable="true" data-ophx-field="outer">' +
      '<span class="ophx-field" contenteditable="true" data-ophx-field="inner"></span></span>',
    )
    await expect(importOphx(toOphxFile(await ophx20(html), 'a.ophx'))).rejects.toThrow(/вложенн/)
  })

  it('rejects a field missing the ophx-field class', async () => {
    const html = fieldHtml('<span contenteditable="true" data-ophx-field="f1"></span>')
    await expect(importOphx(toOphxFile(await ophx20(html), 'a.ophx'))).rejects.toThrow(/класс/)
  })

  it('rejects a field missing contenteditable="true"', async () => {
    const html = fieldHtml('<span class="ophx-field" data-ophx-field="f1"></span>')
    await expect(importOphx(toOphxFile(await ophx20(html), 'a.ophx'))).rejects.toThrow(/contenteditable/)
  })

  it('rejects body contenteditable="true"', async () => {
    const html = fieldHtml('<p>Hi</p>', ' contenteditable="true"')
    await expect(importOphx(toOphxFile(await ophx20(html), 'a.ophx'))).rejects.toThrow(/body/)
  })

  it('accepts body contenteditable="false"', async () => {
    const html = fieldHtml('<p>Hi</p>', ' contenteditable="false"')
    const doc = await importOphx(toOphxFile(await ophx20(html), 'a.ophx'))
    expect(doc.bodyContentEditable).toBe('false')
  })
})

describe('exportOphx template fields (OPHX 0.2.0)', () => {
  it('keeps span and p fields', async () => {
    const html = '<p><span class="ophx-field" contenteditable="true" data-ophx-field="a">x</span></p>' +
      '<p class="ophx-field" contenteditable="true" data-ophx-field="b">y</p>'
    const blob = await exportOphx(html, {})
    const exported = await readZipEntryText(blob, 'document.html')
    expect(exported).toContain('data-ophx-field="a"')
    expect(exported).toContain('data-ophx-field="b"')
  })

  it('does not put a div field into a new OPHX 0.2.0 archive', async () => {
    const html = '<div class="ophx-field" contenteditable="true" data-ophx-field="f1">x</div>'
    await expect(exportOphx(html, {})).rejects.toThrow(/div/)
  })

  it('does not put a duplicate ID into the archive', async () => {
    const html = '<p><span class="ophx-field" contenteditable="true" data-ophx-field="dup"></span>' +
      '<span class="ophx-field" contenteditable="true" data-ophx-field="dup"></span></p>'
    await expect(exportOphx(html, {})).rejects.toThrow(/уникальн/)
  })

  it('rejects explicit bodyContentEditable "true"', async () => {
    await expect(exportOphx('<p>Hi</p>', { bodyContentEditable: 'true' })).rejects.toThrow(/body/)
  })

  it('keeps bodyContentEditable "false"', async () => {
    const blob = await exportOphx('<p>Hi</p>', { bodyContentEditable: 'false' })
    const exported = await readZipEntryText(blob, 'document.html')
    expect(exported).toContain('<body contenteditable="false">')
  })

  it('does not add a body attribute when bodyContentEditable is omitted', async () => {
    const blob = await exportOphx('<p>Hi</p>', {})
    const exported = await readZipEntryText(blob, 'document.html')
    expect(exported).toContain('<body>')
    expect(exported).not.toContain('contenteditable')
  })
})

describe('convertUnderscoresToFields output', () => {
  it('produces span fields that exportOphx accepts', async () => {
    const { html } = convertUnderscoresToFields('<p>Name: __</p>')
    expect(html).toContain('<span class="ophx-field" contenteditable="true" data-ophx-field="f1"></span>')
    await expect(exportOphx(html, {})).resolves.toBeInstanceOf(Blob)
  })
})

describe('legacy template fields', () => {
  it('opens a legacy document with a div field', async () => {
    const html = fieldHtml('<div class="ophx-field" contenteditable="true" data-ophx-field="f1">Value</div>')
    const zip = await createZip([{ name: 'agreement.html', content: html }])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.specVersion).toBeNull()
    expect(doc.html).toContain('data-ophx-field="f1"')
  })

  it('rejects re-export of a legacy div field with a clear migration error', async () => {
    const html = fieldHtml('<div class="ophx-field" contenteditable="true" data-ophx-field="f1">Value</div>')
    const zip = await createZip([{ name: 'agreement.html', content: html }])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    await expect(exportOphx(doc.html, {})).rejects.toThrow(/f1.*div|div.*f1/)
  })

  it('opens legacy body contenteditable="true" and re-exports without the attribute', async () => {
    const html = fieldHtml('<p>Hi</p>', ' contenteditable="true"')
    const zip = await createZip([{ name: 'agreement.html', content: html }])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.specVersion).toBeNull()
    expect(doc.bodyContentEditable).toBe('true')

    const blob = await exportOphx(doc.html, {})
    const exported = await readZipEntryText(blob, 'document.html')
    expect(exported).not.toContain('contenteditable="true"')
  })

  it('keeps specVersion null for legacy imports', async () => {
    const zip = await createZip([{ name: 'agreement.html', content: fieldHtml('<p>Hi</p>') }])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.specVersion).toBeNull()
  })
})
