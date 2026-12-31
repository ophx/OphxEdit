import { closeHistory } from '@tiptap/pm/history'
import { documentProperties } from '../src/editor/document-properties.js'
import { tocLabels } from './helpers/toc-labels.js'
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

it('numbers nested headings and renumbers after a level change and undo', () => {
  const editor = create('<h2>Title</h2><h3>A</h3><h4>B</h4><h4 id="c">C</h4><h5>D</h5><h3>E</h3>')
  expect(numbers()).toEqual(['1.', '1.1', '1.1.1', '1.1.2', '1.1.2.1', '1.2'])
  place('C')
  arrow('outdent').click()
  expect(editor.getHTML()).toContain('<h3 id="c">C</h3>')
  // Changing C to H3 leaves D at H5, so the skipped H4 counter is zero.
  expect(numbers()).toEqual(['1.', '1.1', '1.1.1', '1.2', '1.2.0.1', '1.3'])
  expect(arrow('outdent').disabled).toBe(false)
  instance.undo()
  expect(numbers()[3]).toBe('1.1.2')
  place('C')
  arrow('indent').click()
  expect(editor.getHTML()).toContain('<h5 id="c">C</h5>')
  expect(numbers()[3]).toBe('1.1.1.1')
  expect(editor.getHTML()).not.toContain('data-heading-number')
})

it('preserves the independent heading setting and respects section overrides', async () => {
  create('<h2>A</h2><section data-autonumbers="false"><h2>B</h2>' +
    '<section data-autonumbers="true"><h2>C</h2></section></section><h2>D</h2>')
  expect(numbers()).toEqual(['1.', undefined, '2.', '3.'])
  const select = document.querySelector<HTMLSelectElement>('[name=headingNumbering]')!
  expect(select.value).toBe('decimal')
  select.value = ''
  select.dispatchEvent(new Event('change'))
  expect(numbers()).toEqual([undefined, undefined, '1.', undefined])
  const file = await instance.saveOphx()
  await instance.loadOphx(file)
  expect(select.value).toBe('')
  expect(numbers()).toEqual([undefined, undefined, '1.', undefined])
  select.value = 'decimal'
  select.dispatchEvent(new Event('change'))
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
  place('Title')
  expect(arrow('indent').disabled).toBe(true)
  expect(arrow('outdent').disabled).toBe(true)
  place('End')
  expect(arrow('indent').disabled).toBe(true)
  expect(arrow('outdent').disabled).toBe(true)
  place('B')
  expect(arrow('indent').disabled).toBe(true)
  place('A')
  expect(arrow('outdent').disabled).toBe(true)
  for (const mode of ['view', 'fill'] as const) {
    instance.setMode(mode)
    expect(arrow('indent').disabled).toBe(true)
  }
})

it('numbers each heading level in Roman numerals independently of captions', async () => {
  create('<h2>A</h2>'.repeat(4) + '<h3>B</h3>'.repeat(3) + '<h4>C</h4>')
  const heading = document.querySelector<HTMLSelectElement>('select[name=headingNumbering]')!
  const caption = document.querySelector<HTMLSelectElement>('select[name=captionStyle]')!
  const choose = (select: HTMLSelectElement, value: string) => {
    select.value = value
    select.dispatchEvent(new Event('change'))
  }
  choose(caption, 'decimal')
  choose(heading, 'upper-roman')
  expect(numbers().slice(-2)).toEqual(['IV.III', 'IV.III.I'])
  instance.undo()
  expect(heading.value).toBe('decimal')
  expect(numbers().at(-1)).toBe('4.3.1')
  instance.redo()
  await instance.loadOphx(await instance.saveOphx())
  expect(heading.value).toBe('upper-roman')
  expect(caption.value).toBe('decimal')
  expect(numbers().at(-1)).toBe('IV.III.I')
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.styles['default.css'].match(/counter\(ophx-h6, upper-roman\)/g)).toHaveLength(1)
  expect(saved.html).not.toContain('IV.III')
  instance.setMode('view')
  expect(heading.disabled).toBe(true)
  expect(caption.disabled).toBe(true)
})

