import { afterEach, expect, it, vi } from 'vitest'
import { draftScheduler, readDraft, recoverLockedBlocks, STORAGE_KEY, storeDraft } from '../src/demo-draft.js'
import { documentProperties } from '../src/editor/document-properties.js'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it.each(['0.2.0', '0.3.0', '0.3.1', '0.3.12', '0.4.1', '0.4.6', '0.4.7'])('restores a %s draft before exporting it again', async specVersion => {
  const metaXml = specVersion === '0.2.0' ? undefined :
    '<metadata><!--keep--><meta property="author">Автор</meta><custom/></metadata>'
  const assets = { 'logo.png': new Uint8Array([137, 80, 78, 71, 0, 255]), 'clip.mp4': new Uint8Array([0, 12, 233]) }
  const file = await exportOphx('<p>Привет</p><img src="logo.png"><video controls src="clip.mp4"></video>', {
    specVersion, metaXml, assets, bodyContentEditable: 'false', title: 'Отчёт', language: 'ru-RU',
  })
  const instance = new OphxEditor({ element: document.createElement('div'), editableStorageKey: null })
  try {
    await instance.loadOphx(file)
    storeDraft({ ...documentProperties.get(instance.editor)!.read(), html: instance.getHTML(),
      headingNumbering: 'upper-roman', captionStyle: 'ru-decimal' })
    instance.setContent('<p>Other</p>')
    const draft = readDraft()
    instance.setContent(draft.html!, draft)
    expect(instance.editor.state.doc.attrs).toMatchObject({ headingNumbering: 'upper-roman', captionStyle: 'ru-decimal' })
    const reopened = await importOphx(await instance.saveOphx())
    expect(reopened).toMatchObject({ specVersion, bodyContentEditable: 'false', title: 'Отчёт', language: 'ru-RU' })
    expect(reopened.metaXml).toBe(metaXml)
    expect(reopened.assets).toEqual(assets)
  } finally {
    instance.destroy()
  }
})

it('reads both earlier draft formats', () => {
  const html = '<p>Draft</p>'
  localStorage.setItem(STORAGE_KEY, html)
  expect(readDraft().html).toBe(html)
  const old = { html, title: 'Test', styles: { 'a.css': '' }, activeStylesheet: null }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(old))
  expect(readDraft()).toMatchObject(old)
})

it('keeps the previous draft if storage is full', () => {
  storeDraft({ html: '<p>Old</p>' })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
  expect(() => storeDraft({ html: '<p>New</p>' })).toThrow('Full')
  expect(readDraft().html).toBe('<p>Old</p>')
})

it('restores filled template content instead of recreating the blank template', async () => {
  document.body.innerHTML = '<div id="app"></div>'
  const html = '<p><span class="ophx-field" contenteditable="true" data-ophx-field="name">Иван</span></p>'
  storeDraft({ templateId: 'supply', html, bodyContentEditable: 'false' })
  const restore = vi.spyOn(OphxEditor.prototype, 'setContent')
  try {
    localStorage.setItem('ophx-editor-editable', 'fill')
    await import('../src/demo.js')
    expect(restore.mock.instances.at(-1)?.mode).toBe('fill')
    document.querySelector<HTMLButtonElement>('.mode-switch [data-mode="view"]')!.click()
    expect(localStorage.getItem('ophx-editor-editable')).toBe('view')
    expect(document.querySelector('#editor [data-ophx-field="name"]')?.textContent).toBe('Иван')
    document.querySelector<HTMLButtonElement>('.lang-switch button[aria-checked="false"]')!.click()
    expect(document.querySelector('#editor [data-ophx-field="name"]')?.textContent).toBe('Иван')
    expect(restore.mock.instances.at(-1)?.mode).toBe('view')
    expect(readDraft().bodyContentEditable).toBe('false')
  } finally {
    restore.mock.instances.at(-1)?.destroy()
    document.body.replaceChildren()
  }
})

