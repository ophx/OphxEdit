import { afterEach, describe, expect, it } from 'vitest'
import { importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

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

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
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

describe('del/s strikethrough marks', () => {
  it('keeps <del> as <del> through a full editor round-trip', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<p>Text <del>deleted</del></p>'), 'a.ophx'))
    const html = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(html).toContain('<del>deleted</del>')
  })

  it('keeps <s> as <s> through a full editor round-trip', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<p>Text <s>struck</s></p>'), 'a.ophx'))
    const html = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(html).toContain('<s>struck</s>')
  })

  it('keeps nested marks inside <del>', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<p><del>deleted <strong>bold</strong> <em>italic</em></del></p>'), 'a.ophx'))
    const parsed = parseHtml(await readZipEntryText(await editor.saveOphx(), 'document.html'))
    expect(parsed.querySelector('strong')?.textContent).toBe('bold')
    expect(parsed.querySelector('em')?.textContent).toBe('italic')
    const deletedText = Array.from(parsed.querySelectorAll('del')).map((element) => element.textContent).join('')
    expect(deletedText).toContain('bold')
    expect(deletedText).toContain('italic')
  })
})

describe('OPHX 0.2.0 markup preflight', () => {
  it('rejects an article element with its tag name', async () => {
    const zip = await ophx20('<article><p>Text</p></article>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/article/)
  })

  it('rejects details/summary elements', async () => {
    const zip = await ophx20('<details><summary>More</summary><p>Text</p></details>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/details/)
  })

  it('rejects a plain div without a supported role', async () => {
    const zip = await ophx20('<div><p>Text</p></div>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/div/)
  })

  it('accepts a readonly div container', async () => {
    const zip = await ophx20('<div contenteditable="false"><p>Readonly</p></div>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).resolves.toBeDefined()
  })

  it('detects a nested unsupported element inside a supported parent', async () => {
    const zip = await ophx20('<section><article><p>Text</p></article></section>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/article/)
  })

  it('rejects an attribute that the schema drops', async () => {
    const zip = await ophx20('<p data-custom="x">Text</p>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/data-custom/)
  })

  it('rejects an unsupported media attribute', async () => {
    const zip = await ophx20('<p><img src="photo.png" loading="lazy"></p>', { 'photo.png': PNG_BYTES })
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/loading/)
  })

  it('sanitizes an on* handler instead of rejecting', async () => {
    const zip = await ophx20('<p><img src="photo.png" onerror="alert(1)"></p>', { 'photo.png': PNG_BYTES })
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.html).not.toContain('onerror')
  })

  it('strips javascript: URLs', async () => {
    const zip = await ophx20('<p><a href="javascript:alert(1)">click</a></p>')
    const doc = await importOphx(toOphxFile(zip, 'a.ophx'))
    expect(doc.html).not.toContain('javascript:')
  })
})

describe('OphxEditor.loadOphx() atomicity', () => {
  it('does not change the editor document when loading unsupported markup', async () => {
    const editor = createEditor()
    editor.setContent('<p>Initial content</p>')
    const before = editor.getHTML()
    const zip = await ophx20('<article><p>Bad</p></article>')
    await expect(editor.loadOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/article/)
    expect(editor.getHTML()).toBe(before)
  })

  it('does not change the mode when loading unsupported markup', async () => {
    const editor = createEditor()
    editor.setMode('view')
    const zip = await ophx20('<article><p>Bad</p></article>')
    await expect(editor.loadOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/article/)
    expect(editor.mode).toBe('view')
  })

  it('keeps the previous resources after a rejected load', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<p><img src="photo.png"></p>', { 'photo.png': PNG_BYTES }), 'a.ophx'))
    const badZip = await ophx20('<article><p>Bad</p></article>')
    await expect(editor.loadOphx(toOphxFile(badZip, 'a.ophx'))).rejects.toThrow(/article/)

    const doc = await importOphx(toOphxFile(await editor.saveOphx(), 'a.ophx'))
    expect(doc.assets).toHaveProperty('photo.png')
  })

  it('can load a valid document after a rejected load', async () => {
    const editor = createEditor()
    await expect(editor.loadOphx(toOphxFile(await ophx20('<article><p>Bad</p></article>'), 'a.ophx'))).rejects.toThrow(/article/)
    await editor.loadOphx(toOphxFile(await ophx20('<p>Good content</p>'), 'a.ophx'))
    expect(editor.getHTML()).toContain('Good content')
  })
})

describe('legacy markup compatibility', () => {
  it('keeps legacy imports permissive (no strict whitelist)', async () => {
    const zip = await createZip([{ name: 'agreement.html', content: docHtml('<article><p>Legacy text</p></article>') }])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.specVersion).toBeNull()
    expect(doc.html).toContain('Legacy text')
  })

  it('keeps specVersion null for legacy imports', async () => {
    const zip = await createZip([{ name: 'agreement.html', content: docHtml('<p>Hi</p>') }])
    const doc = await importOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.specVersion).toBeNull()
  })
})
