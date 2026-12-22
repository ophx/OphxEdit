import { readDraft, recoverLockedBlocks, storeDraft } from './demo-draft.js'
import { documentProperties } from './editor/document-properties.js'
import './demo.css'
import { mountToolbar, OphxEditor, type OphxEditorMode } from './index'
import { getDemoTemplates, type DemoLang } from './demo-templates'
import { STRINGS, WELCOME, readLang, writeLang, type DemoStrings } from './demo-i18n'

const app = document.querySelector<HTMLDivElement>('#app')!
const TEMPLATE_KEY = 'ophx-demo-template'
const MODE_KEY = 'ophx-editor-editable'

function readPreference(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function readDemoMode(): OphxEditorMode | undefined {
  const value = readPreference(MODE_KEY)
  if (value === 'edit' || value === 'fill' || value === 'view') return value
  // Older demos stored a boolean.
  if (value === 'false') return 'view'
  if (value === 'true') return 'edit'
}

function renderShell(s: DemoStrings): string {
  return `
  <div class="workspace">
    <header class="topbar">
      <a class="brand" href="#" aria-label="Ophx Editor home"><span class="brand-mark">o</span><span>ophx<span class="brand-muted">/editor</span></span></a>
      <div class="document-name"><span class="status-dot"></span><span id="document-title">${s.newDocument}</span><span class="saved-label" id="saved-label">${s.savedLocally}</span></div>
      <div class="top-actions">
        <div class="lang-switch" role="radiogroup" aria-label="${s.languageLabel}">
          <button type="button" role="radio" data-lang="en">EN</button>
          <button type="button" role="radio" data-lang="ru">RU</button>
        </div>
        <button class="quiet-button" id="open-document" type="button">${s.loadOphx}</button>
        <div class="mode-switch" role="radiogroup" aria-label="${s.modeLabel}">
          <button type="button" role="radio" data-mode="edit" title="${s.editTitle}">${s.edit}</button>
          <button type="button" role="radio" data-mode="fill" title="${s.fillTitle}">${s.fill}</button>
          <button type="button" role="radio" data-mode="view" title="${s.viewTitle}">${s.view}</button>
        </div>
        <button class="primary-button" id="save-document" type="button"><span>↓</span> ${s.saveOphx}</button>
        <input id="file-input" type="file" accept=".ophx,.zip,application/zip" hidden>
      </div>
    </header>
    <main class="main-layout">
      <section class="document-panel" aria-label="${s.document}">
        <div class="document-meta"><span>${s.workArea}</span><span id="word-count"></span></div>
        <div class="editor-card editor-shell">
          <div class="editor-main ophx-editor-column">
            <div id="toolbar"></div>
            <div id="editor" class="ophx-document-scroll"></div>
          </div>
          <div id="panel"></div>
        </div>
        <div class="load-overlay" role="status" hidden><span>${s.loading}</span></div>
        <div class="hint-row"><span>${s.hint}</span><span>${s.autosave}</span></div>
      </section>
      <aside class="right-rail">
        <div class="rail-heading"><div><span class="eyebrow">${s.workspace}</span><h2>${s.document}</h2></div><span class="sparkle">✳</span></div>
        <div class="rail-card template-card">
          <div class="rail-label">${s.templates}</div>
          <div class="template-list" id="template-list"></div>
          <div class="field-progress" id="field-progress" hidden>
            <div class="field-progress__bar"><span id="field-progress-fill"></span></div>
            <span id="field-progress-text"></span>
          </div>
          <p>${s.fillHint}</p>
        </div>
        <div class="rail-card">
          <div class="rail-label">${s.format}</div>
          <div class="format-preview"><span class="file-icon">⌁</span><div><strong>OPHX document</strong><small>HTML · CSS · media</small></div></div>
          <p>${s.formatText}</p>
        </div>
        <div class="rail-card shortcut-card">
          <div class="rail-label">${s.shortcuts}</div>
          <div class="shortcut"><span>${s.bold}</span><kbd>⌘ B</kbd></div>
          <div class="shortcut"><span>${s.italic}</span><kbd>⌘ I</kbd></div>
          <div class="shortcut"><span>${s.undo}</span><kbd>⌘ Z</kbd></div>
          <div class="shortcut"><span>${s.list}</span><kbd>${s.listKey}</kbd></div>
        </div>
        <div class="rail-note"><span>✦</span><p><strong>${s.noteTitle}</strong><br>${s.noteText}</p></div>
      </aside>
    </main>
    <footer class="statusbar"><span><i></i> ${s.localVersion}</span><span id="status-message">${s.allChangesSaved}</span><span>${s.spellcheck}</span></footer>
  </div>
`
}

function safeFilename(value: string): string {
  return value.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-') || 'document'
}

function htmlToText(html: string): string {
  const div = document.createElement('div')
  div.innerHTML = html
  return (div.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function initDemo(): void {
  const lang = readLang()
  const s = STRINGS[lang]
  const draft = readDraft()
  let activeTemplateId = draft.templateId === undefined ? readPreference(TEMPLATE_KEY) : draft.templateId
  const text = htmlToText(draft.html ?? '')
  let isUntouched = draft.html === undefined || (!draft.styles &&
    (text === htmlToText(WELCOME.en) || text === htmlToText(WELCOME.ru)))
  const activeTemplate = activeTemplateId
    ? getDemoTemplates(lang).find((template) => template.id === activeTemplateId) ?? null
    : null

  app.innerHTML = renderShell(s)

  const title = document.querySelector<HTMLElement>('#document-title')!
  const documentTitle = draft.title ?? activeTemplate?.title
  title.textContent = documentTitle ?? s.newDocument
  const archiveFilename = draft.filename ?? (activeTemplate ? safeFilename(activeTemplate.title) : undefined)

  const editor = new OphxEditor({
    element: '#editor',
    mode: readDemoMode(),
    panel: '#panel',
    locale: lang,
    content: isUntouched ? WELCOME[lang] : undefined,
  })
  editor.on('modeChange', ({ mode }) => {
    try {
      localStorage.setItem(MODE_KEY, mode)
    } catch {
      // Mode switching still works when storage is disabled.
    }
  })
  if (!isUntouched || activeTemplate) {
    editor.setContent(draft.html ?? activeTemplate!.html, {
      ...draft, title: documentTitle, filename: archiveFilename,
      bodyContentEditable: draft.bodyContentEditable ?? (activeTemplate ? 'false' : undefined),
    })
  }

  let draftTimer: number | undefined
  let countedContent = editor.editor.state.doc.content

  function saveDraft(message = s.allChangesSaved) {
    window.clearTimeout(draftTimer)
    draftTimer = undefined
    if (countedContent !== editor.editor.state.doc.content) updateCounts()
    const properties = documentProperties.get(editor.editor)!.read()
    title.textContent = properties.title ?? s.newDocument
    const label = document.querySelector('#saved-label')!
    const status = document.querySelector('#status-message')!
    try {
      const { headingNumbering, captionStyle } = editor.editor.state.doc.attrs
      storeDraft({ ...properties, html: editor.getHTML(), templateId: activeTemplateId, headingNumbering, captionStyle })
      label.textContent = s.savedLocally
      status.textContent = message
      return true
    } catch {
      label.textContent = status.textContent = s.saveFailed
      return false
    }
  }

  function flushDraft() {
    if (draftTimer !== undefined) saveDraft()
  }
  function onVisibilityChange() {
    if (document.hidden) flushDraft()
  }
  window.addEventListener('pagehide', flushDraft)
  document.addEventListener('visibilitychange', onVisibilityChange)
  editor.on('destroyed', () => {
    window.clearTimeout(draftTimer)
    window.removeEventListener('pagehide', flushDraft)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })
  editor.on('change', () => {
    isUntouched = false
    // Save property-only edits immediately. Bound work during continuous typing
    // without postponing the write indefinitely until the user stops.
    if (countedContent === editor.editor.state.doc.content) {
      saveDraft()
    } else if (draftTimer === undefined) {
      document.querySelector('#saved-label')!.textContent = s.saving
      document.querySelector('#status-message')!.textContent = s.saving
      draftTimer = window.setTimeout(flushDraft, 300)
    }
  })

  const unmountToolbar = mountToolbar(
    document.querySelector<HTMLElement>('#toolbar')!,
    editor.editor,
    { locale: lang },
  )

  const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-switch [data-mode]'))
  const MODE_STATUS: Record<OphxEditorMode, string> = { edit: s.statusEdit, fill: s.statusFill, view: s.statusView }
  const syncModeSwitch = () => {
    for (const button of modeButtons) {
      const active = button.dataset.mode === editor.mode
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-checked', String(active))
    }
  }
  const checkLocks = () => recoverLockedBlocks(editor, () => window.confirm(s.confirmUnlock))
  const setMode = (mode: OphxEditorMode) => {
    editor.setMode(mode)
    checkLocks()
    syncModeSwitch()
    document.querySelector('#status-message')!.textContent = MODE_STATUS[mode]
  }
  for (const button of modeButtons) {
    button.addEventListener('click', () => setMode(button.dataset.mode as OphxEditorMode))
  }
  syncModeSwitch()
  checkLocks()


  const templateList = document.querySelector<HTMLElement>('#template-list')!
  for (const template of getDemoTemplates(lang)) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'template-item'
    button.innerHTML = `<span class="template-item__icon">§</span><span><strong></strong><small></small></span>`
    button.querySelector('strong')!.textContent = template.title
    button.querySelector('small')!.textContent = template.description
    button.addEventListener('click', () => {
      if (editor.getText().trim() && !window.confirm(s.confirmReplace(template.title))) return
      isUntouched = false
      activeTemplateId = template.id
      editor.setContent(template.html, { title: template.title, filename: safeFilename(template.title), bodyContentEditable: 'false' })
      saveDraft()
      setMode('fill')
    })
    templateList.append(button)
  }

  const fileInput = document.querySelector<HTMLInputElement>('#file-input')!

  const overlay = document.querySelector<HTMLElement>('.load-overlay')!
  const lockedAreas = document.querySelectorAll<HTMLElement>('.top-actions, .editor-shell, .right-rail')
  function showLoading(busy: boolean) {
    overlay.hidden = !busy
    lockedAreas.forEach(area => { area.inert = busy })
    syncModeSwitch()
  }

  document.querySelector('#open-document')!.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    if (!file || editor.isLoading) return
    fileInput.value = ''
    try {
      const pending = editor.loadOphx(file)
      showLoading(true)
      const loaded = await pending
      const target = loaded.bodyContentEditable === 'false' ? 'fill' : 'edit'
      if (editor.mode !== target) editor.setMode(target, 'document')
      showLoading(false)
      isUntouched = false
      activeTemplateId = null
      checkLocks()
      saveDraft(s.opened)
    } catch (error) {
      showLoading(false)
      if (error instanceof DOMException && error.name === 'AbortError') {
        if ('reason' in error && error.reason === 'documentChanged') window.alert(s.openCancelled)
        return
      }
      window.alert(error instanceof Error ? error.message : s.openFailed)
    }
  })

  document.querySelector('#save-document')!.addEventListener('click', async () => {
    const properties = documentProperties.get(editor.editor)!.read()
    await editor.downloadOphx({
      filename: safeFilename(properties.filename ?? s.documentName),
      title: properties.title ?? s.newDocument,
    })
    document.querySelector('#status-message')!.textContent = s.exported
  })

  updateCounts()

  function updateCounts(): void {
    countedContent = editor.editor.state.doc.content
    const words = editor.editor.getText().trim().split(/\s+/).filter(Boolean).length
    document.querySelector('#word-count')!.textContent = s.words(words)
    updateFieldProgress()
  }

  function updateFieldProgress(): void {
    const progress = document.querySelector<HTMLElement>('#field-progress')
    if (!progress) return
    const fields = editor.getFields()
    progress.hidden = fields.length === 0
    if (!fields.length) return
    const filled = fields.filter((field) => field.value.trim()).length
    const missing = fields.filter(field => field.required && !field.value.trim()).length
    document.querySelector<HTMLElement>('#field-progress-fill')!.style.width = `${Math.round((filled / fields.length) * 100)}%`
    document.querySelector('#field-progress-text')!.textContent = s.fieldProgress(filled, fields.length, missing)
  }

  const langButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.lang-switch [data-lang]'))
  const syncLangSwitch = () => {
    for (const button of langButtons) {
      const active = button.dataset.lang === lang
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-checked', String(active))
    }
  }
  for (const button of langButtons) {
    button.addEventListener('click', () => {
      const next = button.dataset.lang as DemoLang
      if (next === lang) return
      if (!isUntouched && !saveDraft()) return
      writeLang(next)
      unmountToolbar()
      editor.destroy()
      initDemo()
    })
  }
  syncLangSwitch()
}

initDemo()

