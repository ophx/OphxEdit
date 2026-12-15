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
  const toolbar = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, toolbar, content, locale: 'ru', editableStorageKey: null })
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
  editor.commands.setTextSelection(9)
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
