import { readZipEntryText } from './helpers/zip.js'
import { afterEach, expect, it } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { importOphx } from '../src/editor/ophx-archive.js'

const table = '<table><tbody><tr><td>A</td></tr></tbody></table>'
let instance: OphxEditor
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

function create(content = table) {
  const panel = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, panel, locale: 'ru', content, editableStorageKey: null })
  instance.editor.view.setProps({ handleScrollToSelection: () => true })
  panel.querySelector<HTMLButtonElement>('[data-tab="style"]')!.click()
  return panel.querySelector<HTMLSelectElement>('[data-pane="style"] select[name="captionStyle"]')!
}

function style(select: HTMLSelectElement, value: string) {
  select.value = value
  select.dispatchEvent(new Event('change'))
}

function edit(index = 0) {
  const cell = instance.editor.view.dom.querySelectorAll('td')[index]
  cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  document.querySelector<HTMLButtonElement>('[data-command="tableCaption"]')!.click()
  expect(document.querySelector('.ophx-table-menu')).toBeNull()
  const field = instance.editor.view.dom.querySelectorAll('td')[index].closest('table')!.caption!
    .querySelector<HTMLElement>('.ophx-caption-text')!
  expect(document.activeElement).toBe(field)
  const range = document.getSelection()!.getRangeAt(0)
  expect(range.collapsed).toBe(true)
  expect(range.startContainer).toBe(field)
  expect(range.startOffset).toBe(field.childNodes.length)
  return field
}

it('creates an inline caption on the targeted table and updates it while typing', async () => {
  create(table + table)
  const field = edit(1)
  expect(field.textContent).toBe('')
  expect(instance.editor.view.dom.querySelector('table')!.caption).toBeNull()
  field.textContent = '<A> & B'
  field.dispatchEvent(new Event('input', { bubbles: true }))
  expect(document.activeElement).toBe(field)
  expect(instance.getHTML()).toContain('<caption>&lt;A&gt; &amp; B</caption>')
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.html).toContain('<caption>&lt;A&gt; &amp; B</caption>')
  expect(saved.styles['default.css']).toContain('caption::before { content: "Таблица. "; }')
  expect(saved.styles['default.css']).toContain('body table > caption { text-align: right')
  field.textContent = ''
  field.dispatchEvent(new Event('input', { bubbles: true }))
  expect(instance.getHTML()).toContain('<caption></caption>')
  field.blur()
  expect(instance.getHTML()).not.toContain('<caption>')
})

it('removes a new untouched caption on blur', () => {
  create()
  edit().blur()
  expect(instance.editor.view.dom.querySelector('caption')).toBeNull()
  expect(instance.getHTML()).not.toContain('<caption>')
})

it('removes a whitespace-only caption on blur', () => {
  create()
  const field = edit()
  field.textContent = '  '
  field.dispatchEvent(new Event('input', { bubbles: true }))
  field.blur()
  expect(instance.getHTML()).not.toContain('<caption>')
})

it('preserves rich content when appending text and restores it on undo', () => {
  create(table.replace('<tbody>', '<caption><strong>Title</strong></caption><tbody>'))
  const field = edit()
  expect(instance.getHTML()).toContain('<strong>Title</strong>')
  field.append(' more')
  field.dispatchEvent(new Event('input', { bubbles: true }))
  expect(instance.getHTML()).toContain('<caption><strong>Title</strong> more</caption>')
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(instance.editor.view.hasFocus()).toBe(true)
  instance.editor.commands.undo()
  expect(instance.getHTML()).toContain('<caption><strong>Title</strong></caption>')
})

it('disables direct caption editing outside edit mode', () => {
  create()
  edit()
  for (const mode of ['view', 'fill', 'edit'] as const) {
    instance.setMode(mode)
    expect(instance.editor.view.dom.querySelector<HTMLElement>('.ophx-caption-text')!.contentEditable)
      .toBe(String(mode === 'edit'))
  }
})

