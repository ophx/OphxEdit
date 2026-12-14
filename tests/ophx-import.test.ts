import { describe, expect, it } from 'vitest'
import { exportOphx, importOphx, OPHX_SPEC_VERSION_020 } from '../src/editor/ophx-archive.js'
import { createZip, listLocalEntries, toOphxFile } from './helpers/zip.js'

const HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Agreement</title></head><body><h1>Hello</h1></body></html>'
const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

function ophx20(overrides: { mimetype?: string; manifest?: string; html?: string } = {}) {
  return createZip([
    { name: 'mimetype', content: overrides.mimetype ?? 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: overrides.manifest ?? MANIFEST },
    { name: 'document.html', content: overrides.html ?? HTML },
  ])
}

describe('importOphx (OPHX 0.2.0)', () => {
  it('opens the same archive under different external names', async () => {
    const zip = await ophx20()
    for (const name of ['agreement.ophx', 'Договор.ophx', 'renamed.ophx']) {
      const doc = await importOphx(toOphxFile(zip, name))
      expect(doc.specVersion).toBe(OPHX_SPEC_VERSION_020)
      expect(doc.html).toContain('<h1>Hello</h1>')
    }
  })

  it('returns specVersion 0.2.0 and the File basename as preferred filename', async () => {
    const doc = await importOphx(toOphxFile(await ophx20(), 'agreement.ophx'))
    expect(doc.specVersion).toBe(OPHX_SPEC_VERSION_020)
    expect(doc.filename).toBe('agreement')
    expect(doc.title).toBe('Agreement')
  })

  it('falls back to the title when the input has no File name', async () => {
    const doc = await importOphx(await ophx20())
    expect(doc.filename).toBe('Agreement')
  })

  it('rejects a missing mimetype entry', async () => {
    const zip = await createZip([
      { name: 'ophx.xml', content: MANIFEST },
      { name: 'document.html', content: HTML },
    ])
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/mimetype/)
  })

  it('rejects a wrong mimetype value', async () => {
    const zip = await ophx20({ mimetype: 'application/zip' })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/mimetype/)
  })

  it('rejects a missing ophx.xml entry', async () => {
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'document.html', content: HTML },
    ])
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/ophx\.xml/)
  })

  it('rejects a missing document.html entry', async () => {
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'ophx.xml', content: MANIFEST },
    ])
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/document\.html/)
  })

  it('rejects a document version newer than the editor', async () => {
    const zip = await ophx20({ manifest: '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.4.1"/>' })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/не соответствует/)
  })

  it('rejects a future minor version', async () => {
    const zip = await ophx20({ manifest: '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.5.0"/>' })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/не соответствует/)
  })

  it('rejects a future major version', async () => {
    const zip = await ophx20({ manifest: '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="1.0.0"/>' })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/не соответствует/)
  })

  it('accepts the same minor with a later patch', async () => {
    const zip = await ophx20({ manifest: '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.5"/>' })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).resolves.toMatchObject({ specVersion: OPHX_SPEC_VERSION_020 })
  })

  it('accepts an earlier minor of the same major', async () => {
    const zip = await ophx20({ manifest: '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.1.0"/>' })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).resolves.toMatchObject({ specVersion: OPHX_SPEC_VERSION_020 })
  })

  it('rejects a corrupted ophx.xml', async () => {
    const zip = await ophx20({ manifest: '<ophx version="0.2.0"' })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/ophx\.xml|поврежд/)
  })
})

describe('importOphx (legacy)', () => {
  it('opens a legacy archive with a single arbitrary HTML', async () => {
    const zip = await createZip([
      { name: 'agreement.html', content: HTML },
      { name: 'main.css', content: 'body { color: red; }' },
    ])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.specVersion).toBeNull()
    expect(doc.filename).toBe('agreement')
    expect(doc.html).toContain('<h1>Hello</h1>')
  })

  it('re-exports legacy content as OPHX 0.4.7', async () => {
    const zip = await createZip([{ name: 'agreement.html', content: HTML }])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.specVersion).toBeNull()

    const blob = await exportOphx(doc.html, { filename: 'agreement' })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names.slice(0, 4)).toEqual(['mimetype', 'ophx.xml', 'meta.xml', 'document.html'])
    expect((await importOphx(blob)).specVersion).toBe('0.4.7')
  })
})
