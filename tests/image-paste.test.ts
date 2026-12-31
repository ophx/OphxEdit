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
  vi.unstubAllGlobals()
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

function drop(files: File[], pos: number | null, target: Element = instance.editor.view.dom) {
  const view = instance.editor.view
  const coords = vi.spyOn(view, 'posAtCoords').mockReturnValue(pos == null ? null : { pos, inside: -1 })
  const event = new MouseEvent('drop', { bubbles: true, cancelable: true, clientX: 45, clientY: 72 })
  Object.defineProperty(event, 'dataTransfer', { value: { files, types: ['Files'] } })
  target.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  return coords
}

it('drops image files in order at the pointer without replacing the old selection', async () => {
  const editor = create()
  editor.commands.setTextSelection({ from: 1, to: 5 })
  const before = editor.getHTML()
  const second = new File([png], 'second.png', { type: 'image/png' })
  expect(drop([png, new File(['abc'], 'other.txt'), second], 7))
    .toHaveBeenCalledWith({ left: 45, top: 72 })
  await vi.waitFor(() => expect(editor.view.dom.querySelectorAll('img')).toHaveLength(2))
  expect(editor.getHTML()).toMatch(/^<p>Before<\/p><img .*screen.png.*<img .*second.png.*<p>After<\/p>$/)
  instance.undo()
  expect(editor.getHTML()).toBe(before)
})

it('positions the caret for the host callback before handling a dropped image', () => {
  const onInsertImage = vi.fn(() => instance.editor.state.selection.from)
  create({ toolbarOptions: { onInsertImage } })
  drop([png], 7)
  expect(onInsertImage).toHaveBeenCalledExactlyOnceWith(png)
  expect(onInsertImage).toHaveReturnedWith(7)
})

it.each(['view', 'fill'] as const)('prevents opening files without modifying the document in %s mode', mode => {
  const onInsertImage = vi.fn()
  create({ mode, toolbarOptions: { onInsertImage } })
  drop([png], 7)
  expect(onInsertImage).not.toHaveBeenCalled()
  expect(instance.getHTML()).toBe('<p>BeforeAfter</p>')
})

it('checks the drop target instead of the current selection for code blocks', () => {
  const onInsertImage = vi.fn()
  const editor = create({ content: '<p>abc</p><pre><code>xyz</code></pre>', toolbarOptions: { onInsertImage } })
  drop([png], 7)
  drop([png], null)
  expect(onInsertImage).not.toHaveBeenCalled()
  editor.commands.setTextSelection(7)
  drop([png], 2)
  expect(onInsertImage).toHaveBeenCalledExactlyOnceWith(png)
})

const table = '<table><caption>Caption</caption><tbody><tr><td>A</td><td>B</td></tr></tbody></table>'

it('blocks browser navigation on a table caption or frame even when the node view stops events', () => {
  const onInsertImage = vi.fn()
  const editor = create({ content: table, toolbarOptions: { onInsertImage } })
  for (const selector of ['caption span', 'table', '.tableWrapper']) {
    const target = editor.view.dom.querySelector(selector)!
    target.addEventListener('drop', event => event.stopPropagation())
    drop([png], 4, target)
  }
  expect(onInsertImage).not.toHaveBeenCalled()
})

it('keeps an image in the targeted cell when its padding resolves to another cell', async () => {
  const editor = create({ content: table })
  const cell = editor.view.dom.querySelector('td:last-child')!
  drop([png], 4, cell)
  await vi.waitFor(() => expect(editor.view.dom.querySelector('td:last-child img')).toBeTruthy())
  expect(editor.view.dom.querySelectorAll('img')).toHaveLength(1)
  expect(editor.view.dom.querySelector('td:first-child')?.textContent).toBe('A')
})

function dragOver(target: Element) {
  const event = new MouseEvent('dragover', { bubbles: true, cancelable: true, clientX: 45, clientY: 72 })
  const data = { types: ['Files'], items: [{ kind: 'file', type: 'image/png' }], dropEffect: 'none' }
  Object.defineProperty(event, 'dataTransfer', { value: data })
  target.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  return data.dropEffect
}

it('keeps one preview inside the cell and switches it to a cross over the caption', () => {
  const { view } = create({ content: table })
  vi.spyOn(view, 'posAtCoords').mockReturnValue({ pos: 4, inside: 2 })
  vi.spyOn(view, 'coordsAtPos').mockReturnValue({ left: 40, right: 40, top: 60, bottom: 80 })
  const cell = view.dom.querySelector('td')!
  vi.spyOn(cell, 'getBoundingClientRect').mockReturnValue(new DOMRect(30, 50, 100, 44))
  expect(dragOver(cell)).toBe('copy')
  expect(document.querySelector('.ophx-image-drop:not(.is-blocked)')).toBeTruthy()
  const preview = document.querySelector<HTMLElement>('.ophx-image-drop')!
  expect(preview.style.width).toBe('92px')
  expect(preview.style.height).toBe('36px')
  expect(preview.style.left).toBe('34px')
  expect(preview.style.top).toBe('54px')
  expect(dragOver(view.dom.querySelector('caption span')!)).toBe('none')
  expect(document.querySelector('.ophx-image-drop.is-blocked')).toBe(preview)
  expect(document.querySelector('.ophx-image-drop-caret')).toBeNull()
  expect(dragOver(cell)).toBe('copy')
  expect(document.querySelectorAll('.ophx-image-drop')).toHaveLength(1)
  cell.dispatchEvent(new MouseEvent('dragleave', { bubbles: true }))
  expect(document.querySelector('.ophx-image-drop, .ophx-image-drop-caret')).toBeNull()
})