it.each([true, false])('reads the old boolean JSON numbering setting %s', enabled => {
  create('<h2>A</h2>')
  const json = instance.getJSON()
  json.attrs = { ...json.attrs, headingNumbering: enabled }
  instance.setContent(json)
  expect(numbers()).toEqual([enabled ? '1.' : undefined])
})

it('updates contents link numbers from destination styles without changing the saved links', async () => {
  const editor = create('<p>Start</p><section data-include-toc="false"><h2>Hidden</h2></section>' +
    '<h2>A</h2><h3>B</h3><section data-autonumbers="false"><h2>C</h2></section>' +
    '<table><caption>Data</caption><tr><td>X</td></tr></table>' +
    '<dl><caption>Terms</caption><dt>A</dt><dd>B</dd></dl><figure><figcaption>Map</figcaption></figure>')
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  const labels = () => tocLabels(editor.view.dom).map(label => label ?? undefined)
  const set = (name: string, value: string) => {
    const select = document.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!
    select.value = value
    select.dispatchEvent(new Event('change'))
  }
  expect(labels()).toEqual(['2.', '2.1', undefined, undefined, undefined, undefined])
  set('headingNumbering', 'upper-roman')
  set('captionStyle', 'upper-roman')
  expect(labels().at(-1)).toBeUndefined()
  set('figureStyle', 'upper-roman')
  set('glossaryStyle', 'decimal')
  expect(labels()).toEqual(['2.', '2.1', undefined, undefined, undefined, undefined])
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  const roman = ['II.', 'II.I', undefined, 'Таблица I.', 'Рисунок I.', 'Глоссарий 1.']
  expect(labels()).toEqual(roman)
  expect(editor.getHTML()).not.toContain('data-toc-number')
  const live = documentProperties.get(editor)!.read().styles!['default.css']
  expect(live).not.toContain('ophx-toc-numbers')
  const saved = await instance.loadOphx(await instance.saveOphx())
  const css = saved.styles['default.css']
  expect(css).toBe(live)
  const links = Array.from(new DOMParser().parseFromString(saved.html, 'text/html').querySelectorAll('section[data-type="toc"] a'))
  expect(links).toHaveLength(roman.length)
  links.forEach((link, index) => {
    expect(link.previousSibling?.textContent?.trim() || undefined).toBe(roman[index])
  })
  expect(labels()).toEqual(roman)
  expect((await importOphx(await instance.saveOphx())).styles['default.css']).toBe(css)
  set('headingNumbering', '')
  set('captionStyle', '')
  expect(labels().at(-2)).toBe('Рисунок I.')
  set('figureStyle', '')
  set('glossaryStyle', '')
  expect(labels()).toEqual(roman)
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(labels()).toEqual(Array(6).fill(undefined))
  expect((await importOphx(await instance.saveOphx())).styles['default.css']).not.toContain('ophx-toc-numbers')
})

it('keeps nested links until manual refresh and undoes the refresh separately', () => {
  const editor = create('<section data-autonumbers="true" data-include-toc="true"><h2>Root</h2><h3>Child</h3></section>')
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  const root = editor.view.dom
  const links = () => tocLabels(root)
  const child = root.querySelector('section:first-child > h3')!
  editor.commands.setTextSelection(editor.view.posAtDOM(child, 0) + 1)
  const id = child.id
  expect(links()).toEqual(['1.', '1.1'])
  expect(arrow('outdent').disabled).toBe(false)
  arrow('outdent').click()
  expect(links()).toEqual(['1.', '1.1'])
  expect(root.querySelector('section[data-type="toc"] li li a')?.textContent).toBe('Child')
  expect(editor.state.selection.$from.parent.attrs.level).toBe(2)
  expect(editor.state.selection.$from.parent.attrs.id).toBe(id)
  expect(arrow('outdent').disabled).toBe(true)
  expect(arrow('indent').disabled).toBe(false)
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(links()).toEqual(['1.', '2.'])
  expect(root.querySelectorAll('section[data-type="toc"] > ul > li')).toHaveLength(2)
  instance.undo()
  expect(links()).toEqual(['1.', '1.1'])
  expect(child.id).toBe(id)
})

