import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { exportOphx, importOphx, readOphxMetadata } from '../src/editor/ophx-archive.js'

const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<metadata><!--note-->' +
  '<meta property="x" id="a" type="tel">123</meta><meta refines="#a" property="label" lang="ru">Телефон</meta>' +
  '<meta property="x" xml:lang="en">Other</meta><custom/></metadata>'
let instance: OphxEditor
let panel: HTMLElement
function create() {
  const element = document.body.appendChild(document.createElement('div'))
  panel = document.body.appendChild(document.createElement('aside'))
  instance = new OphxEditor({ element, panel, locale: 'ru', editableStorageKey: null })
  panel.querySelector<HTMLButtonElement>('[data-tab="props"]')!.click()
}
async function load(metaXml = xml) {
  const file = await exportOphx('<p>Text</p>', { specVersion: '0.4.7', title: 'Отчёт', metaXml })
  Object.defineProperty(file, 'name', { value: 'sample.ophx' })
  await instance.loadOphx(file)
}
function forms() {
  return panel.querySelectorAll<HTMLFormElement>('.ophx-panel__properties form')
}
function title() {
  return panel.querySelector<HTMLInputElement>('input[name=title]')!
}
function edit(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  field.value = value
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
async function saved() {
  return importOphx(await instance.saveOphx())
}
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
})

it('refreshes after load, keeps statistics and leaves untouched XML byte-identical', async () => {
  create()
  await load()
  expect(panel.textContent).toContain('sample.ophx')
  expect(panel.textContent).toContain('0.4.7')
  expect(title().value).toBe('Отчёт')
  const stats = panel.querySelector('.ophx-panel__stats')!
  const heading = panel.querySelector('.ophx-panel__properties strong')!
  expect(stats.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(forms()).toHaveLength(3)
  expect(instance.isDirty).toBe(false)
  const change = vi.fn()
  instance.on('change', change)
  edit(title(), 'A & B')
  expect(instance.isDirty).toBe(true)
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ origin: 'user', dirty: true }))
  expect(await saved()).toMatchObject({ title: 'A & B', metaXml: xml })
})

it('edits one repeated property and retains attributes, comments, labels and extensions', async () => {
  create()
  await load()
  edit(forms()[1].querySelector('input')!, 'other')
  edit(forms()[1].querySelector('textarea')!, '<Text> & value')
  const result = (await saved()).metaXml!
  expect(result).toContain('<!--note-->')
  expect(result).toContain('<custom/>')
  expect(readOphxMetadata(result)).toMatchObject([
    { property: 'x', value: '123', attributes: { type: 'tel', id: 'a' } },
    { property: 'label', attributes: { refines: '#a' } },
    { property: 'other', value: '<Text> & value', attributes: { 'xml:lang': 'en' } },
  ])
})

it('adds a property and deletes only the selected entry and its dependent labels', async () => {
  create()
  await load()
  const add = forms()[2]
  edit(add.querySelector('input')!, 'label')
  expect(add.checkValidity()).toBe(false)
  edit(add.querySelector('input')!, 'Регион')
  edit(add.querySelector('textarea')!, 'Москва')
  add.requestSubmit()
  forms()[0].querySelector('button')!.click()
  const result = await saved()
  expect(readOphxMetadata(result.metaXml!)).toMatchObject([
    { property: 'x', value: 'Other' }, { property: 'Регион', value: 'Москва' },
  ])
})

it('resets the panel for new content and prevents editing in view and fill modes', async () => {
  create()
  await load()
  for (const mode of ['view', 'fill'] as const) {
    instance.setMode(mode)
    expect(title().readOnly).toBe(true)
    expect(forms()[0].querySelector('textarea')?.readOnly).toBe(true)
    expect(forms()[0].querySelector('button')).toBeNull()
  }
  instance.setMode('edit')
  instance.setContent('<p>New</p>')
  expect(forms()).toHaveLength(1)
  expect(title().value).toBe('')
  expect(panel.textContent).not.toContain('sample.ophx')
  expect(await saved()).toMatchObject({ specVersion: '0.4.7', metaXml: '<metadata/>' })
})

it('creates metadata for a new document and honors explicit export overrides', async () => {
  create()
  const add = forms()[0]
  edit(add.querySelector('input')!, 'author')
  edit(add.querySelector('textarea')!, 'Иван')
  add.requestSubmit()
  expect(readOphxMetadata((await saved()).metaXml!)).toMatchObject([{ property: 'author', value: 'Иван' }])
  const file = await instance.saveOphx({ specVersion: '0.4.7', metaXml: '<metadata/>', title: 'Override' })
  expect(await importOphx(file)).toMatchObject({ title: 'Override', metaXml: '<metadata/>' })
  expect((await saved()).metaXml).toContain('Иван')
})

it('preserves structured values while another property changes', async () => {
  create()
  await load('<metadata><meta property="x"><custom>Value</custom></meta><meta property="y">Test</meta></metadata>')
  expect(forms()[0].querySelector('textarea')?.readOnly).toBe(true)
  edit(forms()[1].querySelector('textarea')!, 'Modified')
  expect((await saved()).metaXml).toContain('<custom>Value</custom>')
})
