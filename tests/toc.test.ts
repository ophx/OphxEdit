import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'

const contents = `<section data-type="toc">
  <h2>Оглавление</h2>
  <h3>Содержание</h3>
  <ul data-type="table-of-contents">
    <li><a href="#intro" title="Переход" rel="bookmark" target="_self">Введение</a>
      <ul><li><a href="#nested">Детали</a></li></ul>
    </li>
    <li><a href="#end">Итог</a></li>
  </ul>
  <h3>Таблицы</h3>
  <ul data-type="list-of-tables"><li><a href="#data">Данные</a></li></ul>
  <h3>Рисунки</h3>
  <ul data-type="list-of-figures"><li><a href="#scheme">Схема</a></li></ul>
</section>`

let instance: OphxEditor
function create(content = '<p></p>') {
  const panel = document.body.appendChild(document.createElement('div'))
  const toolbar = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, toolbar, panel, content, locale: 'ru', editableStorageKey: null })
  return instance.editor.view.dom
}
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

it('round trips the three types of contents lists and nested links without paragraphs', async () => {
  create()
  await instance.loadOphx(await exportOphx(contents, { specVersion: '0.4.7' }))
  for (let i = 0; i < 2; i++) {
    const file = await instance.saveOphx()
    const { html } = await importOphx(file)
    const section = new DOMParser().parseFromString(html, 'text/html').querySelector('section')!
    expect(Array.from(section.querySelectorAll('ul[data-type]'), list => list.getAttribute('data-type')))
      .toEqual(['table-of-contents', 'list-of-tables', 'list-of-figures'])
    expect(section.querySelector('li > p')).toBeNull()
    expect(section.querySelectorAll('li > a')).toHaveLength(5)
    expect(section.querySelector('li > a + ul:not([data-type]) > li > a')?.textContent).toBe('Детали')
    const first = section.querySelector('a')!
    expect([first.getAttribute('href'), first.title, first.rel, first.target]).toEqual(['#intro', 'Переход', 'bookmark', '_self'])
    await instance.loadOphx(file)
  }
})

it('skips contents headings in numbering and follows links to the original target', () => {
  const root = create('<h2>Начало</h2>' + contents + '<h3 id="nested">Детали</h3><h2>Итог</h2>')
  expect(Array.from(root.querySelectorAll('[data-heading-number]'), el => el.getAttribute('data-heading-number')))
    .toEqual(['1.', '1.1', '2.'])
  const target = root.querySelector<HTMLElement>('#nested')!
  target.scrollIntoView = vi.fn()
  root.querySelector<HTMLAnchorElement>('a[href="#nested"]')!.click()
  expect(target.scrollIntoView).toHaveBeenCalledWith({ block: 'start', inline: 'nearest' })
  expect(instance.editor.state.selection.empty).toBe(true)
  expect(instance.editor.state.selection.$from.parent.textContent).toBe('Детали')
})

it('normalizes older paragraph wrappers only inside a contents list', () => {
  const item = '<li><p><a href="#intro">Введение</a></p></li>'
  const root = create('<section data-type="toc"><h2>Разделы</h2><ul data-type="table-of-contents">' +
    item + '</ul></section><ul>' + item + '</ul>')
  expect(root.querySelector('section li > a')?.textContent).toBe('Введение')
  expect(root.querySelector(':scope > ul li > p > a')?.textContent).toBe('Введение')
})

it('inserts a nested outline after the current block and undoes generated ids with it', async () => {
  create('<h1>Title</h1><p>Start</p><h2>A</h2><h4 id="ophx-section-1"><strong>B</strong></h4><section data-include-toc="false"><h3>Hidden</h3></section><h2>A</h2>')
  const editor = instance.editor
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect(0, 0, 1, 18))
  editor.commands.setTextSelection(11)
  const before = editor.getHTML()
  const button = document.querySelector<HTMLButtonElement>('[data-action="toc"]')!
  button.click()
  const generated = editor.getHTML()
  const doc = new DOMParser().parseFromString(generated, 'text/html')
  const section = doc.querySelector('p + section[data-type="toc"]')!
  expect(section.querySelector('h2')?.textContent).toBe('Оглавление')
  expect(section.querySelector('h3')?.textContent).toBe('Содержание')
  expect(section.querySelector('li > ul > li > a')?.innerHTML).toBe('B')
  const links = Array.from(section.querySelectorAll('a'))
  expect(links.map(a => a.textContent)).toEqual(['A', 'B', 'A'])
  expect(new Set(links.map(a => a.hash)).size).toBe(3)
  expect(links[1].hash).toBe('#ophx-section-1')
  for (const a of links) expect(doc.querySelector(a.hash)?.textContent).toBe(a.textContent)
  button.click()
  expect(editor.getHTML()).toBe(generated)
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
  editor.commands.redo()
  expect(editor.getHTML()).toBe(generated)
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(editor.getHTML()).toBe(generated)
})