it('batches typing but writes the latest demo draft on pagehide', async () => {
  vi.resetModules()
  document.body.innerHTML = '<div id="app"></div>'
  storeDraft({ html: '<p>Draft</p>' })
  const { OphxEditor: DemoEditor } = await import('../src/editor/ophx-editor.js')
  const restore = vi.spyOn(DemoEditor.prototype, 'setContent')
  await import('../src/demo.js')
  const instance = restore.mock.instances.at(-1)!
  try {
    const html = vi.spyOn(instance, 'getHTML')
    const editor = instance.editor
    editor.view.setProps({ handleScrollToSelection: () => true })
    editor.commands.setTextSelection(1)
    for (const char of 'abc') editor.view.dispatch(editor.state.tr.insertText(char))
    expect(html).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('pagehide'))
    expect(readDraft().html).toContain('abcDraft')
    expect(html).toHaveBeenCalledOnce()
    editor.view.dispatch(editor.state.tr.insertText('d'))
    await vi.waitFor(() => expect(readDraft().html).toContain('abcdDraft'))
    expect(html).toHaveBeenCalledTimes(2)
  } finally {
    instance.destroy()
    document.body.replaceChildren()
  }
})

it('restores text below an hgroup in a legacy template draft and on reopening', async () => {
  const html = '<hgroup><h1>Привет</h1><p>Мир</p></hgroup>' +
    '<p contenteditable="false">Первый</p><p contenteditable="false">Второй</p>' +
    '<table contenteditable="false" width="60%"><tbody><tr><td>Текст</td></tr></tbody></table>'
  storeDraft({ html, bodyContentEditable: 'false' })
  const instance = new OphxEditor({ element: document.createElement('div') })
  try {
    const draft = readDraft()
    instance.setContent(draft.html!, draft)
    const archive = await instance.saveOphx()
    await instance.loadOphx(archive)
    const confirm = vi.fn(() => true)
    recoverLockedBlocks(instance, confirm)
    expect(confirm).not.toHaveBeenCalled()
    instance.setMode('edit')
    recoverLockedBlocks(instance, () => false)
    expect(instance.getHTML()).toContain('contenteditable="false"')
    recoverLockedBlocks(instance, confirm)
    expect(confirm).toHaveBeenCalledOnce()
    expect(instance.getHTML()).not.toContain('contenteditable="false"')
    expect(instance.editor.view.dom.querySelectorAll(':scope > p[contenteditable="false"]')).toHaveLength(0)
    instance.undo()
    expect(instance.getHTML()).toContain('contenteditable="false"')
  } finally {
    instance.destroy()
  }
})

it('leaves mixed locks intact and preserves nested restrictions during draft recovery', () => {
  const instance = new OphxEditor({ element: document.createElement('div') })
  try {
    const confirm = vi.fn(() => true)
    instance.setContent('<p>Editable</p><p contenteditable="false">Protected</p>')
    recoverLockedBlocks(instance, confirm)
    expect(confirm).not.toHaveBeenCalled()
    instance.setContent('<p contenteditable="false">Text <span contenteditable="false">Fixed</span></p>')
    recoverLockedBlocks(instance, confirm)
    expect(instance.getHTML()).toContain('<p>Text <span contenteditable="false">Fixed</span></p>')
  } finally {
    instance.destroy()
  }
})

it('saves after a typing pause or deadline and flushes pending changes only once', () => {
  vi.useFakeTimers()
  try {
    const save = vi.fn()
    const drafts = draftScheduler(save)
    for (let i = 0; i < 10; i++) {
      drafts.schedule()
      expect(save).not.toHaveBeenCalled()
      vi.advanceTimersByTime(200)
    }
    expect(save).toHaveBeenCalledTimes(1)
    drafts.schedule()
    vi.advanceTimersByTime(250)
    drafts.schedule()
    vi.advanceTimersByTime(299)
    expect(save).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(save).toHaveBeenCalledTimes(2)
    drafts.schedule()
    drafts.flush()
    drafts.flush()
    expect(save).toHaveBeenCalledTimes(3)
    drafts.schedule()
    drafts.cancel()
    vi.advanceTimersByTime(3000)
    expect(save).toHaveBeenCalledTimes(3)
    expect(drafts.pending).toBe(false)
  } finally {
    vi.useRealTimers()
  }
})
