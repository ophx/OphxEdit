import { GapCursor } from '@tiptap/pm/gapcursor'
import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

const outline = '<p>Intro</p><h2>A</h2><h3>B</h3><h5>C</h5><h3>D</h3><h2>E</h2>'
let instance: OphxEditor
let panel: HTMLElement

function create(content = outline) {
  panel = document.body.appendChild(document.createElement('aside'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, panel, locale: 'ru', content, editableStorageKey: null })
  instance.editor.view.setProps({ handleScrollToSelection: () => true })
  return instance.editor
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

function branches() {
  return panel.querySelectorAll<HTMLButtonElement>('.ophx-panel__branch')
}

function visible() {
  return Array.from(panel.querySelectorAll('[data-pane="structure"] .ophx-panel__heading'))
    .filter(button => !button.closest('[hidden]')).map(button => button.textContent)
}

it('folds whole subtrees, remembers inner branches and never changes the document', () => {
  const editor = create()
  const before = editor.getHTML()
  expect(branches()).toHaveLength(2)
  const [outer, inner] = branches()
  expect(inner.getAttribute('aria-label')).toContain('Свернуть раздел')
  inner.click()
  expect(visible()).toEqual(['A', 'B', 'D', 'E'])
  outer.click()
  expect(visible()).toEqual(['A', 'E'])
  expect(document.getElementById(outer.getAttribute('aria-controls')!)?.hidden).toBe(true)
  outer.click()
  expect(visible()).toEqual(['A', 'B', 'D', 'E'])
  expect(inner.getAttribute('aria-expanded')).toBe('false')
  inner.click()
  expect(visible()).toEqual(['A', 'B', 'C', 'D', 'E'])
  expect(editor.getHTML()).toBe(before)
  expect(instance.isDirty).toBe(false)
})

it('tracks duplicate headings through edits while another tab is open', () => {
  const editor = create('<p>Start</p><h2>A</h2><h3>X</h3><h2>A</h2><h3>Y</h3>')
  branches()[1].click()
  panel.querySelector<HTMLButtonElement>('[data-tab="props"]')!.click()
  editor.commands.insertContentAt(1, 'More ')
  panel.querySelector<HTMLButtonElement>('[data-tab="structure"]')!.click()
  expect(visible()).toEqual(['A', 'X', 'A'])
  expect(branches()[1].getAttribute('aria-expanded')).toBe('false')
})

it('discards folded state on document replacement', () => {
  create()
  branches()[0].click()
  instance.setContent(outline.replace('A', 'Z'))
  expect(visible()).toEqual(['Z', 'B', 'C', 'D', 'E'])
})

it('keeps title navigation separate from folding in view mode', () => {
  const editor = create()
  instance.setMode('view')
  branches()[1].click()
  panel.querySelectorAll<HTMLButtonElement>('.ophx-panel__heading')[1].click()
  expect(editor.state.selection.$from.parent.textContent).toBe('B')
  expect(visible()).toEqual(['A', 'B', 'D', 'E'])
})

it('keeps the navigation hierarchy when a heading is excluded from the document TOC', () => {
  create('<h2>One</h2><section data-include-toc="false"><h2>Hidden</h2></section><h3>Next</h3>')
  expect(visible()).toEqual(['One', 'Hidden', 'Next'])
  expect(branches()).toHaveLength(1)
  branches()[0].click()
  expect(visible()).toEqual(['One', 'Hidden'])
})

it('focuses a nested heading in a folded section without editing the document', () => {
  const editor = create('<h2 data-collapsed="true">Parent</h2><h3>Child</h3><p>Text</p>')
  const before = editor.getHTML()
  panel.querySelectorAll<HTMLButtonElement>('.ophx-panel__heading')[1].click()
  const heading = editor.view.dom.querySelector('h3')!
  expect(heading.classList.contains('ophx-collapsed-content')).toBe(false)
  expect(heading.classList.contains('ophx-navigation-target')).toBe(true)
  expect(editor.state.selection.empty).toBe(true)
  expect(editor.state.selection.$from.parentOffset).toBe(0)
  expect(editor.state.selection.$from.parent.textContent).toBe('Child')
  expect(editor.getHTML()).toBe(before)
  expect(instance.isDirty).toBe(false)
})

it('focuses the first block without scrolling when clicking the section itself', () => {
  const editor = create('<p>До</p><section><h2>Аннотация</h2><p>Описание</p>' +
    '<section><p>Вложенный текст</p><p>Конец</p></section></section><p>После</p>')
  const scroll = editor.view.dom.parentElement!
  scroll.classList.add('ophx-document-scroll')
  scroll.scrollTop = 137
  scroll.scrollLeft = 12
  const sections = editor.view.dom.querySelectorAll('section')
  for (const [index, title] of ['Аннотация', 'Вложенный текст'].entries()) {
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 750 })
    sections[index].dispatchEvent(press)
    expect(press.defaultPrevented).toBe(true)
    expect(scroll.scrollTop).toBe(137)
    expect(scroll.scrollLeft).toBe(12)
    expect(editor.view.hasFocus()).toBe(true)
    expect(editor.state.selection.empty).toBe(true)
    expect(editor.state.selection.$from.parent.textContent).toBe(title)
    expect(editor.state.selection.$from.parentOffset).toBe(0)
  }
  expect(instance.isDirty).toBe(false)
})

