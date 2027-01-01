import { expect, it, vi } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { toOphxFile } from './helpers/zip.js'

it('previews archive alternatives and saves the selected style', async () => {
  document.body.innerHTML = '<div id="app"></div>'
  const styles = { 'modern.css': 'body { color: red }', 'Печать.css': 'body { color: blue }' }
  const title = 'Обновлённый отчёт'
  const blob = await exportOphx('<p>Example</p>', { title: 'Отчёт за год', styles, specVersion: '0.4.7' })
  const downloads: Promise<Blob>[] = []
  const download = vi.spyOn(OphxEditor.prototype, 'downloadOphx').mockImplementation(async function (this: OphxEditor, options) {
    downloads.push(this.saveOphx(options))
  })
  try {
    await import('../src/demo.js')
    const input = document.querySelector<HTMLInputElement>('#file-input')!
    Object.defineProperty(input, 'files', { value: [toOphxFile(blob, 'example.ophx')] })
    input.dispatchEvent(new Event('change'))
    const picker = () => document.querySelector<HTMLSelectElement>('#panel [data-pane=style] select[name=stylesheet]')!
    expect(document.querySelector('#toolbar select')).toBeNull()
    expect(document.querySelector('#toolbar .ophx-toolbar__style')).toBeTruthy()
    document.querySelector<HTMLButtonElement>('#panel [data-tab=style]')!.click()
    let select = picker()
    await vi.waitFor(() => expect(Array.from(select.options, o => o.value)).toEqual([...Object.keys(styles), 'add-default']))
    const titleField = () => document.querySelector<HTMLInputElement>('#panel input[name=title]')!
    expect(titleField().value).toBe('Отчёт за год')
    titleField().value = title
    titleField().dispatchEvent(new Event('input', { bubbles: true }))
    expect(JSON.parse(localStorage.getItem('ophx-editor-content')!).title).toBe(title)
    expect(select.disabled).toBe(false)
    expect(select.value).toBe('modern.css')
    let preview = document.querySelector('[data-ophx-preview-style]')!
    expect(preview.textContent).toContain('red')
    for (const name of ['Печать.css', 'modern.css']) {
      select.value = name
      select.dispatchEvent(new Event('change'))
      const draft = JSON.parse(localStorage.getItem('ophx-editor-content')!)
      expect(draft.styles).toEqual(styles)
      expect(draft.activeStylesheet).toBe(name || null)
      // Changing language rebuilds the demo from the same draft as a page reload.
      document.querySelector<HTMLButtonElement>('.lang-switch button[aria-checked="false"]')!.click()
      expect(titleField().value).toBe(title)
      expect(document.querySelector('#document-title')!.textContent).toBe(title)
      select = picker()
      preview = document.querySelector('[data-ophx-preview-style]')!
      expect(Array.from(select.options, o => o.value)).toEqual([...Object.keys(styles), 'add-default'])
      expect(select.value).toBe(name)
      expect(preview.textContent).toContain(name === 'modern.css' ? 'red' : 'blue')
      document.querySelector<HTMLButtonElement>('#save-document')!.click()
      const doc = await importOphx(await downloads.shift()!)
      expect(doc.title).toBe(title)
      expect(download).toHaveBeenLastCalledWith(expect.objectContaining({ filename: 'example' }))
      expect(doc.styles).toEqual(styles)
      expect(doc.activeStylesheet).toBe(name || null)
      expect(doc.specVersion).toBe('0.4.7')
    }
  } finally {
    download.mock.instances.at(-1)?.destroy()
    download.mockRestore()
    localStorage.clear()
  }
})

it('isolates panel styles, tracks changes and resets the selection on replacement', async () => {
  document.body.innerHTML = '<div id="panel"></div><div id="first"></div><div id="second"></div><p>Host</p>'
  const first = new OphxEditor({ element: '#first', panel: '#panel', content: '<p>First</p>' })
  const second = new OphxEditor({ element: '#second', content: '<p>Second</p>' })
  try {
    const select = document.querySelector<HTMLSelectElement>('#panel select[name=stylesheet]')!
    expect(select.value).toBe('default.css')
    const styles = { 'a.css': '', 'b.css': 'body, p { color: red }' }
    await first.loadOphx(await exportOphx('<p>First</p>', { styles, activeStylesheet: null }))
    expect(select.value).toBe('default.css')
    expect(first.isDirty).toBe(false)
    select.value = 'b.css'
    select.dispatchEvent(new Event('change'))
    expect(first.isDirty).toBe(true)
    const color = (selector: string) => getComputedStyle(document.querySelector(selector)!).color
    expect(color('#first p')).toBe('rgb(255, 0, 0)')
    expect(color('#second p')).not.toBe(color('#first p'))
    expect(color('body > p')).not.toBe(color('#first p'))
    expect((await importOphx(await first.saveOphx())).activeStylesheet).toBe('b.css')
    first.setContent('<p>New</p>')
    expect(Array.from(select.options, o => o.value)).toEqual(['default.css'])
    expect(select.value).toBe('default.css')
    first.setMode('view')
    expect(select.disabled).toBe(true)
  } finally {
    first.destroy()
    second.destroy()
  }
  expect(document.querySelector('[data-ophx-preview-style]')).toBeNull()
})

it('leaves numbering to the selected heading style in all demo contracts', async () => {
  const { getDemoTemplates } = await import('../src/demo-templates.js')
  for (const lang of ['ru', 'en'] as const) {
    for (const template of getDemoTemplates(lang)) {
      const doc = new DOMParser().parseFromString(template.html, 'text/html')
      for (const heading of doc.querySelectorAll('h2')) {
        expect(heading.textContent).not.toMatch(/^\s*\d+\./)
      }
    }
  }
})

it('adds the built-in stylesheet to an old archive without overwriting existing styles', async () => {
  document.body.innerHTML = '<div id="panel"></div><div id="editor"></div>'
  const instance = new OphxEditor({ element: '#editor', panel: '#panel', locale: 'ru' })
  const select = document.querySelector<HTMLSelectElement>('#panel select[name=stylesheet]')!
  const pick = (name: string) => {
    select.value = name
    select.dispatchEvent(new Event('change'))
  }
  try {
    const styles = { 'legacy.css': 'p { color: red }', 'default.css': 'p { color: green }', 'default1.css': 'p { color: blue }' }
    await instance.loadOphx(await exportOphx('<p>Пример</p>', { styles }))
    expect(select.options[select.length - 1].textContent).toBe('Стиль редактора')
    pick('add-default')
    expect(select.selectedOptions[0].textContent).toBe('Стиль редактора')
    expect(instance.isDirty).toBe(true)
    pick('legacy.css')
    pick(select.options[select.length - 1].value)
    expect(select.value).toBe('default2.css')
    const file = await instance.saveOphx()
    const saved = await instance.loadOphx(file)
    expect(saved.styles).toMatchObject(styles)
    expect(saved.styles['default2.css']).toContain('dl > dlcaption')
    expect(Object.keys(saved.styles)).toHaveLength(4)
    expect(Array.from(select.options, o => o.textContent)).toEqual([...Object.keys(styles), 'Стиль редактора'])
    expect(select.selectedOptions[0].textContent).toBe('Стиль редактора')
    expect(select.value).toBe('default2.css')
    pick('legacy.css')
    expect(getComputedStyle(document.querySelector('#editor p')!).color).toBe('rgb(255, 0, 0)')
    expect((await importOphx(await instance.saveOphx())).activeStylesheet).toBe('legacy.css')
  } finally {
    instance.destroy()
  }
})
