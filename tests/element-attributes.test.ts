import { afterEach, expect, it } from 'vitest'
import { mountAttributes } from '../src/editor/element-attributes.js'
import { ophxRuLocale } from '../src/editor/i18n.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { importOphx } from '../src/editor/ophx-archive.js'

const table = '<table id="prices"><caption><a href="#intro">Title</a></caption><tbody><tr><td>A</td></tr></tbody></table>'
const content = '<section><h2 id="intro">Intro</h2><p><a href="#intro"><strong>Jump</strong></a></p>' +
  table + '<figure><figcaption>Picture</figcaption></figure></section>'
let instance: OphxEditor
let pane: HTMLElement
function create(html = content) {
  pane = document.body.appendChild(document.createElement('aside'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, panel: document.body.appendChild(document.createElement('aside')), locale: 'ru', content: html, editableStorageKey: null })
  const editor = instance.editor
  editor.view.setProps({ handleScrollToSelection: () => true })
  const attributes = mountAttributes(pane, editor, ophxRuLocale)
  attributes.render()
  editor.on('transaction', attributes.render)
  return editor
}

function field(name: string) {
  return pane.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!
}

function save() {
  pane.querySelector('form')!.requestSubmit()
}

afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

it('updates a heading and its section together, including links inside captions and normal text', async () => {
  const editor = create()
  const before = editor.getHTML()
  expect(editor.view.dom.querySelector('h2')!.title).toContain('intro')
  expect(before).not.toContain('title=')
  field('level').value = '3'
  field('id').value = 'start'
  field('includeToc').value = 'false'
  field('autonumbers').value = 'true'
  field('pageOrientation').value = 'landscape'
  save()
  expect(editor.view.dom.querySelector('h3')?.id).toBe('start')
  const result = await importOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(result.html.match(/href="#start"/g)).toHaveLength(2)
  expect(result.html).toContain('<strong>Jump</strong>')
  expect(result.html).toContain('data-include-toc="false"')
  expect(result.html).toContain('data-autonumbers="true"')
  expect(result.html).toContain('page-orientation="landscape"')
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
})

it.each(['prices', 'two words', ''])('rejects invalid or referenced ID changes to "%s" atomically', id => {
  const editor = create()
  const before = editor.getHTML()
  field('id').value = id
  field('indent').value = '3'
  save()
  expect(pane.querySelector('[role=alert]')!.textContent).toBeTruthy()
  expect(editor.getHTML()).toBe(before)
})

it('validates table width, then follows the selection to a figure', async () => {
  const editor = create()
  function select(selector: string) {
    const target = editor.view.dom.querySelector(selector)!
    editor.commands.setTextSelection(editor.view.posAtDOM(target, 0))
  }
  select('td p')
  field('width').value = '110%'
  save()
  expect(pane.querySelector('[role=alert]')!.textContent).toBeTruthy()
  field('width').value = '80%'
  save()
  select('figcaption')
  field('data-align').value = 'right'
  field('id').value = 'fig-1'
  save()
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(editor.view.dom.querySelector('table')?.getAttribute('width')).toBe('80%')
  expect(editor.view.dom.querySelector('figure#fig-1')?.getAttribute('data-align')).toBe('right')
})

it('allows inspection in view and fill modes without editing', () => {
  create()
  for (const mode of ['view', 'fill'] as const) {
    instance.setMode(mode)
    expect(field('id').disabled).toBe(true)
    expect(pane.querySelector('button')).toBeNull()
  }
  instance.setMode('edit')
  expect(field('id').disabled).toBe(false)
})

it('shows a hint with no applicable selection', () => {
  create('<p>Text</p>')
  expect(pane.querySelector('.ophx-panel__empty')).not.toBeNull()
})

it('reflects heading indentation immediately and clears it when reset', () => {
  const editor = create()
  field('indent').value = '2'
  save()
  expect(editor.view.dom.querySelector('h2')?.dataset.indent).toBe('2')
  expect(editor.getHTML()).toContain('data-indent="2"')
  field('indent').value = '0'
  save()
  expect(editor.view.dom.querySelector('h2')?.dataset.indent).toBeUndefined()
})

it('reserves level one for the document title', () => {
  const editor = create('<h1>Title</h1><h2>Part</h2>')
  expect(pane.querySelector('[name=id]')).toBeNull()
  editor.commands.setTextSelection(10)
  expect(field('level').querySelector('option[value="1"]')).toBeNull()
})

it.each([
  '<section><nav data-type="toc"><h2>Contents</h2></nav></section>',
  '<section data-type="toc" data-autonumbers="false"><h2>Contents</h2></section>',
])('locks only the numbering and inclusion settings of contents sections: %s', html => {
  const editor = create(html)
  expect(field('autonumbers').disabled).toBe(true)
  expect(field('includeToc').disabled).toBe(true)
  expect(field('pageOrientation').disabled).toBe(false)
  const before = editor.getHTML()
  field('autonumbers').value = 'true'
  field('includeToc').value = 'true'
  save()
  expect(editor.getHTML()).toBe(before)
})

it('sets and clears the optional block quote source without changing the quote text', async () => {
  const editor = create('<blockquote><p>Цитата</p></blockquote>')
  field('cite').value = 'https://example.org/source'
  save()
  expect(editor.view.dom.querySelector('blockquote')?.textContent).toBe('Цитата')
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  editor.commands.setTextSelection(2)
  expect(field('cite').value).toBe('https://example.org/source')
  field('cite').value = ''
  save()
  expect(editor.getHTML()).toContain('<blockquote><p>Цитата</p></blockquote>')
})
