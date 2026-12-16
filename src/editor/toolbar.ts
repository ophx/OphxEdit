import { editTitleGroup } from './title-group.js'
import { isTocSection } from './toc.js'
import { insertOrUpdateToc, updateContents } from './toc-command.js'
import { navigateToId } from './navigation.js'
import { documentProperties } from './document-properties.js'
import { mountToolbarLayout } from './toolbar-layout.js'
import { insertGlossary } from './glossary.js'
import { editorShortcuts } from './shortcuts.js'
import { closeHistory } from '@tiptap/pm/history'
import { createLinkTargets, type LinkTarget } from './link-targets.js'
import { TextSelection } from '@tiptap/pm/state'
import { anchorId, applyLink, canReplaceCaption, linkCaption } from './link-caption.js'
import { getMarkRange, type Editor } from '@tiptap/core'
import type { Transaction } from '@tiptap/pm/state'
import { canEditStructure } from './extensions.js'
import { format, resolveLocale, type DeepPartial, type OphxLocale, type OphxLocaleCode } from './i18n.js'

export interface ToolbarOptions {
  onInsertImage?: (file: File) => void
  /**
   * Root for the floating popovers (table, image, link, label). Pass the editor's shadow root when
   * the toolbar lives inside one; defaults to `document.body`.
   */
  popoverContainer?: ShadowRoot | HTMLElement
  /** Built-in locale ('ru' | 'en') or a resolved `OphxLocale` object. Defaults to 'en'. */
  locale?: OphxLocaleCode | OphxLocale
  /** Override individual strings or supply a full custom locale. */
  translations?: DeepPartial<OphxLocale>
}

