import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

let instance: OphxEditor
afterEach(() => {
  instance.destroy()
  vi.restoreAllMocks()
})

function setup(width = '80%', term = '25%') {
  instance = new OphxEditor({
    element: document.createElement('div'), editableStorageKey: null,
    content: `<dl id="terms" width="${width}"><caption>Terms</caption><dthd width="${term}">Name</dthd>` +
      `<ddhd>Meaning</ddhd><dt width="${term}">A</dt><dd>First</dd><dt width="${term}">B</dt><dd>Second</dd></dl>`,
  })
  const list = instance.editor.view.dom.querySelector('dl')!
  vi.spyOn(list, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 50, 400, 90))
  function mouse(type: string, clientX: number) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX })
    const target = type === 'mousedown' ? list.querySelector('dd')! : window
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  return { list, mouse }
}

it('previews a column drag and commits the same percentage to every term and header in one undo step', () => {
  const { list, mouse } = setup()
  const before = instance.getHTML()
  expect(mouse('mousedown', 202)).toBe(true)
  mouse('mousemove', 242)
  expect(list.style.getPropertyValue('--ophx-term-width')).toBe('35%')
  expect(list.dataset.resizeWidth).toBe('35%')
  expect(instance.getHTML()).toBe(before)
  mouse('mouseup', 242)
  expect(list.querySelectorAll('dt[width="35%"], dthd[width="35%"]')).toHaveLength(3)
  expect(list.getAttribute('width')).toBe('80%')
  expect(instance.getHTML()).not.toContain('style=')
  instance.editor.commands.undo()
  expect(instance.getHTML()).toBe(before)
})

it('resizes against the containing block, retaining both widths after OPHX reload', async () => {
  const { list, mouse } = setup()
  mouse('mousedown', 500)
  mouse('mousemove', 400)
  expect(list.style.width).toBe('60%')
  expect(list.getAttribute('width')).toBe('80%')
  mouse('mouseup', 400)
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  const loaded = instance.editor.view.dom.querySelector<HTMLElement>('dl#terms')!
  expect(loaded.style.width).toBe('60%')
  expect(loaded.style.getPropertyValue('--ophx-term-width')).toBe('25%')
  expect(loaded.querySelector('dlcaption')?.textContent).toBe('Terms')
})

it('clamps both boundaries and cancels previews on Escape and mode changes', () => {
  const { list, mouse } = setup()
  const before = instance.getHTML()
  mouse('mousedown', 200)
  mouse('mousemove', 900)
  expect(list.dataset.resizeWidth).toBe('90%')
  mouse('mousemove', 0)
  expect(list.dataset.resizeWidth).toBe('10%')
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(list.style.getPropertyValue('--ophx-term-width')).toBe('25%')
  mouse('mousedown', 500)
  mouse('mousemove', 950)
  expect(list.style.width).toBe('100%')
  mouse('mousemove', 20)
  expect(list.style.width).toBe('20%')
  instance.setMode('view')
  mouse('mouseup', 20)
  expect(list.style.width).toBe('80%')
  expect(list.dataset.resizeEdge).toBeUndefined()
  expect(instance.getHTML()).toBe(before)
})

it('renders fixed pixel sizes without changing the original attributes', () => {
  const { list } = setup('400', '120px')
  expect(list.style.width).toBe('400px')
  expect(list.style.getPropertyValue('--ophx-term-width')).toBe('120px')
  expect(list.getAttribute('width')).toBe('400')
})

it('converts point widths on the glossary and all term cells to portable pixels', async () => {
  const { list } = setup('360pt', '180pt')
  expect(list.style.width).toBe('480px')
  expect(list.style.getPropertyValue('--ophx-term-width')).toBe('240px')
  const saved = await instance.loadOphx(await instance.saveOphx())
  expect(saved.html).not.toContain('pt"')
  const restored = instance.editor.view.dom.querySelector('dl')!
  expect(restored.getAttribute('width')).toBe('480')
  expect(restored.querySelectorAll('dt[width="240"], dthd[width="240"]')).toHaveLength(3)
  expect(restored.style.getPropertyValue('--ophx-term-width')).toBe('240px')
})
