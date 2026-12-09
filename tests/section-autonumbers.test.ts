import { afterEach, describe, expect, it } from 'vitest'
import { importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

function docHtml(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title></head><body>${body}</body></html>`
}

function ophx20(body: string): Promise<Blob> {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: docHtml(body) },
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

describe('section[autonumbers] forward-compatible extension', () => {
  it('importOphx() accepts <section autonumbers>', async () => {
    const doc = await importOphx(toOphxFile(await ophx20('<section autonumbers><h2>Раздел</h2></section>'), 'a.ophx'))
    const section = parseHtml(doc.html).querySelector('section')
    expect(section).not.toBeNull()
    expect(section!.hasAttribute('autonumbers')).toBe(true)
  })

  it('loadOphx() → saveOphx() preserves autonumbers', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<section autonumbers><h2>Раздел</h2></section>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    const section = parseHtml(exported).querySelector('section')
    expect(section).not.toBeNull()
    expect(section!.hasAttribute('autonumbers')).toBe(true)
  })

  it('keeps the empty attribute present (autonumbers="")', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<section autonumbers><h2>Раздел</h2></section>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(parseHtml(exported).querySelector('section')!.getAttribute('autonumbers')).toBe('')
  })

  it('preserves the string value "true"', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<section autonumbers="true"><h2>Раздел</h2></section>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(parseHtml(exported).querySelector('section')!.getAttribute('autonumbers')).toBe('true')
  })

  it('preserves the string value "false" without dropping the attribute', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<section autonumbers="false"><h2>Раздел</h2></section>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    const section = parseHtml(exported).querySelector('section')!
    expect(section.hasAttribute('autonumbers')).toBe(true)
    expect(section.getAttribute('autonumbers')).toBe('false')
  })

  it('does not add autonumbers to a section that had none', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<section><h2>Раздел</h2></section>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(parseHtml(exported).querySelector('section')!.hasAttribute('autonumbers')).toBe(false)
  })

  it('preserves section content, headings and nested blocks', async () => {
    const editor = createEditor()
    const body = '<section autonumbers><h2>Заголовок</h2><p>Текст</p><ul><li><p>Пункт</p></li></ul></section>'
    await editor.loadOphx(toOphxFile(await ophx20(body), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    const section = parseHtml(exported).querySelector('section')!
    expect(section.querySelector('h2')?.textContent).toBe('Заголовок')
    expect(section.querySelector('p')?.textContent).toBe('Текст')
    expect(section.querySelector('ul li p')?.textContent).toBe('Пункт')
  })

  it('still rejects an unknown section attribute', async () => {
    const zip = await ophx20('<section unknownattribute="x"><p>Text</p></section>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/unknownattribute/)
  })

  it('does not allow autonumbers on other tags', async () => {
    const zip = await ophx20('<p autonumbers="true">Text</p>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/autonumbers/)
  })
})
