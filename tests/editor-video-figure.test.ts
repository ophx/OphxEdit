import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'
const MP4_BYTES = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4])
const WEBM_BYTES = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 5, 6, 7, 8])
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 10, 11])
const CORE_ENTRIES = ['mimetype', 'ophx.xml', 'document.html']

function docHtml(body: string, bodyAttrs = ''): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title></head><body${bodyAttrs}>${body}</body></html>`
}

function ophx20(body: string, files: Record<string, Uint8Array> = {}, bodyAttrs = '') {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: docHtml(body, bodyAttrs) },
    ...Object.entries(files).map(([name, content]) => ({ name, content })),
  ])
}

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

async function assetBytes(asset: Blob | Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  if (asset instanceof Uint8Array) return asset
  if (asset instanceof Blob) return new Uint8Array(await asset.arrayBuffer())
  return new Uint8Array(asset)
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

const editors: OphxEditor[] = []

function createEditor(): OphxEditor {
  const element = document.createElement('div')
  document.body.appendChild(element)
  const editor = new OphxEditor({ element })
  editors.push(editor)
  return editor
}

afterEach(() => {
  for (const editor of editors) editor.destroy()
  editors.length = 0
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('OphxEditor video nodes', () => {
  it('preserves a video with src and controls', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<video src="movie.mp4" controls></video>', { 'movie.mp4': MP4_BYTES }), 'a.ophx'))
    const video = parseHtml(editor.getHTML()).querySelector('video')!
    expect(video).not.toBeNull()
    expect(video.getAttribute('src')).toBe('movie.mp4')
    expect(video.hasAttribute('controls')).toBe(true)
  })

  it('preserves a video with two sources in order and their types', async () => {
    const editor = createEditor()
    const body = '<video controls><source src="movie.webm" type="video/webm"><source src="movie.mp4" type="video/mp4"></video>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'movie.webm': WEBM_BYTES, 'movie.mp4': MP4_BYTES }), 'a.ophx'))
    const sources = Array.from(parseHtml(editor.getHTML()).querySelectorAll('video source'))
    expect(sources.map((source) => source.getAttribute('src'))).toEqual(['movie.webm', 'movie.mp4'])
    expect(sources.map((source) => source.getAttribute('type'))).toEqual(['video/webm', 'video/mp4'])
  })

  it('preserves poster in the editor HTML and the new document.html', async () => {
    const editor = createEditor()
    const body = '<video src="movie.mp4" poster="cover.png" controls></video>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'movie.mp4': MP4_BYTES, 'cover.png': PNG_BYTES }), 'a.ophx'))
    expect(parseHtml(editor.getHTML()).querySelector('video')!.getAttribute('poster')).toBe('cover.png')
    const blob = await editor.saveOphx()
    expect(await readZipEntryText(blob, 'document.html')).toContain('poster="cover.png"')
  })

  it('packs video and poster with original bytes on save', async () => {
    const editor = createEditor()
    const body = '<video src="movie.mp4" poster="cover.png" controls></video>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'movie.mp4': MP4_BYTES, 'cover.png': PNG_BYTES }), 'a.ophx'))
    const doc = await importOphx(toOphxFile(await editor.saveOphx(), 'a.ophx'))
    expect(bytesEqual(await assetBytes(doc.assets['movie.mp4']), MP4_BYTES)).toBe(true)
    expect(bytesEqual(await assetBytes(doc.assets['cover.png']), PNG_BYTES)).toBe(true)
  })

  it('does not duplicate resources on repeated load/save', async () => {
    const editor = createEditor()
    const body = '<video src="movie.mp4" poster="cover.png" controls></video>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'movie.mp4': MP4_BYTES, 'cover.png': PNG_BYTES }), 'a.ophx'))
    const names1 = (await listLocalEntries(await editor.saveOphx())).map((entry) => entry.name).filter((name) => !CORE_ENTRIES.includes(name))
    const names2 = (await listLocalEntries(await editor.saveOphx())).map((entry) => entry.name).filter((name) => !CORE_ENTRIES.includes(name))
    expect(names1.sort()).toEqual(['cover.png', 'default.css', 'movie.mp4'])
    expect(names2.sort()).toEqual(['cover.png', 'default.css', 'movie.mp4'])
  })

  it('does not download or rename an external video', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<video src="https://example.com/movie.mp4" controls></video>'), 'a.ophx'))
    expect(parseHtml(editor.getHTML()).querySelector('video')!.getAttribute('src')).toBe('https://example.com/movie.mp4')
    const names = (await listLocalEntries(await editor.saveOphx())).map((entry) => entry.name)
    expect(names).not.toContain('movie.mp4')
  })
})

describe('OphxEditor figure nodes', () => {
  it('preserves a figure with img and figcaption', async () => {
    const editor = createEditor()
    const body = '<figure><img src="cover.png" alt="Cover"><figcaption>Caption</figcaption></figure>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'cover.png': PNG_BYTES }), 'a.ophx'))
    const figure = parseHtml(editor.getHTML()).querySelector('figure')!
    expect(figure).not.toBeNull()
    expect(figure.querySelector('img')).not.toBeNull()
    expect(figure.querySelector('figcaption')?.textContent).toBe('Caption')
  })

  it('preserves a figure with video and figcaption', async () => {
    const editor = createEditor()
    const body = '<figure><video src="movie.mp4" controls></video><figcaption>Caption</figcaption></figure>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'movie.mp4': MP4_BYTES }), 'a.ophx'))
    const figure = parseHtml(editor.getHTML()).querySelector('figure')!
    expect(figure.querySelector('video')).not.toBeNull()
    expect(figure.querySelector('figcaption')?.textContent).toBe('Caption')
  })

  it('preserves inline marks inside figcaption', async () => {
    const editor = createEditor()
    const body = '<figure><img src="cover.png"><figcaption>Caption <strong>bold</strong> <em>italic</em> <a href="https://example.com">link</a></figcaption></figure>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'cover.png': PNG_BYTES }), 'a.ophx'))
    const figcaption = parseHtml(editor.getHTML()).querySelector('figcaption')!
    expect(figcaption.querySelector('strong')?.textContent).toBe('bold')
    expect(figcaption.querySelector('em')?.textContent).toBe('italic')
    expect(figcaption.querySelector('a')?.getAttribute('href')).toBe('https://example.com')
  })

  it('preserves a figure without figcaption', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<figure><img src="cover.png"></figure>', { 'cover.png': PNG_BYTES }), 'a.ophx'))
    const figure = parseHtml(editor.getHTML()).querySelector('figure')!
    expect(figure).not.toBeNull()
    expect(figure.querySelector('figcaption')).toBeNull()
  })

  it('preserves figcaption before the media', async () => {
    const editor = createEditor()
    const body = '<figure><figcaption>Caption</figcaption><video src="movie.mp4" controls></video></figure>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'movie.mp4': MP4_BYTES }), 'a.ophx'))
    const figure = parseHtml(editor.getHTML()).querySelector('figure')!
    expect(figure.firstElementChild?.tagName.toLowerCase()).toBe('figcaption')
  })

  it('keeps multiple figures as separate nodes', async () => {
    const editor = createEditor()
    const body = '<figure><img src="cover.png"></figure><figure><video src="movie.mp4"></video></figure>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'cover.png': PNG_BYTES, 'movie.mp4': MP4_BYTES }), 'a.ophx'))
    expect(parseHtml(editor.getHTML()).querySelectorAll('figure')).toHaveLength(2)
  })

  it('keeps image attributes and data-ophx-source inside figure', async () => {
    const editor = createEditor()
    const body = '<figure><img src="cover.png" alt="Cover" width="400"><figcaption>Caption</figcaption></figure>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'cover.png': PNG_BYTES }), 'a.ophx'))
    const image = parseHtml(editor.getHTML()).querySelector('figure img')!
    expect(image.getAttribute('alt')).toBe('Cover')
    expect(image.getAttribute('width')).toBe('400')
    expect(image.getAttribute('data-ophx-source')).toBe('cover.png')
  })
})

describe('OphxEditor modes with media', () => {
  it('in fill mode fields are editable while video and caption are preserved', async () => {
    const editor = createEditor()
    const body = '<figure><video src="movie.mp4" controls></video><figcaption>Caption</figcaption></figure>' +
      '<p>Name: <span class="ophx-field" contenteditable="true" data-ophx-field="name">Ivan</span></p>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'movie.mp4': MP4_BYTES }, ' contenteditable="false"'), 'a.ophx'))
    expect(editor.mode).toBe('fill')
    expect(editor.getFields().map((field) => field.id)).toContain('name')
    const parsed = parseHtml(editor.getHTML())
    expect(parsed.querySelector('video')).not.toBeNull()
    expect(parsed.querySelector('figcaption')).not.toBeNull()
    expect(parsed.querySelector('[data-ophx-field="name"]')).not.toBeNull()
  })

  it('in view mode the document is read-only and structure is preserved', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<figure><video src="movie.mp4" controls></video></figure>', { 'movie.mp4': MP4_BYTES }), 'a.ophx'))
    editor.setMode('view')
    expect(editor.mode).toBe('view')
    expect(editor.isEditable).toBe(false)
    expect(parseHtml(editor.getHTML()).querySelector('video')).not.toBeNull()
  })

  it('in edit mode adjacent text stays editable around a video', async () => {
    const editor = createEditor()
    const body = '<p>Text before</p><video src="movie.mp4" controls></video><p>Text after</p>'
    await editor.loadOphx(toOphxFile(await ophx20(body, { 'movie.mp4': MP4_BYTES }), 'a.ophx'))
    expect(editor.mode).toBe('edit')
    expect(editor.isEditable).toBe(true)
    expect(editor.editor.getText()).toContain('Text before')
    expect(editor.editor.getText()).toContain('Text after')
  })
})

describe('OphxEditor media round-trip', () => {
  it('round-trips video, poster, sources, figure, figcaption and fields', async () => {
    const editor = createEditor()
    const body = '<figure><img src="cover.png" alt="Cover"><figcaption>Image caption</figcaption></figure>' +
      '<figure><video src="movie.mp4" poster="cover.png" controls><source src="movie.webm" type="video/webm"></video><figcaption>Video <strong>caption</strong></figcaption></figure>' +
      '<p>Name: <span class="ophx-field" contenteditable="true" data-ophx-field="name">Ivan</span></p>'
    await editor.loadOphx(toOphxFile(await ophx20(body, {
      'cover.png': PNG_BYTES,
      'movie.mp4': MP4_BYTES,
      'movie.webm': WEBM_BYTES,
    }, ' contenteditable="false"'), 'a.ophx'))

    const blob = await editor.saveOphx()
    const doc = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(Object.keys(doc.assets).sort()).toEqual(['cover.png', 'movie.mp4', 'movie.webm'])
    expect(bytesEqual(await assetBytes(doc.assets['cover.png']), PNG_BYTES)).toBe(true)

    const exported = await readZipEntryText(blob, 'document.html')
    const parsed = parseHtml(exported)
    expect(parsed.querySelectorAll('figure')).toHaveLength(2)
    expect(parsed.querySelectorAll('video')).toHaveLength(1)
    expect(parsed.querySelectorAll('source')).toHaveLength(1)
    expect(parsed.querySelectorAll('figcaption')).toHaveLength(2)
    expect(parsed.querySelector('video')!.getAttribute('poster')).toBe('cover.png')
    expect(parsed.querySelector('[data-ophx-field="name"]')).not.toBeNull()
    expect(exported).not.toContain('data-ophx-source')
  })
})

describe('local media preview', () => {
  function mockUrls() {
    const create = vi.fn((_blob: Blob): string => 'blob:preview-' + create.mock.calls.length)
    const revoke = vi.fn()
    class PreviewURL extends URL {
      static createObjectURL = create
      static revokeObjectURL = revoke
    }
    vi.stubGlobal('URL', PreviewURL)
    return { create, revoke }
  }

  afterEach(() => vi.unstubAllGlobals())

  it('shares preview URLs across source nodes and keeps them out of saved HTML', async () => {
    const { create, revoke } = mockUrls()
    const editor = createEditor()
    const body = '<video poster="cover.png" controls><source src="clip.webm" type="video/webm"></video>' +
      '<video src="clip.webm" controls></video>'
    await editor.loadOphx(await ophx20(body, { 'clip.webm': WEBM_BYTES, 'cover.png': PNG_BYTES }))
    const videos = editor.editor.view.dom.querySelectorAll('video')
    expect(videos[0].poster).toBe('blob:preview-1')
    expect(videos[0].querySelector('source')!.src).toBe('blob:preview-2')
    expect(videos[1].src).toBe('blob:preview-2')
    expect(create.mock.calls.map(([blob]) => blob.type)).toEqual(['image/png', 'video/webm'])
    expect(editor.getHTML()).not.toContain('blob:')
    const saved = await editor.saveOphx()
    expect(await readZipEntryText(saved, 'document.html')).not.toContain('blob:')
    expect((await importOphx(saved)).assets['clip.webm']).toEqual(WEBM_BYTES)
    editor.setContent('<p>Next</p>')
    expect(revoke.mock.calls.flat().sort()).toEqual(['blob:preview-1', 'blob:preview-2'])
  })

  it('replaces URLs for identical markup with different bytes and releases them on destroy', async () => {
    const { create, revoke } = mockUrls()
    const editor = createEditor()
    const html = '<video src="movie.mp4" controls></video>'
    for (const byte of [1, 2]) {
      await editor.loadOphx(await ophx20(html, { 'movie.mp4': new Uint8Array([byte]) }))
      expect(editor.editor.view.dom.querySelector('video')!.src).toBe('blob:preview-' + byte)
      expect(await assetBytes(create.mock.calls[byte - 1][0])).toEqual(new Uint8Array([byte]))
    }
    expect(revoke).toHaveBeenCalledWith('blob:preview-1')
    editor.destroy()
    expect(revoke).toHaveBeenCalledWith('blob:preview-2')
    expect(revoke).toHaveBeenCalledTimes(2)
  })

  it('round-trips 0.4.7 figure anchors, alignment and dimensions', async () => {
    const editor = createEditor()
    const html = '<figure id="f1" data-align="right"><img src="pic.png" width="300" height="200"></figure>'
    await editor.loadOphx(await exportOphx(html, { specVersion: '0.4.7', assets: { 'pic.png': PNG_BYTES } }))
    const saved = parseHtml(await readZipEntryText(await editor.saveOphx(), 'document.html'))
    const image = saved.querySelector('figure#f1[data-align="right"] img')
    expect(image?.hasAttribute('data-ophx-wrap')).toBe(false)
    expect(image?.hasAttribute('data-ophx-align')).toBe(false)
    expect(image?.getAttribute('height')).toBe('200')
    expect(image?.getAttribute('width')).toBe('300')
  })

  it('requires a direct video reference and writes controls for 0.4.7', async () => {
    const options = { specVersion: '0.4.7', assets: { 'movie.mp4': MP4_BYTES } }
    const saved = await exportOphx('<video src="movie.mp4"></video>', options)
    expect(parseHtml(await readZipEntryText(saved, 'document.html')).querySelector('video')?.controls).toBe(true)
    await expect(exportOphx('<video><source src="movie.mp4"></video>', options)).rejects.toThrow(/src/)
  })

  it('keeps literal escape sequences distinct from spaces in archive names', async () => {
    const editor = createEditor()
    const html = '<video src="a%20b.mp4" controls></video><video src="a%2520b.mp4" controls></video>'
    const files = { 'a b.mp4': new Uint8Array([1]), 'a%20b.mp4': new Uint8Array([2]) }
    await editor.loadOphx(await ophx20(html, files))
    expect((await importOphx(await editor.saveOphx())).assets).toEqual(files)
  })
})
