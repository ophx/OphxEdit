import { expect, it } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { sectionSettings } from '../src/editor/section-attributes.js'
import { createZip, readZipEntryText } from './helpers/zip.js'

const nested = `<section data-autonumbers="false" data-include-toc="false" page-orientation="landscape">
  <h2>Hidden</h2>
  <section><h3>Inherited</h3></section>
  <section data-include-toc="true"><h3>Visible</h3>
    <section data-autonumbers="true"><h4>Numbered</h4></section>
  </section>
  <section><h3>Hidden again</h3></section>
</section><h2>Outside</h2>`

it.each(['0.4.6', '0.4.7'])('inherits flags independently and preserves explicit overrides in %s', async specVersion => {
  const panel = document.createElement('div')
  const editor = new OphxEditor({ element: document.createElement('div'), panel })
  try {
    await editor.loadOphx(await exportOphx(nested, { specVersion }))
    const doc = editor.editor.state.doc
    const flags = new Map()
    doc.descendants((node, pos) => {
      if (node.type.name === 'heading') flags.set(node.textContent, sectionSettings(doc.resolve(pos)))
    })
    expect(flags.get('Inherited')).toEqual({ autonumbers: false, includeToc: false })
    expect(flags.get('Visible')).toEqual({ autonumbers: false, includeToc: true })
    expect(flags.get('Numbered')).toEqual({ autonumbers: true, includeToc: true })
    expect(flags.get('Outside')).toEqual({ autonumbers: null, includeToc: null })
    expect(Array.from(panel.querySelectorAll('.ophx-panel__heading'), el => el.textContent))
      .toEqual(['Hidden', 'Inherited', 'Visible', 'Numbered', 'Hidden again', 'Outside'])

    const saved = await editor.saveOphx()
    const html = await readZipEntryText(saved, 'document.html')
    const sections = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('section')
    expect(sections[0].getAttribute('page-orientation')).toBe('landscape')
    expect(sections[0].getAttribute('data-autonumbers')).toBe('false')
    expect(sections[0].getAttribute('data-include-toc')).toBe('false')
    expect(sections[1].attributes.length).toBe(0)
    expect(sections[2].getAttribute('data-include-toc')).toBe('true')
    expect(sections[3].getAttribute('data-autonumbers')).toBe('true')
    expect((await importOphx(saved)).html).toContain('Hidden again')
  } finally {
    editor.destroy()
  }
})

it('converts bare legacy flags and explicit false in both directions', async () => {
  const source = '<section autonumbers include-toc="false"><h2>Intro</h2></section>'
  const modern = await importOphx(await exportOphx(source, { specVersion: '0.4.7' }))
  expect(modern.html).toContain('data-autonumbers="true"')
  expect(modern.html).toContain('data-include-toc="false"')
  expect(modern.html).not.toContain(' autonumbers=')
  const legacy = await importOphx(await exportOphx(modern.html, { specVersion: '0.2.0' }))
  expect(legacy.html).toContain(' autonumbers="true"')
  expect(legacy.html).toContain(' include-toc="false"')
  expect(legacy.html).not.toContain('data-include-toc')
})

it.each(['data-autonumbers="yes"', 'data-include-toc', 'page-orientation="auto"',
  'autonumbers="true" data-autonumbers="false"'])('rejects invalid section settings %s', async attrs => {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>T</title></head>
    <body><section ${attrs}><h2>Test</h2></section></body></html>`
  const zip = await createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: '<ophx version="0.4.7"/>' },
    { name: 'meta.xml', content: '<metadata/>' },
    { name: 'document.html', content: html },
  ])
  await expect(importOphx(zip)).rejects.toThrow(/autonumbers|include-toc|page-orientation/)
  await expect(exportOphx(html, { specVersion: '0.4.7' })).rejects.toThrow(/autonumbers|include-toc|page-orientation/)
})
