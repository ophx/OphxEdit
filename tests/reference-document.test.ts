import { expect, it } from 'vitest'
import { exportOphx, importOphx, readOphxMetadata } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { referenceDocument } from './helpers/reference-document.js'
import { createZip, listLocalEntries, readZipEntryText } from './helpers/zip.js'

it.each(['0.3.0', '0.4.6', '0.4.7'])('preserves OPHX %s and metadata after an editor change', async version => {
  const editor = new OphxEditor({ element: document.createElement('div') })
  try {
    const source = await referenceDocument(false, version)
    const doc = await editor.loadOphx(source)
    expect(doc.specVersion).toBe(version)
    expect(readOphxMetadata(doc.metaXml!)[0]).toMatchObject({ property: 'author', value: 'Иван' })
    editor.editor.commands.insertContent('Правка')
    const saved = await editor.saveOphx()
    expect((await listLocalEntries(saved)).map(e => e.name)).toEqual([
      'mimetype', 'ophx.xml', 'meta.xml', 'document.html', 'default.css',
    ])
    const reopened = await importOphx(saved)
    expect(reopened.html).toContain('Правка')
    expect(reopened.specVersion).toBe(version)
    expect(reopened.metaXml).toBe(await readZipEntryText(source, 'meta.xml'))
    expect(reopened.styles).toEqual(doc.styles)

    await editor.loadOphx(await exportOphx('<p>Другой документ</p>', { specVersion: '0.2.0' }))
    const other = await importOphx(await editor.saveOphx())
    expect(other.specVersion).toBe('0.2.0')
    expect(other.metaXml).toBeUndefined()
  } finally {
    editor.destroy()
  }
})

it('preserves repeated properties, attributes, comments and unknown elements', async () => {
  const metaXml = '<metadata><!--note--><meta property="x" xml:lang="ru">А &amp; Б</meta>' +
    '<meta property="x">В</meta><custom/></metadata>'
  const doc = await importOphx(await exportOphx('<p>Test</p>', { specVersion: '0.4.6', metaXml }))
  expect(readOphxMetadata(doc.metaXml!)).toMatchObject([
    { property: 'x', value: 'А & Б', attributes: { 'xml:lang': 'ru' } },
    { property: 'x', value: 'В' },
  ])
  expect(await readZipEntryText(await exportOphx(doc.html, doc), 'meta.xml')).toBe(metaXml)
})

function archive(version: string, metadata?: string, mimetype = 'application/vnd.ophx', content = '') {
  return createZip([
    { name: 'mimetype', content: mimetype, method: 'STORE' },
    { name: 'ophx.xml', content: `<ophx version="${version}">${content}</ophx>` },
    ...(metadata === undefined ? [] : [{ name: 'meta.xml', content: metadata }]),
    { name: 'document.html', content: '<!doctype html><html><head><meta charset="utf-8"><title>Test</title></head><body><p>Test</p></body></html>' },
  ])
}

it('adds empty metadata when saving a 0.4.6 file without meta.xml', async () => {
  const doc = await importOphx(await archive('0.4.6'))
  expect(doc.metaXml).toBeUndefined()
  const xml = await readZipEntryText(await exportOphx(doc.html, doc), 'meta.xml')
  expect(readOphxMetadata(xml)).toEqual([])
})

it.each(['<metadata>', '<wrong/>'])('rejects invalid metadata %s', async metaXml => {
  await expect(importOphx(await archive('0.4.6', metaXml))).rejects.toThrow(/meta.xml/)
  await expect(exportOphx('<p/>', { metaXml })).rejects.toThrow(/meta.xml/)
})

it('rejects unimplemented versions on import and export', async () => {
  await expect(importOphx(await archive('0.4.8'))).rejects.toThrow(/0\.4\.8/)
  await expect(exportOphx('<p/>', { specVersion: '0.4.8' })).rejects.toThrow(/0\.4\.8/)
})

it('still rejects unsupported markup before the editor can drop content', async () => {
  const unsupported = await exportOphx('<aside>Note</aside>', { specVersion: '0.4.7' })
  await expect(importOphx(unsupported)).rejects.toThrow(/Неподдерживаемая разметка/)
})

