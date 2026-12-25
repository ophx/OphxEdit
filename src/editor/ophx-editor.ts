import { exitBlock } from './block-exit.js'
import { defaultPopoverContainer } from './dom-scope.js'
import { normalizeClipboardHTML } from './clipboard-html.js'
import { tableClipboardSlice, tableClipboardText } from './table-clipboard.js'
import { pickerImageHandlers, imageFiles, mountImageDrop, pasteImages } from './image-paste.js'
import { OphxDocumentRoot, OphxDocumentTitle, OphxHgroup } from './title-group.js'
import { sourceStyles, withDocumentRules } from './toc-numbering.js'
import { focusSection } from './section-focus.js'
import { navigateToId } from './navigation.js'
import { anchorId } from './link-caption.js'
import { normalizeContents, tocNodes } from './toc.js'
import { EditorState, type Transaction } from '@tiptap/pm/state'
import { Schema } from '@tiptap/pm/model'
import { closeHistory, history } from '@tiptap/pm/history'
import { upgradeGlossaryCaptions } from './glossary-markup.js'
import { documentProperties } from './document-properties.js'
import { mountGlossarySuggestions } from './glossary-suggestions.js'
import { glossaryFields, glossaryList } from './glossary.js'
import { CaptionNumbering, readCaptionStyles, readHeadingStyle, updateCaptionSeeds, withCaptionStyle } from './caption-numbering.js'
import { mountTableResize } from './table-resize.js'
import { mountTableMenu } from './table-menu.js'
import { mountTablePrinting } from './table-header.js'
import { clearSelectedFormatting, OphxAbbreviation, OphxCode, OphxCodeBlock, TextSources, inlineTextMarks } from './text-formatting.js'
import { VideoPreview } from './video-preview.js'
import { defaultDocumentStyles, mountDocumentPreview } from './document-styles.js'
import { Editor, type Content, type EditorOptions } from '@tiptap/core'
import { StarterKit } from '@tiptap/starter-kit'
import { Underline } from '@tiptap/extension-underline'
import { Link } from '@tiptap/extension-link'
import { Placeholder } from '@tiptap/extension-placeholder'
import { OphxTable, OphxTableRow, OphxTableCell, OphxTableHeader, OphxTableView } from './table-structure.js'
import { mountToolbar, type ToolbarOptions } from './toolbar.js'
import { mountPanel, type PanelOptions } from './panel.js'
import { downloadBlob, exportOphx, importOphx, type OphxDocument, type OphxExportOptions } from './ophx-archive.js'
import {
  CollapsibleHeading,
  Indentation,
  Label,
  OphxImage,
  OphxInlineImage,
  OphxBlockField,
  OphxBulletList,
  OphxEditability,
  OphxFigcaption,
  OphxFigure,
  OphxInlineField,
  OphxCheckbox,
  OphxChecklist,
  OphxChecklistItem,
  OphxIns,
  OphxStrike,
  OphxDelete,
  OphxReadonlyBlock,
  OphxReadonlyInline,
  OphxSection,
  OphxVideo,
  OphxVideoSource,
  TemplateFill,
  TextSearch,
  WysiwymRules,
  templateFillKey,
  isValidOphxFieldId,
} from './extensions.js'
import { resolveLocale, type DeepPartial, type OphxLocale, type OphxLocaleCode } from './i18n.js'

export interface OphxFieldValue {
  id: string
  label: string | null
  required: boolean
  value: string
}

export interface OphxEditorOptions {
  /** Stylesheets for new documents, with the first file active by default. */
  styles?: Record<string, string>
  /** Container for the document: an element or a CSS selector. */
  element: HTMLElement | string
  /**
   * Built-in toolbar container (element or CSS selector). When set, the toolbar is mounted
   * automatically and removed by destroy().
   */
  toolbar?: HTMLElement | string
  /** Set to false to retain the host context menu for empty paragraphs, selected text and tables. */
  contextMenu?: boolean
  /** Options for the built-in toolbar, e.g. a custom image upload handler. */
  toolbarOptions?: ToolbarOptions
  /** Maximum intrinsic width and height in pixels for a new inline icon. Defaults to 64. */
  inlineImageMaxSize?: number
  /**
   * Built-in side panel container (element or CSS selector). When set, the panel (document
   * structure, properties, glossary, keys reference) is mounted automatically and removed by
   * destroy().
   */
  panel?: HTMLElement | string
  /** Options for the built-in side panel, e.g. a custom locale. */
  panelOptions?: PanelOptions
  content?: Content
  placeholder?: string
  /**
   * Initial mode: 'edit' (default), 'fill' (only template fields
   * are editable) or 'view' (read-only).
   */
  mode?: OphxEditorMode
  /** Legacy shortcut: false is the same as mode: 'view'. Ignored when `mode` is set. */
  editable?: boolean
  /** @deprecated Ignored. Pass mode and handle modeChange in the host application. */
  editableStorageKey?: string | null
  onUpdate?: EditorOptions['onUpdate']
  extensions?: NonNullable<EditorOptions['extensions']>
  /**
   * Root for the floating popovers of the built-in toolbar. Defaults to the shadow root of
   * `element` when the editor lives inside one, otherwise to `document.body`.
   */
  popoverContainer?: ShadowRoot | HTMLElement
  /** Built-in locale: 'ru' or 'en'. Defaults to 'en'. */
  locale?: OphxLocaleCode
  /** Override individual strings or supply a full custom locale. */
  translations?: DeepPartial<OphxLocale>
}

/** edit: full editing; fill: only template fields (.ophx-field) can change; view: read-only. */
export type OphxEditorMode = 'edit' | 'fill' | 'view'