function getButtons(locale: OphxLocale): Array<{ action: string; label: string; title: string }> {
  const t = locale.toolbar
  const icon = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
  return [
    { action: 'highlight', title: t.highlight!, label: icon('M4 16 15 5l4 4L8 20H4zM3 22h18M11 9l4 4') },
    { action: 'checklist', title: t.checklist!, label: icon('M3 3h6v6H3zM3 15h6v6H3zM4 5l2 2 4-5M13 6h8m-8 12h8') },
    { action: 'blockquote', title: t.blockquote!, label: icon('M4 3v18M9 7h12M9 16h8') },
    { action: 'pre', title: t.codeBlock ?? t.technicalText!, label: icon('M3 4h18v16H3zM10 9l-3 3 3 3m4-6 3 3-3 3') },
    { action: 'glossary', title: locale.panel.glossary, label: icon('M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14') },
    { action: 'toc', title: t.toc, label: icon('M4 5h16M8 12h12M8 19h12M4 12h.1M4 19h.1') },
    { action: 'bold', label: t.boldLabel, title: t.bold },
    { action: 'italic', label: t.italicLabel, title: t.italic },
    { action: 'underline', label: t.underlineLabel, title: t.underline },
    { action: 'strike', label: t.strikeLabel, title: t.strike },
    { action: 'code', label: '&lt;&gt;', title: t.inlineCode ?? 'code' },
    { action: 'sub', label: 'x₂', title: t.subscript ?? 'sub' },
    { action: 'sup', label: 'x²', title: t.superscript ?? 'sup' },
    { action: 'small', label: 'A<sub>a</sub>', title: t.smallText ?? 'small' },
    {
      action: 'bullet',
      label: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="7" cy="6" r="1.3"/><circle cx="7" cy="12" r="1.3"/><circle cx="7" cy="18" r="1.3"/><path d="M11 6h8M11 12h8M11 18h8"/></svg>',
      title: t.bulletList,
    },
    {
      action: 'ordered',
      label: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 4.8 5.2 4v4.2M3.8 8.2h2.8M3.8 10.8c.2-.5.6-.8 1.2-.8.8 0 1.2.4 1.2 1 0 .4-.3.8-.7 1.2l-1.6 1.5h2.5M3.8 16.2c.2-.5.6-.8 1.2-.8.8 0 1.2.4 1.2.9 0 .5-.4.8-1 .8.7 0 1.1.3 1.1.9 0 .6-.5 1-1.3 1-.6 0-1-.2-1.3-.7"/></svg>',
      title: t.orderedList,
    },
    {
      action: 'outdent',
      label: icon('M20 12H4m6-6-6 6 6 6'),
      title: t.outdent,
    },
    {
      action: 'indent',
      label: icon('M4 12h16m-6-6 6 6-6 6'),
      title: t.indent,
    },
    { action: 'link', label: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 13.5a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.7 1.7"/><path d="M14 10.5a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.9l1.7-1.7"/></svg>', title: t.link },
    { action: 'image', label: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></svg>', title: t.image },
    { action: 'table', label: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 10h18M9 4v16M15 4v16"/></svg>', title: t.table },
  ]
}

function createImageInput(editor: Editor, onInsertImage?: ToolbarOptions['onInsertImage']) {
  const imageInput = editor.view.dom.ownerDocument.createElement('input')
  imageInput.type = 'file'
  imageInput.accept = 'image/*'
  imageInput.hidden = true
  imageInput.addEventListener('change', () => {
    const file = imageInput.files?.[0]
    if (file && !editor.isDestroyed && canEditStructure(editor)) {
      if (onInsertImage) onInsertImage(file)
      else {
        const reader = new FileReader()
        reader.addEventListener('load', () => {
          if (!editor.isDestroyed && canEditStructure(editor) && typeof reader.result === 'string') editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run()
        })
        reader.readAsDataURL(file)
      }
    }
    imageInput.value = ''
  })
  return imageInput
}

const insertDialogs = new WeakMap<Editor, {
  table: () => void
  image: () => void
  link: () => void
}>()

/** Reuse the toolbar icons, dialogs and commands even when buttons are in overflow. */
export function insertionActions(editor: Editor, locale: OphxLocale) {
  const dialogs = insertDialogs.get(editor)
  const buttons = getButtons(locale)
  const actions = ['glossary', 'table', 'image', 'link', 'toc', 'pre', 'blockquote', 'bullet', 'ordered', 'checklist']
  return actions.filter(action => action !== 'link' || dialogs).map(action => {
    const button = buttons.find(item => item.action === action)!
    const run = () => {
      switch (action) {
        case 'table':
          if (dialogs) dialogs.table()
          else editor.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          break
        case 'image':
          if (dialogs) dialogs.image()
          else createImageInput(editor).click()
          break
        case 'toc': insertOrUpdateToc(editor, locale); break
        case 'link': dialogs?.link(); break
        default: runAction(action, editor, locale)
      }
    }
    return { ...button, run }
  })
}

/** Mounts an optional accessible toolbar; consumers can provide their own UI instead. */
export function mountToolbar(host: HTMLElement, editor: Editor, options: ToolbarOptions = {}): () => void {
  host.classList.add('ophx-toolbar')
  host.replaceChildren()
  const locale = resolveLocale(options.locale, options.translations)
  // Popovers must live in the same tree as the toolbar, otherwise they stay unstyled inside a shadow root.
  const ownerDocument = host.ownerDocument
  const shortcuts = editorShortcuts(ownerDocument, locale.toolbar)
  function describe(button: HTMLElement, action: string, fallback: string) {
    const shortcut = shortcuts.get(action)
    button.title = shortcut ? `${shortcut.label} (${shortcut.keys})` : fallback
    button.setAttribute('aria-label', shortcut?.label ?? fallback)
    if (shortcut) button.setAttribute('aria-keyshortcuts', shortcut.aria)
  }
  const popoverContainer: ShadowRoot | HTMLElement = options.popoverContainer ?? ownerDocument.body
  const tools = ownerDocument.createElement('div')
  tools.className = 'ophx-toolbar__tools'
  host.append(tools)

  const setPopupVisible = (node: HTMLElement, visible: boolean) => {
    node.style.display = visible ? '' : 'none'
    node.hidden = !visible
  }

  const formatWrap = ownerDocument.createElement('div')
  formatWrap.className = 'ophx-toolbar__style-wrap'

  const formatButton = ownerDocument.createElement('button')
  formatButton.type = 'button'
  formatButton.className = 'ophx-toolbar__style'
  formatButton.setAttribute('aria-label', locale.toolbar.style)
  formatButton.setAttribute('aria-haspopup', 'listbox')
  formatButton.setAttribute('aria-expanded', 'false')

  const formatLabel = ownerDocument.createElement('span')
  formatLabel.className = 'ophx-toolbar__style-label'
  formatButton.append(formatLabel)

  const formatMenu = ownerDocument.createElement('div')
  formatMenu.className = 'ophx-toolbar__style-menu'
  setPopupVisible(formatMenu, false)

  const codeBlockLabel = locale.toolbar.codeBlock ?? 'pre'
  const formatOptions = [
    { value: 'title', label: locale.toolbar.styleHeading1, className: 'ophx-toolbar__style-preview--h1' },
    { value: 'subtitle', label: locale.toolbar.styleSubtitle!, className: 'ophx-toolbar__style-preview--p' },
    { value: 'p', label: locale.toolbar.styleParagraph, className: 'ophx-toolbar__style-preview--p' },
    { value: '2', label: locale.toolbar.styleHeading2, className: 'ophx-toolbar__style-preview--h2' },
    { value: '3', label: locale.toolbar.styleHeading3, className: 'ophx-toolbar__style-preview--h3' },
    ...[4, 5, 6].map(level => ({ value: String(level), label: format(locale.toolbar.styleHeading, { level }),
      className: 'ophx-toolbar__style-preview--h3' })),
  ]

  const applySelectedStyle = (value: string) => {
    if (!canEditStructure(editor)) return
    if (value === 'title' || value === 'subtitle') editTitleGroup(editor, value)
    else if (!editor.isActive('ophxHgroup')) {
      const chain = editor.chain().focus()
      if (value === 'p') chain.setParagraph().run()
      else chain.setHeading({ level: Number(value) as 2 | 3 | 4 | 5 | 6 }).run()
    }
    closeMenu()
  }

  for (const option of formatOptions) {
    const item = ownerDocument.createElement('button')
    item.type = 'button'
    item.className = 'ophx-toolbar__style-option'
    item.dataset.value = option.value
    describe(item, option.value, option.label)
    item.setAttribute('role', 'option')
    item.setAttribute('aria-selected', 'false')
    item.innerHTML = `<span class="ophx-toolbar__style-preview ${option.className}">${option.label}</span>`
    item.addEventListener('mousedown', (event) => {
      event.preventDefault()
      event.stopPropagation()
    })
    item.addEventListener('click', () => applySelectedStyle(option.value))
    formatMenu.append(item)
  }

  let isMenuOpen = false

  const openMenu = () => {
    isMenuOpen = true
    setPopupVisible(formatMenu, true)
    formatButton.setAttribute('aria-expanded', 'true')
  }

  const closeMenu = () => {
    isMenuOpen = false
    setPopupVisible(formatMenu, false)
    formatButton.setAttribute('aria-expanded', 'false')
  }

  formatButton.addEventListener('click', (event) => {
    event.stopPropagation()
    if (isMenuOpen) closeMenu()
    else {
      openMenu()
    }
  })

  formatButton.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu()
  })

  const outsideMenus = (event: MouseEvent) => {
    const path = event.composedPath()
    const clickedInsideFormat = path.includes(formatWrap)
    if (!clickedInsideFormat) closeMenu()
  }
  ownerDocument.addEventListener('click', outsideMenus)

  formatWrap.append(formatButton, formatMenu)
  const properties = documentProperties.get(editor)
  const selectors = ownerDocument.createElement('div')
  selectors.className = 'ophx-toolbar__selectors'
  const stylesheet = ownerDocument.createElement('select')
  stylesheet.className = 'ophx-toolbar__stylesheet'
  stylesheet.setAttribute('aria-label', locale.toolbar.stylesheet ?? 'CSS')
  const refreshStyles = () => {
    if (!properties) return
    const { styles, activeStylesheet } = properties.read()
    stylesheet.replaceChildren()
    for (const name of ['', ...Object.keys(styles ?? {})]) {
      const option = ownerDocument.createElement('option')
      option.value = name
      option.textContent = name || locale.toolbar.noStyle || '—'
      stylesheet.append(option)
    }
    stylesheet.value = activeStylesheet ?? ''
    stylesheet.title = stylesheet.selectedOptions[0]?.textContent ?? ''
  }
  if (properties) {
    refreshStyles()
    stylesheet.addEventListener('change', () => {
      const activeStylesheet = stylesheet.value || null
      if (canEditStructure(editor) && activeStylesheet !== properties.read().activeStylesheet) {
        properties.write({ activeStylesheet })
      }
    })
    editor.view.dom.addEventListener('ophx:propertieschange', refreshStyles)
    selectors.append(stylesheet)
  }
  selectors.append(formatWrap)
  tools.append(selectors)

  const buttons = new Map<string, HTMLButtonElement>()
  for (const item of getButtons(locale)) {
    const button = ownerDocument.createElement('button')
    button.type = 'button'
    button.className = 'ophx-toolbar__button'
    button.dataset.action = item.action
    button.innerHTML = item.label
    describe(button, item.action, item.title)
    button.addEventListener('mousedown', (event) => event.preventDefault())
    button.addEventListener('click', (event) => {
      if (item.action === 'toc') {
        insertOrUpdateToc(editor, locale)
        return
      }
      if (item.action === 'link') {
        openLinkPopover()
        return
      }
      if (item.action === 'table') {
        openTablePopover()
        return
      }
      if (item.action === 'label') {
        event.stopPropagation()
        openLabelEditor()
        return
      }
      if (!canEditStructure(editor)) return
      if (item.action === 'image') imageInput.click()
      else runAction(item.action, editor, locale)
    })
    buttons.set(item.action, button)
  }
  const layout = mountToolbarLayout(host, tools, buttons, editor, locale.toolbar, closeMenu)

  const imageInput = createImageInput(editor, options.onInsertImage)
  host.append(imageInput)

  const tablePopover = ownerDocument.createElement('form')
  tablePopover.className = 'ophx-table-popover'
  tablePopover.setAttribute('aria-label', locale.toolbar.tablePopover)
  tablePopover.hidden = true
  tablePopover.innerHTML = `
    <label class="ophx-table-popover__label">${locale.toolbar.rows}<input name="rows" type="number" min="1" max="30" value="3" required></label>
    <label class="ophx-table-popover__label">${locale.toolbar.cols}<input name="cols" type="number" min="1" max="20" value="3" required></label>
    <label class="ophx-table-popover__header"><input name="header" type="checkbox" checked> ${locale.toolbar.headerRow}</label>
    <button class="ophx-table-popover__insert" type="submit">${locale.toolbar.insertTable}</button>
  `
  popoverContainer.append(tablePopover)
  const tableButton = buttons.get('table')!
  const tableRowsInput = tablePopover.querySelector<HTMLInputElement>('input[name="rows"]')!
  const tableColsInput = tablePopover.querySelector<HTMLInputElement>('input[name="cols"]')!
  const tableHeaderInput = tablePopover.querySelector<HTMLInputElement>('input[name="header"]')!

  tableRowsInput.addEventListener('input', () => {
    tableHeaderInput.disabled = Number(tableRowsInput.value) < 2
  })

  let tableAtCaret = false
  const positionTablePopover = () => {
    if (tablePopover.hidden) return
    const rect = tableAtCaret
      ? editor.view.coordsAtPos(editor.state.selection.from)
      : layout.anchor(tableButton).getBoundingClientRect()
    const width = tablePopover.offsetWidth
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    tablePopover.style.left = `${left}px`
    tablePopover.style.top = `${Math.min(rect.bottom + 8, window.innerHeight - tablePopover.offsetHeight - 8)}px`
  }

  function closeTablePopover(): void {
    tablePopover.hidden = true
    tableButton.setAttribute('aria-expanded', 'false')
    window.removeEventListener('resize', positionTablePopover)
    document.removeEventListener('scroll', positionTablePopover, true)
  }

  function openTablePopover(atCaret = false): void {
    if (!canEditStructure(editor)) return
    if (!tablePopover.hidden && !atCaret) {
      closeTablePopover()
      return
    }
    tableAtCaret = atCaret
    tablePopover.hidden = false
    tableButton.setAttribute('aria-expanded', 'true')
    positionTablePopover()
    window.addEventListener('resize', positionTablePopover)
    document.addEventListener('scroll', positionTablePopover, true)
    tableRowsInput.focus()
    tableRowsInput.select()
  }

  tableButton.setAttribute('aria-haspopup', 'dialog')
  tableButton.setAttribute('aria-expanded', 'false')
  tablePopover.addEventListener('mousedown', (event) => event.stopPropagation())
  tablePopover.addEventListener('submit', (event) => {
    event.preventDefault()
    const rows = Math.max(1, Math.min(30, Number(tableRowsInput.value) || 1))
    const cols = Math.max(1, Math.min(20, Number(tableColsInput.value) || 1))
    tableRowsInput.value = String(rows)
    tableColsInput.value = String(cols)
    editor.chain().focus().insertTable({ rows, cols, withHeaderRow: rows > 1 && tableHeaderInput.checked }).run()
    closeTablePopover()
  })
  tablePopover.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeTablePopover()
      tableButton.focus()
    }
  })
  const handleTableOutsideClick = (event: MouseEvent) => {
    const path = event.composedPath()
    if (!path.includes(tablePopover) && !path.includes(tableButton)) closeTablePopover()
  }
  document.addEventListener('click', handleTableOutsideClick)

  const imagePopover = ownerDocument.createElement('div')
  imagePopover.className = 'ophx-image-popover'
  imagePopover.setAttribute('role', 'dialog')
  imagePopover.setAttribute('aria-label', locale.toolbar.imageSize)
  imagePopover.hidden = true
  imagePopover.innerHTML = `
    <span class="ophx-image-popover__arrow" aria-hidden="true"></span>
    <div class="ophx-image-popover__heading">${locale.toolbar.textWrap}</div>
    <div class="ophx-image-popover__choices" role="group" aria-label="${locale.toolbar.textWrap}">
      <button class="ophx-image-popover__choice" type="button" data-wrap="none" aria-label="${locale.toolbar.textWrapNone}" title="${locale.toolbar.textWrapNone}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1"/><path d="M14 5h7M14 8h7M3 14h18M3 18h18"/></svg></button>
      <button class="ophx-image-popover__choice" type="button" data-wrap="left" aria-label="${locale.toolbar.textWrapLeft}" title="${locale.toolbar.textWrapLeft}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="8" height="10" rx="1"/><path d="M14 5h7M14 8h7M14 11h7M3 18h18"/></svg></button>
      <button class="ophx-image-popover__choice" type="button" data-wrap="right" aria-label="${locale.toolbar.textWrapRight}" title="${locale.toolbar.textWrapRight}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="13" y="4" width="8" height="10" rx="1"/><path d="M3 5h7M3 8h7M3 11h7M3 18h18"/></svg></button>
    </div>
    <div class="ophx-image-popover__heading">${locale.toolbar.alignment}</div>
    <div class="ophx-image-popover__choices" role="group" aria-label="${locale.toolbar.alignImage}">
      <button class="ophx-image-popover__choice" type="button" data-align="left" aria-label="${locale.toolbar.alignLeft}" title="${locale.toolbar.alignLeft}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3v18M8 6h12v5H8zM8 15h12"/></svg></button>
      <button class="ophx-image-popover__choice" type="button" data-align="center" aria-label="${locale.toolbar.alignCenter}" title="${locale.toolbar.alignCenter}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M4 6h16v5H4zM4 15h16"/></svg></button>
      <button class="ophx-image-popover__choice" type="button" data-align="right" aria-label="${locale.toolbar.alignRight}" title="${locale.toolbar.alignRight}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 3v18M4 6h12v5H4zM4 15h12"/></svg></button>
    </div>
    <div class="ophx-image-popover__size" aria-live="polite"></div>
  `
  popoverContainer.append(imagePopover)

  const imageSizeLabel = imagePopover.querySelector<HTMLElement>('.ophx-image-popover__size')!
  let selectedImagePosition: number | null = null

  const selectedImageElement = (): HTMLImageElement | null => {
    if (!editor.isActive('image')) return null
    const node = editor.view.nodeDOM(editor.state.selection.from)
    return node instanceof HTMLElement ? node.querySelector('img') : null
  }

  const positionImagePopover = () => {
    const image = selectedImageElement()
    if (imagePopover.hidden || !image) return
    const rect = image.getBoundingClientRect()
    const anchorX = rect.left + rect.width / 2
    const padding = 8
    const width = imagePopover.offsetWidth
    const height = imagePopover.offsetHeight
    const left = Math.max(padding, Math.min(anchorX - width / 2, window.innerWidth - width - padding))
    const fitsBelow = rect.bottom + height + 12 <= window.innerHeight - padding
    imagePopover.style.left = `${left}px`
    imagePopover.style.top = `${fitsBelow ? rect.bottom + 10 : Math.max(padding, rect.top - height - 10)}px`
    imagePopover.dataset.placement = fitsBelow ? 'bottom' : 'top'
    imagePopover.style.setProperty('--ophx-image-arrow-left', `${Math.max(14, Math.min(anchorX - left, width - 14))}px`)
  }

  function closeImagePopover(): void {
    imagePopover.hidden = true
    window.removeEventListener('resize', positionImagePopover)
    document.removeEventListener('scroll', positionImagePopover, true)
  }

  function openImagePopover(): void {
    if (!canEditStructure(editor)) return
    if (!imagePopover.hidden) return
    const image = selectedImageElement()
    if (!image) return

    selectedImagePosition = editor.state.selection.from
    imagePopover.hidden = false
    syncImagePopover()
    positionImagePopover()
    if (!image.complete) {
      image.addEventListener('load', () => {
        syncImagePopover()
        positionImagePopover()
      }, { once: true })
    }
    window.addEventListener('resize', positionImagePopover)
    document.addEventListener('scroll', positionImagePopover, true)
  }

  const updateSelectedImage = (attributes: { textWrap?: 'none' | 'left' | 'right'; alignment?: 'left' | 'center' | 'right' }) => {
    if (selectedImagePosition === null) return
    editor.chain().focus().setNodeSelection(selectedImagePosition).updateAttributes('image', attributes).run()
  }

  const syncImagePopover = () => {
    if (imagePopover.hidden || !editor.isActive('image')) return
    const attrs = editor.getAttributes('image')
    const image = selectedImageElement()
    if (image) imageSizeLabel.textContent = format(locale.toolbar.imageSizeHint, { width: Math.round(image.getBoundingClientRect().width) })
    for (const choice of imagePopover.querySelectorAll<HTMLButtonElement>('[data-wrap]')) {
      const selected = choice.dataset.wrap === (attrs.textWrap ?? 'none')
      choice.classList.toggle('is-selected', selected)
      choice.setAttribute('aria-pressed', String(selected))
    }
    for (const choice of imagePopover.querySelectorAll<HTMLButtonElement>('[data-align]')) {
      const selected = choice.dataset.align === (attrs.alignment ?? 'left')
      choice.classList.toggle('is-selected', selected)
      choice.setAttribute('aria-pressed', String(selected))
    }
  }

  imagePopover.addEventListener('mousedown', (event) => event.stopPropagation())
  imagePopover.addEventListener('click', (event) => {
    const choice = (event.target as HTMLElement).closest<HTMLButtonElement>('.ophx-image-popover__choice')
    if (!choice) return
    if (choice.dataset.wrap === 'none' || choice.dataset.wrap === 'left' || choice.dataset.wrap === 'right') {
      updateSelectedImage({ textWrap: choice.dataset.wrap })
    }
    if (choice.dataset.align === 'left' || choice.dataset.align === 'center' || choice.dataset.align === 'right') {
      updateSelectedImage({ alignment: choice.dataset.align, textWrap: 'none' })
    }
  })
  imagePopover.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeImagePopover()
    }
  })
  const handleImageOutsideClick = (event: MouseEvent) => {
    const path = event.composedPath()
    const clickedEditorImage = path.some((node) => {
      if (!(node instanceof Element)) return false
      const imageNode = node.closest('.ophx-image-node')
      return Boolean(imageNode && editor.view.dom.contains(imageNode))
    })
    if (!path.includes(imagePopover) && !clickedEditorImage) closeImagePopover()
  }
  document.addEventListener('click', handleImageOutsideClick)


  const linkId = 'ophx-link-' + editor.instanceId
  const linkPopover = ownerDocument.createElement('form')
  linkPopover.className = 'ophx-link-popover'
  linkPopover.setAttribute('role', 'dialog')
  linkPopover.setAttribute('aria-label', locale.toolbar.linkDialog)
  linkPopover.hidden = true
  linkPopover.innerHTML = `
    <span class="ophx-link-popover__arrow" aria-hidden="true"></span>
    <label class="ophx-link-popover__label" for="${linkId}-url">${locale.toolbar.linkAddress}</label>
    <div class="ophx-link-popover__row">
      <input class="ophx-link-popover__input" id="${linkId}-url" type="text" required placeholder="${locale.toolbar.linkPlaceholder}" autocomplete="url">
    </div>
    <label class="ophx-link-popover__label" for="${linkId}-caption">${locale.toolbar.linkCaption}</label>
    <div class="ophx-link-popover__row">
      <input class="ophx-link-popover__input" id="${linkId}-caption" name="caption" autocomplete="off">
    </div>
    <div class="ophx-link-targets"></div>
    <div class="ophx-link-popover__actions">
      <button class="ophx-link-popover__go" type="button">${locale.toolbar.linkGo}</button>
      <button class="ophx-link-popover__remove" type="button">${locale.toolbar.linkRemove}</button>
      <button class="ophx-link-popover__submit" type="submit">${locale.toolbar.ok}</button>
    </div>
  `
  popoverContainer.append(linkPopover)

  const linkInput = linkPopover.querySelector<HTMLInputElement>('.ophx-link-popover__input')!
  const captionInput = linkPopover.querySelector<HTMLInputElement>('[name="caption"]')!
  const goLinkButton = linkPopover.querySelector<HTMLButtonElement>('.ophx-link-popover__go')!
  const removeLinkButton = linkPopover.querySelector<HTMLButtonElement>('.ophx-link-popover__remove')!
  const linkButton = buttons.get('link')!
  let linkRange: { from: number; to: number } | null = null

  const showTargets = createLinkTargets(linkPopover.querySelector<HTMLElement>('.ophx-link-targets')!,
    locale.toolbar, target => submitLink('#' + encodeURIComponent(target.id), target))

  const positionLinkPopover = () => {
    if (linkPopover.hidden || !linkRange) return
    try {
      const start = editor.view.coordsAtPos(linkRange.from)
      const end = editor.view.coordsAtPos(linkRange.to)
      const anchorX = (start.left + end.right) / 2
      const viewportPadding = 8
      const width = linkPopover.offsetWidth
      const height = linkPopover.offsetHeight
      const left = Math.max(viewportPadding, Math.min(anchorX - width / 2, window.innerWidth - width - viewportPadding))
      const fitsBelow = end.bottom + height + 14 <= window.innerHeight - viewportPadding
      const top = fitsBelow
        ? end.bottom + 12
        : Math.max(viewportPadding, start.top - height - 12)

      linkPopover.style.left = `${left}px`
      linkPopover.style.top = `${top}px`
      linkPopover.dataset.placement = fitsBelow ? 'bottom' : 'top'
      linkPopover.style.setProperty('--ophx-link-arrow-left', `${Math.max(14, Math.min(anchorX - left, width - 14))}px`)
    } catch {
      closeLinkPopover()
    }
  }

  function closeLinkPopover(): void {
    linkPopover.hidden = true
    linkButton.setAttribute('aria-expanded', 'false')
    window.removeEventListener('resize', positionLinkPopover)
    document.removeEventListener('scroll', positionLinkPopover, true)
  }

  function openLinkPopover(toggle = true): void {
    if (!canEditStructure(editor)) return
    if (!linkPopover.hidden && toggle) {
      closeLinkPopover()
      return
    }

    if (editor.state.selection.empty && editor.isActive('link')) {
      editor.chain().extendMarkRange('link').run()
    }
    const selection = editor.state.selection
    if (!(selection instanceof TextSelection)) return

    linkRange = { from: selection.from, to: selection.to }
    linkInput.value = editor.getAttributes('link').href as string ?? ''
    linkInput.setCustomValidity('')
    captionInput.value = editor.state.doc.textBetween(selection.from, selection.to)
    captionInput.readOnly = !canReplaceCaption(selection)
    captionInput.placeholder = linkCaption(editor.state.doc, linkInput.value)
    removeLinkButton.hidden = !editor.isActive('link')
    goLinkButton.hidden = !linkInput.value
    showTargets(editor.state.doc, linkInput.value.startsWith('#') ? anchorId(linkInput.value) : '')
    linkPopover.hidden = false
    linkButton.setAttribute('aria-expanded', 'true')
    positionLinkPopover()
    window.addEventListener('resize', positionLinkPopover)
    document.addEventListener('scroll', positionLinkPopover, true)
    linkInput.focus()
    linkInput.select()
  }

  linkButton.setAttribute('aria-haspopup', 'dialog')
  linkButton.setAttribute('aria-expanded', 'false')
  const handleLinkPointerOver = (event: PointerEvent) => {
    const target = event.target as HTMLElement
    const anchor = target.closest<HTMLAnchorElement>('a[href]')
    // TOC links are nodes. Mutating their title causes ProseMirror to redraw
    // the link under the pointer, repeatedly firing pointerover before the click.
    if (!anchor || anchor.closest(':is(nav, section)[data-type="toc"]') || !editor.view.dom.contains(anchor)) return
    if (anchor.title !== locale.toolbar.linkHelp) anchor.title = locale.toolbar.linkHelp
  }
  function followLink(value: string) {
    const href = value.trim()
    if (!href.startsWith('#')) return openLinkInNewTab(href)
    closeLinkPopover()
    navigateToId(editor, anchorId(href))
  }
  const handleEditorLinkClick = (event: MouseEvent) => {
    if (event.type === 'click' && event.defaultPrevented) return
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!anchor || !editor.view.dom.contains(anchor)) return

    const href = anchor.getAttribute('href')!
    if (event.type === 'contextmenu') {
      if (!canEditStructure(editor)) return
      const pos = editor.view.posAtDOM(anchor, 0)
      const range = getMarkRange(editor.state.doc.resolve(pos), editor.schema.marks.link, { href })
      if (!range) return
      event.preventDefault()
      editor.commands.setTextSelection(range)
      openLinkPopover(false)
      return
    }

    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    closeLinkPopover()
    followLink(href)
  }
  editor.view.dom.addEventListener('contextmenu', handleEditorLinkClick, true)
  editor.view.dom.addEventListener('pointerover', handleLinkPointerOver)
  editor.view.dom.addEventListener('click', handleEditorLinkClick)
  linkPopover.addEventListener('mousedown', (event) => event.stopPropagation())
  linkPopover.addEventListener('submit', (event) => {
    event.preventDefault()
    submitLink(linkInput.value.trim())
  })
  function submitLink(href: string, target?: LinkTarget) {
    if (!linkRange) return
    if (!href) {
      linkInput.focus()
      return
    }
    if (!canEditStructure(editor) || linkPopover.hidden) return
    if (!applyLink(editor, linkRange, href, captionInput.value, target)) {
      linkInput.setCustomValidity(locale.toolbar.linkInvalid!)
      linkInput.reportValidity()
      return
    }
    editor.view.focus()
    closeLinkPopover()
  }
  goLinkButton.addEventListener('click', () => followLink(linkInput.value))
  linkInput.addEventListener('input', () => {
    linkInput.setCustomValidity('')
    captionInput.placeholder = linkCaption(editor.state.doc, linkInput.value.trim())
    goLinkButton.hidden = !linkInput.value.trim()
  })
  removeLinkButton.addEventListener('click', () => {
    if (!linkRange) return
    editor.chain().focus().setTextSelection(linkRange).extendMarkRange('link').unsetLink().run()
    closeLinkPopover()
  })
  linkPopover.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeLinkPopover()
      linkButton.focus()
    }
  })
  const handleLinkOutsideClick = (event: MouseEvent) => {
    const path = event.composedPath()
    if (!path.includes(linkPopover) && !path.includes(linkButton)) closeLinkPopover()
  }
  document.addEventListener('click', handleLinkOutsideClick)

  const LABEL_PRESETS = ['важно', 'идея']
  const labelPopover = ownerDocument.createElement('form')
  labelPopover.className = 'ophx-link-popover ophx-label-popover'
  labelPopover.setAttribute('role', 'dialog')
  labelPopover.hidden = true
  labelPopover.innerHTML = `
    <span class="ophx-link-popover__arrow" aria-hidden="true"></span>
    <div class="ophx-label-popover__view">
      <span class="ophx-link-popover__label">${locale.toolbar.label}</span>
      <div class="ophx-label-popover__name"><mark class="ophx-label-popover__chip"></mark></div>
      <div class="ophx-link-popover__actions ophx-label-popover__view-actions">
        <button class="ophx-link-popover__remove" type="button" data-label-remove>${locale.toolbar.labelRemove}</button>
        <button class="ophx-link-popover__submit" type="button" data-label-edit>${locale.toolbar.labelEdit}</button>
      </div>
    </div>
    <div class="ophx-label-popover__edit">
      <label class="ophx-link-popover__label" for="ophx-label-name">${locale.toolbar.labelName}</label>
      <div class="ophx-link-popover__row">
        <input class="ophx-link-popover__input" id="ophx-label-name" type="text" placeholder="${locale.toolbar.labelPlaceholder}" autocomplete="off" maxlength="60">
      </div>
      <div class="ophx-label-popover__presets" role="group" aria-label="${locale.toolbar.labelPresets}"></div>
      <div class="ophx-link-popover__actions">
        <button class="ophx-link-popover__remove" type="button" data-label-remove>${locale.toolbar.labelRemove}</button>
        <button class="ophx-link-popover__submit" type="submit">${locale.toolbar.ok}</button>
      </div>
    </div>
  `
  popoverContainer.append(labelPopover)

  const labelInput = labelPopover.querySelector<HTMLInputElement>('#ophx-label-name')!
  const labelChip = labelPopover.querySelector<HTMLElement>('.ophx-label-popover__chip')!
  const labelPresets = labelPopover.querySelector<HTMLElement>('.ophx-label-popover__presets')!
  const labelEditButton = labelPopover.querySelector<HTMLButtonElement>('[data-label-edit]')!
  const labelRemoveButtons = labelPopover.querySelectorAll<HTMLButtonElement>('[data-label-remove]')
  const labelViewActions = labelPopover.querySelector<HTMLElement>('.ophx-label-popover__view-actions')!
  const labelButton = buttons.get('label')
  let labelRange: { from: number; to: number } | null = null
  let labelMode: 'view' | 'edit' = 'edit'
  let labelIsExisting = false

  const positionLabelPopover = () => {
    if (labelPopover.hidden || !labelRange) return
    if (!positionPopoverAtRange(editor, labelPopover, labelRange)) closeLabelPopover()
  }

  function closeLabelPopover(): void {
    labelPopover.hidden = true
    labelButton?.setAttribute('aria-expanded', 'false')
    window.removeEventListener('resize', positionLabelPopover)
    document.removeEventListener('scroll', positionLabelPopover, true)
  }

  function documentLabels(): string[] {
    const names = new Set(LABEL_PRESETS)
    editor.state.doc.descendants((node) => {
      for (const mark of node.marks) {
        if (mark.type.name === 'label' && mark.attrs.label) names.add(String(mark.attrs.label))
      }
    })
    return [...names]
  }

  function renderLabelPresets(current: string): void {
    labelPresets.replaceChildren()
    for (const name of documentLabels()) {
      const preset = ownerDocument.createElement('button')
      preset.type = 'button'
      preset.className = 'ophx-label-popover__preset'
      preset.classList.toggle('is-selected', name === current)
      const swatch = ownerDocument.createElement('mark')
      swatch.dataset.label = name
      swatch.textContent = name
      preset.append(swatch)
      preset.addEventListener('click', () => applyLabel(name))
      labelPresets.append(preset)
    }
  }

  function showLabelPopover(range: { from: number; to: number }, name: string, mode: 'view' | 'edit'): void {
    labelRange = range
    labelMode = mode
    labelPopover.dataset.mode = mode
    labelPopover.setAttribute('aria-label', mode === 'view' ? format(locale.toolbar.labelAria, { name }) : locale.toolbar.labelSet)
    labelChip.textContent = name
    labelChip.dataset.label = name
    labelViewActions.hidden = !canEditStructure(editor)
    labelRemoveButtons.forEach((button) => { button.hidden = !labelIsExisting })
    labelInput.value = name
    renderLabelPresets(name)
    labelPopover.hidden = false
    labelButton?.setAttribute('aria-expanded', String(mode === 'edit'))
    positionLabelPopover()
    window.addEventListener('resize', positionLabelPopover)
    document.addEventListener('scroll', positionLabelPopover, true)
    if (mode === 'edit') {
      labelInput.focus()
      labelInput.select()
    }
  }

  function openLabelEditor(): void {
    if (!canEditStructure(editor)) return
    if (!labelPopover.hidden && labelMode === 'edit') {
      closeLabelPopover()
      return
    }
    if (editor.state.selection.empty && editor.isActive('label')) {
      editor.chain().extendMarkRange('label').run()
    }
    const { from, to, empty } = editor.state.selection
    if (empty) return
    labelIsExisting = editor.isActive('label')
    const current = labelIsExisting ? String(editor.getAttributes('label').label ?? '') : ''
    showLabelPopover({ from, to }, current, 'edit')
  }

  function applyLabel(name: string): void {
    const label = name.trim()
    if (!labelRange) return
    if (!label) {
      labelInput.focus()
      return
    }
    editor.chain().focus().setTextSelection(labelRange).setMark('label', { label }).run()
    closeLabelPopover()
  }

  labelButton?.setAttribute('aria-haspopup', 'dialog')
  labelButton?.setAttribute('aria-expanded', 'false')

  const findLabelAt = (event: MouseEvent) => {
    const target = event.target as HTMLElement
    const markElement = target.closest<HTMLElement>('mark')
    if (!markElement || !editor.view.dom.contains(markElement) || target.closest('a[href]')) return null
    const position = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })
    const labelType = editor.schema.marks.label
    if (!position || !labelType) return null
    const $pos = editor.state.doc.resolve(position.pos)
    const range = getMarkRange($pos, labelType)
      ?? (position.pos > 0 ? getMarkRange(editor.state.doc.resolve(position.pos - 1), labelType) : undefined)
    if (!range) return null
    let name = markElement.dataset.label ?? ''
    editor.state.doc.nodesBetween(range.from, range.to, (node) => {
      const mark = node.marks.find((item) => item.type === labelType)
      if (mark) name = String(mark.attrs.label ?? name)
    })
    return { range, name }
  }

  const handleLabelPointerOver = (event: PointerEvent) => {
    const markElement = (event.target as HTMLElement).closest<HTMLElement>('mark[data-label]')
    if (markElement && editor.view.dom.contains(markElement)) markElement.title = format(locale.toolbar.labelTitle, { label: markElement.dataset.label ?? '' })
  }
  const handleEditorLabelClick = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    const found = findLabelAt(event)
    if (!found) return
    if (!editor.state.selection.empty && canEditStructure(editor)) return
    event.stopPropagation()
    labelIsExisting = true
    showLabelPopover(found.range, found.name, 'view')
  }
  editor.view.dom.addEventListener('pointerover', handleLabelPointerOver)
  editor.view.dom.addEventListener('click', handleEditorLabelClick)

  labelPopover.addEventListener('mousedown', (event) => event.stopPropagation())
  labelPopover.addEventListener('submit', (event) => {
    event.preventDefault()
    applyLabel(labelInput.value)
  })
  labelEditButton.addEventListener('click', () => {
    if (!labelRange || !canEditStructure(editor)) return
    showLabelPopover(labelRange, labelChip.textContent ?? '', 'edit')
  })
  labelRemoveButtons.forEach((button) => button.addEventListener('click', () => {
    if (!labelRange) return
    editor.chain().focus().setTextSelection(labelRange).unsetMark('label').run()
    closeLabelPopover()
  }))
  labelPopover.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeLabelPopover()
      editor.commands.focus()
    }
  })
  const handleLabelOutsideClick = (event: MouseEvent) => {
    const path = event.composedPath()
    if (!path.includes(labelPopover) && !(labelButton && path.includes(labelButton))) closeLabelPopover()
  }
  document.addEventListener('click', handleLabelOutsideClick)

  const refresh = () => {
    const editable = canEditStructure(editor)
    stylesheet.disabled = !editable
    formatButton.disabled = !editable
    for (const [action, button] of buttons) {
      button.disabled = !editable
      if (['bold', 'italic', 'underline', 'strike', 'code', 'sub', 'sup', 'small'].includes(action)) {
        button.disabled ||= editor.isActive('codeBlock')
        const active = editor.isActive(action) || (action === 'strike' && editor.isActive('del')) ||
          (action === 'underline' && editor.isActive('ins'))
        button.classList.toggle('is-active', active)
        button.setAttribute('aria-pressed', String(active))
      }
    }
    buttons.get('glossary')!.disabled = !editable || editor.isActive('ophxGlossary')
    buttons.get('outdent')!.disabled = !editable || !hierarchyAction(editor, -1)
    buttons.get('indent')!.disabled = !editable || !hierarchyAction(editor, 1)
    if (!editable || !editor.isActive('image')) closeImagePopover()
    else if (imagePopover.hidden) openImagePopover()
    else {
      syncImagePopover()
      positionImagePopover()
    }
    const list = currentList(editor)
    for (const [action, type] of Object.entries({ highlight: 'label', blockquote: 'blockquote', pre: 'codeBlock',
      checklist: 'ophxChecklist', ordered: 'orderedList', bullet: 'bulletList' })) {
      const button = buttons.get(action)!
      const active = listTypes.has(type) ? list?.node.type.name === type : editor.isActive(type)
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-pressed', String(active))
    }
    if (!editable) closeLinkPopover()
    if (!editable && labelMode === 'edit') closeLabelPopover()
    else if (!labelPopover.hidden) positionLabelPopover()
    const heading = editor.getAttributes('heading').level as number | undefined
    const first = editor.state.doc.firstChild
    const group = first?.type.name === 'ophxHgroup' ? first : null
    const inGroup = editor.isActive('ophxHgroup')
    const styleValue = inGroup ? (editor.isActive('documentTitle') ? 'title' : 'subtitle')
      : heading ? String(heading) : 'p'
    formatLabel.textContent = editor.isActive('codeBlock') ? codeBlockLabel
      : formatOptions.find(item => item.value === styleValue)?.label ?? locale.toolbar.styleParagraph

    for (const option of formatMenu.querySelectorAll<HTMLButtonElement>('.ophx-toolbar__style-option')) {
      const value = option.dataset.value
      const selected = value === styleValue
      option.disabled = !editable || (inGroup ? !selected :
        (value === 'title' && !!group) || (value === 'subtitle' && (!group || group.lastChild?.type.name === 'paragraph')))
      option.setAttribute('aria-selected', String(selected))
      option.classList.toggle('is-selected', selected)
    }

  }

  const handleTransaction = ({ transaction }: { transaction: Transaction }) => {
    refresh()
    if (!transaction.docChanged) return
    if (!linkPopover.hidden) closeLinkPopover()
    const insertedImagePosition = findInsertedImagePosition(transaction.before, transaction.doc)
    if (insertedImagePosition !== null) editor.commands.setNodeSelection(insertedImagePosition)
  }
  insertDialogs.set(editor, {
    table: () => openTablePopover(true),
    image: () => imageInput.click(),
    link: () => openLinkPopover(false),
  })
  const handleSelectionUpdate = () => refresh()
  editor.on('transaction', handleTransaction)
  editor.on('selectionUpdate', handleSelectionUpdate)
  editor.view.dom.addEventListener('ophx:editablechange', refresh)
  refresh()
  return () => {
    insertDialogs.delete(editor)
    ownerDocument.removeEventListener('click', outsideMenus)
    editor.view.dom.removeEventListener('ophx:propertieschange', refreshStyles)
    layout.destroy()
    editor.off('transaction', handleTransaction)
    editor.off('selectionUpdate', handleSelectionUpdate)
    editor.view.dom.removeEventListener('ophx:editablechange', refresh)
    document.removeEventListener('click', handleTableOutsideClick)
    closeTablePopover()
    tablePopover.remove()
    document.removeEventListener('click', handleImageOutsideClick)
    closeImagePopover()
    imagePopover.remove()
    editor.view.dom.removeEventListener('pointerover', handleLinkPointerOver)
    editor.view.dom.removeEventListener('contextmenu', handleEditorLinkClick, true)
    editor.view.dom.removeEventListener('click', handleEditorLinkClick)
    document.removeEventListener('click', handleLinkOutsideClick)
    closeLinkPopover()
    linkPopover.remove()
    editor.view.dom.removeEventListener('pointerover', handleLabelPointerOver)
    editor.view.dom.removeEventListener('click', handleEditorLabelClick)
    document.removeEventListener('click', handleLabelOutsideClick)
    closeLabelPopover()
    labelPopover.remove()
    host.replaceChildren()
    host.classList.remove('ophx-toolbar')
  }
}

