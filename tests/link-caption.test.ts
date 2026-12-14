import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { importOphx } from '../src/editor/ophx-archive.js'

let instance: OphxEditor
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

function create(content = '<p></p>') {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ toolbar, element, content, locale: 'ru', editableStorageKey: null })
  const { view } = instance.editor
  vi.spyOn(view, 'coordsAtPos').mockReturnValue(new DOMRect(30, 50, 1, 16))
  view.setProps({ handleScrollToSelection: () => true })
  return instance.editor
}

function open() {
  document.querySelector<HTMLButtonElement>('[data-action="link"]')!.click()
  const form = document.querySelector<HTMLFormElement>('.ophx-link-popover:not(.ophx-label-popover)')!
  expect(form.hidden).toBe(false)
  const address = form.querySelector<HTMLInputElement>('input')!
  const caption = form.querySelector<HTMLInputElement>('[name="caption"]')!
  function submit(href: string, text?: string) {
    address.value = href
    address.dispatchEvent(new Event('input'))
    if (text !== undefined) caption.value = text
    form.requestSubmit()
  }
  return { form, address, caption, submit }
}

it('inserts a URL at the cursor with one undo step', () => {
  const editor = create('<p>AB</p>')
  editor.commands.setTextSelection(2)
  open().submit('https://example.org')
  expect(editor.view.dom.querySelector('a')?.textContent).toBe('https://example.org')
  expect(editor.getText()).toBe('Ahttps://example.orgB')
  editor.commands.undo()
  expect(editor.getText()).toBe('AB')
})

it('preserves selected formatting and supports editing the whole link', () => {
  const editor = create('<p>A<strong>BC</strong>D</p>')
  editor.commands.setTextSelection({ from: 1, to: 4 })
  const dialog = open()
  expect(dialog.caption.value).toBe('ABC')
  dialog.submit('https://example.org')
  expect(editor.view.dom.querySelector('strong')?.textContent).toBe('BC')
  editor.commands.setTextSelection(2)
  const edit = open()
  expect(edit.caption.value).toBe('ABC')
  edit.submit('https://example.com', '<New>')
  expect(editor.getText()).toBe('<New>D')
  expect(editor.view.dom.querySelector('a')?.getAttribute('href')).toBe('https://example.com')
})

it('uses a matching heading for a fragment and exports a local link', async () => {
  const editor = create('<p></p><section><h2 id="intro">Вводная <em>часть</em></h2></section>')
  editor.commands.setTextSelection(1)
  open().submit('#intro', ' ')
  const link = editor.view.dom.querySelector('a')!
  expect(link.textContent).toBe('Вводная часть')
  expect(link.target).toBe('_self')
  const result = await importOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(result.html).toContain('href="#intro"')
  expect(result.html).toContain('Вводная часть</a>')
})

it('uses a fragment for an unknown anchor and respects a custom caption', () => {
  const editor = create()
  open().submit('#later')
  expect(editor.getText()).toBe('#later')
  editor.commands.setTextSelection(2)
  open().submit('#later', 'Подробнее')
  expect(editor.getText()).toBe('Подробнее')
})

it('leaves the selected text intact for an invalid address or Escape', () => {
  const editor = create('<p>ABC</p>')
  editor.commands.setTextSelection({ from: 1, to: 4 })
  const dialog = open()
  dialog.submit('not an address', 'Replacement')
  expect(dialog.form.hidden).toBe(false)
  dialog.caption.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(dialog.form.hidden).toBe(true)
  expect(editor.getHTML()).toBe('<p>ABC</p>')
})

it('keeps multiple paragraphs intact when applying a link', () => {
  const editor = create('<p>First</p><p>Second</p>')
  editor.commands.setTextSelection({ from: 1, to: 14 })
  const dialog = open()
  expect(dialog.caption.readOnly).toBe(true)
  dialog.submit('https://example.com')
  expect(Array.from(editor.view.dom.querySelectorAll('p a'), el => el.textContent)).toEqual(['First', 'Second'])
})

it('leaves subsequent typing outside the link', () => {
  const editor = create()
  open().submit('mailto:test@example.org', 'Contact')
  editor.commands.insertContent(' more')
  expect(editor.getText()).toBe('Contact more')
  expect(editor.view.dom.querySelector('a')?.textContent).toBe('Contact')
})

it('opens a local target inside the editor without opening a new tab', () => {
  const editor = create('<p></p><h2 id="цены">Цены</h2>')
  const heading = editor.view.dom.querySelector('h2')!
  heading.scrollIntoView = vi.fn()
  const dialog = open()
  dialog.address.value = '#' + encodeURIComponent('цены')
  dialog.address.dispatchEvent(new Event('input'))
  expect(dialog.caption.placeholder).toBe('Цены')
  dialog.form.querySelector<HTMLButtonElement>('.ophx-link-popover__go')!.click()
  expect(heading.scrollIntoView).toHaveBeenCalledOnce()
  expect(dialog.form.hidden).toBe(true)
})