export interface OphxSetContentOptions extends OphxExportOptions {
  /** Explicit draft settings override numbering inferred from the stylesheet. */
  headingNumbering?: string
  captionStyle?: string | null
  figureStyle?: string | null
  glossaryStyle?: string | null
  /** Emit Tiptap's update event after replacing the document. Defaults to false. */
  emitUpdate?: boolean
}

/** Version of the OphxEditor event API. Not to be confused with OPHX_SPEC_VERSION ('0.4.7'). */
export const OPHX_API_VERSION = 1

export type OphxChangeOrigin = 'user' | 'api' | 'undo' | 'redo'
export type OphxSaveRequestOrigin = 'shortcut' | 'toolbar' | 'api'
export type OphxModeOrigin = 'user' | 'api' | 'document'
export type OphxErrorOperation = 'load' | 'export' | 'image' | 'runtime'

export interface OphxEventMap {
  ready: { apiVersion: number }
  change: { revision: number; origin: OphxChangeOrigin; dirty: boolean }
  dirtyChange: { dirty: boolean }
  modeChange: { mode: OphxEditorMode; previousMode: OphxEditorMode; origin: OphxModeOrigin }
  saveRequest: { origin: OphxSaveRequestOrigin }
  documentLoaded: { title?: string; filename?: string; mode: OphxEditorMode; fieldsCount: number }
  fieldChange: { id: string; label?: string; required: boolean; value: string; valid: boolean }
  validityChange: { valid: boolean; missingRequired: Array<{ id: string; label?: string }> }
  historyChange: { canUndo: boolean; canRedo: boolean }
  error: { operation: OphxErrorOperation; code: string; message: string }
  destroyed: undefined
}

export type OphxEventName = keyof OphxEventMap
export type OphxEventHandler<K extends OphxEventName> = (payload: OphxEventMap[K]) => void
export type Unsubscribe = () => void

// prosemirror-history caches the last plugin array in mustPreserveItems.
// Tiptap plugins close over their editor, including its detached DOM. Move
// that cache to a standalone state without dispatching to any live editor.
function releaseHistoryCache() {
  const schema = new Schema({ nodes: { doc: { content: 'text*' }, text: {} } })
  const state = EditorState.create({ schema, plugins: [history()] })
  state.apply(state.tr.insertText(' '))
}

function prepareContent(html: string) {
  // Tiptap removes standalone LF whitespace nodes before parsing. Use CR
  // references for the initial run, which ProseMirror normalizes back to LF.
  return upgradeGlossaryCaptions(html)
    .replace(/(<pre\s*>(?:<code\b[^>]*>)?)([\r\n]+)/gi,
      (_, tag, lines: string) => tag + lines.replace(/\r\n?|\n/g, '&#13;'))
    // Close the group before a following body paragraph can be parsed as a subtitle.
    .replace(/^(\s*)(<h1\b[^>]*>[\s\S]*?<\/h1\s*>)/i, '$1<hgroup>$2</hgroup>')
}

function resolveElement(target: HTMLElement | string, option: string): HTMLElement {
  if (typeof target !== 'string') return target
  const element = document.querySelector<HTMLElement>(target)
  if (!element) throw new Error(`OphxEditor: элемент для опции "${option}" не найден по селектору "${target}"`)
  return element
}

/** A framework-neutral Tiptap editor wrapper. UI is intentionally optional. */
export class OphxEditor {
  readonly editor: Editor
  private readonly videoPreview = new VideoPreview()
  private readonly initialStyles: OphxExportOptions
  private readonly preview: ReturnType<typeof mountDocumentPreview>
  private archiveDefaults: OphxExportOptions
  private liveStyles: OphxExportOptions['styles']

  private syncNumbering() {
    const doc = this.editor.state.doc
    const lang = this.editor.view.dom.lang
    this.liveStyles = withDocumentRules(this.archiveDefaults, doc, lang, this.preview.updateToc).styles
  }

  private selectStylesheet(name: string) {
    if (!Object.hasOwn(this.archiveDefaults.styles ?? {}, name)) return
    const css = this.archiveDefaults.styles![name]
    const { format, counters } = readHeadingStyle(css)
    const captions = readCaptionStyles(css)
    const tr = closeHistory(this.editor.state.tr)
      .setDocAttribute('stylesheet', name)
      .setDocAttribute('headingNumbering', format)
      .setDocAttribute('headingCounters', counters)
      .setDocAttribute('captionStyle', captions.captionStyle)
      .setDocAttribute('figureStyle', captions.figureStyle)
      .setDocAttribute('glossaryStyle', captions.glossaryStyle)
    updateCaptionSeeds(tr)
    this.editor.view.dispatch(tr)
  }

  private refreshStyles() {
    this.archiveDefaults = withCaptionStyle(this.archiveDefaults, this.editor.state.doc, this.editor.view.dom.lang)
    this.syncNumbering()
    const { styles, activeStylesheet } = this.archiveDefaults
    this.preview.update(activeStylesheet ? styles?.[activeStylesheet] ?? '' : '')
    this.editor.view.dom.dispatchEvent(new Event('ophx:propertieschange'))
  }
  private imagePaste = new AbortController()
  private readonly unmountGlossarySuggestions: () => void
  private readonly unmountImageDrop: () => void
  private readonly unmountTableResize: () => void
  private readonly unmountTablePrinting: () => void
  private readonly unmountTableMenu?: () => void
  private unmountToolbar: (() => void) | null = null
  private unmountPanel: (() => void) | null = null
  private readonly locale: OphxLocale
  private readonly handlers = new Map<string, Set<(payload: any) => void>>()
  private loadSequence = 0
  private automaticFill = false
  private loading?: { previous: OphxEditorMode; requested?: OphxEditorMode; origin?: OphxModeOrigin }
  private revision = 0
  private savedRevision = 0
  private dirty = false
  private pendingOrigin: OphxChangeOrigin = 'user'
  private readyEmitted = false
  private destroyed = false
  private lastFields = new Map<string, string>()
  private lastMissingIds: string[] = []
  private lastCanUndo: boolean | null = null
  private lastCanRedo: boolean | null = null

