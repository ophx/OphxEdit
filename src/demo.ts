import { headingCss } from './editor/heading-numbering.js'
import { defaultDocumentStyles } from './editor/document-styles.js'
import './demo.css'
import { mountToolbar, OphxEditor, type OphxEditorMode } from './index'
import { getDemoTemplates, type DemoLang } from './demo-templates'
import { STRINGS, WELCOME, readLang, writeLang, type DemoStrings } from './demo-i18n'

const app = document.querySelector<HTMLDivElement>('#app')!
interface DemoTheme {
  id: string
  filename: string
  label: Record<DemoLang, string>
  css: string
}

/**
 * Two built-in document stylesheets the demo can switch between. They are written for a
 * standalone `<body>` (what the exported .ophx archive links). `scopeDocumentCss` rewrites the
 * same source for the live editor preview, so the preview and the exported document match.
 */
const DOCUMENT_THEMES: DemoTheme[] = [
  {
    id: 'modern',
    filename: 'modern.css',
    label: { en: 'Modern', ru: 'Современный' },
    css: `body{font-family:Arial,sans-serif;line-height:1.7;color:#24262d}body h1,body h2,body h3,body h4,body h5,body h6{line-height:1.2;color:#191b23;font-family:"Segoe UI",Tahoma,Geneva,Verdana,sans-serif;font-weight:700;letter-spacing:-0.02em;margin:1.2em 0 0.45em}body h1{font-size:2.3em;margin-top:0.2em}body h2{font-size:1.8em}body h3{font-size:1.45em}body h4{font-size:1.2em}body h5{font-size:1.08em}body h6{font-size:1em}body p{margin:0 0 0.8em}body a{color:#4359d6;text-decoration:underline;text-underline-offset:3px}body img{max-width:100%;height:auto}body img[data-ophx-wrap="left"]{float:left;margin:4px 16px 12px 0}body img[data-ophx-wrap="right"]{float:right;margin:4px 0 12px 16px}body img[data-ophx-wrap="none"][data-ophx-align="center"]{display:block;margin-left:auto;margin-right:auto}body img[data-ophx-wrap="none"][data-ophx-align="right"]{display:block;margin-left:auto;margin-right:0}body table{width:100%;border-collapse:collapse}body th,body td{border:1px solid #dfe1e8;padding:8px}body th{background:#f5f6fa}body mark{background:#fff1a8}`,
  },
  {
    id: 'classic',
    filename: 'classic.css',
    label: { en: 'Classic', ru: 'Классический' },
    css: `body{font-family:Georgia,"Times New Roman",serif;line-height:1.85;color:#332f2b}body h1,body h2,body h3,body h4,body h5,body h6{line-height:1.15;color:#7a2e2e;font-family:Georgia,"Times New Roman",serif;font-weight:600;letter-spacing:0;margin:1.4em 0 0.5em}body h1{font-size:2.1em;margin-top:0.2em;border-bottom:2px solid #e2c9a4;padding-bottom:0.25em}body h2{font-size:1.7em}body h3{font-size:1.4em}body h4{font-size:1.22em}body h5{font-size:1.1em}body h6{font-size:1em}body p{margin:0 0 1em}body a{color:#8a4b2d;text-decoration:underline;text-underline-offset:3px}body img{max-width:100%;height:auto}body img[data-ophx-wrap="left"]{float:left;margin:4px 16px 12px 0}body img[data-ophx-wrap="right"]{float:right;margin:4px 0 12px 16px}body img[data-ophx-wrap="none"][data-ophx-align="center"]{display:block;margin-left:auto;margin-right:auto}body img[data-ophx-wrap="none"][data-ophx-align="right"]{display:block;margin-left:auto;margin-right:0}body table{width:100%;border-collapse:collapse}body th,body td{border:1px solid #d8cdbb;padding:8px}body th{background:#f6efe2}body mark{background:#f4e3b2}`,
  },
]

const THEME_STORAGE_KEY = 'ophx-demo-theme'

function themesToStyles(): Record<string, string> {
  const styles: Record<string, string> = {}
  for (const theme of DOCUMENT_THEMES) styles[theme.filename] = theme.css + headingCss
  return styles
}

function themeById(id: string): DemoTheme {
  return DOCUMENT_THEMES.find((theme) => theme.id === id) ?? DOCUMENT_THEMES[0]
}

function readStoredThemeId(): string {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    return stored && DOCUMENT_THEMES.some((theme) => theme.id === stored) ? stored : DOCUMENT_THEMES[0].id
  } catch {
    return DOCUMENT_THEMES[0].id
  }
}

function writeStoredThemeId(id: string): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id)
  } catch {
    // Storage may be unavailable.
  }
}

/** Rewrites a `body`-scoped document stylesheet to target the editor surface in the live preview. */
function scopeDocumentCss(css: string): string {
  return css.replace(/\bbody\b/g, '.ophx-editor-surface')
}
const STORAGE_KEY = 'ophx-editor-content'
const TEMPLATE_KEY = 'ophx-demo-template'

