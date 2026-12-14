import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { exportOphx, importOphx, OPHX_SPEC_VERSION_020 } from '../src/editor/ophx-archive.js'
import { createZip, toOphxFile } from './helpers/zip.js'
import {
  findCDEntry,
  findEOCD,
  localHeaderOffsetOf,
  setUint16,
  setUint32,
  toBlob,
  toBytes,
} from './helpers/zip-mutate.js'

const HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Agreement</title></head><body><h1>Hello</h1></body></html>'
const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

async function validOphx20Bytes(): Promise<Uint8Array> {
  return toBytes(await createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: HTML },
  ]))
}

describe('OPHX 0.2.0 ZIP validation (positive)', () => {
  it('accepts an archive produced by exportOphx()', async () => {
    const blob = await exportOphx('<h1>Hello</h1>', { specVersion: '0.2.0', filename: 'agreement' })
    const doc = await importOphx(toOphxFile(blob, 'agreement.ophx'))
    expect(doc.specVersion).toBe(OPHX_SPEC_VERSION_020)
    expect(doc.html).toContain('<h1>Hello</h1>')
  })

  it('allows STORE and DEFLATE for ordinary resources', async () => {
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'ophx.xml', content: MANIFEST, method: 'STORE' },
      { name: 'document.html', content: HTML, method: 'DEFLATE' },
    ])
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.specVersion).toBe(OPHX_SPEC_VERSION_020)
  })

  it('ignores ZIP-signature-like bytes inside a resource', async () => {
    const resource = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x50, 0x4b, 0x05, 0x06, 0x50, 0x4b, 0x07, 0x08])
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'ophx.xml', content: MANIFEST },
      { name: 'document.html', content: HTML },
      { name: 'data.bin', content: resource },
    ])
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.specVersion).toBe(OPHX_SPEC_VERSION_020)
  })

  it('accepts a valid ZIP comment', async () => {
    const zip = new JSZip()
    zip.file('mimetype', 'application/vnd.ophx', { compression: 'STORE' })
    zip.file('ophx.xml', MANIFEST)
    zip.file('document.html', HTML)
    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/zip', comment: 'hello' })
    const doc = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(doc.specVersion).toBe(OPHX_SPEC_VERSION_020)
    expect(doc.html).toContain('<h1>Hello</h1>')
  })
})

describe('OPHX 0.2.0 ZIP validation (negative)', () => {
  it('rejects a mimetype that is not the first local entry', async () => {
    const zip = await createZip([
      { name: 'ophx.xml', content: MANIFEST },
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'document.html', content: HTML },
    ])
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/первой/)
  })

  it('rejects a DEFLATE mimetype', async () => {
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'DEFLATE' },
      { name: 'ophx.xml', content: MANIFEST },
      { name: 'document.html', content: HTML },
    ])
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/STORE/)
  })

  it('rejects an unsupported compression method', async () => {
    const bytes = await validOphx20Bytes()
    const { offset } = findCDEntry(bytes, 'document.html')
    setUint16(bytes, offset + 10, 12)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/метод/)
  })

  it('rejects an encryption flag', async () => {
    const bytes = await validOphx20Bytes()
    const { offset } = findCDEntry(bytes, 'document.html')
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    setUint16(bytes, offset + 8, view.getUint16(offset + 8, true) | 0x0001)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/шифр/)
  })

  it('rejects a ZIP64 EOCD locator', async () => {
    const bytes = await validOphx20Bytes()
    const eocd = findEOCD(bytes)
    setUint32(bytes, eocd - 20, 0x07064b50)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/ZIP64/)
  })

  it('rejects ZIP64 sentinel values', async () => {
    const bytes = await validOphx20Bytes()
    const eocd = findEOCD(bytes)
    setUint32(bytes, eocd + 12, 0xffffffff)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/ZIP64/)
  })

  it('rejects a missing/truncated EOCD', async () => {
    const bytes = await validOphx20Bytes()
    await expect(importOphx(toBlob(bytes.slice(0, bytes.length - 30)))).rejects.toThrow(/EOCD/)
  })

  it('rejects a mismatched EOCD comment length', async () => {
    const bytes = await validOphx20Bytes()
    const eocd = findEOCD(bytes)
    setUint16(bytes, eocd + 20, 5)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/EOCD/)
  })

  it('rejects trailing data after the EOCD', async () => {
    const bytes = await validOphx20Bytes()
    const padded = new Uint8Array(bytes.length + 4)
    padded.set(bytes)
    await expect(importOphx(toBlob(padded))).rejects.toThrow(/EOCD/)
  })

  it('rejects a central directory pointing outside the file', async () => {
    const bytes = await validOphx20Bytes()
    const eocd = findEOCD(bytes)
    setUint32(bytes, eocd + 16, 0xffffff00)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/central directory/)
  })

  it('rejects a wrong central directory entry count', async () => {
    const bytes = await validOphx20Bytes()
    const eocd = findEOCD(bytes)
    setUint16(bytes, eocd + 8, 999)
    setUint16(bytes, eocd + 10, 999)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/central directory/)
  })

  it('rejects a wrong local header offset', async () => {
    const bytes = await validOphx20Bytes()
    const { offset } = findCDEntry(bytes, 'document.html')
    setUint32(bytes, offset + 42, 0xffffff00)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/local header/)
  })

  it('rejects a corrupted local header signature', async () => {
    const bytes = await validOphx20Bytes()
    const offset = localHeaderOffsetOf(bytes, 'document.html')
    setUint32(bytes, offset, 0x00000000)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/local header/)
  })

  it('rejects a local/central method mismatch', async () => {
    const bytes = await validOphx20Bytes()
    const offset = localHeaderOffsetOf(bytes, 'document.html')
    setUint16(bytes, offset + 8, 0)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/несовпадение метода/)
  })

  it('rejects duplicate entries', async () => {
    const bytes = await validOphx20Bytes()
    const { nameOffset } = findCDEntry(bytes, 'ophx.xml')
    bytes.set(new TextEncoder().encode('mimetype'), nameOffset)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/дублир/)
  })

  it('rejects a nested directory', async () => {
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'ophx.xml', content: MANIFEST },
      { name: 'document.html', content: HTML },
      { name: 'dir/file.txt', content: 'x' },
    ])
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/каталог/)
  })

  it('rejects a multi-disk structure', async () => {
    const bytes = await validOphx20Bytes()
    const eocd = findEOCD(bytes)
    setUint16(bytes, eocd + 4, 1)
    await expect(importOphx(toBlob(bytes))).rejects.toThrow(/многодиск/)
  })
})