  private readonly handleUpdate = ({ transaction }: { transaction: Transaction }): void => {
    try {
      const doc = this.editor.state.doc
      const old = transaction.before.attrs
      const name = doc.attrs.stylesheet
      if (name !== old.stylesheet && name && Object.hasOwn(this.archiveDefaults.styles ?? {}, name)) {
        this.archiveDefaults = { ...this.archiveDefaults, activeStylesheet: name }
        this.refreshStyles()
      } else if (old.headingNumbering !== doc.attrs.headingNumbering || old.captionStyle !== doc.attrs.captionStyle ||
                 old.figureStyle !== doc.attrs.figureStyle || old.glossaryStyle !== doc.attrs.glossaryStyle ||
                 old.headingCounters !== doc.attrs.headingCounters) {
        this.refreshStyles()
      } else {
        // A section can enable caption counters even with global numbering off.
        if (!doc.attrs.captionStyle) {
          this.archiveDefaults = withCaptionStyle(this.archiveDefaults, doc, this.editor.view.dom.lang, false)
        }
        this.syncNumbering()
      }
      this.refreshFieldsAndValidity()
      const origin = this.pendingOrigin
      this.pendingOrigin = 'user'
      this.revision += 1
      this.updateDirty()
      this.emit('change', { revision: this.revision, origin, dirty: this.dirty })
      this.refreshHistory()
    } catch (error) {
      this.emitError('runtime', 'RUNTIME_ERROR', error instanceof Error ? error.message : String(error))
    }
  }

  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (!event.shiftKey && !event.altKey && (event.metaKey || event.ctrlKey) &&
        (event.key.toLowerCase() === 's' || event.code === 'KeyS') && !event.isComposing) {
      event.preventDefault()
      this.emit('saveRequest', { origin: 'shortcut' })
    }
  }

  constructor(options: OphxEditorOptions) {
    const styles: Record<string, string> = options.styles && Object.keys(options.styles).length ? sourceStyles(options.styles) : defaultDocumentStyles()
    this.initialStyles = { styles, activeStylesheet: Object.keys(styles)[0] }
    this.archiveDefaults = this.initialStyles
    this.locale = resolveLocale(options.locale, options.translations)
    const initialMode: OphxEditorMode = options.mode
      ?? (options.editable === false ? 'view' : 'edit')
    const editorElement = resolveElement(options.element, 'element')
    // A native mouse press can select the atomic list before a click reaches the link.
    // Handle the press early and keep click for keyboard and assistive activation.
    let pressedLink: HTMLAnchorElement | null = null
    const followContentsLink = (event: MouseEvent) => {
      const pressed = pressedLink
      pressedLink = null
      if (event.button !== 0 || !(event.target instanceof Element)) return false
      const link = event.target.closest<HTMLAnchorElement>('section[data-type="toc"] a[href^="#"]')
      if (!link || !this.editor.view.dom.contains(link)) return false
      event.preventDefault()
      if (event.type === 'mousedown') pressedLink = link
      else if (pressed === link && event.detail > 0) return true
      navigateToId(this.editor, anchorId(link.getAttribute('href')!))
      return true
    }
    const paste = (files: File[], html: string, dropPos?: number) => pasteImages(
      this.editor, files, html, this.imagePaste.signal, options.toolbarOptions?.onInsertImage,
      error => this.emitError('image', dropPos == null ? 'IMAGE_PASTE_FAILED' : 'IMAGE_DROP_FAILED',
        error instanceof Error ? error.message : String(error)), dropPos, options.inlineImageMaxSize)
    this.editor = new Editor({
      element: editorElement,
      injectCSS: false,
      content: typeof options.content === 'string' ? prepareContent(options.content) : options.content ?? '<p></p>',
      editable: initialMode !== 'view',
      extensions: [
        CaptionNumbering,
        OphxDocumentRoot,
        OphxDocumentTitle,
        StarterKit.configure({
          trailingNode: { notAfter: ['ophxGlossary'] },
          document: false, code: false, codeBlock: false, heading: false, underline: false, link: false, strike: false, bulletList: false,
        }),
        CollapsibleHeading.configure({ levels: [2, 3, 4, 5, 6], labels: this.locale.extensions }),
        ...tocNodes,
        OphxBulletList,
        Underline,
        OphxCode,
        OphxCodeBlock.configure({
          exitOnTripleEnter: false,
          languageLabel: this.locale.toolbar.codeLanguage,
          unsetLabel: this.locale.toolbar.codeLanguageUnset,
        }),
        OphxAbbreviation,
        glossaryList.configure({
          placeholders: {
            ophxTerm: this.locale.editor.glossaryTerm!,
            ophxDefinition: this.locale.editor.glossaryDefinition!,
            ophxTermHeader: this.locale.editor.glossaryTermHeader!,
            ophxDefinitionHeader: this.locale.editor.glossaryDefinitionHeader!,
          },
        }),
        ...glossaryFields,
        ...inlineTextMarks,
        TextSources,
        OphxStrike,
        OphxDelete,
        OphxIns,
        Link.configure({ openOnClick: false, autolink: true, linkOnPaste: true }),
        OphxInlineImage,
        OphxImage.configure({ allowBase64: true, inline: false, labels: this.locale.extensions }),
        OphxVideo.extend({ addNodeView: () => this.videoPreview.render }),
        OphxVideoSource,
        OphxFigure,
        OphxFigcaption,
        OphxSection.configure({
          placeholder: options.placeholder ?? (options.locale === 'ru' ? 'Начните вводить текст…' : this.locale.editor.placeholder),
        }),
        OphxHgroup,
        OphxChecklist,
        OphxChecklistItem,
        OphxCheckbox,
        OphxTable.configure({ resizable: false, View: OphxTableView }),
        OphxTableRow,
        OphxTableHeader,
        OphxTableCell,
        OphxInlineField,
        OphxBlockField,
        OphxReadonlyBlock,
        OphxReadonlyInline,
        Label,
        Indentation,
        OphxEditability,
        TextSearch,
        TemplateFill,
        WysiwymRules,
        Placeholder.configure({ placeholder: options.placeholder ?? this.locale.editor.placeholder }),
        ...(options.extensions ?? []),
      ],
      editorProps: {
        handleKeyDown: (_, event) => event.key === 'Enter' && !event.isComposing &&
          !event.ctrlKey && !event.metaKey && !event.shiftKey && exitBlock(this.editor, event.altKey),
        // A normal click on an inline atom selects the whole image. Place a
        // text caret instead so Backspace at the leading edge joins paragraphs.
        handleClickOn: (view, _pos, node, pos, event) => {
          if (node.type.name !== 'inlineImage' || !view.editable || this.mode !== 'edit' ||
              event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey ||
              !(event.target instanceof Element) || event.target.closest('a')) return false
          const icon = view.nodeDOM(pos)
          if (!(icon instanceof Element) || icon !== event.target) return false
          const rect = icon.getBoundingClientRect()
          const right = event.clientX >= rect.left + rect.width / 2
          const rtl = icon.ownerDocument.defaultView?.getComputedStyle(icon).direction === 'rtl'
          this.editor.commands.setTextSelection(pos + (right !== rtl ? node.nodeSize : 0))
          view.focus()
          return true
        },
        transformPastedHTML: html => normalizeClipboardHTML(html, editorElement.ownerDocument),
        clipboardTextSerializer: (_, view) => tableClipboardText(view),
        // ProseMirror falls through to its default parser on null, though its type only lists Slice.
        clipboardTextParser: text => tableClipboardSlice(this.editor, text)!,
        attributes: state => ({
          'data-glossary-style': state.doc.attrs.glossaryStyle ?? 'none',
          'data-figure-style': state.doc.attrs.figureStyle ?? 'none',
          'data-caption-style': state.doc.attrs.captionStyle ?? 'none',
          class: 'ophx-editor-surface',
          ...(this.loading ? { 'aria-busy': 'true', inert: '' } : {}),
          spellcheck: 'true',
          lang: options.locale ?? 'en',
          'aria-label': this.locale.editor.ariaLabel,
        }),
        handleDOMEvents: {
          beforeinput: (_, event) => {
            if (event.inputType !== 'insertParagraph' || !event.cancelable || event.isComposing ||
                !exitBlock(this.editor, false)) return false
            event.preventDefault()
            return true
          },
          paste: (_, event) => {
            const data = event.clipboardData
            if (!data) return false
            const files = imageFiles(data)
            if (!files.length || !paste(files, data.getData('text/html'))) return false
            event.preventDefault()
            return true
          },
          click: (_, event) => followContentsLink(event),
          mousedown: (view, event) => {
            if (followContentsLink(event)) return true
            if (focusSection(this.editor, event)) return true
            if (view.editable) return false
            const target = event.target instanceof Element ? event.target : null
            if (!target) return false

            if (target.closest('.ophx-image-node, img')) {
              event.preventDefault()
              return true
            }

            const table = target.closest('table')
            const textContent = target.closest('p, span, a, strong, em, code')
            if (table && (!textContent || event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              return true
            }
            return false
          },
        },
      },
      // Reset before update callbacks can query history or undo the replacement.
      onTransaction: ({ editor, transaction }) => {
        if (!transaction.getMeta('ophxReplaceDocument')) return
        // Reset only the history plugin. Other extension state belongs to this editor.
        const state = editor.state
        const undoPlugin = history().spec.key?.get(state)
        if (undoPlugin) {
          const withoutHistory = state.reconfigure({ plugins: state.plugins.filter(plugin => plugin !== undoPlugin) })
          editor.view.updateState(withoutHistory.reconfigure({ plugins: state.plugins }))
        }
      },
      // Passing `onUpdate: undefined` would replace Tiptap's default handler and crash on the first edit.
      ...(options.onUpdate ? { onUpdate: options.onUpdate } : {}),
    })
    const normalized = normalizeContents(this.editor.state)
    if (normalized) this.editor.view.dispatch(normalized.setMeta('addToHistory', false).setMeta('preventUpdate', true))
    const initialName = this.initialStyles.activeStylesheet!
    const initialCss = styles[initialName]
    const initialHeading = readHeadingStyle(initialCss)
    const initial = this.editor.state.tr.setDocAttribute('stylesheet', initialName)
    if (options.styles && Object.keys(options.styles).length) {
      const captions = readCaptionStyles(initialCss)
      initial.setDocAttribute('headingNumbering', initialHeading.format)
        .setDocAttribute('headingCounters', initialHeading.counters)
        .setDocAttribute('captionStyle', captions.captionStyle)
        .setDocAttribute('figureStyle', captions.figureStyle)
        .setDocAttribute('glossaryStyle', captions.glossaryStyle)
    } else if (options.content && typeof options.content === 'object' && !Array.isArray(options.content) &&
      options.content.attrs?.captionStyle) {
      for (const key of ['figureStyle', 'glossaryStyle']) {
        if (options.content.attrs[key] === undefined) initial.setDocAttribute(key, options.content.attrs.captionStyle)
      }
    }
    this.editor.view.dispatch(initial.setMeta('addToHistory', false).setMeta('preventUpdate', true))
    this.unmountTableResize = mountTableResize(this.editor)
    this.unmountTablePrinting = mountTablePrinting(this.editor)
    this.applyMode(initialMode)
    const popoverContainer = options.popoverContainer ?? defaultPopoverContainer(editorElement)
    pickerImageHandlers.set(this.editor, file => paste([file], ''))
    this.unmountImageDrop = mountImageDrop(this.editor, popoverContainer, paste)
    this.unmountGlossarySuggestions = mountGlossarySuggestions(this.editor, popoverContainer, this.locale.panel)
    if (options.contextMenu !== false) {
      this.unmountTableMenu = mountTableMenu(this.editor, popoverContainer, this.locale,
        message => this.emitError('runtime', 'CLIPBOARD_UNAVAILABLE', message), paste)
    }
    this.preview = mountDocumentPreview(this.editor.view.dom)
    this.refreshStyles()
    documentProperties.set(this.editor, {
      read: () => ({ ...this.archiveDefaults, styles: this.liveStyles }),
      addDefaultStylesheet: () => {
        const styles = this.archiveDefaults.styles ?? {}
        const names = new Set(Object.keys(styles).map(name => name.toLowerCase()))
        let name = 'default.css'
        for (let i = 1; names.has(name); i++) name = `default${i}.css`
        const css = defaultDocumentStyles()['default.css']
        this.archiveDefaults = { ...this.archiveDefaults, styles: { ...styles, [name]: css } }
        this.selectStylesheet(name)
      },
      write: patch => {
        if ('activeStylesheet' in patch) {
          if (patch.activeStylesheet) this.selectStylesheet(patch.activeStylesheet)
          return
        }
        this.archiveDefaults = { ...this.archiveDefaults, ...patch }
        this.revision += 1
        this.updateDirty()
        this.emit('change', { revision: this.revision, origin: 'user', dirty: this.dirty })
      },
    })
    if (options.toolbar) {
      this.unmountToolbar = mountToolbar(
        resolveElement(options.toolbar, 'toolbar'),
        this.editor,
        { ...options.toolbarOptions, popoverContainer, locale: this.locale },
      )
    }
    if (options.panel) {
      this.unmountPanel = mountPanel(
        resolveElement(options.panel, 'panel'),
        this.editor,
        { ...options.panelOptions, locale: this.locale },
      )
    }
    this.editor.on('update', this.handleUpdate)
    this.editor.view.dom.addEventListener('keydown', this.handleKeydown)
    this.initFieldTracking()
    this.refreshHistory()
    // Emit `ready` once, after the constructor returns so callers can subscribe first.
    queueMicrotask(() => {
      this.readyEmitted = true
      this.emit('ready', { apiVersion: OPHX_API_VERSION })
    })
  }

  on<K extends OphxEventName>(event: K, handler: OphxEventHandler<K>): Unsubscribe {
    if (this.destroyed) return () => {}
    let set = this.handlers.get(event)
    if (!set) {
      set = new Set()
      this.handlers.set(event, set)
    }
    if (set.has(handler)) return () => this.off(event, handler)
    set.add(handler)
    if (event === 'ready' && this.readyEmitted && set.size === 1) {
      // Batch late subscribers so off() and destroy() can still cancel them.
      queueMicrotask(() => {
        if (this.handlers.get('ready') === set) this.emit('ready', { apiVersion: OPHX_API_VERSION })
      })
    }
    let active = true
    return () => {
      if (!active) return
      active = false
      set.delete(handler)
    }
  }

  off<K extends OphxEventName>(event: K, handler: OphxEventHandler<K>): void {
    this.handlers.get(event)?.delete(handler)
  }

  once<K extends OphxEventName>(event: K, handler: OphxEventHandler<K>): Unsubscribe {
    let unsubscribe: Unsubscribe = () => {}
    unsubscribe = this.on(event, ((payload: OphxEventMap[K]) => {
      unsubscribe()
      handler(payload)
    }) as OphxEventHandler<K>)
    return unsubscribe
  }

  /** Current dirty state: true when the document has unsaved changes. */
  get isDirty(): boolean {
    return this.dirty
  }

  /** Capture before starting an asynchronous host save. Scoped to this editor instance. */
  get currentRevision(): number {
    return this.revision
  }

  /** An acknowledgement for an older revision must not clear more recent changes. */
  markSaved(revision = this.revision): void {
    if (this.destroyed || revision !== this.revision) return
    this.savedRevision = this.revision
    this.updateDirty()
  }

  /** Ask the host application to save; the editor itself does not persist anything. */
  requestSave(origin: OphxSaveRequestOrigin = 'api'): void {
    this.emit('saveRequest', { origin })
  }

  private emit<K extends OphxEventName>(event: K, payload: OphxEventMap[K]): void {
    const set = this.handlers.get(event)
    if (!set) return
    const listeners = Array.from(set)
    if (event === 'ready') {
      this.handlers.delete(event)
      set.clear()
    }
    for (const handler of listeners) {
      if (this.destroyed && event !== 'destroyed') break
      try {
        handler(payload)
      } catch {
        // One subscriber's error must not break the others.
      }
    }
  }

  private updateDirty(): void {
    const next = this.revision !== this.savedRevision
    if (next === this.dirty) return
    this.dirty = next
    this.emit('dirtyChange', { dirty: next })
  }

  private runWithOrigin<T>(origin: OphxChangeOrigin, fn: () => T): T {
    this.pendingOrigin = origin
    try {
      return fn()
    } finally {
      this.pendingOrigin = 'user'
    }
  }

  private emitError(operation: OphxErrorOperation, code: string, message: string): void {
    this.emit('error', { operation, code, message })
  }

  private initFieldTracking(): void {
    const fields = this.getFields()
    this.lastFields = new Map(fields.map((field) => [field.id, field.value]))
    this.lastMissingIds = fields.filter(field => field.required && !field.value.trim()).map(field => field.id)
  }

  private refreshFieldsAndValidity(): void {
    const fields = this.getFields()
    for (const field of fields) {
      const previous = this.lastFields.get(field.id)
      if (previous !== undefined && previous !== field.value) {
        this.emit('fieldChange', {
          id: field.id,
          label: field.label ?? undefined,
          required: field.required,
          value: field.value,
          valid: !field.required || field.value.trim().length > 0,
        })
      }
    }
    this.lastFields = new Map(fields.map((field) => [field.id, field.value]))

    const missing = fields.filter(field => field.required && !field.value.trim())
    const missingIds = missing.map((field) => field.id)
    if (!this.sameIds(missingIds, this.lastMissingIds)) {
      this.emit('validityChange', {
        valid: missingIds.length === 0,
        missingRequired: missing.map((field) => ({ id: field.id, label: field.label ?? undefined })),
      })
    }
    this.lastMissingIds = missingIds
  }

  private refreshHistory(): void {
    const canUndo = this.canUndo()
    const canRedo = this.canRedo()
    if (canUndo !== this.lastCanUndo || canRedo !== this.lastCanRedo) {
      this.emit('historyChange', { canUndo, canRedo })
    }
    this.lastCanUndo = canUndo
    this.lastCanRedo = canRedo
  }

  private sameIds(a: string[], b: string[]): boolean {
    return a.length === b.length && a.every((id, index) => id === b[index])
  }

  getHTML(): string {
    return this.editor.getHTML()
  }

  getJSON() {
    return this.editor.getJSON()
  }

  getText(): string {
    return this.editor.getText()
  }

  get isEmpty(): boolean {
    return this.editor.isEmpty
  }

  /** True in 'edit' and 'fill' modes (the document accepts input), false in 'view'. */
  get isEditable(): boolean {
    return this.editor.isEditable
  }

  /** Current mode: 'edit', 'fill' or 'view'. */
  get mode(): OphxEditorMode {
    if (!this.editor.isEditable) return 'view'
    return this.editor.storage.ophxTemplateFill.enabled ? 'fill' : 'edit'
  }

  setContent(content: Content, options: OphxSetContentOptions = {}): void {
    const styles = options.styles && sourceStyles(options.styles)
    const names = Object.keys(styles ?? {})
    const active = options.activeStylesheet === undefined ? names[0] : options.activeStylesheet
    if (active != null && !names.includes(active)) throw new Error('Unknown document stylesheet')
    this.loadSequence++
    this.finishLoading()
    this.archiveDefaults = {
      ...(names.length ? editorStyles(styles!, active) : this.initialStyles),
      title: options.title,
      filename: options.filename,
      specVersion: options.specVersion,
      language: options.language,
      metaXml: options.metaXml,
      bodyContentEditable: options.bodyContentEditable,
      assets: options.assets,
    }
    const emitUpdate = options.emitUpdate ?? false
    const name = this.archiveDefaults.activeStylesheet
    const css = name ? this.archiveDefaults.styles?.[name] ?? '' : ''
    const useJson = !names.length && typeof content === 'object' && !Array.isArray(content)
    const stored = useJson ? content?.attrs : readCaptionStyles(css)
    const captionStyle = options.captionStyle !== undefined ? options.captionStyle : stored?.captionStyle ?? null
    // Older drafts and JSON used one caption style for both kinds.
    const figureStyle = options.figureStyle !== undefined ? options.figureStyle
      : options.captionStyle !== undefined || stored?.figureStyle === undefined ? captionStyle : stored.figureStyle
    const glossaryStyle = options.glossaryStyle !== undefined ? options.glossaryStyle
      : stored?.glossaryStyle === undefined ? captionStyle : stored.glossaryStyle
    const replace = () => this.replaceDocument(content, emitUpdate, options.assets, { captionStyle, figureStyle, glossaryStyle },
      options.headingNumbering, useJson ? undefined : css)
    if (emitUpdate) this.runWithOrigin('api', replace)
    else {
      replace()
      this.revision++
      if (!this.dirty) this.savedRevision = this.revision
    }
    this.refreshStyles()
    this.refreshHistory()
  }

  /** Remove inline formatting from selected text or cells in a single undo step. */
  clearFormatting(): boolean {
    return this.runWithOrigin('api', () => clearSelectedFormatting(this.editor))
  }

  clearContent(options: OphxSetContentOptions = {}): void {
    this.setContent('<p></p>', options)
  }

  focus(position?: 'start' | 'end' | 'all' | number): this {
    this.editor.commands.focus(position)
    return this
  }

  blur(): this {
    this.editor.commands.blur()
    return this
  }

  /** Shortcut for setMode(editable ? 'edit' : 'view'). */
  setEditable(editable: boolean): this {
    return this.setMode(editable ? 'edit' : 'view', 'api')
  }

  /** Switch between full editing, template filling and read-only view. */
  setMode(mode: OphxEditorMode, origin: OphxModeOrigin = 'api'): this {
    if (this.loading) {
      this.loading.requested = mode
      this.loading.origin = origin
      return this
    }
    this.automaticFill = false
    const previousMode = this.mode
    this.applyMode(mode)
    if (mode !== previousMode) {
      this.emit('modeChange', { mode, previousMode, origin })
    }
    return this
  }

  private applyMode(mode: OphxEditorMode): void {
    this.editor.storage.ophxTemplateFill.enabled = mode === 'fill'
    this.editor.setEditable(mode !== 'view', false)
    // Re-render editor attributes (data-ophx-mode) and notify listeners such as the toolbar.
    this.editor.view.dispatch(this.editor.state.tr.setMeta(templateFillKey, mode))
    this.syncEditableControls()
  }

  /** Replace the whole document, even in fill mode where user edits outside fields are blocked. */
  private replaceDocument(content: Content, emitUpdate: boolean, assets: OphxDocument['assets'] = {},
    { captionStyle, figureStyle, glossaryStyle }: ReturnType<typeof readCaptionStyles>,
    headingNumbering?: string, css?: string): void {
    const storage = this.editor.storage.ophxTemplateFill
    this.imagePaste.abort()
    this.imagePaste = new AbortController()
    storage.bypass = true
    this.editor.view.dom.style.removeProperty('--ophx-navigation-space')
    try {
      this.videoPreview.replace(assets, () => this.editor.chain()
        .setContent(typeof content === 'string' ? prepareContent(content) : content, { emitUpdate })
        .command(({ tr }) => {
          tr.setMeta('ophxReplaceDocument', true).setMeta('addToHistory', false)
          tr.setDocAttribute('stylesheet', this.archiveDefaults.activeStylesheet ?? null)
          if (css !== undefined) {
            const heading = readHeadingStyle(css)
            const format = headingNumbering ?? heading.format
            tr.setDocAttribute('headingCounters', format === heading.format ? heading.counters : null)
            tr.setDocAttribute('headingNumbering', format)
          } else {
            const attrs = content && typeof content === 'object' && !Array.isArray(content) ? content.attrs : null
            tr.setDocAttribute('headingNumbering', headingNumbering ?? attrs?.headingNumbering ?? 'decimal')
            tr.setDocAttribute('headingCounters', attrs?.headingCounters ?? null)
          }
          if (tr.doc.attrs.glossaryStyle !== glossaryStyle) tr.setDocAttribute('glossaryStyle', glossaryStyle)
          if (tr.doc.attrs.figureStyle !== figureStyle) tr.setDocAttribute('figureStyle', figureStyle)
          if (tr.doc.attrs.captionStyle !== captionStyle) tr.setDocAttribute('captionStyle', captionStyle)
          return true
        }).run())
    } finally {
      storage.bypass = false
    }
  }

  undo(): boolean {
    return this.runWithOrigin('undo', () => this.editor.commands.undo())
  }

  redo(): boolean {
    return this.runWithOrigin('redo', () => this.editor.commands.redo())
  }

  canUndo(): boolean {
    return this.editor.can().undo()
  }

  canRedo(): boolean {
    return this.editor.can().redo()
  }

  private syncEditableControls(): void {
    const editable = this.editor.isEditable
    const structureEditable = editable && !this.editor.storage.ophxTemplateFill.enabled
    this.editor.view.dom
      .querySelectorAll<HTMLButtonElement>('.ophx-image-node__resize-handle')
      .forEach((button) => { button.disabled = !structureEditable })
    this.editor.view.dom.querySelectorAll<HTMLElement>('.ophx-caption-text')
      .forEach(field => { field.contentEditable = String(structureEditable) })
    this.editor.view.dom.dispatchEvent(new Event('ophx:editablechange'))
  }

  /** Temporary read-only state is not a user preference. Only the latest load releases it. */
  get isLoading(): boolean {
    return !!this.loading
  }

  private finishLoading(document?: OphxDocument): void {
    const pending = this.loading
    if (!pending) return
    this.loading = undefined
    const previousMode = pending.previous
    let mode = previousMode
    if (pending.requested) {
      mode = pending.requested
      this.automaticFill = false
    } else if (document && (previousMode === 'edit' || this.automaticFill)) {
      // Only relax fill mode if it came from a template, never a host restriction.
      this.automaticFill = document.bodyContentEditable === 'false'
      mode = this.automaticFill ? 'fill' : 'edit'
    }
    this.applyMode(mode)
    if (mode !== previousMode) {
      this.emit('modeChange', { mode, previousMode, origin: pending.origin ?? 'document' })
    }
  }

  /** Open a binary payload from a WebView bridge or HTTP response. */
  loadOphxBytes(bytes: Uint8Array | ArrayBuffer, filename?: string): Promise<OphxDocument> {
    const data = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes) : bytes
    return this.loadOphx(filename ? new File([data], filename) : new Blob([data]))
  }

  /**
   * Parse and load an .ophx archive; the archive's metadata becomes the default for saveOphx().
   * A template archive (<body contenteditable="false">) switches the editor to 'fill' mode.
   */
  async loadOphx(file: Blob): Promise<OphxDocument> {
    const sequence = ++this.loadSequence
    const revision = this.revision
    try {
      if (!this.loading) {
        this.loading = { previous: this.mode }
        this.applyMode('view')
      }
      const document = await importOphx(file)
      if (this.destroyed || sequence !== this.loadSequence) {
        throw new DOMException('Document load superseded', 'AbortError')
      }
      // Check before changing mode, metadata or history. Autosave can clear dirty during import.
      if (revision !== this.revision) {
        throw Object.assign(new DOMException('Document changed during import', 'AbortError'), {
          reason: 'documentChanged',
        })
      }
      const linked = editorStyles(sourceStyles(document.styles), document.activeStylesheet)
      const css = linked.styles[linked.activeStylesheet]
      this.archiveDefaults = {
        specVersion: document.specVersion,
        language: document.language,
        metaXml: document.metaXml,
        filename: document.filename,
        title: document.title,
        ...linked,
        bodyContentEditable: document.bodyContentEditable,
        assets: document.assets,
      }
      this.replaceDocument(document.html, false, document.assets, readCaptionStyles(css), undefined, css)
      this.refreshStyles()
      this.revision++
      this.savedRevision = this.revision
      this.finishLoading(document)
      this.updateDirty()
      this.refreshHistory()
      this.initFieldTracking()
      this.emit('documentLoaded', {
        title: document.title || undefined,
        filename: document.filename || undefined,
        mode: this.mode,
        fieldsCount: this.getFields().length,
      })
      return document
    } catch (error) {
      if (sequence === this.loadSequence && !this.destroyed) {
        this.finishLoading()
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          this.emitError('load', 'LOAD_FAILED', error instanceof Error ? error.message : String(error))
        }
      }
      throw error
    }
  }

  // An explicit export-only stylesheet must not change the open document.
  private styleExportOverride(options: OphxExportOptions) {
    const doc = this.editor.state.doc
    const lang = this.editor.view.dom.lang
    const styles = sourceStyles(options.styles ?? {})
    const name = options.activeStylesheet === undefined ? Object.keys(styles)[0] : options.activeStylesheet
    const { format, counters } = readHeadingStyle(name ? styles[name] ?? '' : '')
    const target = doc.type.create({ ...doc.attrs, headingNumbering: format, headingCounters: counters }, doc.content)
    return withDocumentRules(withCaptionStyle({ ...options, styles }, target, lang, false), target, lang)
  }

  /** Create an .ophx archive Blob; callers can persist it or pass it to downloadBlob(). */
  saveOphx(options: OphxExportOptions = {}): Promise<Blob> {
    const merged = mergeArchiveDefaults(this.archiveDefaults, options)
    const current = options.styles === undefined && merged.activeStylesheet === this.archiveDefaults.activeStylesheet
    const numbered = current ? { ...merged, styles: this.liveStyles } : this.styleExportOverride(merged)
    return exportOphx(this.getHTML(), numbered).catch((error: unknown) => {
      this.emitError('export', 'EXPORT_FAILED', error instanceof Error ? error.message : String(error))
      throw error
    })
  }

  /** Return binary OPHX data without initiating a browser download or acknowledging persistence. */
  async saveOphxBytes(options: OphxExportOptions = {}): Promise<Uint8Array> {
    const archive = await this.saveOphx(options)
    return new Uint8Array(await archive.arrayBuffer())
  }

  /** Trigger a browser download of the current document as an .ophx archive. */
  async downloadOphx(options: OphxExportOptions = {}): Promise<void> {
    const filename = options.filename ?? this.archiveDefaults?.filename ?? options.title ?? this.archiveDefaults?.title ?? this.locale.editor.defaultName
    const blob = await this.saveOphx(options)
    downloadBlob(blob, `${filename.replace(/\.ophx$/i, '')}.ophx`)
  }

  setSearchQuery(query: string): void {
    this.editor.commands.setSearchQuery(query)
  }

  getFields(): OphxFieldValue[] {
    const candidates = Array.from(this.editor.view.dom.querySelectorAll<HTMLElement>('[data-ophx-field]'))
      .filter((element) => {
        const id = element.getAttribute('data-ophx-field') ?? ''
        return element.classList.contains('ophx-field') &&
          element.getAttribute('contenteditable') === 'true' &&
          isValidOphxFieldId(id)
      })
    const idCounts = new Map<string, number>()
    for (const element of candidates) {
      const id = element.getAttribute('data-ophx-field')!
      idCounts.set(id, (idCounts.get(id) ?? 0) + 1)
    }
    return candidates
      .filter((element) => idCounts.get(element.getAttribute('data-ophx-field')!) === 1)
      .map((element) => ({
        id: element.getAttribute('data-ophx-field')!,
        label: element.getAttribute('data-ophx-label'),
        required: element.getAttribute('data-ophx-required') === 'true',
        value: element.textContent ?? '',
      }))
  }

  getMissingRequiredFields(): OphxFieldValue[] {
    return this.getFields().filter((field) => field.required && !field.value.trim())
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.loading = undefined
    this.imagePaste.abort()
    this.unmountGlossarySuggestions()
    this.unmountTableMenu?.()
    pickerImageHandlers.delete(this.editor)
    this.unmountImageDrop()
    this.unmountTableResize()
    this.unmountTablePrinting()
    this.unmountToolbar?.()
    this.unmountToolbar = null
    this.unmountPanel?.()
    this.unmountPanel = null
    this.editor.view.dom.removeEventListener('keydown', this.handleKeydown)
    this.preview.destroy()
    documentProperties.delete(this.editor)
    this.editor.destroy()
    releaseHistoryCache()
    this.videoPreview.clear()
    this.emit('destroyed', undefined)
    this.handlers.clear()
  }
}