it('excludes captioned glossaries from the table list in document order', async () => {
  create(`<p>Intro</p>
    <table id="data"><caption>Данные</caption><tr><td>A</td></tr></table>
    <figure><figcaption>Схема <em>сети</em></figcaption><img src="https://example.org/diagram.png"></figure>
    <dl><caption>Термины</caption><dt>A</dt><dd>B</dd></dl>
    <section data-include-toc="false">
      <dl><caption>Скрыто</caption><dt>X</dt><dd>Y</dd></dl>
      <section data-include-toc="true"><table><caption>Итоги</caption><tr><td>B</td></tr></table></section>
    </section>
    <figure><img src="https://example.org/other.png"><figcaption>Детали</figcaption></figure>
    <figure><figcaption> </figcaption></figure>
    <table><tr><td>Без подписи</td></tr></table>`)
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  const { html } = await importOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const toc = doc.querySelector('section[data-type="toc"]')!
  expect(Array.from(toc.querySelectorAll('h3'), h => h.textContent)).toEqual(['Перечень таблиц', 'Перечень рисунков', 'Перечень глоссариев'])
  const tables = Array.from(toc.querySelectorAll<HTMLAnchorElement>('ul[data-type="list-of-tables"] a'))
  const figures = Array.from(toc.querySelectorAll<HTMLAnchorElement>('ul[data-type="list-of-figures"] a'))
  const glossaries = Array.from(toc.querySelectorAll<HTMLAnchorElement>('ul[data-type="list-of-glossaries"] a'))
  expect(glossaries.map(a => a.textContent)).toEqual(['Термины'])
  expect(doc.querySelector(glossaries[0].hash)?.localName).toBe('dl')
  expect(tables.map(a => a.textContent)).toEqual(['Данные', 'Итоги'])
  expect(tables[0].hash).toBe('#data')
  expect(figures.map(a => a.textContent)).toEqual(['Схема сети', 'Детали'])
  expect([...tables, ...figures].map(a => doc.querySelector(a.hash)?.localName))
    .toEqual(['table', 'table', 'figure', 'figure'])
})

it('refreshes imported contents in place, retaining titles and link attributes in one undo step', () => {
  const root = create(contents.replace('Оглавление', 'Путеводитель').replace('Содержание', 'Главы') +
    '<h2 id="intro">Обзор</h2><h3>Новое</h3><table id="data"><caption>Цены</caption><tr><td>A</td></tr></table>')
  const editor = instance.editor
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect(0, 0, 1, 18))
  const before = editor.getHTML()
  const button = document.querySelector<HTMLButtonElement>('[data-action="toc"]')!
  button.click()
  expect(Array.from(root.querySelectorAll('section h2, section h3'), h => h.textContent))
    .toEqual(['Путеводитель', 'Главы', 'Таблицы'])
  expect(Array.from(root.querySelectorAll('section a'), a => a.textContent)).toEqual(['Обзор', 'Новое', 'Цены'])
  expect(root.querySelector('a[href="#intro"]')?.getAttribute('title')).toBe('Переход')
  expect(editor.state.selection.$from.parent.textContent).toBe('Путеводитель')
  const updated = editor.state.doc
  button.click()
  expect(editor.state.doc).toBe(updated)
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
})

it.each(['', '<p>Дальше</p>'])('exits the contents heading on Enter with following block %s', suffix => {
  const root = create(contents + suffix)
  const editor = instance.editor
  editor.commands.setTextSelection(4)
  root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(editor.state.selection.$from.parentOffset).toBe(0)
  expect(root.querySelector('section h2')?.textContent).toBe('Оглавление')
  expect(root.querySelectorAll(':scope > p')).toHaveLength(1)
})

