import { describe, expect, it, vi } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { createZip, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5])
const OTHER_BYTES = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80])

function docHtml(images: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title></head><body>${images}</body></html>`
}

function ophx20(images: string, files: Record<string, Uint8Array> = {}) {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: docHtml(images) },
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

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64')
}

describe('OPHX image asset round-trip', () => {
  it('decodes shared images once per archive and keeps each occurrence independent', async () => {
    const html = '<p><img src="icon.png" alt="A"><img src="icon.png" alt="B"></p>'
    const first = await ophx20(html, { 'icon.png': PNG_BYTES })
    const second = await ophx20(html, { 'icon.png': OTHER_BYTES })
    const read = vi.spyOn(FileReader.prototype, 'readAsDataURL')
    try {
      for (const [file, bytes] of [[first, PNG_BYTES], [second, OTHER_BYTES]] as const) {
        const result = await importOphx(toOphxFile(file, 'icons.ophx'))
        const images = new DOMParser().parseFromString(result.html, 'text/html').images
        expect(Array.from(images, image => image.alt)).toEqual(['A', 'B'])
        expect(Array.from(images, image => image.src)).toEqual(Array(2).fill('data:image/png;base64,' + toBase64(bytes)))
      }
      expect(read).toHaveBeenCalledTimes(2)
    } finally {
      read.mockRestore()
    }
  })

  it('preserves photo.png name and bytes through import/export/import', async () => {
    const zip = await ophx20('<p><img src="photo.png" alt="Photo"></p>', { 'photo.png': PNG_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(first.assets).toHaveProperty('photo.png')
    expect(first.html).toContain('data-ophx-source="photo.png"')

    const blob = await exportOphx(first.html, { filename: 'a', assets: first.assets })
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))

    expect(second.assets).toHaveProperty('photo.png')
    expect(bytesEqual(await assetBytes(second.assets['photo.png']), PNG_BYTES)).toBe(true)
    expect(await readZipEntryText(blob, 'document.html')).toContain('src="photo.png"')

    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names.filter((name) => name === 'photo.png')).toHaveLength(1)
    expect(names).not.toContain('image-1.png')
  })

  it('deduplicates two img references to one file into a single ZIP entry', async () => {
    const zip = await ophx20('<p><img src="photo.png"><img src="photo.png"></p>', { 'photo.png': PNG_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    const read = vi.spyOn(FileReader.prototype, 'readAsDataURL')
    const blob = await exportOphx(first.html, { assets: first.assets }).then(result => {
      expect(read).toHaveBeenCalledOnce()
      return result
    }).finally(() => read.mockRestore())
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names.filter((name) => name === 'photo.png')).toHaveLength(1)

    const exported = await readZipEntryText(blob, 'document.html')
    expect((exported.match(/src="photo.png"/g) ?? []).length).toBe(2)
  })

  it('keeps distinct names for two files with identical bytes', async () => {
    const zip = await ophx20('<p><img src="a.png"><img src="b.png"></p>', { 'a.png': PNG_BYTES, 'b.png': PNG_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(first.assets).toHaveProperty('a.png')
    expect(first.assets).toHaveProperty('b.png')

    const blob = await exportOphx(first.html, { assets: first.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name.endsWith('.png'))
    expect(names.sort()).toEqual(['a.png', 'b.png'])
  })

  it('keeps names tied to images when they are reordered', async () => {
    const zip = await ophx20('<p><img src="a.png"><img src="b.png"></p>', { 'a.png': PNG_BYTES, 'b.png': OTHER_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))

    const parsed = new DOMParser().parseFromString(first.html, 'text/html')
    const images = Array.from(parsed.querySelectorAll('img'))
    const imgA = images.find((image) => image.getAttribute('data-ophx-source') === 'a.png')!
    const imgB = images.find((image) => image.getAttribute('data-ophx-source') === 'b.png')!
    imgA.parentElement!.insertBefore(imgB, imgA)

    const blob = await exportOphx(parsed.body.innerHTML, { assets: first.assets })
    const exported = await readZipEntryText(blob, 'document.html')
    const sources = Array.from(exported.matchAll(/src="([^"]+)"/g)).map((match) => match[1])
    expect(sources).toEqual(['b.png', 'a.png'])

    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(bytesEqual(await assetBytes(second.assets['a.png']), PNG_BYTES)).toBe(true)
    expect(bytesEqual(await assetBytes(second.assets['b.png']), OTHER_BYTES)).toBe(true)
  })

  it('gives a new data: image a unique name while the old keeps its own', async () => {
    const zip = await ophx20('<p><img src="photo.png"></p>', { 'photo.png': PNG_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))

    const newBytes = new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2, 1])
    const modified = first.html + `<p><img src="data:image/png;base64,${toBase64(newBytes)}"></p>`

    const blob = await exportOphx(modified, { assets: first.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name.endsWith('.png'))
    expect(names.sort()).toEqual(['image-1.png', 'photo.png'])

    const exported = await readZipEntryText(blob, 'document.html')
    expect(exported).toContain('src="photo.png"')
    expect(exported).toContain('src="image-1.png"')
  })

  it('does not reuse image-1.png when it already exists as an asset', async () => {
    const zip = await ophx20('<p><img src="image-1.png"></p>', { 'image-1.png': PNG_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))

    const newBytes = new Uint8Array([1, 1, 1, 1, 1])
    const modified = first.html + `<p><img src="data:image/png;base64,${toBase64(newBytes)}"></p>`

    const blob = await exportOphx(modified, { assets: first.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name.endsWith('.png'))
    expect(names.sort()).toEqual(['image-1.png', 'image-2.png'])
  })

  it('does not restore the old resource when an imported image is replaced', async () => {
    const zip = await ophx20('<p><img src="photo.png"></p>', { 'photo.png': PNG_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))

    const parsed = new DOMParser().parseFromString(first.html, 'text/html')
    const image = parsed.querySelector('img')!
    image.removeAttribute('data-ophx-source')
    image.setAttribute('src', `data:image/png;base64,${toBase64(new Uint8Array([7, 7, 7, 7]))}`)

    const blob = await exportOphx(parsed.body.innerHTML, { assets: first.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name.endsWith('.png'))
    expect(names).toEqual(['image-1.png'])
  })

  it('does not pack a deleted image resource', async () => {
    const zip = await ophx20('<p><img src="photo.png"></p><p>Text</p>', { 'photo.png': PNG_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))

    const parsed = new DOMParser().parseFromString(first.html, 'text/html')
    parsed.querySelector('img')!.remove()

    const blob = await exportOphx(parsed.body.innerHTML, { assets: first.assets })
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names).not.toContain('photo.png')
  })

  it('leaves an HTTP(S) image external', async () => {
    const blob = await exportOphx(docHtml('<p><img src="https://example.com/photo.png"></p>'), {})
    const exported = await readZipEntryText(blob, 'document.html')
    expect(exported).toContain('src="https://example.com/photo.png"')
  })

  it('rejects a missing local image file on import', async () => {
    const zip = await ophx20('<p><img src="missing.png"></p>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/отсутствует/)
  })

  it('rejects a non-flat image path on import', async () => {
    const zip = await ophx20('<p><img src="img/photo.png"></p>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/простым/)
  })

  it('round-trips a percent-encoded image name', async () => {
    const zip = await ophx20('<p><img src="photo%20file.png"></p>', { 'photo file.png': PNG_BYTES })
    const first = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(first.assets).toHaveProperty('photo file.png')

    const blob = await exportOphx(first.html, { assets: first.assets })
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(second.assets).toHaveProperty('photo file.png')
    expect(await readZipEntryText(blob, 'document.html')).toContain('src="photo%20file.png"')
  })

  it('re-exports a legacy archive image without loss', async () => {
    const zip = await createZip([
      { name: 'agreement.html', content: docHtml('<p><img src="photo.png"></p>') },
      { name: 'photo.png', content: PNG_BYTES },
    ])
    const first = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(first.specVersion).toBeNull()
    expect(first.assets).toHaveProperty('photo.png')

    const blob = await exportOphx(first.html, { filename: 'agreement', assets: first.assets })
    const second = await importOphx(toOphxFile(blob, 'agreement.ophx'))
    expect(second.assets).toHaveProperty('photo.png')
    expect(bytesEqual(await assetBytes(second.assets['photo.png']), PNG_BYTES)).toBe(true)
    expect(await readZipEntryText(blob, 'document.html')).toContain('src="photo.png"')
  })
})