it('promotes a Roman-numbered heading following a numbered section', () => {
  create('<section data-autonumbers="true"><h2>Root</h2></section><h3>Child</h3>')
  const style = document.querySelector<HTMLSelectElement>('select[name=headingNumbering]')!
  style.value = 'upper-roman'
  style.dispatchEvent(new Event('change'))
  place('Child')
  expect(numbers()).toEqual(['I.', 'I.I'])
  arrow('outdent').click()
  expect(numbers()).toEqual(['I.', 'II.'])
  arrow('indent').click()
  expect(numbers()).toEqual(['I.', 'I.I'])
})

it('keeps the document title out of decimal and Roman numbering', async () => {
  const editor = create('<h1>Title</h1><h2>Part</h2><h2>Next</h2>')
  const style = document.querySelector<HTMLSelectElement>('select[name=headingNumbering]')!
  const set = (value: string) => {
    style.value = value
    style.dispatchEvent(new Event('change'))
  }
  expect(numbers()).toEqual(['1.', '2.'])
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.styles['default.css']).not.toContain('counter(ophx-h1) "." counter(ophx-h2)')
  set('')
  expect(numbers()).toEqual([undefined, undefined])
  set('upper-roman')
  expect(numbers()).toEqual(['I.', 'II.'])
  await instance.loadOphx(await instance.saveOphx())
  expect(numbers()).toEqual(['I.', 'II.'])
  expect(editor.getHTML()).not.toContain('<section')
})

it('preserves the last generated labels across stylesheet changes and export', async () => {
  const editor = create('<p></p>')
  const styles = {
    'roman.css': `body { counter-reset: chapter }
      h2 { counter-increment: chapter; counter-reset: part }
      h2::before { content: counter(chapter, upper-roman) ". " }
      h3:before { counter-increment: part; content: counter(chapter, upper-roman) "." counter(part) " " }`,
    'plain.css': 'h2 { color: red }',
  }
  instance.setContent('<p>Start</p><h2>A</h2><h3>B</h3><h2>C</h2><h3>D</h3>', { styles })
  const select = document.querySelector<HTMLSelectElement>('.ophx-toolbar__stylesheet')!
  const format = document.querySelector<HTMLSelectElement>('select[name=headingNumbering]')!
  const switchTo = (name: string) => {
    select.value = name
    select.dispatchEvent(new Event('change'))
  }
  const expected = ['I.', 'I.1', 'II.', 'II.1']
  expect(numbers()).toEqual(expected)
  expect(format.value).toBe('upper-roman')
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  const labels = () => tocLabels(editor.view.dom)
  expect(labels()).toEqual(expected)
  switchTo('plain.css')
  expect(format.value).toBe('')
  expect(labels()).toEqual(expected)
  instance.undo()
  expect(select.value).toBe('roman.css')
  expect(labels()).toEqual(expected)
  expect(Array.from(select.options, option => option.value)).toEqual([...Object.keys(styles), 'add-default'])
  expect(labels()).toEqual(expected)
  const restored = await instance.loadOphx(await instance.saveOphx())
  expect(restored.styles['plain.css']).toBe(styles['plain.css'])
  expect(restored.styles).toEqual(styles)
  expect(restored.html).toContain('II.1 <a')
  const plain = await importOphx(await instance.saveOphx({ activeStylesheet: 'plain.css' }))
  expect(plain.styles).toEqual(styles)
  expect(plain.html).toContain('II.1 <a')
  expect(labels()).toEqual(expected)
})

