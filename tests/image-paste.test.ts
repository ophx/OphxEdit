import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor, type OphxEditorOptions } from '../src/editor/ophx-editor.js'
import { importOphx } from '../src/editor/ophx-archive.js'
import { readZipEntryText } from './helpers/zip.js'

const png = new File([new Uint8Array([137, 80, 78, 71])], 'screen.png', { type: 'image/png' })
let instance: OphxEditor
function create(options: Partial<OphxEditorOptions> = {}) {
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, content: '<p>BeforeAfter</p>', ...options })
  instance.editor.view.setProps({ handleScrollToSelection: () => true })
  return instance.editor
}

function paste(files: File[], html = '') {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: {
    files, getData: (type: string) => type === 'text/html' ? html : '',
  } })
  instance.editor.view.dom.dispatchEvent(event)
  return event.defaultPrevented
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
  Reflect.deleteProperty(navigator, 'clipboard')
  vi.restoreAllMocks()
})

it('inserts files once at the original caret, packs distinct resources and undoes the batch', async () => {
  const editor = create()
  editor.commands.setTextSelection(7)
  const before = editor.getHTML()
  expect(paste([png, png], '<img src="https://example.org/a.png">')).toBe(true)
  editor.commands.setTextSelection(1)
  await vi.waitFor(() => expect(editor.view.dom.querySelectorAll('img')).toHaveLength(2))
  expect(editor.getHTML()).toMatch(/^<p>Before<\/p><img .*<img .*<p>After<\/p>$/)
  const file = await instance.saveOphx()
  expect(await readZipEntryText(file, 'document.html')).not.toContain('data:image')
  const result = await importOphx(file)
  expect(Object.keys(result.assets)).toEqual(['image-1.png', 'image-2.png'])
  expect(result.assets['image-1.png']).toEqual(new Uint8Array([137, 80, 78, 71]))
  instance.undo()
  expect(editor.getHTML()).toBe(before)
  instance.redo()
  expect(editor.view.dom.querySelectorAll('img')).toHaveLength(2)
  await instance.loadOphx(file)
  expect(editor.view.dom.querySelectorAll('img')).toHaveLength(2)
})

it('does not insert a pending file into a replacement document', async () => {
  create()
  paste([png])
  instance.setContent('<p>Replacement</p>')
  await new Promise(resolve => setTimeout(resolve, 40))
  expect(instance.getHTML()).toBe('<p>Replacement</p>')
})

it('delegates pasted files to the host without mounting a toolbar', () => {
  const onInsertImage = vi.fn()
  create({ toolbarOptions: { onInsertImage } })
  paste([png])
  expect(onInsertImage).toHaveBeenCalledExactlyOnceWith(png)
  expect(instance.getHTML()).not.toContain('<img')
})

it.each(['view', 'fill'] as const)('does not upload in %s mode', mode => {
  const onInsertImage = vi.fn()
  create({ mode, toolbarOptions: { onInsertImage } })
  paste([png])
  expect(onInsertImage).not.toHaveBeenCalled()
})

it('preserves mixed rich text without duplicating its image', async () => {
  const editor = create()
  paste([png], '<p><strong>Intro</strong></p><img src="https://example.org/photo.png">')
  expect(editor.getHTML()).toContain('<strong>Intro</strong>')
  expect(editor.view.dom.querySelectorAll('img')).toHaveLength(1)
})

it('accepts a bitmap through the context menu', async () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    read: async () => [{ types: ['image/png'], getType: async () => png }],
  } })
  const editor = create({ content: '<p></p>' })
  editor.view.dom.querySelector('p')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, button: 2 }))
  document.querySelector<HTMLButtonElement>('[data-command=paste]')!.click()
  await vi.waitFor(() => expect(editor.getHTML()).toContain('data:image/png;base64,'))
})