it('navigates on the first mouse press in contents without a toolbar and does not jump twice', () => {
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, content: contents + '<h3 id="nested">Детали</h3>', editableStorageKey: null })
  const target = element.querySelector<HTMLElement>('#nested')!
  target.scrollIntoView = vi.fn()
  const link = element.querySelector<HTMLAnchorElement>('a[href="#nested"]')!
  const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })
  link.dispatchEvent(press)
  expect(press.defaultPrevented).toBe(true)
  expect(instance.editor.state.selection.$from.parent.textContent).toBe('Детали')
  expect(target.scrollIntoView).toHaveBeenCalledTimes(1)
  link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  expect(target.scrollIntoView).toHaveBeenCalledTimes(1)
  instance.setMode('view')
  link.click()
  expect(target.scrollIntoView).toHaveBeenCalledTimes(2)
})

it('keeps contents links stable on hover before a mouse press', async () => {
  const root = create(contents + '<h3 id="nested">Детали</h3>')
  for (const link of root.querySelectorAll('section a')) {
    const title = link.getAttribute('title')
    link.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }))
    await Promise.resolve()
    expect(link.getAttribute('title')).toBe(title)
    expect(link.isConnected).toBe(true)
  }
  const link = root.querySelector('a[href="#nested"]')!
  link.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  expect(instance.editor.state.selection.$from.parent.textContent).toBe('Детали')
})

it('applies display rules only to outline groups and preserves hidden links across export', async () => {
  const root = create()
  const styles = {
    'minimal.css': `
      section[data-type="toc"] > ul[data-type="list-of-tables"],
      section[data-type="toc"] > h3:has(+ ul[data-type="list-of-tables"]) { display: none }
      ul[data-type="list-of-figures"] { display: none }
      p, ul:not([data-type]) { display: none }
    `,
    'full.css': 'body { color: black }',
  }
  instance.setContent(contents + '<p>Visible</p><ul><li><p>Item</p></li></ul>', { styles })
  const display = (selector: string) => getComputedStyle(root.querySelector(selector)!).display
  const tables = '[data-type="list-of-tables"]'
  const figures = '[data-type="list-of-figures"]'
  expect(display(tables)).toBe('none')
  expect(display(figures)).toBe('none')
  expect(display('h3:has(+ ' + tables + ')')).toBe('none')
  expect(display('[data-type="table-of-contents"]')).not.toBe('none')
  expect(display('p')).not.toBe('none')
  expect(display('ul:not([data-type])')).not.toBe('none')
  const saved = await instance.saveOphx()
  const select = document.querySelector<HTMLSelectElement>('select[name=stylesheet]')!
  select.value = 'full.css'
  select.dispatchEvent(new Event('change'))
  expect(display(tables)).not.toBe('none')
  expect(display(figures)).not.toBe('none')
  await instance.loadOphx(saved)
  expect(display(tables)).toBe('none')
  expect(root.querySelector(tables + ' a')?.getAttribute('href')).toBe('#data')
})

it('normalizes legacy contents HTML to a single unnumbered section', () => {
  const root = create(contents.replace('<section ', '<nav ').replace('</section>', '</nav>'))
  expect(instance.editor.getHTML()).not.toContain('<nav')
  expect(root.querySelectorAll('section[data-type="toc"]')).toHaveLength(1)
  expect(root.querySelectorAll('section > ul[data-type]')).toHaveLength(3)
  expect(root.querySelector('section [data-heading-number]')).toBeNull()
})

it('inserts after the current paragraph inside the innermost section and refreshes there', async () => {
  const root = create('<section><h2>A</h2><section><h3>B</h3><p>First</p><p>Last</p></section></section>')
  const editor = instance.editor
  editor.commands.setTextSelection(11)
  expect(editor.state.selection.$from.parent.textContent).toBe('First')
  const insert = document.querySelector<HTMLButtonElement>('[data-action="toc"]')!
  insert.click()
  const check = () => {
    expect(root.querySelectorAll('section[data-type="toc"]')).toHaveLength(1)
    expect(root.querySelector('section > section > p + section[data-type="toc"] + p')?.textContent).toBe('Last')
    expect(root.querySelector('p')?.textContent).toBe('First')
  }
  check()
  editor.commands.setTextSelection(2)
  insert.click()
  check()
  expect(editor.state.selection.$from.parent.textContent).toBe('Оглавление')
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  check()
})

