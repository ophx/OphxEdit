import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { exportOphx } from '../src/editor/ophx-archive.js'
import { listLocalEntries, readZipEntryText } from './helpers/zip.js'

describe('exportOphx', () => {
  it('produces a ZIP that can be read back', async () => {
    const blob = await exportOphx('<h1>Hello</h1><p>World</p>', {
      filename: 'doc',
      title: 'Hello doc',
    })

    // It must be a valid ZIP with exactly one HTML entry.
    const zip = await JSZip.loadAsync(blob)
    const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir)
    const htmlNames = names.filter((name) => name.toLowerCase().endsWith('.html'))
    expect(htmlNames).toHaveLength(1)

    const html = await readZipEntryText(blob, htmlNames[0])
    expect(html).toMatch(/<!doctype html>/i)
    expect(html).toContain('<h1>Hello</h1>')
    expect(html).toContain('<title>Hello doc</title>')

    // The binary helpers must see the same entry.
    const entries = await listLocalEntries(blob)
    expect(entries.map((entry) => entry.name)).toEqual(htmlNames)
  })

  it('includes stylesheet entries', async () => {
    const blob = await exportOphx('<p>Hello</p>', {
      filename: 'doc',
      styles: { 'main.css': 'body { color: red; }' },
    })

    await expect(readZipEntryText(blob, 'main.css')).resolves.toBe('body { color: red; }')
  })
})