it('places a text caret inside the section when pressing just above the border', () => {
  const editor = create('<p>До</p><section><h2>Аннотация</h2></section>')
  const section = editor.view.dom.querySelector('section')!
  section.style.marginTop = '16px'
  section.getBoundingClientRect = () => new DOMRect(0, 100, 500, 140)
  editor.view.dom.dispatchEvent(new MouseEvent('mousedown', { clientY: 94, bubbles: true, cancelable: true }))
  expect(editor.state.selection.$from.parent.textContent).toBe('Аннотация')
  expect(editor.state.selection.$from.parentOffset).toBe(0)
})

it('provides a writable placeholder in an empty section without inserting hint text', () => {
  const editor = create('<p>До</p><section></section><p>После</p>')
  const section = editor.view.dom.querySelector('section')!
  section.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(section.querySelector('p')?.dataset.placeholder).toBe('Начните вводить текст…')
  expect(editor.getHTML()).not.toContain('Начните')
  editor.commands.insertContent('Текст')
  expect(section.textContent).toBe('Текст')
  expect(section.querySelector('[data-placeholder]')).toBeNull()
})

it('keeps focus in the title group when mouseup tries to move it above the document', () => {
  const editor = create('<hgroup><h1>Title</h1><p>Version</p></hgroup><section><h2>Intro</h2></section>')
  const root = editor.view.dom
  editor.commands.setTextSelection(10)
  root.querySelector('hgroup')!.getBoundingClientRect = () => new DOMRect(90, 60, 500, 140)
  const press = new MouseEvent('mousedown', { clientX: 92, clientY: 42, bubbles: true, cancelable: true })
  root.dispatchEvent(press)
  expect(press.defaultPrevented).toBe(true)
  expect(editor.state.selection.from).toBe(2)
  editor.view.dispatch(editor.state.tr.setSelection(new GapCursor(editor.state.doc.resolve(0))))
  expect(editor.state.selection.from).toBe(2)
  expect(root.querySelector('.ProseMirror-gapcursor')).toBeNull()
})

it.each(['<h1>Title</h1>', ''])('redirects a gap cursor before the first section into %s', content => {
  const editor = create('<section>' + content + '</section><p>After</p>')
  editor.view.dispatch(editor.state.tr.setSelection(new GapCursor(editor.state.doc.resolve(0))))
  const { $from } = editor.state.selection
  expect($from.pos).toBe(2)
  expect($from.parent.type.name).toBe(content ? 'heading' : 'paragraph')
  expect(editor.view.dom.querySelector('.ProseMirror-gapcursor')).toBeNull()
})

