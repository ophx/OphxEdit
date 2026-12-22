import { afterEach, describe, expect, it } from 'vitest'
import { importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, toOphxFile } from './helpers/zip.js'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="0.2.0"/>'

function fieldHtml(body: string, bodyAttrs = ''): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doc</title></head><body${bodyAttrs}>${body}</body></html>`
}

function ophx20(html: string) {
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: MANIFEST },
    { name: 'document.html', content: html },
  ])
}

const editors: OphxEditor[] = []

function createEditor(): OphxEditor {
  const element = document.createElement('div')
  document.body.appendChild(element)
  const editor = new OphxEditor({ element })
  editors.push(editor)
  return editor
}

afterEach(() => {
  for (const editor of editors) editor.destroy()
  editors.length = 0
  document.body.innerHTML = ''
})

describe('OphxEditor template fields integration', () => {
  it('switches to fill mode for body contenteditable="false"', async () => {
    const editor = createEditor()
    const html = fieldHtml(
      '<p>Text <span class="ophx-field" contenteditable="true" data-ophx-field="buyer">Ivanov</span></p>',
      ' contenteditable="false"',
    )
    const doc = await editor.loadOphx(toOphxFile(await ophx20(html), 'a.ophx'))
    expect(doc.bodyContentEditable).toBe('false')
    expect(editor.mode).toBe('fill')
  })

  it('keeps inherited template restrictions out of editable paragraphs after reopening', async () => {
    const editor = createEditor()
    editor.setContent('<p>Ordinary text</p><p contenteditable="false">Locked</p>', {
      bodyContentEditable: 'false',
    })
    await editor.loadOphx(await editor.saveOphx())
    expect(editor.mode).toBe('fill')
    editor.editor.commands.insertContentAt(1, 'X')
    expect(editor.getText()).not.toContain('XOrdinary')
    editor.setMode('edit')
    const [ordinary, locked] = editor.editor.view.dom.querySelectorAll('p')
    expect(ordinary.hasAttribute('contenteditable')).toBe(false)
    expect(locked.getAttribute('contenteditable')).toBe('false')
    editor.editor.commands.insertContentAt(1, 'X')
    expect(editor.getText()).toContain('XOrdinary')
    const reopened = await importOphx(await editor.saveOphx())
    expect(reopened.bodyContentEditable).toBe('false')
    expect(reopened.html).toContain('<p>XOrdinary text</p>')
  })

  it('exposes a span field via getFields()', async () => {
    const editor = createEditor()
    const html = fieldHtml(
      '<p>Buyer: <span class="ophx-field" contenteditable="true" data-ophx-field="buyer">Ivanov</span></p>',
      ' contenteditable="false"',
    )
    await editor.loadOphx(toOphxFile(await ophx20(html), 'a.ophx'))
    const fields = editor.getFields()
    expect(fields.map((field) => field.id)).toContain('buyer')
    expect(fields.find((field) => field.id === 'buyer')?.value).toBe('Ivanov')
  })

  it('exposes a p field via getFields()', async () => {
    const editor = createEditor()
    const html = fieldHtml(
      '<p class="ophx-field" contenteditable="true" data-ophx-field="note">Some note</p>',
      ' contenteditable="false"',
    )
    await editor.loadOphx(toOphxFile(await ophx20(html), 'a.ophx'))
    const fields = editor.getFields()
    expect(fields.map((field) => field.id)).toContain('note')
    expect(fields.find((field) => field.id === 'note')?.value).toBe('Some note')
  })

  it('preserves field values and data-ophx-required through load/save/load', async () => {
    const editor = createEditor()
    const html = fieldHtml(
      '<p><span class="ophx-field" contenteditable="true" data-ophx-field="buyer" data-ophx-label="Buyer" data-ophx-required="true">Ivanov</span></p>' +
      '<p class="ophx-field" contenteditable="true" data-ophx-field="note">Some note</p>',
      ' contenteditable="false"',
    )
    await editor.loadOphx(toOphxFile(await ophx20(html), 'a.ophx'))

    const fields = editor.getFields()
    expect(fields.find((field) => field.id === 'buyer')?.required).toBe(true)
    expect(fields.find((field) => field.id === 'buyer')?.value).toBe('Ivanov')

    const blob = await editor.saveOphx()
    const doc = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(doc.bodyContentEditable).toBe('false')
    expect(doc.html).toContain('data-ophx-required="true"')
    expect(doc.html).toContain('data-ophx-field="buyer"')
    expect(doc.html).toContain('data-ophx-field="note"')
  })

  it('does not change editability through load/save', async () => {
    const editor = createEditor()
    const html = fieldHtml(
      '<p>Text <span class="ophx-field" contenteditable="true" data-ophx-field="buyer"></span></p>',
      ' contenteditable="false"',
    )
    await editor.loadOphx(toOphxFile(await ophx20(html), 'a.ophx'))
    const blob = await editor.saveOphx()
    const doc = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(doc.bodyContentEditable).toBe('false')
  })

  it('drops inherited legacy body contenteditable="true" on save', async () => {
    const editor = createEditor()
    const html = fieldHtml('<p>Hi</p>', ' contenteditable="true"')
    const zip = await createZip([{ name: 'agreement.html', content: html }])
    const doc = await editor.loadOphx(toOphxFile(zip, 'agreement.ophx'))
    expect(doc.bodyContentEditable).toBe('true')

    const blob = await editor.saveOphx()
    const reimported = await importOphx(toOphxFile(blob, 'a.ophx'))
    expect(reimported.bodyContentEditable).toBeUndefined()
  })
})
it('switches from a template to a normal document without reporting temporary view mode', async () => {
  const editor = createEditor()
  const events: string[] = []
  editor.on('modeChange', ({ previousMode, mode }) => events.push(previousMode + '/' + mode))
  await editor.loadOphx(await ophx20(fieldHtml('<p>Template</p>', ' contenteditable="false"')))
  expect(editor.mode).toBe('fill')
  const pending = editor.loadOphx(await ophx20(fieldHtml('<p>Text</p>')))
  expect(editor.mode).toBe('view')
  await pending
  expect(editor.mode).toBe('edit')
  expect(events).toEqual(['edit/fill', 'fill/edit'])
})
