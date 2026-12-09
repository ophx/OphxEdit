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

describe('heading id preservation', () => {
  it('importOphx() accepts h2 id="delivery-terms"', async () => {
    const doc = await importOphx(toOphxFile(await ophx20('<h2 id="delivery-terms">Условия поставки</h2>'), 'a.ophx'))
    expect(parseHtml(doc.html).querySelector('h2')!.getAttribute('id')).toBe('delivery-terms')
  })

  it('loadOphx() → saveOphx() preserves h2 id in document.html', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<h2 id="delivery-terms">Условия поставки</h2>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(parseHtml(exported).querySelector('h2')!.getAttribute('id')).toBe('delivery-terms')
  })

  it('preserves id on h1–h6', async () => {
    const editor = createEditor()
    const body = '<h1 id="a">A</h1><h2 id="b">B</h2><h3 id="c">C</h3><h4 id="d">D</h4><h5 id="e">E</h5><h6 id="f">F</h6>'
    await editor.loadOphx(toOphxFile(await ophx20(body), 'a.ophx'))
    const parsed = parseHtml(await readZipEntryText(await editor.saveOphx(), 'document.html'))
    for (const [tag, id] of [['h1', 'a'], ['h2', 'b'], ['h3', 'c'], ['h4', 'd'], ['h5', 'e'], ['h6', 'f']] as const) {
      expect(parsed.querySelector(tag)!.getAttribute('id')).toBe(id)
    }
  })

  it('does not add an id to a heading that had none', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<h2>Title</h2>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(parseHtml(exported).querySelector('h2')!.hasAttribute('id')).toBe(false)
  })

  it('keeps the original id instead of generating a new one', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<h2 id="custom-anchor">Заголовок</h2>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(parseHtml(exported).querySelector('h2')!.getAttribute('id')).toBe('custom-anchor')
  })

  it('preserves a Unicode id', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<h2 id="условия-поставки">Title</h2>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(parseHtml(exported).querySelector('h2')!.getAttribute('id')).toBe('условия-поставки')
  })

  it('preserves ids with dots and colons without normalization', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<h2 id="section.1:terms">Title</h2>'), 'a.ophx'))
    const exported = await readZipEntryText(await editor.saveOphx(), 'document.html')
    expect(parseHtml(exported).querySelector('h2')!.getAttribute('id')).toBe('section.1:terms')
  })

  it('does not remove id when collapsing and expanding', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<h2 id="x">Title</h2>'), 'a.ophx'))
    const headingDom = editor.editor.view.dom.querySelector('h2')!
    expect(headingDom.getAttribute('id')).toBe('x')

    const toggle = headingDom.querySelector('.ophx-heading__toggle') as HTMLButtonElement
    toggle.click()
    expect(headingDom.getAttribute('id')).toBe('x')
    expect(headingDom.getAttribute('data-collapsed')).toBe('true')

    toggle.click()
    expect(headingDom.getAttribute('id')).toBe('x')
  })

  it('preserves id when changing the heading level', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<h2 id="x">Title</h2>'), 'a.ophx'))
    editor.editor.chain().setTextSelection(1).setHeading({ level: 3 }).run()
    const parsed = parseHtml(await readZipEntryText(await editor.saveOphx(), 'document.html'))
    const h3 = parsed.querySelector('h3')
    expect(h3).not.toBeNull()
    expect(h3!.getAttribute('id')).toBe('x')
  })

  it('preserves an anchor link together with the heading id', async () => {
    const editor = createEditor()
    const body = '<p><a href="#delivery-terms">К условиям поставки</a></p><h2 id="delivery-terms">Условия поставки</h2>'
    await editor.loadOphx(toOphxFile(await ophx20(body), 'a.ophx'))
    const parsed = parseHtml(await readZipEntryText(await editor.saveOphx(), 'document.html'))
    expect(parsed.querySelector('h2')!.getAttribute('id')).toBe('delivery-terms')
    const link = parsed.querySelector('a')!
    expect(link.getAttribute('href')).toBe('#delivery-terms')
    expect(link.textContent).toBe('К условиям поставки')
    expect(parsed.querySelector('h2')!.textContent).toBe('Условия поставки')
  })

  it('round-trips section[autonumbers] with a nested h2[id]', async () => {
    const editor = createEditor()
    const body = '<section autonumbers><h2 id="delivery-terms">Условия</h2></section>'
    await editor.loadOphx(toOphxFile(await ophx20(body), 'a.ophx'))
    const section = parseHtml(await readZipEntryText(await editor.saveOphx(), 'document.html')).querySelector('section')!
    expect(section.hasAttribute('autonumbers')).toBe(true)
    expect(section.querySelector('h2')!.getAttribute('id')).toBe('delivery-terms')
  })

  it('still rejects an unknown heading attribute', async () => {
    const zip = await ophx20('<h2 data-custom="x">Title</h2>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/data-custom/)
  })

  it('still rejects id on a paragraph', async () => {
    const zip = await ophx20('<p id="x">Text</p>')
    await expect(importOphx(toOphxFile(zip, 'a.ophx'))).rejects.toThrow(/id/)
  })

  it('does not rename duplicate ids', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(await ophx20('<h2 id="dup">A</h2><h2 id="dup">B</h2>'), 'a.ophx'))
    const parsed = parseHtml(await readZipEntryText(await editor.saveOphx(), 'document.html'))
    const ids = Array.from(parsed.querySelectorAll('h2')).map((heading) => heading.getAttribute('id'))
    expect(ids).toEqual(['dup', 'dup'])
  })
})