/** Places a fixed popover under (or above) a document range. Returns false if the range is gone. */
function positionPopoverAtRange(editor: Editor, popover: HTMLElement, range: { from: number; to: number }): boolean {
  try {
    const start = editor.view.coordsAtPos(range.from)
    const end = editor.view.coordsAtPos(range.to)
    const anchorX = (start.left + end.right) / 2
    const viewportPadding = 8
    const width = popover.offsetWidth
    const height = popover.offsetHeight
    const left = Math.max(viewportPadding, Math.min(anchorX - width / 2, window.innerWidth - width - viewportPadding))
    const fitsBelow = end.bottom + height + 14 <= window.innerHeight - viewportPadding
    const top = fitsBelow ? end.bottom + 12 : Math.max(viewportPadding, start.top - height - 12)
    popover.style.left = `${left}px`
    popover.style.top = `${top}px`
    popover.dataset.placement = fitsBelow ? 'bottom' : 'top'
    popover.style.setProperty('--ophx-link-arrow-left', `${Math.max(14, Math.min(anchorX - left, width - 14))}px`)
    return true
  } catch {
    return false
  }
}

function openLinkInNewTab(value: string): void {
  try {
    const url = new URL(value.trim(), window.location.href)
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) {
      window.open(url.href, '_blank', 'noopener,noreferrer')
    }
  } catch {
    // Ignore empty or malformed URLs.
  }
}

