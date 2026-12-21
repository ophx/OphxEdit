import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { readZipEntryText } from './helpers/zip.js'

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
  const bytes = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))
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