// Keep the archive's own default.css when it exists but was not linked.
function editorStyles(styles: Record<string, string>, activeStylesheet?: string | null) {
  if (activeStylesheet != null) return { styles, activeStylesheet }
  return {
    styles: Object.hasOwn(styles, 'default.css') ? styles : { ...defaultDocumentStyles(), ...styles },
    activeStylesheet: 'default.css',
  }
}

function mergeArchiveDefaults(defaults: OphxExportOptions, options: OphxExportOptions): OphxExportOptions {
  const styles = options.styles ?? defaults.styles ?? {}
  const activeStylesheet = options.activeStylesheet === undefined
    ? options.styles === undefined ? defaults.activeStylesheet : Object.keys(styles)[0]
    : options.activeStylesheet

  let bodyContentEditable: 'true' | 'false' | undefined
  if (options.bodyContentEditable !== undefined) {
    bodyContentEditable = options.bodyContentEditable
  } else {
    // Legacy documents could carry bodyContentEditable: 'true', which OPHX 0.2.0 forbids.
    // Drop the inherited value silently (editable is the default); an explicit 'true' is
    // still rejected by exportOphx.
    bodyContentEditable = defaults?.bodyContentEditable === 'true' ? undefined : defaults?.bodyContentEditable
  }

  return {
    specVersion: options.specVersion ?? defaults?.specVersion,
    language: options.language ?? defaults?.language,
    metaXml: options.metaXml ?? defaults?.metaXml,
    filename: options.filename ?? defaults?.filename,
    title: options.title ?? defaults?.title,
    ...editorStyles(styles, activeStylesheet),
    assets: options.assets ?? defaults?.assets,
    bodyContentEditable,
  }
}