function findInsertedImagePosition(previousDoc: Transaction['before'], currentDoc: Transaction['doc']): number | null {
  const previousImages = new Map<string, number>()
  previousDoc.descendants((node) => {
    if (node.type.name !== 'image') return
    const src = String(node.attrs.src ?? '')
    previousImages.set(src, (previousImages.get(src) ?? 0) + 1)
  })

  let insertedPosition: number | null = null
  currentDoc.descendants((node, position) => {
    if (node.type.name !== 'image' || insertedPosition !== null) return
    const src = String(node.attrs.src ?? '')
    const previousCount = previousImages.get(src) ?? 0
    if (previousCount > 0) previousImages.set(src, previousCount - 1)
    else insertedPosition = position
  })
  return insertedPosition
}

function runAction(action: string, editor: Editor, locale: OphxLocale): void {
  const chain = editor.chain().focus()
  switch (action) {
    case 'glossary': insertGlossary(editor); break
    case 'highlight': chain.toggleMark('label').run(); break
    case 'blockquote': chain.toggleBlockquote().run(); break
    case 'pre':
      if (!editor.state.selection.empty) {
        chain.setCodeBlock().run()
        break
      }
      chain.insertContent({ type: 'codeBlock' }).command(({ tr }) => {
        // Splitting a paragraph can leave the selection in the trailing text.
        // Limit the search to the inserted range so existing blocks are skipped.
        tr.mapping.maps.at(-1)?.forEach((_from, _to, start, end) => {
          tr.doc.nodesBetween(start, end, (node, pos) => {
            if (node.type.name === 'codeBlock' && pos >= start && pos + node.nodeSize <= end) {
              tr.setSelection(TextSelection.create(tr.doc, pos + 1))
            }
          })
        })
        return true
      }).run()
      break
    case 'checklist': toggleListMode(editor, 'ophxChecklist'); break
    case 'bold': chain.toggleBold().run(); break
    case 'italic': chain.toggleItalic().run(); break
    case 'underline':
      if (editor.isActive('ins')) chain.unsetMark('ins').run()
      else chain.toggleUnderline().run()
      break
    case 'code': chain.toggleCode().run(); break
    case 'sub':
    case 'sup':
    case 'small': chain.toggleMark(action).run(); break
    case 'strike': chain.toggleStrike().run(); break
    case 'bullet': toggleListMode(editor, 'bulletList'); break
    case 'ordered': toggleListMode(editor, 'orderedList'); break
    case 'indent': hierarchyAction(editor, 1)?.(locale); break
    case 'outdent': hierarchyAction(editor, -1)?.(locale); break
  }
}