it('shows a prohibition sign over code and clears it on drop', () => {
  const { view } = create({ content: '<pre><code>xyz</code></pre>' })
  vi.spyOn(view, 'posAtCoords').mockReturnValue({ pos: 2, inside: 0 })
  expect(dragOver(view.dom)).toBe('none')
  expect(document.querySelector('.ophx-image-drop.is-blocked')).toBeTruthy()
  drop([png], 2)
  expect(document.querySelector('.ophx-image-drop')).toBeNull()
})

function mockDimensions(...sizes: [number, number][]) {
  const decode = vi.fn(async function (this: HTMLImageElement) {
    const [naturalWidth, naturalHeight] = sizes.shift()!
    Object.defineProperties(this, { naturalWidth: { value: naturalWidth }, naturalHeight: { value: naturalHeight } })
  })
  vi.stubGlobal('Image', class extends Image { decode = decode })
}

function openImagePickerOnNewLine() {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar, content: '<p>Before</p><p>After</p>' })
  editor.commands.setTextSelection(7)
  editor.view.focus()
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  const input = toolbar.querySelector<HTMLInputElement>('input[type=file]')!
  toolbar.querySelector<HTMLButtonElement>('[data-action="image"]')!.click()
  // Native file dialogs can blur the editor without a DOM focus target.
  editor.view.dom.blur()
  expect(editor.getHTML()).toBe('<p>Before</p><p></p><p>After</p>')
  return { editor, input }
}

it('inserts a picked illustration on the line created with Enter', async () => {
  const { editor, input } = openImagePickerOnNewLine()
  mockDimensions([800, 600])
  Object.defineProperty(input, 'files', { value: [png] })
  input.dispatchEvent(new Event('change'))
  await vi.waitFor(() => expect(editor.getHTML()).toMatch(/^<p>Before<\/p><figure><img [^>]+><\/figure><p>After<\/p>$/))
})

it('restores normal blank paragraph cleanup after cancelling the image picker', () => {
  const { editor, input } = openImagePickerOnNewLine()
  input.dispatchEvent(new Event('cancel'))
  editor.view.focus()
  editor.view.dom.blur()
  expect(editor.getHTML()).toBe('<p>Before</p><p>After</p>')
})

it.each(['paste', 'drop', 'picker'])('inserts a 64px icon in place via %s and keeps typing after it', async method => {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const editor = create({ toolbar })
  mockDimensions([64, 64])
  editor.commands.setTextSelection(7)
  if (method === 'paste') paste([png])
  else if (method === 'drop') drop([png], 7)
  else {
    const input = toolbar.querySelector<HTMLInputElement>('input[type=file]')!
    Object.defineProperty(input, 'files', { value: [png] })
    input.dispatchEvent(new Event('change'))
  }
  await vi.waitFor(() => expect(editor.state.doc.firstChild?.child(1).type.name).toBe('inlineImage'))
  editor.commands.insertContent('!')
  expect(editor.getHTML()).toMatch(/^<p>Before<img [^>]+>!After<\/p>$/)
})

it.each([[65, 16], [20, 65], [1024, 800]])('splits a paragraph for a %i by %i illustration', async (width, height) => {
  const editor = create()
  mockDimensions([width, height])
  editor.commands.setTextSelection(7)
  paste([png])
  await vi.waitFor(() => expect(editor.getHTML()).toMatch(/^<p>Before<\/p><figure><img [^>]+><\/figure><p>After<\/p>$/))
  instance.undo()
  expect(editor.getHTML()).toBe('<p>BeforeAfter</p>')
})

it('uses the configured icon limit and preserves mixed file order', async () => {
  const editor = create({ inlineImageMaxSize: 32 })
  mockDimensions([32, 32], [48, 48], [16, 16])
  editor.commands.setTextSelection(7)
  paste([png, png, png])
  await vi.waitFor(() => expect(editor.getHTML()).toMatch(/^<p>Before<img [^>]+><\/p><figure><img [^>]+><\/figure><p><img [^>]+>After<\/p>$/))
  instance.undo()
  expect(editor.getHTML()).toBe('<p>BeforeAfter</p>')
})

it.each([
  ['<p></p>', 1],
  ['<ul><li><p></p></li></ul>', 3],
  ['<ol><li><p></p></li></ol>', 3],
] as const)('leaves a text caret after an icon in %s', async (content, pos) => {
  const editor = create({ content })
  mockDimensions([64, 32])
  editor.commands.setTextSelection(pos)
  paste([png])
  await vi.waitFor(() => expect(editor.state.selection.from).toBe(pos + 1))
  expect(editor.state.selection.empty).toBe(true)
  expect(editor.state.selection.$from.nodeBefore?.type.name).toBe('inlineImage')
  editor.commands.insertContent('Продолжение')
  expect(editor.getHTML()).toMatch(/<p><img [^>]+>Продолжение<\/p>/)
})
