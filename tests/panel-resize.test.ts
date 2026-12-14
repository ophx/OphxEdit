import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

const instances: OphxEditor[] = []

function create(width = 1000, initial = '') {
  const parent = document.body.appendChild(document.createElement('div'))
  const element = parent.appendChild(document.createElement('div'))
  const panel = parent.appendChild(document.createElement('aside'))
  panel.style.width = initial
  const size = vi.spyOn(parent, 'clientWidth', 'get').mockReturnValue(width)
  const instance = new OphxEditor({ element, panel, locale: 'ru', editableStorageKey: null })
  instances.push(instance)
  const handle = panel.querySelector<HTMLElement>('[role="separator"]')!
  const toggle = panel.querySelector<HTMLButtonElement>('.ophx-panel__toggle')!
  return { instance, panel, handle, toggle, size }
}

function pointer(target: EventTarget, type: string, clientX: number, pointerId = 1) {
  target.dispatchEvent(new PointerEvent(type, { clientX, pointerId, isPrimary: true, bubbles: true, cancelable: true }))
}

function press(target: EventTarget, key: string, shiftKey = false) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }))
}

afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it('resizes only this panel and remembers its width across collapse and tab activation', () => {
  const { instance, panel, handle, toggle } = create()
  const other = create()
  pointer(handle, 'pointerdown', 600)
  pointer(window, 'pointermove', 500)
  expect(panel.style.width).toBe('364px')
  expect(handle.getAttribute('aria-valuenow')).toBe('364')
  pointer(window, 'pointerup', 480)
  expect(panel.style.width).toBe('384px')
  expect(other.panel.style.width).toBe('264px')
  toggle.click()
  expect(handle.hidden).toBe(true)
  expect(panel.style.width).toBe('')
  panel.querySelector<HTMLButtonElement>('[data-tab="props"]')!.click()
  expect(handle.hidden).toBe(false)
  expect(panel.style.width).toBe('384px')
  expect(instance.isDirty).toBe(false)
})

it('provides keyboard limits and a double-click reset', () => {
  const { handle, panel } = create(800)
  expect(handle.getAttribute('aria-orientation')).toBe('vertical')
  expect(handle.getAttribute('aria-valuemax')).toBe('480')
  press(handle, 'ArrowLeft', true)
  expect(panel.style.width).toBe('304px')
  press(handle, 'ArrowRight')
  expect(panel.style.width).toBe('294px')
  press(handle, 'Home')
  expect(panel.style.width).toBe('240px')
  press(handle, 'End')
  expect(panel.style.width).toBe('480px')
  handle.dispatchEvent(new MouseEvent('dblclick'))
  expect(panel.style.width).toBe('264px')
})

it.each(['Escape', 'pointercancel', 'blur'])('cancels a drag on %s and ignores unrelated pointers', action => {
  const { handle, panel } = create()
  pointer(handle, 'pointerdown', 600)
  pointer(window, 'pointermove', 300, 2)
  expect(panel.style.width).toBe('264px')
  pointer(window, 'pointermove', 100)
  expect(panel.style.width).toBe('640px')
  if (action === 'Escape') press(handle, 'Escape')
  else if (action === 'blur') window.dispatchEvent(new Event('blur'))
  else pointer(window, 'pointercancel', 100)
  pointer(window, 'pointerup', 100)
  expect(panel.style.width).toBe('264px')
  expect(panel.hasAttribute('data-resizing')).toBe(false)
})

it('adapts to a smaller container and restores the preferred width when space returns', () => {
  const { handle, panel, size } = create()
  press(handle, 'End')
  size.mockReturnValue(720)
  window.dispatchEvent(new Event('resize'))
  expect(panel.style.width).toBe('400px')
  size.mockReturnValue(1000)
  window.dispatchEvent(new Event('resize'))
  expect(panel.style.width).toBe('640px')
})

it('restores host styles and detaches drag listeners on destroy', () => {
  const { instance, panel, handle } = create(1000, '30%')
  pointer(handle, 'pointerdown', 600)
  instance.destroy()
  pointer(window, 'pointermove', 400)
  pointer(window, 'pointerup', 400)
  expect(panel.style.width).toBe('30%')
  expect(panel.childElementCount).toBe(0)
  expect(panel.hasAttribute('data-collapsed')).toBe(false)
})