const listTypes = new Set(['orderedList', 'bulletList', 'ophxChecklist'])

function currentList(editor: Editor) {
  const { $from, $to } = editor.state.selection
  for (let depth = $from.sharedDepth($to.pos); depth > 0; depth--) {
    const node = $from.node(depth)
    if (listTypes.has(node.type.name)) return { node, pos: $from.before(depth) }
  }
}

function toggleListMode(editor: Editor, type: string) {
  const list = currentList(editor)
  const removing = list?.node.type.name === 'ophxChecklist'
  if (list && list.node.type.name !== type) {
    // Replace both list and item types together. Their boundaries stay at the
    // same positions until we add or remove the leading checkbox in each row.
    const { schema, selection } = editor.state
    const item = type === 'ophxChecklist' ? schema.nodes.ophxChecklistItem : schema.nodes.listItem
    const markers: number[] = []
    const children = list.node.content.content
    if (!children.every(row => item.validContent(row.content))) return
    const rows = children.map(row => item === row.type ? row : item.create(null, row.content))
    list.node.forEach((row, offset) => {
      const first = row.firstChild
      if (!first?.isTextblock) return
      const checkedItem = first.firstChild?.type.name === 'ophxCheckbox'
      if ((removing && checkedItem) || (type === 'ophxChecklist' && !checkedItem)) {
        // Skip the opening boundaries of the list, item and paragraph.
        markers.push(list.pos + offset + 3)
      }
    })
    const replacement = schema.nodes[type].createChecked(null, rows)
    const tr = closeHistory(editor.state.tr).replaceWith(list.pos, list.pos + list.node.nodeSize, replacement)
    tr.setSelection(selection.getBookmark().resolve(tr.doc))
    for (const pos of markers.reverse()) {
      if (removing) tr.delete(pos, pos + 1)
      else tr.insert(pos, schema.nodes.ophxCheckbox.create())
    }
    editor.view.dispatch(tr)
    editor.view.focus()
    return
  }
  if (type === 'bulletList') return editor.chain().focus().toggleBulletList().run()
  if (type === 'orderedList') return editor.chain().focus().toggleOrderedList().run()
  editor.chain().focus().command(({ commands, tr, state }) => {
    if (!removing && !commands.wrapInList('ophxChecklist')) return false
    const positions: number[] = []
    tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos, parent, index) => {
      if (parent?.type.name === 'ophxChecklistItem' && index === 0 && node.isTextblock &&
          (node.firstChild?.type.name === 'ophxCheckbox') === removing) positions.push(pos + 1)
    })
    if (removing && !commands.liftListItem('ophxChecklistItem')) return false
    for (const pos of positions.reverse()) {
      if (removing) {
        const at = tr.mapping.map(pos)
        if (tr.doc.nodeAt(at)?.type.name === 'ophxCheckbox') tr.delete(at, at + 1)
      } else tr.insert(pos, state.schema.nodes.ophxCheckbox.create())
    }
    return true
  }).run()
}

function hierarchyAction(editor: Editor, delta: -1 | 1) {
  const { $from, $to } = editor.state.selection
  if ($from.parent.type.name === 'heading') {
    const level = Number($from.parent.attrs.level)
    const next = level + delta
    if (!$from.sameParent($to) || next < 2 || next > 6) return
    const pos = $from.before()
    if (isTocSection($from.node(-1))) return
    return (locale: OphxLocale) => {
      const tr = closeHistory(editor.state.tr).setNodeAttribute(pos, 'level', next)
      updateContents(tr, locale)
      editor.view.dispatch(tr.scrollIntoView())
      editor.view.focus()
    }
  }

  let item: string | undefined
  let depth = 0
  for (let i = $from.depth; i > 0; i--) {
    const name = $from.node(i).type.name
    if (name === 'listItem' || name === 'ophxChecklistItem') {
      item ??= name
      depth++
    }
  }
  if (!item || (delta < 0 && depth < 2)) return
  const command = delta > 0 ? 'sinkListItem' : 'liftListItem'
  if (!editor.can()[command](item)) return
  return () => editor.chain().focus()[command](item).run()
}