it('keeps only the first outline on creation, insertion and archive import, preserving notes', async () => {
  const extra = contents.replace('Оглавление', 'Копия').replace('</section>', '<p>Заметка</p></section>')
  const source = contents + '<h2>Раздел</h2>' + extra + contents
  const root = create(source)
  function check() {
    expect(root.querySelectorAll('section[data-type="toc"]')).toHaveLength(1)
    expect(root.querySelector('section h2')?.textContent).toBe('Оглавление')
    expect(root.querySelector('h2 + p')?.textContent).toBe('Заметка')
    expect(root.querySelectorAll('ul[data-type]')).toHaveLength(3)
  }
  check()
  instance.editor.commands.insertContentAt(instance.editor.state.doc.content.size, contents)
  check()
  await instance.loadOphx(await exportOphx(source, { specVersion: '0.4.7' }))
  check()
  await instance.loadOphx(await instance.saveOphx())
  check()
})

it('removes the entire contents section when its visible text is deleted and restores it on undo', () => {
  const root = create('<p>Before</p>' + contents + '<p>After</p>')
  const editor = instance.editor
  const before = editor.getHTML()
  const title = root.querySelector('h2 .ophx-heading__content')!
  const last = root.querySelector('a[href="#scheme"]')!
  editor.commands.setTextSelection({
    from: editor.view.posAtDOM(title, 0),
    to: editor.view.posAtDOM(last, last.childNodes.length),
  })
  editor.commands.deleteSelection()
  expect(editor.getHTML()).toBe('<p>Before</p><p>After</p>')
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
})

it('keeps the outline when only the title is deleted', () => {
  const root = create(contents)
  const editor = instance.editor
  editor.commands.setTextSelection({ from: 2, to: 2 + 'Оглавление'.length })
  editor.commands.deleteSelection()
  expect(root.querySelectorAll('section[data-type="toc"] > ul')).toHaveLength(3)
})

it('leaves an editable paragraph after clearing a sole contents title', () => {
  create('<section data-type="toc"><h2>Оглавление</h2></section>')
  const editor = instance.editor
  editor.commands.setTextSelection({ from: 2, to: 2 + 'Оглавление'.length })
  editor.commands.deleteSelection()
  expect(editor.getHTML()).toBe('<p></p>')
  editor.commands.insertContent('Текст')
  expect(editor.getHTML()).toBe('<p>Текст</p>')
})

it('keeps old glossary links in table lists until manual refresh', async () => {
  create()
  const glossary = '<dl id="terms"><caption>Термины</caption><dt>A</dt><dd>B</dd></dl>'
  const link = '<li><a href="#terms">Термины</a></li>'
  const mixed = contents.replace('<li><a href="#data">', link + '<li><a href="#data">')
  await instance.loadOphx(await exportOphx(mixed + glossary + '<p><a href="#terms">Словарь</a></p>'))
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.html).toContain('href="#data"')
  expect(saved.html).toContain('href="#terms">Словарь')
  expect(saved.html).toContain('href="#terms">Термины')
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(instance.getHTML()).not.toContain('list-of-tables')
  expect(instance.getHTML()).toContain('list-of-glossaries')
})

it('refreshes an old outline with one glossary list and follows its links after reload', async () => {
  const root = create(contents.replace('#data', '#terms') +
    '<dl id="terms"><caption>Словарь</caption><dt>A</dt><dd>B</dd></dl>' +
    '<dl><dt>C</dt><dd>D</dd></dl>')
  const editor = instance.editor
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect(0, 0, 1, 18))
  const refresh = document.querySelector<HTMLButtonElement>('[data-action="toc"]')!
  refresh.click()
  refresh.click()
  await instance.loadOphx(await instance.saveOphx())
  expect(root.querySelector('[data-type="list-of-tables"]')).toBeNull()
  const links = root.querySelectorAll<HTMLAnchorElement>('[data-type="list-of-glossaries"] a')
  expect(links).toHaveLength(1)
  expect(links[0].textContent).toBe('Словарь')
  links[0].click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxGlossaryCaption')
})

