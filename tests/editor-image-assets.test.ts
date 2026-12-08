import { afterEach, describe, expect, it } from 'vitest'
import { importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5])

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
})

describe('OphxEditor image assets', () => {
  it('round-trips photo.png through load/save/load', async () => {
    const editor = createEditor()
    const first = await editor.loadOphx(toOphxFile(await ophx20('<p><img src="photo.png"></p>', { 'photo.png': PNG_BYTES }), 'a.ophx'))
    expect(first.assets).toHaveProperty('photo.png')

    const blob = await editor.saveOphx()
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(second.assets).toHaveProperty('photo.png')
    expect(await readZipEntryText(blob, 'document.html')).toContain('src="photo.png"')

    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names).not.toContain('image-1.png')
  })

  it('setContent() drops the previous archive resources', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<p><img src="photo.png"></p>', { 'photo.png': PNG_BYTES }), 'a.ophx'))
    editor.setContent('<p>New content</p>')

    const blob = await editor.saveOphx()
    const names = (await listLocalEntries(blob)).map((entry) => entry.name)
    expect(names).not.toContain('photo.png')
  })

  it('repeated saveOphx() keeps stable resource names', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<p><img src="photo.png"></p>', { 'photo.png': PNG_BYTES }), 'a.ophx'))

    const names1 = (await listLocalEntries(await editor.saveOphx())).map((entry) => entry.name).filter((name) => name.endsWith('.png'))
    const names2 = (await listLocalEntries(await editor.saveOphx())).map((entry) => entry.name).filter((name) => name.endsWith('.png'))
    expect(names1).toEqual(['photo.png'])
    expect(names2).toEqual(['photo.png'])
  })

  it('saveOphx() keeps the image displayed in the editor', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<p><img src="photo.png"></p>', { 'photo.png': PNG_BYTES }), 'a.ophx'))

    const before = editor.getHTML()
    expect(before).toContain('data:image/png;base64')
    expect(before).toContain('data-ophx-source="photo.png"')

    await editor.saveOphx()

    const after = editor.getHTML()
    expect(after).toContain('data:image/png;base64')
    expect(after).toContain('data-ophx-source="photo.png"')
  })
})