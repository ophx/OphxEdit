import { afterEach, describe, expect, it } from 'vitest'
import { importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, listLocalEntries, readZipEntryText, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

function ophx20WithStyles(styles: Record<string, string>, active: string | null): Promise<Blob> {
  const links = active ? `<link rel="stylesheet" href="${encodeURIComponent(active)}">` : ''
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title>${links}</head><body><h1>Hello</h1></body></html>`
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: html },
    ...Object.entries(styles).map(([name, content]) => ({ name, content })),
  ])
}

async function cssState(blob: Blob): Promise<{ links: string[]; cssNames: string[] }> {
  const html = await readZipEntryText(blob, 'document.html')
  const links = Array.from(html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)).map((match) => match[1])
  const cssNames = (await listLocalEntries(blob)).map((entry) => entry.name).filter((name) => name.endsWith('.css'))
  return { links, cssNames }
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

describe('OphxEditor saveOphx option merging', () => {
  it('saveOphx() preserves loaded styles and activeStylesheet', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx())
    expect(state.links).toEqual(['print.css'])
    expect(state.cssNames.sort()).toEqual(['dark.css', 'main.css', 'print.css'])
  })

  it('saveOphx({ activeStylesheet: null }) links a fallback and keeps alternatives', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx({ activeStylesheet: null }))
    expect(state.links).toEqual(['default.css'])
    expect(state.cssNames.sort()).toEqual(['dark.css', 'default.css', 'main.css', 'print.css'])
  })

  it('saveOphx({ activeStylesheet }) switches the active style', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx({ activeStylesheet: 'dark.css' }))
    expect(state.links).toEqual(['dark.css'])
    expect(state.cssNames.sort()).toEqual(['dark.css', 'main.css', 'print.css'])
  })

  it('saveOphx({ styles }) does not inherit the old activeStylesheet', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx({ styles: { 'a.css': 'a', 'b.css': 'b' } }))
    expect(state.links).toEqual(['a.css'])
    expect(state.cssNames.sort()).toEqual(['a.css', 'b.css'])
  })

  it('saveOphx({ styles: {} }) falls back to the built-in stylesheet', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx({ styles: {} }))
    expect(state.links).toEqual(['default.css'])
    expect(state.cssNames).toEqual(['default.css'])
  })

  it('saveOphx({ styles, activeStylesheet: null }) keeps new CSS as alternatives', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx({ styles: { 'a.css': 'a', 'b.css': 'b' }, activeStylesheet: null }))
    expect(state.links).toEqual(['default.css'])
    expect(state.cssNames.sort()).toEqual(['a.css', 'b.css', 'default.css'])
  })
})

describe('OphxEditor stylesheet round-trip', () => {
  it('round-trips active print.css through load/save/load', async () => {
    const editor = createEditor()
    const first = await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))
    expect(first.activeStylesheet).toBe('print.css')

    const blob = await editor.saveOphx()
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(second.activeStylesheet).toBe('print.css')
    expect(second.styles).toEqual({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' })

    const state = await cssState(blob)
    expect(state.links).toEqual(['print.css'])
    expect(state.cssNames.length).toBe(3)
  })

  it('links default.css when the loaded document has only alternatives', async () => {
    const editor = createEditor()
    const first = await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print' }, null),
      'a.ophx',
    ))
    expect(first.activeStylesheet).toBeNull()

    const blob = await editor.saveOphx()
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(second.activeStylesheet).toBe('default.css')
    expect(second.styles).toHaveProperty('main.css')
    expect(second.styles).toHaveProperty('print.css')

    const state = await cssState(blob)
    expect(state.links).toEqual(['default.css'])
  })
})
describe('document default style', () => {
  it('creates a standalone stylesheet for a new editor document', async () => {
    const saved = await createEditor().saveOphx()
    const doc = await importOphx(saved)
    expect(doc.activeStylesheet).toBe('default.css')
    expect(doc.styles['default.css']).toContain('body table')
    expect(doc.styles['default.css']).not.toContain('.ophx-')
  })

  it.each(['0.2.0', '0.4.6', '0.4.7'])('adds CSS once to a styleless %s archive', async version => {
    const editor = createEditor()
    const archive = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'ophx.xml', content: `<ophx version="${version}"/>` },
      { name: 'meta.xml', content: '<metadata/>' },
      { name: 'document.html', content: '<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body><p>Text</p></body></html>' },
    ])
    const original = await editor.loadOphx(archive)
    expect(original.styles).toEqual({})
    const saved = await editor.saveOphx()
    expect(await cssState(saved)).toEqual({ links: ['default.css'], cssNames: ['default.css'] })
    const reopened = await editor.loadOphx(saved)
    expect(reopened.specVersion).toBe(version)
    expect((await importOphx(await editor.saveOphx())).styles).toEqual(reopened.styles)
    expect(original.styles).toEqual({})
  })
})

it('reuses an unlinked default.css in archives and restored drafts without overwriting it', async () => {
  const editor = createEditor()
  const styles = { 'print.css': 'body { color: red }', 'default.css': 'h1 { text-align: center }' }
  await editor.loadOphx(await ophx20WithStyles(styles, null))
  const check = async () => {
    const saved = await importOphx(await editor.saveOphx())
    expect(saved.activeStylesheet).toBe('default.css')
    expect(saved.styles).toEqual(styles)
  }
  await check()
  editor.setContent('<p>Draft</p>', { styles, activeStylesheet: null })
  await check()
})