it.each(['<h1>Привет мир</h1>', ''])('focuses the first section from the editor top padding with %s', content => {
  const editor = create('<section>' + content + '</section><p>После</p>')
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  const section = editor.view.dom.querySelector('section')!
  section.style.marginTop = '0px'
  section.getBoundingClientRect = () => new DOMRect(90, 60, 500, 140)
  const press = new MouseEvent('mousedown', { clientX: 92, clientY: 42, bubbles: true, cancelable: true })
  editor.view.dom.dispatchEvent(press)
  expect(press.defaultPrevented).toBe(true)
  expect(editor.state.selection.$from.parent.type.name).toBe(content ? 'heading' : 'paragraph')
  expect(editor.state.selection.from).toBe(2)
  expect(editor.view.dom.querySelector('.ProseMirror-gapcursor')).toBeNull()
  if (!content) expect(section.querySelector('p')?.dataset.placeholder).toBe('Начните вводить текст…')
})

it.each(['<h2>Title</h2><p>Last</p>', ''])('keeps the caret inside the section above a table with %s', content => {
  const editor = create('<section>' + content + '</section><table><tr><td>Cell</td></tr></table>')
  const root = editor.view.dom
  const section = root.querySelector('section')!
  section.getBoundingClientRect = () => new DOMRect(0, 40, 500, 140)
  section.nextElementSibling!.getBoundingClientRect = () => new DOMRect(0, 196, 500, 150)
  root.dispatchEvent(new MouseEvent('mousedown', { clientY: 195, bubbles: true, cancelable: true }))
  const { $from } = editor.state.selection
  expect($from.node(1).type.name).toBe('ophxSection')
  expect($from.parent.textContent).toBe(content ? 'Last' : '')
  expect($from.parentOffset).toBe($from.parent.content.size)
  expect(root.querySelector('.ProseMirror-gapcursor')).toBeNull()
})

it.each(['edit', 'view', 'fill'] as const)('folds nested sections independently in %s mode', mode => {
  const editor = create('<section><h2>Root</h2><p>Intro</p><section><h3>Child</h3><p>Details</p></section>' +
    '<h3>Other</h3><p>Body</p></section><section><h2>Next</h2><p>End</p></section>')
  instance.setMode(mode)
  const before = editor.getHTML()
  const root = editor.view.dom
  const toggle = (index: number) => root.querySelectorAll<HTMLButtonElement>('.ophx-heading__toggle')[index]
  const hidden = () => Array.from(root.querySelectorAll('.ophx-collapsed-content'), el => el.textContent)
  toggle(1).click()
  expect(hidden()).toEqual(['Details'])
  toggle(0).click()
  expect(toggle(0).getAttribute('aria-expanded')).toBe('false')
  expect(hidden()).toEqual(['Intro', 'ChildDetails', 'Other', 'Body'])
  toggle(0).click()
  expect(hidden()).toEqual(['Details'])
  expect(toggle(1).getAttribute('aria-expanded')).toBe('false')
  if (mode !== 'edit') {
    expect(editor.getHTML()).toBe(before)
    expect(instance.isDirty).toBe(false)
  }
  toggle(1).click()
  expect(hidden()).toEqual([])
})

it('stops folding at a peer section even when a nested heading was already folded', () => {
  const editor = create('<h2>A</h2><h3 data-collapsed="true">B</h3><p>Text</p><h3>C</h3>' +
    '<section><h2>D</h2><p>Visible</p></section>')
  editor.view.dom.querySelector<HTMLButtonElement>('.ophx-heading__toggle')!.click()
  expect(Array.from(editor.view.dom.querySelectorAll('.ophx-collapsed-content'), el => el.textContent))
    .toEqual(['B', 'Text', 'C'])
})