it.each(['0.4.6', '0.4.7'])('round trips the complex reference with a glossary in %s', async version => {
  const editor = new OphxEditor({ element: document.createElement('div') })
  try {
    await editor.loadOphx(await referenceDocument(true, version))
    const result = await importOphx(await editor.saveOphx())
    expect(result.html).toContain('<dl><dt>ЕИ</dt><dd>Единица измерения</dd></dl>')
    expect(result.html).toContain('<abbr title="Единица измерения">ЕИ</abbr>')
    expect(result.html).toContain('<caption>Объёмы</caption>')
    expect(result.html).toContain('<figcaption>Точка</figcaption>')
  } finally {
    editor.destroy()
  }
})

it('requires meta.xml in 0.4.7 and creates it for new exports without properties', async () => {
  await expect(importOphx(await archive('0.4.7'))).rejects.toThrow(/meta.xml/)
  const doc = await importOphx(await exportOphx('<p>Test</p>', { specVersion: '0.4.7' }))
  expect(doc.specVersion).toBe('0.4.7')
  expect(readOphxMetadata(doc.metaXml!)).toEqual([])
})

it.each(['application/vnd.ophx\n', '\uFEFFapplication/vnd.ophx'])('checks exact 0.4.7 mimetype %j', async mime => {
  await expect(importOphx(await archive('0.4.7', '<metadata/>', mime))).rejects.toThrow(/mimetype/)
})

it('rejects children in the 0.4.7 manifest', async () => {
  await expect(importOphx(await archive('0.4.7', '<metadata/>', undefined, '<extra/>'))).rejects.toThrow(/ophx.xml/)
})

it('requires meta.xml in 0.3.0 and creates empty metadata on export', async () => {
  await expect(importOphx(await archive('0.3.0'))).rejects.toThrow(/meta\.xml/)
  const doc = await importOphx(await exportOphx('<p>Test</p>', { specVersion: '0.3.0' }))
  expect(doc.specVersion).toBe('0.3.0')
  expect(readOphxMetadata(doc.metaXml!)).toEqual([])
})

it.each(['0.2.0', '0.3.0', '0.4.6', '0.4.7'])('keeps mixed lists stable across two OPHX %s saves', async specVersion => {
  const editor = new OphxEditor({ element: document.createElement('div') })
  try {
    let file = await exportOphx(
      '<ul data-type="checklist"><li><p><input type="checkbox" checked> Done</p>' +
      '<ol><li><p>Nested</p></li></ol></li><li><p><input type="checkbox"> Todo</p></li></ul>' +
      '<ul><li><p>Regular</p></li></ul>', { specVersion })
    for (let cycle = 0; cycle < 2; cycle++) {
      await editor.loadOphx(file)
      file = await editor.saveOphx()
      const doc = await importOphx(file)
      expect(doc.specVersion).toBe(specVersion)
      const body = new DOMParser().parseFromString(doc.html, 'text/html').body
      expect(body.querySelectorAll('li')).toHaveLength(4)
      expect(body.querySelector('ul[data-type="checklist"] > li > ol > li')?.textContent).toBe('Nested')
      expect(body.querySelector('ul:not([data-type]) > li')?.textContent).toBe('Regular')
      const boxes = body.querySelectorAll<HTMLInputElement>('ul[data-type="checklist"] > li > p > input[type="checkbox"]')
      expect(Array.from(boxes, box => [box.checked, box.parentElement?.textContent?.trim()]))
        .toEqual([[true, 'Done'], [false, 'Todo']])
    }
  } finally {
    editor.destroy()
  }
})

it('defaults to 0.4.7 and keeps explicit exports separate from the loaded version', async () => {
  const editor = new OphxEditor({ element: document.createElement('div') })
  try {
    expect(await importOphx(await editor.saveOphx())).toMatchObject({
      specVersion: '0.4.7', metaXml: '<metadata/>', activeStylesheet: 'default.css',
    })
    await editor.loadOphx(await archive('0.2.0'))
    for (const specVersion of ['0.2.0', '0.3.0', '0.4.6', '0.4.7']) {
      const exported = await importOphx(await editor.saveOphx({ specVersion }))
      expect(exported.specVersion).toBe(specVersion)
    }
    expect((await importOphx(await editor.saveOphx())).specVersion).toBe('0.2.0')
  } finally {
    editor.destroy()
  }
})
