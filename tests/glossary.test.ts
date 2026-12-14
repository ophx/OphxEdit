import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { importOphx, exportOphx } from '../src/editor/ophx-archive.js'

let instance: OphxEditor
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

function create(content = '<p>AB</p>') {
  const panel = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ panel, element, content, locale: 'ru', editableStorageKey: null })
  const editor = instance.editor
  editor.view.setProps({ handleScrollToSelection: () => true })
  panel.querySelector<HTMLButtonElement>('[data-tab="glossary"]')!.click()
  return editor
}

function buttons() {
  return document.querySelectorAll<HTMLButtonElement>('[data-pane="glossary"] button')
}

function enter() {
  instance.editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}

it('inserts a section at the cursor and lets Enter move through a term, definition and blank pair', () => {
  const editor = create()
  editor.commands.setTextSelection(2)
  buttons()[0].click()
  expect(editor.getHTML()).toContain('<p>A</p><section><h2>Глоссарий</h2><dl>')
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxTerm')
  editor.commands.insertContent('OPHX')
  enter()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxDefinition')
  editor.commands.insertContent('Format')
  expect(buttons()[1].textContent).toBe('OPHX — Format')
  enter()
  expect(editor.view.dom.querySelectorAll('dt')).toHaveLength(2)
  enter()
  expect(editor.view.dom.querySelectorAll('dt')).toHaveLength(1)
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(editor.getHTML()).toContain('</section><p>B</p>')
})

it('lists entries in multiple glossaries and jumps without inserting another section', async () => {
  const editor = create('<dl><dt>A</dt><dd>First</dd></dl><p>Text</p><dl><dt>B</dt><dd><strong>Second</strong></dd></dl>')
  const before = editor.getHTML()
  buttons()[2].click()
  expect(editor.state.selection.$from.parent.textContent).toBe('B')
  buttons()[0].click()
  expect(editor.state.selection.$from.parent.textContent).toBe('A')
  expect(editor.getHTML()).toBe(before)
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(editor.getHTML()).toBe(before)
})

it('prevents creation in view and fill modes', () => {
  create()
  instance.setMode('view')
  expect(buttons()[0].disabled).toBe(true)
  instance.setMode('fill')
  expect(buttons()[0].disabled).toBe(true)
})

it('rejects unpaired archive entries', async () => {
  create()
  const file = await exportOphx('<dl><dt>A</dt></dl>', { specVersion: '0.4.7' })
  await expect(importOphx(file)).rejects.toThrow(/dt/)
})

it('reuses the section after exiting a completely empty glossary', () => {
  const editor = create('<p></p>')
  buttons()[0].click()
  enter()
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(editor.view.dom.querySelector('dl')).toBeNull()
  buttons()[0].click()
  expect(editor.view.dom.querySelectorAll('section')).toHaveLength(1)
  expect(editor.view.dom.querySelectorAll('dt')).toHaveLength(1)
})