it('round trips the selected style without duplicating prefixes or changing other CSS', async () => {
  const select = create(table.replace('<tbody>', '<caption>Title</caption><tbody>'))
  style(select, 'upper-roman')
  expect(instance.editor.view.dom.dataset.captionStyle).toBe('ru-upper-roman')
  const figure = document.querySelector<HTMLSelectElement>('select[name="figureStyle"]')!
  style(figure, 'upper-roman')
  const styles = { 'a.css': 'body {}', 'b.css': 'p {}' }
  const override = await instance.saveOphx({ specVersion: '0.4.7', styles, activeStylesheet: 'b.css' })
  expect((await importOphx(override)).styles).toEqual(styles)
  const file = await instance.saveOphx({ specVersion: '0.4.7' })
  style(select, '')
  await instance.loadOphx(file)
  expect(select.value).toBe('upper-roman')
  expect(figure.value).toBe('upper-roman')
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.styles['default.css']).toContain('counter(ophx-figure, upper-roman)')
  expect(saved.html).toContain('<caption>Title</caption>')
  style(select, '')
  style(figure, '')
  expect((await importOphx(await instance.saveOphx())).styles['default.css']).not.toContain('counter(ophx-figure, upper-roman)')
})

it('supports undo and respects fill and view modes', () => {
  const select = create()
  style(select, 'decimal')
  expect(instance.editor.state.doc.attrs.captionStyle).toBe('ru-decimal')
  instance.editor.commands.undo()
  expect(select.value).toBe('')
  instance.setMode('fill')
  expect(select.disabled).toBe(true)
  instance.setMode('view')
  expect(select.disabled).toBe(true)
})

it('retains the style in JSON, resets it for plain HTML and uses fallback CSS', async () => {
  const select = create()
  style(select, 'decimal')
  const json = instance.getJSON()
  const file = await instance.saveOphx({ specVersion: '0.4.7', activeStylesheet: null })
  expect((await importOphx(file)).activeStylesheet).toBe('default.css')
  instance.setContent(table)
  expect(select.value).toBe('')
  instance.setContent(json)
  expect(select.value).toBe('decimal')
})

it('uses each automatic prefix only once for new table and glossary captions', async () => {
  const select = create(table + '<dl><dt>A</dt><dd>B</dd></dl>')
  style(select, 'decimal')
  expect(edit().textContent).toBe('')
  style(document.querySelector<HTMLSelectElement>('select[name=glossaryStyle]')!, 'decimal')
  const editor = instance.editor
  editor.view.dom.querySelector('dt')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
  document.querySelector<HTMLButtonElement>('[data-command="glossaryCaption"]')!.click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxGlossaryCaption')
  const input = editor.view.dom.querySelector('dl > dlcaption > .ophx-glossary-caption-text')
  expect(input).toBeTruthy()
  expect(editor.view.domAtPos(editor.state.selection.from).node).toBe(input)
  editor.commands.insertContent('Словарь')
  expect(instance.getHTML()).toContain('<dl><dlcaption>Словарь</dlcaption>')
  const file = await instance.saveOphx()
  const html = await readZipEntryText(file, 'document.html')
  const browser = new DOMParser().parseFromString(html, 'text/html')
  expect(html).toMatch(/<dl>\s*<dlcaption>Словарь<\/dlcaption>/)
  expect(html).not.toContain('ophx-dl-caption')
  expect(browser.querySelector('dl > dlcaption')?.textContent).toBe('Словарь')
  const saved = await importOphx(file)
  const css = saved.styles[saved.activeStylesheet!]
  expect(css).not.toContain('Словарь')
  expect(css).toMatch(/dl > dlcaption::before[^}]*Глоссарий[^}]*counter\(ophx-glossary, decimal\)/)
  expect(saved.html).toContain('<dl><dlcaption>Словарь</dlcaption>')
})

it('removes the legacy table label and preserves formatting across numbering changes and reload', async () => {
  const select = create(table.replace('<tbody>', '<caption>Таблица. <strong>Цены</strong></caption><tbody>'))
  style(select, 'decimal')
  expect(instance.getHTML()).toContain('<caption><strong>Цены</strong></caption>')
  instance.undo()
  expect(instance.getHTML()).toContain('<caption><strong>Цены</strong></caption>')
  instance.redo()
  style(select, 'upper-roman')
  expect(instance.editor.view.dom.querySelector('caption')?.textContent).toBe('Цены')
  const archive = await instance.saveOphx()
  style(select, '')
  expect(instance.getHTML()).toContain('<caption><strong>Цены</strong></caption>')
  await instance.loadOphx(archive)
  expect(instance.getHTML()).toContain('<caption><strong>Цены</strong></caption>')
  expect(select.value).toBe('upper-roman')
  expect(document.querySelector<HTMLSelectElement>('select[name="figureStyle"]')!.value).toBe('')
})

