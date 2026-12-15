import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

const outline = '<p>Intro</p><h1>A</h1><h2>B</h2><h4>C</h4><h2>D</h2><h1>E</h1>'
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
  const editor = create('<p>Start</p><h1>A</h1><h2>X</h2><h1>A</h1><h2>Y</h2>')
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

it('does not make headings following an excluded sibling children of the previous section', () => {
  create('<h1>One</h1><section data-include-toc="false"><h1>Hidden</h1></section><h2>Next</h2>')
  expect(visible()).toEqual(['One', 'Next'])
  expect(branches()).toHaveLength(0)
})

it('focuses a nested heading in a folded section without editing the document', () => {
  const editor = create('<h1 data-collapsed="true">Parent</h1><h2>Child</h2><p>Text</p>')
  const before = editor.getHTML()
  panel.querySelectorAll<HTMLButtonElement>('.ophx-panel__heading')[1].click()
  const heading = editor.view.dom.querySelector('h2')!
  expect(heading.classList.contains('ophx-collapsed-content')).toBe(false)
  expect(heading.classList.contains('ophx-navigation-target')).toBe(true)
  expect(editor.state.selection.empty).toBe(true)
  expect(editor.state.selection.$from.parentOffset).toBe(0)
  expect(editor.state.selection.$from.parent.textContent).toBe('Child')
  expect(editor.getHTML()).toBe(before)
  expect(instance.isDirty).toBe(false)
})
