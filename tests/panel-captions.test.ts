import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { importOphx } from '../src/editor/ophx-archive.js'

const table = '<table><caption>Стоимость <strong>услуг</strong></caption><tbody><tr><td>A</td></tr></tbody></table>'
const figure = '<figure><figcaption>Схема <em>сети</em></figcaption></figure>'
let instance: OphxEditor
let panel: HTMLElement
function create(content: string) {
  panel = document.body.appendChild(document.createElement('aside'))
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, panel, locale: 'ru', content, editableStorageKey: null })
  return instance.editor
}
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

function items(kind: string) {
  return Array.from(panel.querySelectorAll<HTMLButtonElement>(`details[data-kind="${kind}"] button`))
}
function style(value: string, name = 'captionStyle') {
  const select = panel.querySelector<HTMLSelectElement>('[data-pane="style"] select[name="' + name + '"]')!
  select.value = value
  select.dispatchEvent(new Event('change'))
}

it('lists only captioned objects even without headings and follows the document style', () => {
  create(table + figure + '<table><tbody><tr><td>B</td></tr></tbody></table><figure><p>Text</p></figure>' + table)
  expect(panel.querySelector('[data-pane="structure"] .ophx-panel__empty')).toBeNull()
  expect(items('table').map(item => item.textContent)).toEqual(['Стоимость услуг', 'Стоимость услуг'])
  style('upper-roman')
  expect(items('table').map(item => item.textContent)).toEqual(['Таблица I. Стоимость услуг', 'Таблица II. Стоимость услуг'])
  expect(items('figure')[0].textContent).toBe('Схема сети')
  style('upper-roman', 'figureStyle')
  expect(items('figure')[0].textContent).toBe('Рисунок I. Схема сети')
  style('decimal')
  expect(items('table')[1].textContent).toBe('Таблица 2. Стоимость услуг')
})

it('counts hidden captions but skips unnumbered sections, including after reload', async () => {
  create('<section data-include-toc="false">' + table + '</section>' +
    '<section data-autonumbers="false">' + table +
    '<section data-autonumbers="true">' + table + '</section></section>')
  style('decimal')
  const labels = () => items('table').map(item => item.textContent)
  expect(labels()).toEqual(['Стоимость услуг', 'Таблица 2. Стоимость услуг'])
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(labels()).toEqual(['Стоимость услуг', 'Таблица 2. Стоимость услуг'])
})

it('preserves section-only numbering without enabling document numbering', async () => {
  create(figure + '<section data-autonumbers="true">' + figure + '</section>')
  const file = await instance.saveOphx({ specVersion: '0.4.7' })
  const archive = await importOphx(file)
  expect(archive.styles[archive.activeStylesheet!]).toContain('display: var(--ophx-caption-display, none)')
  await instance.loadOphx(file)
  expect(instance.editor.state.doc.attrs.captionStyle).toBeNull()
  expect(items('figure').map(item => item.textContent)).toEqual(['Схема сети', 'Рисунок 1. Схема сети'])
})

it('scrolls to the chosen object in view mode without changing the document', () => {
  const editor = create(table + figure + table)
  instance.setMode('view')
  const target = editor.view.dom.querySelectorAll<HTMLElement>('.tableWrapper')[1]
  target.scrollIntoView = vi.fn()
  items('table')[1].click()
  expect(target.scrollIntoView).toHaveBeenCalledWith({ block: 'start', inline: 'nearest' })
  expect(document.activeElement).toBe(target)
  expect(editor.state.selection.empty).toBe(true)
  expect(editor.state.selection.$from.parent.textContent).toBe('A')
  expect(instance.isDirty).toBe(false)
})

it('updates after editing a caption and removes obsolete lists', () => {
  const editor = create(table)
  editor.view.dispatch(editor.state.tr.setNodeAttribute(0, 'caption', 'Итог'))
  expect(items('table')[0].textContent).toBe('Итог')
  instance.setContent('<p>Text</p>')
  expect(panel.querySelector('details')).toBeNull()
})

it('leaves custom CSS untouched when a numbered section contains no captions', async () => {
  create('<section data-autonumbers="true"><h2>Title</h2></section>')
  const styles = { 'custom.css': 'body { color: black; }' }
  const file = await instance.saveOphx({ specVersion: '0.4.7', styles })
  expect((await importOphx(file)).styles).toEqual(styles)
})

const glossary = '<dl><caption>Словарь <em>терминов</em></caption><dt>A</dt><dd>B</dd></dl>'

