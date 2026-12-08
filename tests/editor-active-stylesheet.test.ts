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

  it('saveOphx({ activeStylesheet: null }) keeps CSS but links nothing', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx({ activeStylesheet: null }))
    expect(state.links).toEqual([])
    expect(state.cssNames.sort()).toEqual(['dark.css', 'main.css', 'print.css'])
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

  it('saveOphx({ styles: {} }) clears styles and links nothing', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx({ styles: {} }))
    expect(state.links).toEqual([])
    expect(state.cssNames).toEqual([])
  })

  it('saveOphx({ styles, activeStylesheet: null }) keeps new CSS as alternatives', async () => {
    const editor = createEditor()
    await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print', 'dark.css': 'dark' }, 'print.css'),
      'a.ophx',
    ))

    const state = await cssState(await editor.saveOphx({ styles: { 'a.css': 'a', 'b.css': 'b' }, activeStylesheet: null }))
    expect(state.links).toEqual([])
    expect(state.cssNames.sort()).toEqual(['a.css', 'b.css'])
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

  it('round-trips a document without an active stylesheet', async () => {
    const editor = createEditor()
    const first = await editor.loadOphx(toOphxFile(
      await ophx20WithStyles({ 'main.css': 'main', 'print.css': 'print' }, null),
      'a.ophx',
    ))
    expect(first.activeStylesheet).toBeNull()

    const blob = await editor.saveOphx()
    const second = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(second.activeStylesheet).toBeNull()
    expect(second.styles).toHaveProperty('main.css')
    expect(second.styles).toHaveProperty('print.css')

    const state = await cssState(blob)
    expect(state.links).toEqual([])
  })
})