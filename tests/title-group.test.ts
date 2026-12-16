import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

let instance: OphxEditor
function create(content = '<p>Intro</p><h2>Part</h2><p></p>') {
  document.body.innerHTML = '<div id="bar"></div><div id="editor"></div><aside id="panel"></aside>'
  instance = new OphxEditor({ toolbar: '#bar', element: '#editor', panel: '#panel', locale: 'ru', content })
  instance.editor.view.setProps({ handleScrollToSelection: () => true })
  return instance.editor
}
function option(value: string) {
  return document.querySelector<HTMLButtonElement>(`.ophx-toolbar__style-option[data-value="${value}"]`)!
}
function enter() {
  instance.editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

it('creates one title and subtitle above existing blocks from the style menu', () => {
  const editor = create()
  expect(Array.from(document.querySelectorAll('.ophx-toolbar__style-option'), n => n.textContent))
    .toEqual(['Название H1', 'Подзаголовок', 'Текст', ...[2,3,4,5,6].map(n => 'Заголовок H' + n)])
  editor.commands.setTextSelection(9)
  expect(option('subtitle').disabled).toBe(true)
  option('title').click()
  expect(editor.state.selection.from).toBe(2)
  expect(option('title').getAttribute('aria-selected')).toBe('true')
  expect(option('2').disabled).toBe(true)
  editor.commands.insertContent('Name')
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  expect(option('title').disabled).toBe(true)
  option('subtitle').click()
  editor.commands.insertContent('Version')
  expect(option('subtitle').getAttribute('aria-selected')).toBe('true')
  expect(editor.getHTML()).toBe('<hgroup><h1>Name</h1><p>Version</p></hgroup><p>Intro</p><h2>Part</h2><p></p>')
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  expect(option('subtitle').disabled).toBe(true)
})

it('creates a subtitle on Enter, refocuses it and exits to a new paragraph', async () => {
  const editor = create('<hgroup><h1>Title</h1></hgroup><h2>Part</h2><p></p>')
  editor.commands.setTextSelection(3)
  enter()
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  editor.commands.insertContent('Subtitle')
  editor.commands.setTextSelection(2)
  enter()
  expect(editor.state.selection.$from.parent.textContent).toBe('Subtitle')
  expect(editor.state.selection.$from.parentOffset).toBe(0)
  enter()
  expect(editor.state.selection.$from.depth).toBe(1)
  const html = '<hgroup><h1>Title</h1><p>Subtitle</p></hgroup><p></p><h2>Part</h2><p></p>'
  expect(editor.getHTML()).toBe(html)
  await instance.loadOphx(await instance.saveOphx())
  expect(editor.getHTML()).toBe(html)
  expect(editor.view.dom.querySelector('hgroup button')).toBeNull()
  expect(editor.view.dom.querySelector('h2')?.dataset.headingNumber).toBe('1.')
  expect(document.querySelectorAll('#panel .ophx-panel__heading')).toHaveLength(1)
})

it('keeps old section anchors when importing non-title H1s', () => {
  const editor = create('<h1>Title</h1><section><h1 id="old">Old</h1></section><h1>Second</h1><p></p>')
  expect(editor.getHTML()).toBe('<hgroup><h1>Title</h1></hgroup><section><h2 id="old">Old</h2></section><h2>Second</h2><p></p>')
})