it('excludes glossary captions from tables and keeps terms in their own tab', async () => {
  const editor = create(table + '<dl><dt>A</dt><dd>B</dd></dl>' + glossary + figure + table)
  style('upper-roman')
  const labels = () => items('table').map(item => item.textContent)
  expect(labels()).toHaveLength(2)
  style('decimal', 'glossaryStyle')
  expect(labels()).toEqual(['Таблица I. Стоимость услуг', 'Таблица II. Стоимость услуг'])
  expect(items('figure')[0].textContent).toBe('Схема сети')
  style('upper-roman', 'figureStyle')
  expect(items('figure')[0].textContent).toBe('Рисунок I. Схема сети')
  expect(items('glossary').map(item => item.textContent)).toEqual(['Глоссарий 1. Словарь терминов'])
  const file = await instance.saveOphx()
  const restored = await instance.loadOphx(file)
  expect(items('glossary').map(item => item.textContent)).toEqual(['Глоссарий 1. Словарь терминов'])
  expect(labels()).toEqual(['Таблица I. Стоимость услуг', 'Таблица II. Стоимость услуг'])
  items('glossary')[0].click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxGlossaryCaption')
  panel.querySelector<HTMLButtonElement>('[data-tab="glossary"]')!.click()
  const terms = panel.querySelectorAll<HTMLElement>('[data-pane="glossary"] button strong')
  expect(terms).toHaveLength(2)
  terms[1].click()
  expect(editor.state.selection.$from.parent.type.name).toBe('ophxTerm')
  expect(restored.styles[restored.activeStylesheet!]).toContain('dl > dlcaption::before')
  expect((await importOphx(await instance.saveOphx())).styles).toEqual(restored.styles)
})

it('applies section numbering and outline flags to glossaries without a global style', async () => {
  create('<section data-autonumbers="true"><section data-include-toc="false">' + glossary +
    '</section>' + glossary + '</section>')
  expect(items('table')).toHaveLength(0)
  expect(items('glossary').map(item => item.textContent)).toEqual(['Глоссарий 2. Словарь терминов'])
  const saved = await importOphx(await instance.saveOphx())
  expect(saved.styles[saved.activeStylesheet!]).toContain('dl > dlcaption::before')
  expect(saved.styles[saved.activeStylesheet!]).toContain('display: var(--ophx-caption-display, none)')
})

it('round trips independent table and figure formats and keeps table numbers when figures are disabled', async () => {
  const editor = create(table + figure + table + figure)
  style('decimal')
  style('upper-roman', 'figureStyle')
  const saved = await instance.loadOphx(await instance.saveOphx())
  expect(saved.styles['default.css']).toContain('counter(ophx-figure, upper-roman)')
  expect(saved.styles['default.css']).toContain('counter(ophx-table, decimal)')
  expect(items('table')[1].textContent).toBe('Таблица 2. Стоимость услуг')
  expect(items('figure')[1].textContent).toBe('Рисунок II. Схема сети')
  style('', 'figureStyle')
  expect(editor.view.dom.dataset.figureStyle).toBe('none')
  expect(items('table')[1].textContent).toBe('Таблица 2. Стоимость услуг')
  editor.commands.undo()
  expect(editor.view.dom.dataset.figureStyle).toBe('ru-upper-roman')
  style('')
  await instance.loadOphx(await instance.saveOphx())
  expect(items('table')[0].textContent).toBe('Стоимость услуг')
  expect(items('figure')[1].textContent).toBe('Рисунок II. Схема сети')
})

it('removes and restores the figure prefix without losing inline formatting', () => {
  const editor = create('<figure><figcaption>Рисунок. <em>Схема</em></figcaption></figure>')
  style('decimal', 'figureStyle')
  expect(editor.getHTML()).toContain('<figcaption><em>Схема</em></figcaption>')
  style('', 'figureStyle')
  expect(editor.getHTML()).toContain('<figcaption>Рисунок. <em>Схема</em></figcaption>')
})

it('keeps the figure label when disabling numbering after reopening an archive', async () => {
  const editor = create(figure + '<section data-autonumbers="false">' + figure + '</section>')
  style('upper-roman', 'figureStyle')
  await instance.loadOphx(await instance.saveOphx())
  style('', 'figureStyle')
  expect(editor.getHTML()).toContain('<figcaption>Рисунок. Схема <em>сети</em></figcaption>')
  expect(items('figure').map(item => item.textContent)).toEqual(['Рисунок. Схема сети', 'Схема сети'])
  style('decimal', 'figureStyle')
  expect(items('figure')[0].textContent).toBe('Рисунок 1. Схема сети')
})

it('omits the attributes tab and pane in both sidebar states', () => {
  create('<p>Text</p>')
  for (const collapsed of ['false', 'true']) {
    expect(panel.dataset.collapsed).toBe(collapsed)
    expect(panel.querySelector('[data-tab="attributes"], [data-pane="attributes"]')).toBeNull()
    expect(Array.from(panel.querySelectorAll<HTMLElement>('[data-tab]'), tab => tab.dataset.tab))
      .toEqual(['structure', 'props', 'style', 'glossary', 'keys'])
    panel.querySelector<HTMLButtonElement>('.ophx-panel__toggle')!.click()
  }
})
