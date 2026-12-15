import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { importOphx } from '../src/editor/ophx-archive.js'

let instance: OphxEditor
function create(content: string) {
  const toolbar = document.body.appendChild(document.createElement('div'))
  const panel = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ toolbar, panel, element, content, locale: 'ru', editableStorageKey: null })
  instance.editor.view.setProps({ handleScrollToSelection: () => true })
  return instance.editor
}
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

function arrow(action: 'indent' | 'outdent') {
  return document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!
}

function place(text: string) {
  instance.editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) instance.editor.commands.setTextSelection(pos)
  })
}

function numbers() {
  return Array.from(instance.editor.view.dom.querySelectorAll<HTMLElement>('.ophx-heading'),
    el => el.dataset.headingNumber)
}

it('numbers H2 through H6, excludes H1 and renumbers after a level change and undo', () => {
  const editor = create('<h1>Title</h1><h2>A</h2><h3>B</h3><h3 id="c">C</h3><h4>D</h4><h2>E</h2>')
  expect(numbers()).toEqual([undefined, '1.', '1.1', '1.2', '1.2.1', '2.'])
  place('C')
  arrow('outdent').click()
  expect(editor.getHTML()).toContain('<h2 id="c">C</h2>')
  // Changing C to H2 leaves D at H4, so the skipped H3 counter is zero.
  expect(numbers()).toEqual([undefined, '1.', '1.1', '2.', '2.0.1', '3.'])
  expect(arrow('outdent').disabled).toBe(true)
  instance.undo()
  expect(numbers()[3]).toBe('1.2')
  place('C')
  arrow('indent').click()
  expect(editor.getHTML()).toContain('<h4 id="c">C</h4>')
  expect(numbers()[3]).toBe('1.1.1')
  expect(editor.getHTML()).not.toContain('data-heading-number')
})

it('preserves the independent heading setting and respects section overrides', async () => {
  create('<h2>A</h2><section data-autonumbers="false"><h2>B</h2>' +
    '<section data-autonumbers="true"><h2>C</h2></section></section><h2>D</h2>')
  expect(numbers()).toEqual(['1.', undefined, '2.', '3.'])
  const toggle = document.querySelector<HTMLInputElement>('[name=headingNumbering]')!
  toggle.click()
  expect(numbers()).toEqual([undefined, undefined, '1.', undefined])
  const file = await instance.saveOphx()
  await instance.loadOphx(file)
  expect(toggle.checked).toBe(false)
  expect(numbers()).toEqual([undefined, undefined, '1.', undefined])
  toggle.click()
  const restored = await importOphx(await instance.saveOphx())
  expect(restored.styles['default.css']).toContain('counter(ophx-h2) "." counter(ophx-h3)')
  expect(restored.html).not.toContain('1.')
})

it.each(['ol', 'ul', 'ul data-type="checklist"'])('moves a list item in and out of %s', tag => {
  const type = tag.slice(0, 2)
  const box = tag.includes('checklist') ? '<input type="checkbox" checked>' : ''
  const editor = create(`<${tag}><li><p>${box}A</p></li><li><p>${box}B</p></li></${type}><p>End</p>`)
  const before = editor.getHTML()
  place('A')
  expect(arrow('indent').disabled).toBe(true)
  place('B')
  expect(arrow('outdent').disabled).toBe(true)
  arrow('indent').click()
  expect(editor.view.dom.querySelector('li > ' + type + ' > li')?.textContent).toBe('B')
  expect(arrow('outdent').disabled).toBe(false)
  arrow('outdent').click()
  expect(editor.getHTML()).toBe(before)
})

it('protects the title, plain paragraphs, level bounds and non-editable modes', () => {
  create('<h1>Title</h1><h2>A</h2><h6>B</h6><p>End</p>')
  for (const text of ['Title', 'End']) {
    place(text)
    expect(arrow('indent').disabled).toBe(true)
    expect(arrow('outdent').disabled).toBe(true)
  }
  place('B')
  expect(arrow('indent').disabled).toBe(true)
  place('A')
  expect(arrow('outdent').disabled).toBe(true)
  for (const mode of ['view', 'fill'] as const) {
    instance.setMode(mode)
    expect(arrow('indent').disabled).toBe(true)
  }
})