it('keeps the last heading at the same viewport position when folding shortens the document', () => {
  const editor = create('<section><h2>Heading</h2><p>Details</p></section>')
  const surface = editor.view.dom
  const scroll = surface.parentElement!
  scroll.classList.add('ophx-document-scroll')
  const heading = surface.querySelector('h2')!
  const toggle = heading.querySelector('button')!
  const space = () => parseFloat(surface.style.getPropertyValue('--ophx-navigation-space')) || 0
  let offset = 800
  Object.defineProperties(scroll, {
    clientHeight: { value: 400 },
    scrollHeight: { get: () => (heading.dataset.collapsed === 'true' ? 1050 : 1800) + space() },
    scrollTop: {
      get: () => offset = Math.min(offset, scroll.scrollHeight - scroll.clientHeight),
      set: (value: number) => { offset = value },
    },
  })
  heading.getBoundingClientRect = () => new DOMRect(0, 900 - scroll.scrollTop, 500, 35)
  toggle.click()
  expect(heading.getBoundingClientRect().top).toBe(100)
  expect(space()).toBe(150)
  toggle.click()
  expect(heading.getBoundingClientRect().top).toBe(100)
  expect(space()).toBe(0)
})

it('reuses the outline while typing and remaps heading, fold and caption targets', () => {
  const editor = create(outline + '<table><caption>Prices</caption><tbody><tr><td>Cost</td></tr></tbody></table>')
  const branch = branches()[0]
  const heading = panel.querySelectorAll<HTMLButtonElement>('.ophx-panel__outline .ophx-panel__heading')[1]
  const caption = panel.querySelector<HTMLButtonElement>('.ophx-panel__captions button')!
  branch.click()
  editor.view.dispatch(editor.state.tr.insertText('New ', 1))
  editor.view.dispatch(editor.state.tr.delete(1, 3))
  expect(branches()[0]).toBe(branch)
  expect(branch.getAttribute('aria-expanded')).toBe('false')
  branch.click()
  expect(visible()).toContain('B')
  heading.click()
  expect(editor.state.selection.$from.parent.textContent).toBe('B')
  caption.click()
  expect(editor.state.selection.$from.parent.textContent).toBe('Cost')
  heading.click()
  editor.commands.insertContent('Updated ')
  expect(visible()).toContain('Updated B')
})

it('creates an editable paragraph on click above a leading table and removes it if abandoned', () => {
  const editor = create('<table><tbody><tr><td>A</td></tr></tbody></table>')
  const root = editor.view.dom
  const before = editor.getHTML()
  const clickAbove = () => {
    const table = root.querySelector('table')!
    table.getBoundingClientRect = () => new DOMRect(30, 60, 400, 100)
    table.parentElement!.getBoundingClientRect = () => new DOMRect(30, 60, 600, 100)
    root.dispatchEvent(new MouseEvent('mousedown', { clientX: 80, clientY: 40, bubbles: true, cancelable: true }))
    expect(editor.state.selection.from).toBe(1)
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
    expect(root.querySelector('.ProseMirror-gapcursor')).toBeNull()
  }
  clickAbove()
  editor.commands.setTextSelection(6)
  expect(editor.getHTML()).toBe(before)
  clickAbove()
  editor.commands.insertContent('Intro')
  expect(editor.getHTML()).toBe('<p>Intro</p>' + before)
})

it('ignores clicks on either side of a table without moving the caret', () => {
  const editor = create('<table><tbody><tr><td>A</td></tr></tbody></table><p>After</p>')
  const root = editor.view.dom
  const table = root.querySelector('table')!
  const wrapper = table.parentElement!
  for (const el of [wrapper, table]) el.getBoundingClientRect = () => new DOMRect(30, 60, 400, 100)
  editor.commands.focus('end')
  const before = editor.state
  for (const target of [root, wrapper]) {
    for (const clientX of [10, 450]) {
      const click = new MouseEvent('mousedown', { clientX, clientY: 90, bubbles: true, cancelable: true })
      target.dispatchEvent(click)
      expect(click.defaultPrevented).toBe(true)
      expect(editor.state.selection.eq(before.selection)).toBe(true)
      expect(editor.state.doc).toBe(before.doc)
      expect(root.querySelector('.ProseMirror-gapcursor')).toBeNull()
    }
  }
})