it('saves heading changes per file and restores the active CSS on reload', async () => {
  create('<p></p>')
  const styles = { 'a.css': 'body { color: red }', 'b.css': 'h2 { color: blue }' }
  instance.setContent('<h2>A</h2><h3>B</h3>', { styles })
  const choose = (selector: string, value: string) => {
    const field = document.querySelector<HTMLSelectElement>(selector)!
    field.value = value
    field.dispatchEvent(new Event('change'))
  }
  const style = '.ophx-toolbar__stylesheet'
  const format = 'select[name=headingNumbering]'
  expect(numbers()).toEqual([undefined, undefined])
  choose(format, 'decimal')
  expect(numbers()).toEqual(['1.', '1.1'])
  choose(style, 'b.css')
  expect(numbers()).toEqual([undefined, undefined])
  choose(format, 'upper-roman')
  choose(style, 'a.css')
  expect(numbers()).toEqual(['1.', '1.1'])
  const restored = await instance.loadOphx(await instance.saveOphx())
  expect(restored.styles['a.css']).toContain('counter(ophx-h2)')
  expect(restored.styles['b.css']).toContain('counter(ophx-h2, upper-roman)')
  expect(styles['a.css']).toBe('body { color: red }')
  choose(style, 'b.css')
  expect(numbers()).toEqual(['I.', 'I.I'])
})

it('restores plain CSS verbatim when undoing heading numbering', async () => {
  create('<p></p>')
  const styles = { 'plain.css': 'h2 { color: red }' }
  instance.setContent('<h2>A</h2>', { styles })
  const field = document.querySelector<HTMLSelectElement>('select[name=headingNumbering]')!
  field.value = 'decimal'
  field.dispatchEvent(new Event('change'))
  expect(numbers()).toEqual(['1.'])
  instance.undo()
  expect(numbers()).toEqual([undefined])
  expect((await instance.loadOphx(await instance.saveOphx())).styles).toEqual(styles)
})

it('keeps CSS unchanged across TOC deletion and undo', async () => {
  const editor = create('<p>Start</p><h2>A</h2>')
  const css = () => documentProperties.get(editor)!.read().styles!['default.css']
  const original = css()
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  const numbered = css()
  expect(numbered).toBe(original)
  expect(tocLabels(editor.view.dom)).toEqual(['1.'])
  const section = editor.view.dom.querySelector('section[data-type="toc"]')!
  const from = editor.view.posAtDOM(section, 0) - 1
  const to = from + editor.state.doc.nodeAt(from)!.nodeSize
  editor.view.dispatch(closeHistory(editor.state.tr).delete(from, to))
  expect(css()).toBe(original)
  expect(document.querySelector('[data-ophx-toc-style]')).toBeNull()
  instance.undo()
  expect(css()).toBe(numbered)
  expect((await importOphx(await instance.saveOphx())).styles['default.css']).toBe(numbered)
})

it('keeps numbers, hints and folded blocks aligned after paragraph edits', () => {
  const editor = create('<p>Intro</p><h2 id="first" data-collapsed="true">A</h2><p>Hidden</p><h2>B</h2>')
  editor.view.dispatch(editor.state.tr.setDocAttribute('headingNumbering', 'decimal'))
  const check = () => {
    expect(numbers()).toEqual(['1.', '2.'])
    expect(editor.view.dom.querySelector('h2')?.title).toContain('first')
    expect(Array.from(editor.view.dom.querySelectorAll('.ophx-collapsed-content'), el => el.textContent))
      .toEqual(['Hidden'])
  }
  editor.view.dispatch(editor.state.tr.insertText('Longer ', 1))
  check()
  editor.view.dispatch(editor.state.tr.delete(1, 8))
  check()
  editor.view.dispatch(editor.state.tr.setNodeAttribute(editor.state.doc.firstChild!.nodeSize, 'id', 'updated'))
  expect(editor.view.dom.querySelector('h2')?.title).toContain('updated')
})

it('preserves nested block attributes and inline search highlights during typing', () => {
  const editor = create('<section><p>Intro</p><section><h2 id="deep">Heading</h2><p>Needle</p></section></section>')
  editor.view.dispatch(editor.state.tr.setDocAttribute('headingNumbering', 'decimal'))
  editor.commands.setSearchQuery('Needle')
  editor.view.dispatch(editor.state.tr.insertText('New ', 2))
  const root = editor.view.dom
  expect(root.querySelector('section section h2')?.getAttribute('title')).toContain('deep')
  expect(numbers()).toEqual(['1.'])
  expect(root.querySelector('p .ophx-search-match')?.textContent).toBe('Needle')
  editor.commands.stepSearch(1)
  expect(root.querySelector('p .ophx-search-current')?.textContent).toBe('Needle')
})
