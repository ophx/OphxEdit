import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

let instance: OphxEditor
function create(platform: string, locale: 'ru' | 'en' = 'ru') {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform)
  const element = document.body.appendChild(document.createElement('div'))
  const toolbar = document.body.appendChild(document.createElement('div'))
  const panel = document.body.appendChild(document.createElement('aside'))
  instance = new OphxEditor({
    element, toolbar, panel, locale, editableStorageKey: null,
    content: '<p>Text</p><p><a href="#intro">Intro</a></p>',
    translations: { toolbar: { italic: 'Custom' } },
  })
  return instance.editor
}
function button(action: string) {
  return document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

it.each(['Win32', 'Linux x86_64'])('shows Control shortcuts in the toolbar and panel on %s', platform => {
  create(platform)
  expect(button('bold').title).toBe('Жирный (Ctrl+B)')
  expect(button('bold').getAttribute('aria-label')).toBe('Жирный')
  expect(button('bold').getAttribute('aria-keyshortcuts')).toBe('Control+B')
  expect(button('italic').title).toBe('Custom (Ctrl+I)')
  expect(button('bullet').title).toContain('Ctrl+Shift+8')
  expect(button('ordered').title).toContain('Ctrl+Shift+7')
  expect(button('link').title).toBe('Добавить ссылку (Ctrl+K)')
  expect(button('link').getAttribute('aria-keyshortcuts')).toBe('Control+K')
  const linkRows = Array.from(document.querySelectorAll('.ophx-panel__keys li'))
    .filter(row => row.querySelector('kbd')?.textContent === 'Ctrl+K')
  expect(linkRows).toHaveLength(1)
  expect(linkRows[0].firstChild?.textContent).toBe('Добавить ссылку')
  const keys = Array.from(document.querySelectorAll('.ophx-panel__keys kbd'), key => key.textContent)
  expect(keys).toContain('Ctrl+Shift+8')
  expect(keys).toContain('Ctrl+Alt+C')
  expect(keys).toContain('Ctrl+E')
  expect(keys).toEqual(expect.arrayContaining([
    'Ctrl+,', 'Ctrl+.', 'Ctrl+Shift+B', 'Ctrl+Alt+6', 'Ctrl+X', 'Ctrl+C', 'Ctrl+V', '--', '""', '#',
  ]))
})

it('uses Mac symbols for buttons, styles and link hover hints', () => {
  const editor = create('MacIntel', 'en')
  expect(button('bold').title).toBe('Bold (⌘B)')
  expect(Array.from(document.querySelectorAll('.ophx-panel__keys kbd'), key => key.textContent)).toContain('⇧⌘Z')
  expect(document.querySelector<HTMLElement>('[data-value="2"]')?.title).toContain('⌥⌘2')
  expect(document.querySelector<HTMLElement>('[data-action="pre"]')?.title).toContain('⌥⌘C')
  const link = editor.view.dom.querySelector('a')!
  link.dispatchEvent(new Event('pointerover', { bubbles: true }))
  expect(link.title).toContain('Right-click to edit')
  expect(link.title).not.toContain('Ctrl')
})

it('does not request a save for the strikethrough shortcut', () => {
  const editor = create('Win32')
  const save = vi.fn()
  instance.on('saveRequest', save)
  editor.commands.setTextSelection({ from: 1, to: 5 })
  const press = (shiftKey: boolean) => editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', {
    key: shiftKey ? 'S' : 's', code: 'KeyS', keyCode: 83, ctrlKey: true, shiftKey, bubbles: true, cancelable: true,
  }))
  press(true)
  expect(save).not.toHaveBeenCalled()
  expect(editor.isActive('strike')).toBe(true)
  press(false)
  expect(save).toHaveBeenCalledOnce()
})