it('removes the English table label followed by a nonbreaking space', () => {
  create(table.replace('<tbody>', '<caption>Table.&nbsp;Prices</caption><tbody>'))
  expect(instance.getHTML()).toContain('<caption>Prices</caption>')
})

it('removes legacy labels in unnumbered sections and preserves ordinary caption text', () => {
  const select = create('<section data-autonumbers="false">' +
    table.replace('<tbody>', '<caption>Таблица. Данные</caption><tbody>') + '</section>' +
    table.replace('<tbody>', '<caption>Таблица цен</caption><tbody>'))
  style(select, 'decimal')
  expect(instance.getHTML()).toContain('<caption>Данные</caption>')
  expect(instance.getHTML()).toContain('<caption>Таблица цен</caption>')
})

it('keeps the caret in the empty table caption after WebKit inserts a placeholder break', () => {
  create(table.replace('<tbody>', '<caption>Цены</caption><tbody>'))
  const field = edit()
  field.replaceChildren(document.createElement('br'))
  field.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }))
  expect(field.childNodes).toHaveLength(0)
  expect(document.activeElement).toBe(field)
  expect(document.getSelection()?.anchorNode).toBe(field)
  expect(document.getSelection()?.anchorOffset).toBe(0)
  field.textContent = 'Итог'
  field.dispatchEvent(new Event('input', { bubbles: true }))
  expect(instance.getHTML()).toContain('<caption>Итог</caption>')
})

it.each(['ctrlKey', 'metaKey'])('removes an existing caption on blur after %s+A and deletion', async modifier => {
  create(table.replace('<tbody>', '<caption><strong>Цены</strong></caption><tbody>'))
  const field = edit()
  const event = new KeyboardEvent('keydown', { key: 'a', [modifier]: true, bubbles: true, cancelable: true })
  field.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  const selection = document.getSelection()!
  expect(selection.toString()).toBe('Цены')
  selection.deleteFromDocument()
  field.dispatchEvent(new Event('input', { bubbles: true }))
  field.blur()
  await instance.loadOphx(await instance.saveOphx())
  expect(instance.editor.view.dom.querySelector('caption')).toBeNull()
  expect(instance.editor.view.dom.querySelector('td')?.textContent).toBe('A')
})

it('numbers glossary captions once and preserves the following table and inline marks', async () => {
  const select = create('<dl><caption>Глоссарий. <strong>Термины</strong></caption><dt>A</dt><dd>B</dd></dl>' +
    table.replace('<tbody>', '<caption>Таблица. Цены</caption><tbody>'))
  const glossary = document.querySelector<HTMLSelectElement>('select[name=glossaryStyle]')!
  style(select, 'decimal')
  expect(instance.getHTML()).toContain('<dlcaption><strong>Термины</strong></dlcaption>')
  style(glossary, 'decimal')
  expect(instance.getHTML()).toContain('<dlcaption><strong>Термины</strong></dlcaption>')
  expect(instance.getHTML()).toContain('<caption>Цены</caption>')
  style(select, 'upper-roman')
  const file = await instance.saveOphx()
  style(select, '')
  style(glossary, '')
  expect(instance.getHTML()).toContain('<dlcaption><strong>Термины</strong></dlcaption>')
  expect(instance.getHTML()).toContain('<caption>Цены</caption>')
  const loaded = await instance.loadOphx(file)
  expect(loaded.styles[loaded.activeStylesheet!]).toContain('content: "Таблица" var(--ophx-table-number, " " counter(ophx-table, upper-roman)')
  expect(glossary.value).toBe('decimal')
  expect(loaded.styles[loaded.activeStylesheet!]).toContain('content: "Глоссарий" var(--ophx-glossary-number, " " counter(ophx-glossary, decimal)')
  expect(select.value).toBe('upper-roman')
  style(glossary, '')
  expect(instance.getHTML()).toContain('<dlcaption><strong>Термины</strong></dlcaption>')
  expect(document.querySelector<HTMLSelectElement>('select[name="figureStyle"]')!.value).toBe('')
})

