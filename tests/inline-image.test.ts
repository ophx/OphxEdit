import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { readZipEntryText } from './helpers/zip.js'

const bytes = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))
let instance: OphxEditor
function create(content = '<p></p>') {
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, content, editableStorageKey: null })
  return instance.editor
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

it('preserves the role of each occurrence of the same image across OPHX saves', async () => {
  const editor = create()
  const img = '<img src="mark.png" alt="Mark" width="16" height="16">'
  const html = '<p>Before ' + img + ' after</p><ul><li><p>' + img + '</p></li></ul>' +
    '<figure data-align="center"><img src="mark.png" width="240"><figcaption>Map</figcaption></figure>'
  await instance.loadOphx(await exportOphx(html, { assets: { 'mark.png': bytes }, specVersion: '0.4.7' }))
  function check() {
    const doc = editor.state.doc
    expect(doc.child(0).child(1).type.name).toBe('inlineImage')
    expect(doc.child(1).child(0).child(0).child(0).type.name).toBe('inlineImage')
    expect(doc.child(2).child(0).type.name).toBe('image')
    expect(editor.view.dom.querySelectorAll('.ophx-image-node')).toHaveLength(1)
    expect(editor.view.dom.querySelector('figure figcaption')?.textContent).toBe('Map')
  }
  check()
  const archive = await instance.saveOphx()
  const saved = new DOMParser().parseFromString(await readZipEntryText(archive, 'document.html'), 'text/html')
  expect(saved.querySelectorAll('img[src="mark.png"]')).toHaveLength(3)
  expect(saved.querySelector('p > img')?.getAttribute('width')).toBe('16')
  expect(saved.querySelector('li > p > img')?.getAttribute('alt')).toBe('Mark')
  expect(saved.querySelector('figure[data-align="center"] > img')?.getAttribute('width')).toBe('240')
  expect(saved.body.innerHTML).not.toContain('data-ophx-source')
  expect((await importOphx(archive)).assets['mark.png']).toEqual(bytes)
  await instance.loadOphx(archive)
  check()
})

it('keeps the cursor in the same list paragraph after an inline image', () => {
  const editor = create('<ul><li><p><img src="icon.png"></p></li></ul>')
  const icon = editor.view.dom.querySelector('li p img[src="icon.png"]')!
  editor.commands.setTextSelection(editor.view.posAtDOM(icon, 0) + 1)
  editor.commands.insertContent('Continue')
  expect(editor.state.doc.firstChild!.firstChild!.childCount).toBe(1)
  expect(editor.getHTML()).toContain('<img src="icon.png">Continue</p>')
})

it('keeps a leading icon and its label in a single paragraph across OPHX reloads (issue #11)', async () => {
  const editor = create()
  const label = ' – «Параметры фильтра»'
  const html = '<p><img src="filter.png" width="96" alt="Фильтр">' + label + '</p>'
  const file = await exportOphx(html, { assets: { 'filter.png': bytes }, specVersion: '0.4.7' })
  const check = () => {
    const doc = editor.state.doc
    expect(doc.childCount).toBe(1)
    const paragraph = doc.child(0)
    expect(paragraph.type.name).toBe('paragraph')
    expect(paragraph.childCount).toBe(2)
    expect(paragraph.child(0).type.name).toBe('inlineImage')
    expect(paragraph.child(1).text).toBe(label)
  }
  await instance.loadOphx(file)
  check()
  const archive = await instance.saveOphx()
  const saved = new DOMParser().parseFromString(await readZipEntryText(archive, 'document.html'), 'text/html')
  expect(saved.body.childElementCount).toBe(1)
  const icon = saved.querySelector('body > p > img[src="filter.png"]:first-child')
  expect(icon?.nextSibling?.nodeValue).toBe(label)
  await instance.loadOphx(archive)
  check()
})

it('preserves active and alternative styles when reopening imported icons', async () => {
  create()
  const styles = { 'default.css': 'body { font-size: 14px }', 'print.css': 'p { color: black }' }
  const html = '<p>Text <img src="mark.png" width="280"> after</p>' +
    '<p>Game <img src="mark.png" width="50"></p>'
  await instance.loadOphx(await exportOphx(html, { styles, assets: { 'mark.png': bytes } }))
  const saved = await instance.loadOphx(await instance.saveOphx())
  expect(saved.activeStylesheet).toBe('default.css')
  expect(saved.styles).toEqual(styles)
  expect((await importOphx(await instance.saveOphx())).styles).toEqual(styles)
})

it('keeps CSS unchanged when inserting and removing an inline icon', async () => {
  const editor = create()
  const styles = { 'main.css': 'p { color: red }\r\n', 'print.css': 'p { color: black }' }
  await instance.loadOphx(await exportOphx('<p>Text</p>', { styles }))
  editor.commands.insertContentAt(1, { type: 'inlineImage', attrs: { src: 'https://example.org/icon.png' } })
  expect(editor.state.doc.firstChild!.firstChild!.type.name).toBe('inlineImage')
  expect((await importOphx(await instance.saveOphx())).styles).toEqual(styles)
  editor.commands.deleteRange({ from: 1, to: 2 })
  expect(editor.getHTML()).toBe('<p>Text</p>')
  expect((await importOphx(await instance.saveOphx())).styles).toEqual(styles)
})

it('ships inline icon sizing in the default stylesheet even without icons', async () => {
  create('<p>Text</p>')
  const css = await readZipEntryText(await instance.saveOphx(), 'default.css')
  expect(css).toContain('img:not(figure > img)')
  expect(css).toContain('height: 1em')
})

it('places the caret on either side of a leading icon and joins paragraphs on Backspace', () => {
  const editor = create('<p>Before</p><p><img src="mark.png">After</p>')
  const { view } = editor
  const icon = view.dom.querySelector('img[src]')!
  const pos = view.posAtDOM(icon, 0)
  const node = editor.state.doc.nodeAt(pos)!
  icon.getBoundingClientRect = () => new DOMRect(100, 50, 16, 16)
  function click(clientX: number) {
    const event = new MouseEvent('click', { clientX })
    Object.defineProperty(event, 'target', { value: icon })
    expect(view.props.handleClickOn!(view, pos, node, pos, event, true)).toBe(true)
    expect(editor.state.selection.empty).toBe(true)
  }
  click(115)
  expect(editor.state.selection.from).toBe(pos + 1)
  click(101)
  expect(editor.state.selection.from).toBe(pos)
  view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', keyCode: 8, bubbles: true, cancelable: true }))
  expect(editor.getHTML()).toBe('<p>Before<img src="mark.png">After</p>')
  expect(editor.state.selection.$from.nodeAfter?.type.name).toBe('inlineImage')
  instance.undo()
  expect(editor.getHTML()).toBe('<p>Before</p><p><img src="mark.png">After</p>')
})
