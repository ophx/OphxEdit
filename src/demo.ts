import { documentProperties } from './editor/document-properties.js'
import './demo.css'
import { mountToolbar, OphxEditor, type OphxEditorMode } from './index'
import { getDemoTemplates, type DemoLang } from './demo-templates'
import { STRINGS, WELCOME, readLang, writeLang, type DemoStrings } from './demo-i18n'

const app = document.querySelector<HTMLDivElement>('#app')!
const STORAGE_KEY = 'ophx-editor-content'
const TEMPLATE_KEY = 'ophx-demo-template'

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

interface DemoDraft {
  title?: string
  filename?: string
  html: string
  styles: Record<string, string>
  activeStylesheet: string | null
}

function readDraft(): Partial<DemoDraft> {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (!stored) return {}
  // Earlier versions stored just the HTML.
  if (!stored.startsWith('{')) return { html: stored }
  try {
    const { html, title, filename, styles, activeStylesheet } = JSON.parse(stored)
    if (typeof html !== 'string') return {}
    const draft = {
      html,
      title: typeof title === 'string' ? title : undefined,
      filename: typeof filename === 'string' && filename.trim() ? safeFilename(filename) : undefined,
    }
    if (!styles || typeof styles !== 'object' || Array.isArray(styles) ||
        !Object.keys(styles).length || !Object.entries(styles).every(([name, css]) =>
          /\.css$/i.test(name) && typeof css === 'string')) return draft
    if (activeStylesheet !== null && (typeof activeStylesheet !== 'string' ||
        !Object.hasOwn(styles, activeStylesheet))) return draft
    return { ...draft, styles, activeStylesheet }
  } catch {
    return {}
  }
}

let activeTemplateId: string | null = localStorage.getItem(TEMPLATE_KEY)

function initDemo(): void {
  const lang = readLang()
  const s = STRINGS[lang]
  const draft = readDraft()
  const text = htmlToText(draft.html ?? '')
  let isUntouched = draft.html === undefined || (!draft.styles &&
    (text === htmlToText(WELCOME.en) || text === htmlToText(WELCOME.ru)))
  const activeTemplate = activeTemplateId
    ? getDemoTemplates(lang).find((template) => template.id === activeTemplateId) ?? null
    : null

  app.innerHTML = renderShell(s)

  let bodyContentEditable: 'true' | 'false' | undefined = activeTemplate ? 'false' : undefined
  const title = document.querySelector<HTMLElement>('#document-title')!
  const documentTitle = draft.title ?? activeTemplate?.title
  title.textContent = documentTitle ?? s.newDocument
  const archiveFilename = draft.filename ?? (activeTemplate ? safeFilename(activeTemplate.title) : undefined)

  const editor = new OphxEditor({
    element: '#editor',
    panel: '#panel',
    locale: lang,
    content: activeTemplate?.html ?? (isUntouched ? WELCOME[lang] : draft.html),
  })
  if (activeTemplate) {
    editor.setContent(activeTemplate.html, { title: documentTitle, filename: archiveFilename })
  } else if (draft.html !== undefined && !isUntouched) {
    editor.setContent(draft.html, {
      title: documentTitle, filename: archiveFilename,
      styles: draft.styles, activeStylesheet: draft.activeStylesheet,
    })
  }

  function saveDraft(message = s.allChangesSaved) {
    const { title: currentTitle, filename, styles, activeStylesheet } = documentProperties.get(editor.editor)!.read()
    title.textContent = currentTitle ?? s.newDocument
    const label = document.querySelector('#saved-label')!
    const status = document.querySelector('#status-message')!
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        html: editor.getHTML(), title: currentTitle, filename, styles, activeStylesheet,
      }))
      label.textContent = s.savedLocally
      status.textContent = message
      return true
    } catch {
      label.textContent = status.textContent = s.saveFailed
      return false
    }
  }

  editor.on('change', () => {
    isUntouched = false
    saveDraft()
  })

  const unmountToolbar = mountToolbar(
    document.querySelector<HTMLElement>('#toolbar')!,
    editor.editor,
    { onInsertImage: (file) => insertImage(file), locale: lang },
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
  const setMode = (mode: OphxEditorMode) => {
    editor.setMode(mode)
    syncModeSwitch()
    document.querySelector('#status-message')!.textContent = MODE_STATUS[mode]
  }
  for (const button of modeButtons) {
    button.addEventListener('click', () => setMode(button.dataset.mode as OphxEditorMode))
  }
  syncModeSwitch()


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
      localStorage.setItem(TEMPLATE_KEY, template.id)
      editor.setContent(template.html, { title: template.title, filename: safeFilename(template.title) })
      bodyContentEditable = 'false'
      saveDraft()
      setMode('fill')
      updateCounts()
    })
    templateList.append(button)
  }

  const fileInput = document.querySelector<HTMLInputElement>('#file-input')!

  document.querySelector('#open-document')!.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    if (!file) return
    try {
      const ophxDocument = await editor.loadOphx(file)
      isUntouched = false
      activeTemplateId = null
      localStorage.removeItem(TEMPLATE_KEY)
      syncModeSwitch()
      updateCounts()
      bodyContentEditable = ophxDocument.bodyContentEditable
      saveDraft(s.opened)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : s.openFailed)
    }
    fileInput.value = ''
  })

  document.querySelector('#save-document')!.addEventListener('click', async () => {
    const properties = documentProperties.get(editor.editor)!.read()
    await editor.downloadOphx({
      filename: safeFilename(properties.filename ?? s.documentName),
      title: properties.title ?? s.newDocument,
      bodyContentEditable,
    })
    document.querySelector('#status-message')!.textContent = s.exported
  })

  editor.editor.on('transaction', updateCounts)
  updateCounts()

  function updateCounts(): void {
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
    const missing = editor.getMissingRequiredFields().length
    document.querySelector<HTMLElement>('#field-progress-fill')!.style.width = `${Math.round((filled / fields.length) * 100)}%`
    document.querySelector('#field-progress-text')!.textContent = s.fieldProgress(filled, fields.length, missing)
  }

  function insertImage(file: File): void {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') editor.editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run()
    })
    reader.readAsDataURL(file)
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
      if (!activeTemplateId && !isUntouched && !saveDraft()) return
      writeLang(next)
      unmountToolbar()
      editor.destroy()
      initDemo()
    })
  }
  syncLangSwitch()
}

initDemo()