function renderShell(s: DemoStrings): string {
  return `
  <div class="workspace">
    <header class="topbar">
      <a class="brand" href="#" aria-label="Ophx Editor home"><span class="brand-mark">o</span><span>ophx<span class="brand-muted">/editor</span></span></a>
      <div class="document-name"><span class="status-dot"></span><span id="document-title">${s.newDocument}</span><span class="saved-label" id="saved-label">${s.savedLocally}</span></div>
      <div class="top-actions">
        <div class="style-switch">
          <label class="style-switch__label" for="theme-select">${s.styleLabel}</label>
          <select class="style-switch__select" id="theme-select"></select>
        </div>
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

function readIsUntouched(): boolean {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === null) return true
    const text = htmlToText(stored)
    return text === htmlToText(WELCOME.en) || text === htmlToText(WELCOME.ru)
  } catch {
    return true
  }
}

let activeTemplateId: string | null = localStorage.getItem(TEMPLATE_KEY)
let isUntouched = readIsUntouched()
let activeThemeId = readStoredThemeId()

function initDemo(): void {
  const lang = readLang()
  const s = STRINGS[lang]
  const savedContent = localStorage.getItem(STORAGE_KEY)
  const activeTemplate = activeTemplateId
    ? getDemoTemplates(lang).find((template) => template.id === activeTemplateId) ?? null
    : null

  app.innerHTML = renderShell(s)

  let documentStyles: Record<string, string> = themesToStyles()
  let activeStylesheet: string | null = themeById(activeThemeId).filename
  let bodyContentEditable: 'true' | 'false' | undefined = activeTemplate ? 'false' : undefined
  let archiveFilename = activeTemplate ? safeFilename(activeTemplate.title) : safeFilename(s.documentName)

  // The selected document stylesheet, scoped to the editor surface and written after the library
  // CSS, so it overrides the built-in typography in the live preview.
  const previewStyle = document.createElement('style')
  previewStyle.setAttribute('data-ophx-demo-theme', '')
  document.head.append(previewStyle)
  const applyPreviewCss = (css: string) => { previewStyle.textContent = scopeDocumentCss(css) }

  const editor = new OphxEditor({
    element: '#editor',
    panel: '#panel',
    locale: lang,
    content: activeTemplate?.html ?? (isUntouched ? WELCOME[lang] : savedContent ?? WELCOME[lang]),
    onUpdate: ({ editor: current }) => {
      isUntouched = false
      localStorage.setItem(STORAGE_KEY, current.getHTML())
      // Defer: onUpdate fires synchronously during OphxEditor construction, before `editor`
      // is assigned, so `updateCounts()` would hit a temporal dead zone here.
      queueMicrotask(updateCounts)
      document.querySelector('#saved-label')!.textContent = s.savedLocally
      document.querySelector('#status-message')!.textContent = s.allChangesSaved
    },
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

  // Theme selector: pick the active document stylesheet and reflect it in the live preview.
  const themeSelect = document.querySelector<HTMLSelectElement>('#theme-select')!
  let importedStyles = false
  function refreshStyles() {
    themeSelect.replaceChildren(new Option(s.noStyle, ''))
    for (const filename of Object.keys(documentStyles)) {
      const theme = importedStyles ? undefined : DOCUMENT_THEMES.find(item => item.filename === filename)
      themeSelect.add(new Option(theme?.label[lang] ?? filename, filename))
    }
    themeSelect.value = activeStylesheet ?? ''
    themeSelect.disabled = themeSelect.options.length === 1
    applyPreviewCss(activeStylesheet ? documentStyles[activeStylesheet] : '')
  }
  themeSelect.addEventListener('change', () => {
    activeStylesheet = themeSelect.value || null
    if (!importedStyles) {
      const theme = DOCUMENT_THEMES.find(item => item.filename === activeStylesheet)
      if (theme) {
        activeThemeId = theme.id
        writeStoredThemeId(activeThemeId)
      }
    }
    applyPreviewCss(activeStylesheet ? documentStyles[activeStylesheet] : '')
  })
  refreshStyles()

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
      editor.setContent(template.html)
      title.textContent = template.title
      archiveFilename = safeFilename(template.title)
      bodyContentEditable = 'false'
      // Templates have no stylesheet of their own, so go back to the built-in demo themes.
      documentStyles = themesToStyles()
      activeStylesheet = themeById(activeThemeId).filename
      importedStyles = false
      refreshStyles()
      localStorage.setItem(STORAGE_KEY, editor.getHTML())
      setMode('fill')
      updateCounts()
    })
    templateList.append(button)
  }

  const title = document.querySelector<HTMLElement>('#document-title')!
  const fileInput = document.querySelector<HTMLInputElement>('#file-input')!
  if (activeTemplate) title.textContent = activeTemplate.title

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
      localStorage.setItem(STORAGE_KEY, editor.getHTML())
      updateCounts()
      documentStyles = ophxDocument.styles
      activeStylesheet = ophxDocument.activeStylesheet
      importedStyles = true
      refreshStyles()
      bodyContentEditable = ophxDocument.bodyContentEditable
      archiveFilename = safeFilename(ophxDocument.filename)
      title.textContent = ophxDocument.title
      document.querySelector('#saved-label')!.textContent = s.savedLocally
      document.querySelector('#status-message')!.textContent = s.opened
    } catch (error) {
      window.alert(error instanceof Error ? error.message : s.openFailed)
    }
    fileInput.value = ''
  })

  document.querySelector('#save-document')!.addEventListener('click', async () => {
    if (!Object.keys(documentStyles).length) {
      documentStyles = defaultDocumentStyles()
      activeStylesheet = 'default.css'
      refreshStyles()
    }
    await editor.downloadOphx({
      filename: archiveFilename,
      title: title.textContent ?? s.documentName,
      styles: documentStyles,
      activeStylesheet,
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
      if (!activeTemplateId) {
        localStorage.setItem(STORAGE_KEY, isUntouched ? WELCOME[next] : editor.getHTML())
      }
      writeLang(next)
      previewStyle.remove()
      unmountToolbar()
      editor.destroy()
      initDemo()
    })
  }
  syncLangSwitch()
}

initDemo()

