import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor, installOphxStyles, mountToolbar } from '../src/index.js'

const editors: OphxEditor[] = []
function create(parent: HTMLElement | ShadowRoot = document.body) {
  const instance = new OphxEditor({
    element: parent.appendChild(document.createElement('div')),
    content: '<table><tbody><tr><td>Text</td></tr></tbody></table>',
  })
  editors.push(instance)
  return instance
}

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy()
  document.body.replaceChildren()
})

it('does not inject global ProseMirror rules or remove a sibling preview', () => {
  const a = create()
  const b = create()
  expect(document.head.querySelector('style[data-tiptap-style]')).toBeNull()
  expect(document.head.querySelectorAll('[data-ophx-preview-style]')).toHaveLength(2)
  a.destroy()
  expect(document.head.querySelectorAll('[data-ophx-preview-style]')).toHaveLength(1)
  b.destroy()
  expect(document.head.querySelector('[data-ophx-preview-style]')).toBeNull()
})

it('does not consume navigation keys or steal focus from the host or a second editor', () => {
  const a = create()
  const b = create()
  b.setContent('<p>Other editor</p>')
  // jsdom cannot measure text ranges for ProseMirror's vertical navigation.
  vi.spyOn(b.editor.view, 'endOfTextblock').mockReturnValue(false)
  const input = document.body.appendChild(document.createElement('input'))
  const save = vi.fn()
  a.on('saveRequest', save)
  for (const target of [input, b.editor.view.dom]) {
    for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp', 'Escape']) {
      a.editor.view.dom.querySelector('td')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, button: 2 }))
      expect(document.querySelector('.ophx-table-menu')).toBeTruthy()
      target.focus()
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })
      target.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(target)
      expect(document.querySelector('.ophx-table-menu')).toBeNull()
    }
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ctrlKey: true, key: 's' }))
  }
  expect(save).not.toHaveBeenCalled()
})

it('keeps separately mounted toolbar dialogs inside the shadow root and closes menus on local scroll', () => {
  const shadow = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' })
  const dispose = installOphxStyles(shadow)
  const bar = shadow.appendChild(document.createElement('div'))
  const scroller = shadow.appendChild(document.createElement('div'))
  const instance = create(scroller)
  const detach = mountToolbar(bar, instance.editor)
  try {
    expect(shadow.querySelector('.ophx-table-popover')).toBeTruthy()
    expect(document.body.querySelector('.ophx-table-popover')).toBeNull()
    instance.editor.view.dom.querySelector('td')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, button: 2 }))
    expect(shadow.querySelector('.ophx-table-menu')).toBeTruthy()
    scroller.dispatchEvent(new Event('scroll'))
    expect(shadow.querySelector('.ophx-table-menu')).toBeNull()
  } finally {
    detach()
    instance.destroy()
    dispose()
  }
  expect(shadow.querySelector('.ophx-table-popover, .ophx-link-popover, [data-ophx-preview-style]')).toBeNull()
})

it('keeps new styles installed when an old cleanup function is called twice', () => {
  const shadow = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' })
  const first = installOphxStyles(shadow)
  first()
  const second = installOphxStyles(shadow)
  first()
  expect(installOphxStyles(shadow)).toBe(second)
  second()
})

it('installs styles in the target document when called from the parent window', () => {
  const frame = document.body.appendChild(document.createElement('iframe'))
  const doc = frame.contentDocument!
  const dispose = installOphxStyles(doc)
  expect(doc.head.querySelector('[data-ophx]') || doc.adoptedStyleSheets?.length).toBeTruthy()
  dispose()
  expect(doc.head.querySelector('[data-ophx]')).toBeNull()
  expect(doc.adoptedStyleSheets?.length ?? 0).toBe(0)
})
