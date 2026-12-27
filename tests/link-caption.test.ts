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
  // Removing the preceding empty paragraph can recreate the heading DOM.
  const scroll = vi.fn()
  const proto = HTMLHeadingElement.prototype
  const original = Object.getOwnPropertyDescriptor(proto, 'scrollIntoView')
  const dialog = open()
  dialog.address.value = '#' + encodeURIComponent('цены')
  dialog.address.dispatchEvent(new Event('input'))
  expect(dialog.caption.placeholder).toBe('Цены')
  try {
    proto.scrollIntoView = scroll
    dialog.form.querySelector<HTMLButtonElement>('.ophx-link-popover__go')!.click()
  } finally {
    if (original) Object.defineProperty(proto, 'scrollIntoView', original)
    else Reflect.deleteProperty(proto, 'scrollIntoView')
  }
  const heading = editor.view.dom.querySelector('h2')!
  expect(heading.previousElementSibling).toBeNull()
  expect(scroll.mock.contexts).toEqual([heading])
  expect(scroll).toHaveBeenCalledWith({ block: 'start', inline: 'nearest' })
  expect(heading.classList.contains('ophx-navigation-target')).toBe(true)
  expect(editor.state.selection.empty).toBe(true)
  expect(editor.state.selection.$from.parentOffset).toBe(0)
  expect(editor.state.selection.$from.parent.textContent).toBe('Цены')
  editor.commands.setTextSelection(1)
  expect(heading.classList.contains('ophx-navigation-target')).toBe(false)
  expect(dialog.form.hidden).toBe(true)
})

const destinations = '<p></p><section><h2>План</h2></section>' +
  '<table id="ophx-section-1"><caption>Цены</caption><tbody><tr><td>A</td></tr></tbody></table>' +
  '<figure><figcaption>Схема <em>сетей</em></figcaption></figure>'

function picker() {
  const { form, caption } = open()
  const tab = (kind: string) => form.querySelector<HTMLButtonElement>(`[data-kind="${kind}"]`)!.click()
  const results = () => Array.from(form.querySelectorAll<HTMLButtonElement>('.ophx-link-targets__results button'))
  const search = form.querySelector<HTMLInputElement>('input[type=search]')!
  return { tab, results, search, caption, form }
}

it('allocates an unused heading ID only on selection and undoes both changes together', () => {
  const editor = create(destinations)
  const before = editor.getHTML()
  const { results } = picker()
  expect(editor.getHTML()).toBe(before)
  expect(results()[0].textContent).toBe('План')
  results()[0].click()
  expect(editor.view.dom.querySelector('a')?.getAttribute('href')).toBe('#ophx-section-2')
  expect(editor.view.dom.querySelector('h2')?.id).toBe('ophx-section-2')
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
})

it('reuses an existing table ID and respects a user caption', () => {
  const editor = create(destinations)
  const { tab, results, caption } = picker()
  tab('table')
  expect(results()[0].textContent).toBe('Цены')
  caption.value = 'Прайс'
  results()[0].click()
  const link = editor.view.dom.querySelector('a')!
  expect(link.getAttribute('href')).toBe('#ophx-section-1')
  expect(link.textContent).toBe('Прайс')
})

it('filters figures by caption and persists the new anchor through OPHX', async () => {
  const editor = create(destinations + '<figure><figcaption>Другое</figcaption></figure>')
  const { tab, results, search } = picker()
  tab('figure')
  expect(results()).toHaveLength(2)
  search.value = 'СЕТЕЙ'
  search.dispatchEvent(new Event('input'))
  expect(results()).toHaveLength(1)
  search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  const link = editor.view.dom.querySelector('a')!
  expect(link.textContent).toBe('Схема сетей')
  expect(link.getAttribute('href')).toBe('#ophx-figure-1')
  expect(editor.view.dom.querySelector('figure')?.id).toBe('ophx-figure-1')
})

it('follows a link on left click and edits the entire link on right click inside a table', () => {
  const editor = create('<table><tbody><tr><td><p><a href="#section">See <strong>details</strong></a></p></td></tr></tbody></table><h2 id="section">Details</h2>')
  const target = editor.view.dom.querySelector('h2')!
  target.scrollIntoView = vi.fn()
  const text = editor.view.dom.querySelector('strong')!
  const form = document.querySelector<HTMLFormElement>('.ophx-link-popover:not(.ophx-label-popover)')!
  text.click()
  expect(target.scrollIntoView).toHaveBeenCalledOnce()
  expect(form.hidden).toBe(true)
  const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
  text.dispatchEvent(menu)
  expect(menu.defaultPrevented).toBe(true)
  expect(form.hidden).toBe(false)
  expect(form.querySelector<HTMLInputElement>('[name="caption"]')!.value).toBe('See details')
  expect(form.querySelector<HTMLInputElement>('.ophx-link-popover__input')!.value).toBe('#section')
  expect(document.querySelector('.ophx-table-menu')).toBeNull()
  expect(target.scrollIntoView).toHaveBeenCalledOnce()
})

it('links to captioned glossaries in their own tab and navigates to them after reload', async () => {
  const editor = create('<p></p><dl><dt>A</dt><dd>B</dd></dl><dl><caption>Словарь <em>терминов</em></caption><dt>A</dt><dd>B</dd></dl>')
  const { tab, results } = picker()
  tab('table')
  expect(results()).toHaveLength(0)
  tab('glossary')
  expect(results().map(item => item.textContent)).toEqual(['Словарь терминов'])
  results()[0].click()
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  const target = editor.view.dom.querySelectorAll('dl')[1]
  const link = editor.view.dom.querySelector('a')!
  expect(target.id).toBeTruthy()
  expect(link.getAttribute('href')).toBe('#' + target.id)
  expect(link.textContent).toBe('Словарь терминов')
  target.scrollIntoView = vi.fn()
  link.click()
  expect(target.scrollIntoView).toHaveBeenCalledOnce()
  expect(editor.state.selection.empty).toBe(true)
})

it.each(['ctrlKey', 'metaKey'] as const)('anchors link insertion to the toolbar for clicks and %s+K', modifier => {
  const editor = create('<p>First</p><p>Second</p>')
  const link = document.querySelector<HTMLButtonElement>('[data-action="link"]')!
  vi.spyOn(link, 'getBoundingClientRect').mockReturnValue(new DOMRect(160, 30, 28, 28))
  editor.commands.setTextSelection(1)
  const { form, caption } = open()
  expect([form.style.left, form.style.top]).toEqual(['160px', '62px'])
  link.click()
  editor.commands.setTextSelection({ from: 8, to: 14 })
  const event = new KeyboardEvent('keydown', { code: 'KeyK', key: 'л', [modifier]: true, bubbles: true, cancelable: true })
  editor.view.dom.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  expect(form.hidden).toBe(false)
  expect(caption.value).toBe('Second')
  expect([form.style.left, form.style.top]).toEqual(['160px', '62px'])
})
