import { expect, it, vi } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { toOphxFile } from './helpers/zip.js'

it('previews archive alternatives and saves the selected style or no style', async () => {
  document.body.innerHTML = '<div id="app"></div>'
  const styles = { 'modern.css': 'body { color: red }', 'Печать.css': 'body { color: blue }' }
  const blob = await exportOphx('<p>Example</p>', { styles, specVersion: '0.4.7' })
  const downloads: Promise<Blob>[] = []
  const download = vi.spyOn(OphxEditor.prototype, 'downloadOphx').mockImplementation(async function (this: OphxEditor, options) {
    downloads.push(this.saveOphx(options))
  })
  try {
    await import('../src/demo.js')
    const input = document.querySelector<HTMLInputElement>('#file-input')!
    Object.defineProperty(input, 'files', { value: [toOphxFile(blob, 'example.ophx')] })
    input.dispatchEvent(new Event('change'))
    const select = document.querySelector<HTMLSelectElement>('#theme-select')!
    await vi.waitFor(() => expect(Array.from(select.options, o => o.value)).toEqual(['', ...Object.keys(styles)]))
    expect(select.disabled).toBe(false)
    expect(select.value).toBe('modern.css')
    const preview = document.querySelector('[data-ophx-demo-theme]')!
    expect(preview.textContent).toContain('red')
    for (const name of ['Печать.css', '']) {
      select.value = name
      select.dispatchEvent(new Event('change'))
      if (name) expect(preview.textContent).toContain('blue')
      else expect(preview.textContent).toBe('')
      document.querySelector<HTMLButtonElement>('#save-document')!.click()
      const doc = await importOphx(await downloads.shift()!)
      expect(doc.styles).toEqual(styles)
      expect(doc.activeStylesheet).toBe(name || null)
      expect(doc.specVersion).toBe('0.4.7')
    }
  } finally {
    download.mock.instances[0]?.destroy()
    download.mockRestore()
    localStorage.clear()
  }
})
