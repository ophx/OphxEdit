import { describe, expect, it } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { createZip, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'
const MP4_BYTES = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4])
const WEBM_BYTES = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 5, 6, 7, 8])
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 10, 11])

function docHtml(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title></head><body>${body}</body></html>`
}

function ophx20(body: string, files: Record<string, Uint8Array> = {}) {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: docHtml(body) },
    ...Object.entries(files).map(([name, content]) => ({ name, content })),
  ])
}

async function assetBytes(asset: Blob | Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  if (asset instanceof Uint8Array) return asset
  if (asset instanceof Blob) return new Uint8Array(await asset.arrayBuffer())
  return new Uint8Array(asset)
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

const CORE_ENTRIES = ['mimetype', 'ophx.xml', 'document.html']

describe('OPHX video assets', () => {
  it('imports a video src and stores its file and bytes', async () => {
    const zip = await ophx20('<video src="movie.mp4" controls></video>', { 'movie.mp4': MP4_BYTES })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.assets).toHaveProperty('movie.mp4')
    expect(bytesEqual(await assetBytes(doc.assets['movie.mp4']), MP4_BYTES)).toBe(true)
    expect(doc.html).toContain('src="movie.mp4"')
  })

  it('re-exports movie.mp4 with the same bytes and name', async () => {
    const zip = await ophx20('<video src="movie.mp4" controls></video>', { 'movie.mp4': MP4_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    const blob = await exportOphx(first.html, { assets: first.assets })

    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names).toContain('movie.mp4')

    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(bytesEqual(await assetBytes(second.assets['movie.mp4']), MP4_BYTES)).toBe(true)
    expect(await readZipEntryText(blob, 'document.html')).toContain('src="movie.mp4"')
  })

  it('saves a video poster even without a separate img', async () => {
    const zip = await ophx20('<video src="movie.mp4" poster="cover.png" controls></video>', {
      'movie.mp4': MP4_BYTES,
      'cover.png': PNG_BYTES,
    })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.assets).toHaveProperty('cover.png')
    expect(bytesEqual(await assetBytes(doc.assets['cover.png']), PNG_BYTES)).toBe(true)

    const blob = await exportOphx(doc.html, { assets: doc.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names).toContain('cover.png')
  })

  it('saves both source files and keeps their type attributes', async () => {
    const zip = await ophx20(
      '<video poster="cover.png" controls><source src="movie.webm" type="video/webm"><source src="movie.mp4" type="video/mp4"></video>',
      { 'cover.png': PNG_BYTES, 'movie.webm': WEBM_BYTES, 'movie.mp4': MP4_BYTES },
    )
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.assets).toHaveProperty('movie.webm')
    expect(doc.assets).toHaveProperty('movie.mp4')

    const blob = await exportOphx(doc.html, { specVersion: doc.specVersion, assets: doc.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => !CORE_ENTRIES.includes(name))
    expect(names.sort()).toEqual(['cover.png', 'movie.mp4', 'movie.webm'])

    const exported = await readZipEntryText(blob, 'document.html')
    expect(exported).toContain('type="video/webm"')
    expect(exported).toContain('type="video/mp4"')
  })

  it('deduplicates two videos using one file', async () => {
    const zip = await ophx20('<video src="movie.mp4" controls></video><video src="movie.mp4" controls></video>', { 'movie.mp4': MP4_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    const blob = await exportOphx(first.html, { assets: first.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name === 'movie.mp4')
    expect(names).toHaveLength(1)
  })

  it('deduplicates a shared poster across videos', async () => {
    const zip = await ophx20(
      '<video src="a.mp4" poster="cover.png" controls></video><video src="b.mp4" poster="cover.png" controls></video>',
      { 'a.mp4': MP4_BYTES, 'b.mp4': WEBM_BYTES, 'cover.png': PNG_BYTES },
    )
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    const blob = await exportOphx(first.html, { assets: first.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name === 'cover.png')
    expect(names).toHaveLength(1)
  })

  it('keeps a resource used in different roles without mixing', async () => {
    const zip = await ophx20(
      '<p><img src="cover.png"></p><video src="movie.mp4" poster="cover.png" controls></video>',
      { 'cover.png': PNG_BYTES, 'movie.mp4': MP4_BYTES },
    )
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    const blob = await exportOphx(first.html, { assets: first.assets })

    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name === 'cover.png')
    expect(names).toHaveLength(1)

    const exported = await readZipEntryText(blob, 'document.html')
    expect(exported).toContain('poster="cover.png"')
    expect(exported).toContain('src="cover.png"')
  })

  it('restores a percent-encoded/Unicode video name', async () => {
    const zip = await ophx20('<video src="%D1%84%D0%B8%D0%BB%D1%8C%D0%BC.mp4" controls></video>', { 'фильм.mp4': MP4_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(first.assets).toHaveProperty('фильм.mp4')

    const blob = await exportOphx(first.html, { assets: first.assets })
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(second.assets).toHaveProperty('фильм.mp4')
    expect(await readZipEntryText(blob, 'document.html')).toContain('src="%D1%84%D0%B8%D0%BB%D1%8C%D0%BC.mp4"')
  })

  it('rejects a missing video src on import', async () => {
    const zip = await ophx20('<video src="missing.mp4" controls></video>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/видео|отсутствует/)
  })

  it('rejects a missing source src on import', async () => {
    const zip = await ophx20('<video controls><source src="missing.webm" type="video/webm"></video>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/source|отсутствует/)
  })

  it('rejects a missing poster on import', async () => {
    const zip = await ophx20('<video src="movie.mp4" poster="missing.png" controls></video>', { 'movie.mp4': MP4_BYTES })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/poster|отсутствует/)
  })

  it('rejects a nested video path on import', async () => {
    const zip = await ophx20('<video src="videos/movie.mp4" controls></video>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/простым/)
  })

  it('does not download or pack an external video URL', async () => {
    const zip = await ophx20('<video src="https://example.com/movie.mp4" controls></video>')
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.assets).toEqual({})

    const blob = await exportOphx(doc.html, { assets: doc.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names).not.toContain('movie.mp4')
    expect(await readZipEntryText(blob, 'document.html')).toContain('src="https://example.com/movie.mp4"')
  })

  it('does not convert video to base64', async () => {
    const zip = await ophx20('<video src="movie.mp4" controls></video>', { 'movie.mp4': MP4_BYTES })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.html).not.toContain('data:video')
    expect(doc.html).toContain('src="movie.mp4"')
  })

  it('gives a stable resource set across import/export/import', async () => {
    const zip = await ophx20('<video src="movie.mp4" poster="cover.png" controls></video>', {
      'movie.mp4': MP4_BYTES,
      'cover.png': PNG_BYTES,
    })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    const blob1 = await exportOphx(first.html, { specVersion: first.specVersion, assets: first.assets })
    const second = await importOphx(toOphxFile(blob1, 'a.ophx'))
    const blob2 = await exportOphx(second.html, { specVersion: second.specVersion, assets: second.assets })

    const names1 = (await listLocalEntries(blob1)).map((entry) => entry.name).filter((name) => !CORE_ENTRIES.includes(name))
    const names2 = (await listLocalEntries(blob2)).map((entry) => entry.name).filter((name) => !CORE_ENTRIES.includes(name))
    expect(names1.sort()).toEqual(['cover.png', 'movie.mp4'])
    expect(names2.sort()).toEqual(['cover.png', 'movie.mp4'])
  })
})