it('keeps section numbers before links without page suffixes across reloads', async () => {
  create('<p>Start</p><h2 id="intro">Введение</h2><h3 id="part">Детали</h3>')
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  let file = await instance.saveOphx()
  for (let i = 0; i < 2; i++) {
    const saved = await instance.loadOphx(file)
    expect(saved.html).toContain('<li>1. <a href="#intro">Введение</a><ul>')
    expect(saved.html).toContain('<li>1.1 <a href="#part">Детали</a></li>')
    expect(saved.styles['default.css']).not.toContain('ophx-toc-numbers')
    const live = instance.editor.view.dom.querySelector('section[data-type="toc"] li')!
    expect(live.firstChild?.nodeValue).toBe('1. ')
    expect(live.querySelector('a')?.nextSibling?.nodeName).toBe('UL')
    expect(live.outerHTML).toBe(new DOMParser().parseFromString(saved.html, 'text/html').querySelector('li')!.outerHTML)
    expect(document.querySelector('[data-ophx-toc-style]')).toBeNull()
    expect(instance.getHTML()).toContain('Введение</a><ul>')
    file = await instance.saveOphx()
  }
})

it('keeps stored section numbers until refresh and drops obsolete page suffixes', async () => {
  create()
  const styles = { 'a.css': 'h2 { color: red }', 'b.css': 'dl > caption { color: blue }' }
  const html = '<section data-type="toc"><ul data-type="table-of-contents">' +
    '<li>99. <a href="#intro">Intro</a>.....12</li></ul></section>' +
    '<section data-autonumbers="true"><h2 id="intro">Intro</h2></section>'
  instance.setContent(html, { styles })
  const before = instance.getHTML()
  expect(before).toContain('<li>99. <a href="#intro">Intro</a></li>')
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.html).toContain('Intro</a></li>')
  expect(saved.styles).toEqual(styles)
  expect(instance.getHTML()).toBe(before)
  await instance.loadOphx(await instance.saveOphx())
  expect(instance.getHTML()).toContain('99. <a href="#intro">Intro</a>')
  document.querySelector<HTMLButtonElement>('[data-action="toc"]')!.click()
  expect(instance.getHTML()).toContain('1. <a href="#intro">Intro</a>')
})

it('keeps titles and membership through edits and save until the user refreshes', async () => {
  const root = create('<p>Start</p><h2 id="intro">Intro</h2>')
  vi.spyOn(instance.editor.view, "coordsAtPos").mockReturnValue(new DOMRect(0, 0, 1, 18))
  const refresh = document.querySelector<HTMLButtonElement>('[data-action="toc"]')!
  refresh.click()
  const outline = () => root.querySelector('section[data-type="toc"] > ul')!.innerHTML
  const snapshot = outline()
  const editor = instance.editor
  const pos = editor.view.posAtDOM(root.querySelector('#intro')!, 0)
  editor.view.dispatch(editor.state.tr.insertText('New title', pos, pos + 5))
  editor.commands.insertContentAt(editor.state.doc.content.size, '<h2>Next</h2>')
  expect(outline()).toBe(snapshot)
  await instance.loadOphx(await instance.saveOphx())
  expect(outline()).toBe(snapshot)
  refresh.click()
  expect(Array.from(root.querySelectorAll('section[data-type="toc"] a'), a => a.textContent))
    .toEqual(['New title', 'Next'])
  instance.undo()
  expect(outline()).toBe(snapshot)
})

it('round trips numbers as text and links as marks in current JSON', () => {
  create('<section data-type="toc"><ul data-type="table-of-contents">' +
    '<li>2.3 <a href="#intro">Intro</a></li></ul></section>')
  const json = instance.getJSON()
  const item = json.content![0].content![0].content![0]
  expect(item.attrs?.prefix).toBeUndefined()
  expect(item.content).toMatchObject([{ type: 'ophxTocLine', content: [
    { type: 'text', text: '2.3 ' },
    { type: 'text', text: 'Intro', marks: [{ type: 'ophxTocLink', attrs: { href: '#intro' } }] },
  ] }])
  instance.setContent(json)
  expect(instance.getHTML()).toContain('<li>2.3 <a href="#intro">Intro</a></li>')
})