it('migrates shared table numbering and keeps glossary changes independent across undo and reload', async () => {
  const tableSelect = create()
  const glossary = document.querySelector<HTMLSelectElement>('select[name=glossaryStyle]')!
  const css = `
/* ophx-captions ru-decimal none ru-decimal */
body { counter-reset: ophx-table ophx-figure; }
section:is([data-autonumbers="false"], [autonumbers="false"]) { --ophx-caption-display: none; }
section:is([data-autonumbers="true"], [autonumbers="true"], [autonumbers=""]) { --ophx-caption-display: inline; }
table > caption::before, dl > caption::before { display: var(--ophx-caption-display, inline); counter-increment: ophx-table; content: "Таблица " counter(ophx-table, decimal) ". "; }
figure > figcaption::before { display: var(--ophx-caption-display, none); counter-increment: ophx-figure; content: "Рисунок " counter(ophx-figure, decimal) ". "; }
/* end ophx-captions */
`
  instance.setContent('<dl><caption>Термины</caption><dt>A</dt><dd>B</dd></dl>', { styles: { 'old.css': css } })
  expect(glossary.value).toBe('decimal')
  style(glossary, 'upper-roman')
  instance.undo()
  expect(glossary.value).toBe('decimal')
  instance.redo()
  expect(instance.editor.view.dom.dataset.glossaryStyle).toBe('ru-upper-roman')
  const saved = await instance.loadOphx(await instance.saveOphx())
  expect(saved.styles['old.css']).not.toContain('table > caption::before, dl > caption::before')
  expect(glossary.value).toBe('upper-roman')
  expect(tableSelect.value).toBe('decimal')
})

it('keeps empty and formatted dlcaption elements in native HTML without layout workarounds', async () => {
  const pair = '<dt>A</dt><dd>B</dd></dl>'
  create('<dl>' + pair + '<dl><dlcaption></dlcaption>' + pair +
    '<section><dl><caption>Длинное <strong>название</strong> глоссария</caption>' + pair + '</section>')
  style(document.querySelector<HTMLSelectElement>('select[name=glossaryStyle]')!, 'upper-roman')
  const file = await instance.saveOphx()
  const html = await readZipEntryText(file, 'document.html')
  const css = await readZipEntryText(file, 'default.css')
  expect(css).toContain('dl > dlcaption::before')
  expect(css).not.toContain('ophx-browser-glossaries')
  expect(html).toContain('<dlcaption></dlcaption>')
  expect(css).not.toContain('body > dl:nth-of-type(1)')
  expect(css).not.toContain('название')
  expect(html).toContain('<dlcaption>Длинное <strong>название</strong> глоссария</dlcaption>')
  await instance.loadOphx(file)
  const next = await readZipEntryText(await instance.saveOphx(), 'default.css')
  expect(next).toBe(css)
})

it.each([
  ['figcaption', '<figure><figcaption>Title</figcaption></figure>'],
  ['dlcaption', '<dl><dlcaption>Title</dlcaption><dt>A</dt><dd>B</dd></dl>'],
])('removes an emptied %s only after leaving it', (tag, html) => {
  create('<p>Before</p>' + html + '<p>After</p>')
  const editor = instance.editor
  const caption = editor.view.dom.querySelector(tag)!
  const start = editor.view.posAtDOM(caption.querySelector('span')!, 0)
  editor.commands.setTextSelection({ from: start, to: start + 5 })
  editor.commands.deleteSelection()
  expect(editor.getHTML()).toContain(`<${tag}></${tag}>`)
  editor.commands.setTextSelection(1)
  expect(editor.getHTML()).not.toContain(`<${tag}>`)
})

it.each([
  ['figcaption', '<figure><figcaption></figcaption></figure>'],
  ['dlcaption', '<dl><dlcaption></dlcaption><dt>A</dt><dd>B</dd></dl>'],
])('removes a blank %s on editor blur', (tag, html) => {
  create('<p>Before</p>' + html)
  const editor = instance.editor
  const field = editor.view.dom.querySelector(tag + ' > span')!
  editor.commands.setTextSelection(editor.view.posAtDOM(field, 0))
  editor.view.dom.dispatchEvent(new FocusEvent('blur'))
  expect(editor.getHTML()).not.toContain(`<${tag}>`)
})

it('preserves title marks when importing English labels and exports plain caption CSS', async () => {
  create('<figure><figcaption>Figure.&nbsp;<em>Map</em></figcaption></figure>' +
    '<dl><dlcaption>Glossary. <strong>Terms</strong></dlcaption><dt>A</dt><dd>B</dd></dl>')
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.html).toContain('<figcaption><em>Map</em></figcaption>')
  expect(saved.html).toContain('<dlcaption><strong>Terms</strong></dlcaption>')
  expect(saved.styles['default.css']).toContain('figcaption::before { content: "Figure. "; }')
  expect(saved.styles['default.css']).toContain('dlcaption::before { content: "Glossary. "; }')
})
