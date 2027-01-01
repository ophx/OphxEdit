import { mountAttributeHints } from './element-attributes.js'
import { isParagraphEdit } from './paragraph-edit.js'
import { navigateTo } from './navigation.js'
import { headingFormat, headingNumbers } from './heading-numbering.js'
import { mountPanelResize } from './panel-resize.js'
import { editorShortcuts } from './shortcuts.js'
import { editorStylesheetName } from './document-styles.js'
import { documentProperties, mountProperties } from './document-properties.js'
import { captionFormat, captionInfo, numberedCaption } from './caption-numbering.js'
import { glossaryEntries, insertGlossary } from './glossary.js'
import { closeHistory } from '@tiptap/pm/history'
import { canEditStructure } from './extensions.js'
import { sectionSettings } from './section-attributes.js'
import type { Editor } from '@tiptap/core'
import type { Transaction } from '@tiptap/pm/state'
import { resolveLocale, type DeepPartial, type OphxLocale, type OphxLocaleCode } from './i18n.js'

export interface PanelOptions {
  /** Built-in locale ('ru' | 'en') or a resolved `OphxLocale` object. Defaults to 'en'. */
  locale?: OphxLocaleCode | OphxLocale
  /** Override individual strings or supply a full custom locale. */
  translations?: DeepPartial<OphxLocale>
}

type PanelTab = 'style' | 'structure' | 'props' | 'glossary' | 'keys'

const ICONS: Record<PanelTab, string> = {
  style: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 20 12 4l8 16M7 14h10"/></svg>',
  structure:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="16" y2="12"/><line x1="4" y1="18" x2="12" y2="18"/></svg>',
  props:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
  glossary:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-1.8-1.3-4-2-6.5-2C4.7 4 4 4.6 4 5.4v12.2c0 .8.7 1.2 1.5 1 2.2-.6 4.4.1 6.5 1.4"/><path d="M12 6c1.8-1.3 4-2 6.5-2 .8 0 1.5.6 1.5 1.4v12.2c0 .8-.7 1.2-1.5 1-2.2-.6-4.4.1-6.5 1.4V6z"/></svg>',
  keys:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="10.01"/><line x1="10" y1="10" x2="10" y2="10.01"/><line x1="14" y1="10" x2="14" y2="10.01"/><line x1="18" y1="10" x2="18" y2="10.01"/><line x1="8" y1="14" x2="16" y2="14"/></svg>',
}

const CHEVRON_RIGHT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>'
const CHEVRON_LEFT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>'

/**
 * Mounts an optional side panel (document structure, properties, glossary and editing-keys
 * reference) next to the editor. Collapsible: when collapsed only the icon rail stays visible,
 * and clicking an icon expands the panel and activates the tab. Consumers can provide their own
 * UI instead.
 */
export function mountPanel(host: HTMLElement, editor: Editor, options: PanelOptions = {}): () => void {
  const locale = resolveLocale(options.locale, options.translations)
  const ownerDocument = host.ownerDocument

  host.classList.add('ophx-panel')
  host.replaceChildren()

  const TABS: { id: PanelTab; title: string; icon: string }[] = [
    { id: 'structure', title: locale.panel.contents, icon: ICONS.structure },
    { id: 'props', title: locale.panel.properties, icon: ICONS.props },
    { id: 'style', title: locale.toolbar.styleTab!, icon: ICONS.style },
    { id: 'glossary', title: locale.panel.glossary, icon: ICONS.glossary },
    { id: 'keys', title: locale.panel.keys, icon: ICONS.keys },
  ]

  const header = ownerDocument.createElement('div')
  header.className = 'ophx-panel__header'

  const toggle = ownerDocument.createElement('button')
  toggle.type = 'button'
  toggle.className = 'ophx-panel__toggle'
  toggle.title = locale.panel.collapse
  toggle.setAttribute('aria-label', locale.panel.collapse)
  toggle.setAttribute('aria-expanded', 'true')
  toggle.innerHTML = CHEVRON_RIGHT
  header.append(toggle)

  const tabButtons = new Map<PanelTab, HTMLButtonElement>()
  for (const tab of TABS) {
    const button = ownerDocument.createElement('button')
    button.type = 'button'
    button.className = 'ophx-panel__tab'
    button.dataset.tab = tab.id
    button.title = tab.title
    button.setAttribute('aria-label', tab.title)
    button.setAttribute('role', 'tab')
    button.setAttribute('aria-selected', 'false')
    button.innerHTML = tab.icon
    header.append(button)
    tabButtons.set(tab.id, button)
  }

  host.append(header)

  const body = ownerDocument.createElement('div')
  body.className = 'ophx-panel__body'
  host.append(body)

  const structurePane = ownerDocument.createElement('div')
  structurePane.className = 'ophx-panel__pane'
  structurePane.dataset.pane = 'structure'
  body.append(structurePane)

  const propsPane = ownerDocument.createElement('div')
  propsPane.className = 'ophx-panel__pane'
  propsPane.dataset.pane = 'props'
  body.append(propsPane)
  const properties = ownerDocument.createElement('div')
  properties.className = 'ophx-panel__properties'
  const statistics = ownerDocument.createElement('div')
  const unmountProperties = mountProperties(properties, editor, locale, statistics)
  propsPane.append(properties)

  const glossaryPane = ownerDocument.createElement('div')
  glossaryPane.className = 'ophx-panel__pane'
  glossaryPane.dataset.pane = 'glossary'
  body.append(glossaryPane)

  const keysPane = ownerDocument.createElement('div')
  keysPane.className = 'ophx-panel__pane'
  keysPane.dataset.pane = 'keys'
  body.append(keysPane)

  const stylePane = ownerDocument.createElement('div')
  stylePane.className = 'ophx-panel__pane'
  stylePane.dataset.pane = 'style'
  function styleSelect(title: string) {
    const label = ownerDocument.createElement('label')
    label.textContent = title
    const field = ownerDocument.createElement('span')
    field.className = 'ophx-panel__numbering'
    const select = ownerDocument.createElement('select')
    field.append(select)
    label.append(field)
    stylePane.append(label)
    return select
  }
  const styleProperties = documentProperties.get(editor)
  const stylesheet = styleProperties ? styleSelect(locale.toolbar.stylesheet ?? 'CSS') : null
  if (stylesheet) stylesheet.name = 'stylesheet'
  const editorStyle = ownerDocument.createElement('option')
  editorStyle.textContent = locale.toolbar.editorStylesheet ?? 'Editor style'
  const refreshStyles = () => {
    if (!styleProperties || !stylesheet) return
    const { styles, activeStylesheet } = styleProperties.read()
    stylesheet.replaceChildren()
    editorStyle.value = editorStylesheetName(styles ?? {}) ?? 'add-default'
    for (const name of Object.keys(styles ?? {})) {
      if (name === editorStyle.value) continue
      const option = ownerDocument.createElement('option')
      option.value = name
      option.textContent = name
      stylesheet.append(option)
    }
    stylesheet.append(editorStyle)
    stylesheet.value = activeStylesheet ?? ''
    stylesheet.title = stylesheet.selectedOptions[0]?.textContent ?? ''
  }
  if (styleProperties && stylesheet) {
    refreshStyles()
    stylesheet.addEventListener('change', () => {
      const activeStylesheet = stylesheet.value
      if (!canEditStructure(editor)) return refreshStyles()
      if (activeStylesheet === 'add-default') {
        styleProperties.addDefaultStylesheet()
      } else if (activeStylesheet && activeStylesheet !== styleProperties.read().activeStylesheet) {
        styleProperties.write({ activeStylesheet })
      }
    })
    editor.view.dom.addEventListener('ophx:propertieschange', refreshStyles)
  }
  function numberingSelect(name: 'headingNumbering' | 'captionStyle' | 'figureStyle' | 'glossaryStyle', title: string) {
    const select = styleSelect(title)
    select.name = name
    const t = locale.toolbar
    const headings = name === 'headingNumbering'
    for (const [value, text] of [
      ['', t.noNumbers!],
      ['decimal', t.decimalNumbers + (headings ? ' (1.2.3)' : ' (1, 2, 3)')],
      ['upper-roman', t.romanNumbers + (headings ? ' (I.II.III)' : ' (I, II, III)')],
    ]) {
      const option = ownerDocument.createElement('option')
      option.value = value
      option.textContent = text
      select.append(option)
    }
    select.onchange = () => {
      if (!canEditStructure(editor)) return
      const lang = editor.view.dom.lang === 'ru' ? 'ru' : 'en'
      const value = headings ? select.value : select.value ? lang + '-' + select.value : null
      const tr = closeHistory(editor.state.tr).setDocAttribute(name, value)
      if (headings) tr.setDocAttribute('headingCounters', null)
      editor.view.dispatch(tr)
    }
    return select
  }
  const headingSelect = numberingSelect('headingNumbering', locale.toolbar.headingNumbering!)
  const captionSelect = numberingSelect('captionStyle', locale.toolbar.numbering!)
  const figureSelect = numberingSelect('figureStyle', locale.toolbar.figureNumbering!)
  const glossarySelect = numberingSelect('glossaryStyle', locale.toolbar.glossaryNumbering!)
  function syncStyle() {
    const { attrs } = editor.state.doc
    headingSelect.value = headingFormat(attrs.headingNumbering)
    captionSelect.value = attrs.captionStyle?.slice(3) ?? ''
    figureSelect.value = attrs.figureStyle?.slice(3) ?? ''
    glossarySelect.value = attrs.glossaryStyle?.slice(3) ?? ''
    glossarySelect.disabled = figureSelect.disabled = captionSelect.disabled = !canEditStructure(editor)
    if (stylesheet) stylesheet.disabled = captionSelect.disabled
    headingSelect.disabled = captionSelect.disabled || !attrs.stylesheet
  }
  syncStyle()
  body.append(stylePane)

  const unmountHints = mountAttributeHints(editor, locale)
  const panes = new Map<PanelTab, HTMLElement>([
    ['style', stylePane],
    ['structure', structurePane],
    ['props', propsPane],
    ['glossary', glossaryPane],
    ['keys', keysPane],
  ])

  // Positions distinguish duplicate headings without writing IDs or folding the document.
  let folded = new Set<number>()
  let structureDoc: typeof editor.state.doc | undefined
  // Click handlers keep these objects. Remap their positions without rebuilding the DOM.
  const outlineTargets: { pos: number }[] = []
  type HeadingItem = { level: number; pos: number; text: string; children: HeadingItem[] }

  function headingList(items: HeadingItem[]) {
    const list = ownerDocument.createElement('ul')
    list.className = 'ophx-panel__outline'
    for (const item of items) {
      const entry = ownerDocument.createElement('li')
      const row = ownerDocument.createElement('div')
      row.className = 'ophx-panel__outline-row'
      entry.append(row)
      if (item.children.length) {
        const children = headingList(item.children)
        children.id = 'ophx-outline-' + editor.instanceId + '-' + item.pos
        const arrow = ownerDocument.createElement('button')
        arrow.type = 'button'
        arrow.className = 'ophx-panel__branch'
        arrow.innerHTML = CHEVRON_RIGHT
        arrow.setAttribute('aria-controls', children.id)
        const sync = () => {
          children.hidden = folded.has(item.pos)
          arrow.setAttribute('aria-expanded', String(!children.hidden))
          const action = children.hidden ? locale.extensions.expandSection : locale.extensions.collapseSection
          arrow.setAttribute('aria-label', action + ' «' + item.text + '»')
        }
        arrow.onclick = () => {
          if (folded.has(item.pos)) folded.delete(item.pos)
          else folded.add(item.pos)
          sync()
        }
        sync()
        row.append(arrow)
        entry.append(children)
      }
      const button = ownerDocument.createElement('button')
      button.type = 'button'
      button.className = 'ophx-panel__heading'
      button.textContent = item.text
      const number = headingNumbers(editor.state.doc).get(item.pos)
      if (number) button.dataset.headingNumber = number
      button.title = item.text
      button.onclick = () => {
        navigateTo(editor, item.pos)
      }
      row.append(button)
      list.append(entry)
    }
    return list
  }

  type CaptionItem = { pos: number; text: string }
  const closedLists = new Set<string>()

  type OutlineCaption = 'table' | 'figure' | 'glossary'
  function captionList(kind: OutlineCaption, items: CaptionItem[]) {
    const group = ownerDocument.createElement('details')
    group.className = 'ophx-panel__captions'
    group.dataset.kind = kind
    group.open = !closedLists.has(kind)
    group.ontoggle = () => {
      if (!structurePane.contains(group)) return
      if (group.open) closedLists.delete(kind)
      else closedLists.add(kind)
    }
    const summary = ownerDocument.createElement('summary')
    summary.textContent = kind === 'glossary' ? locale.toolbar.linkGlossaries!
      : kind === 'table' ? locale.toolbar.linkTables! : locale.toolbar.linkFigures!
    group.append(summary)
    for (const item of items) {
      const button = ownerDocument.createElement('button')
      button.type = 'button'
      button.className = 'ophx-panel__heading'
      button.textContent = button.title = item.text
      button.onclick = () => {
        navigateTo(editor, item.pos)
      }
      group.append(button)
    }
    return group
  }

  function renderStructure(): void {
    const doc = editor.state.doc
    if (structureDoc === doc) return
    structureDoc = doc
    outlineTargets.length = 0
    const items: HeadingItem[] = []
    const parents: HeadingItem[] = []
    const captions: Record<OutlineCaption, CaptionItem[]> = { table: [], figure: [], glossary: [] }
    const counts = { table: 0, figure: 0, glossary: 0 }
    const fallback = editor.view.dom.lang === 'ru' ? 'ru-decimal' : 'en-decimal'
    doc.descendants((node, pos) => {
      const caption = captionInfo(node)
      if (caption) {
        const { kind, title } = caption
        const style = captionFormat(doc, kind)
        const { includeToc, autonumbers } = sectionSettings(doc.resolve(pos))
        const numbered = autonumbers ?? !!style
        // Excluding an item from the outline doesn't change its number on the page.
        if (numbered) counts[kind]++
        if (title && includeToc !== false) {
          const text = numbered ? numberedCaption(kind, title, counts[kind], style || fallback) : title
          const item = { pos, text }
          captions[kind].push(item)
          outlineTargets.push(item)
        }
        return
      }
      if (node.type.name !== 'heading') return
      const level = Number(node.attrs.level) || 2
      while (parents.length && parents[parents.length - 1].level >= level) parents.pop()
      // The navigation tree includes headings omitted from the document TOC.
      const text = node.textContent.trim() || locale.toolbar.untitled
      const item = { level, pos, text, children: [] }
      const siblings = parents.at(-1)?.children ?? items
      siblings.push(item)
      outlineTargets.push(item)
      parents.push(item)
    })
    structurePane.replaceChildren()
    if (items.length) structurePane.append(headingList(items))
    for (const kind of ['table', 'figure', 'glossary'] as const) {
      if (captions[kind].length) structurePane.append(captionList(kind, captions[kind]))
    }
    if (!structurePane.childElementCount) {
      const empty = ownerDocument.createElement('p')
      empty.className = 'ophx-panel__empty'
      empty.textContent = locale.panel.noHeadings
      structurePane.replaceChildren(empty)
    }
  }

  // Properties: document structure stats (always derivable from the editor).
  function renderProps(): void {
    let headings = 0
    let tables = 0
    let images = 0
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'heading') headings += 1
      else if (node.type.name === 'table') tables += 1
      else if (node.type.name === 'image' || node.type.name === 'inlineImage') images += 1
    })
    const words = editor.getText().trim().split(/\s+/).filter(Boolean).length

    statistics.replaceChildren()
    const dl = ownerDocument.createElement('dl')
    dl.className = 'ophx-panel__stats'
    const rows: [string, number][] = [
      [locale.panel.statsWords, words],
      [locale.panel.statsHeadings, headings],
      [locale.panel.statsTables, tables],
      [locale.panel.statsImages, images],
    ]
    for (const [label, value] of rows) {
      const row = ownerDocument.createElement('div')
      row.className = 'ophx-panel__stat'
      const dt = ownerDocument.createElement('dt')
      dt.textContent = label
      const dd = ownerDocument.createElement('dd')
      dd.textContent = String(value)
      row.append(dt, dd)
      dl.append(row)
    }
    statistics.append(dl)
  }

  let glossaryDoc: typeof editor.state.doc | undefined
  let glossaryEditable = false
  function renderGlossary() {
    const editable = canEditStructure(editor)
    if (glossaryDoc === editor.state.doc && glossaryEditable === editable) return
    glossaryDoc = editor.state.doc
    glossaryEditable = editable
    const entries = glossaryEntries(editor.state.doc)
    glossaryPane.replaceChildren()
    const action = ownerDocument.createElement('button')
    action.type = 'button'
    action.className = 'ophx-panel__heading'
    action.textContent = entries.length ? locale.panel.goGlossary! : locale.panel.createGlossary!
    action.disabled = !entries.length && !canEditStructure(editor)
    action.onclick = () => {
      if (entries.length) navigateTo(editor, entries[0].pos)
      else insertGlossary(editor)
    }
    glossaryPane.append(action)
    for (const entry of entries) {
      if (!entry.term) continue
      const button = ownerDocument.createElement('button')
      button.type = 'button'
      button.className = 'ophx-panel__heading'
      const term = ownerDocument.createElement('strong')
      term.textContent = entry.term
      button.append(term, entry.definition ? ' — ' + entry.definition : '')
      button.onclick = () => navigateTo(editor, entry.pos)
      glossaryPane.append(button)
    }
    if (!entries.some(entry => entry.term)) {
      const empty = ownerDocument.createElement('p')
      empty.className = 'ophx-panel__empty'
      empty.textContent = locale.panel.emptyGlossary
      glossaryPane.append(empty)
    }
  }

  function keyGroup(title: string, entries: Iterable<{ label: string; keys: string }>) {
    const heading = ownerDocument.createElement('h3')
    heading.textContent = title
    const list = ownerDocument.createElement('ul')
    list.className = 'ophx-panel__keys'
    for (const { label, keys } of entries) {
      const li = ownerDocument.createElement('li')
      const kbd = ownerDocument.createElement('kbd')
      kbd.textContent = keys
      li.append(label, kbd)
      list.append(li)
    }
    keysPane.append(heading, list)
  }
  const shortcuts = editorShortcuts(ownerDocument, locale.toolbar)
  keyGroup(locale.panel.keysShortcuts, shortcuts.values())
  keyGroup(locale.panel.keysMarkdown, [
    { label: locale.panel.heading ?? 'Heading', keys: '## … ###### ␣' },
    { label: locale.toolbar.bulletList, keys: '- ␣ / * ␣ / + ␣' },
    { label: locale.toolbar.orderedList, keys: '1. ␣' },
    { label: shortcuts.get('blockquote')!.label, keys: '> ␣' },
    { label: locale.toolbar.separator!, keys: '--- / *** ␣ / ___ ␣' },
    { label: shortcuts.get('bold')!.label, keys: '**abc** / __abc__' },
    { label: shortcuts.get('italic')!.label, keys: '*abc* / _abc_' },
    { label: shortcuts.get('code')!.label, keys: '`abc`' },
    { label: locale.panel.glossary, keys: '#' },
    { label: '–', keys: '--' },
    { label: '«»', keys: '""' },
  ])

  const resize = mountPanelResize(host, editor.view.dom, locale.panel.resize!)
  let activeTab: PanelTab = 'structure'
  let collapsed = false

  function activate(tab: PanelTab): void {
    activeTab = tab
    collapsed = false
    host.dataset.collapsed = 'false'
    resize.collapse(false)
    toggle.title = locale.panel.collapse
    toggle.setAttribute('aria-label', locale.panel.collapse)
    toggle.setAttribute('aria-expanded', 'true')
    toggle.innerHTML = CHEVRON_RIGHT
    for (const [id, button] of tabButtons) {
      const active = id === tab
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-selected', String(active))
    }
    for (const [id, pane] of panes) pane.hidden = id !== tab
    if (tab === 'structure') renderStructure()
    else if (tab === 'props') renderProps()
    else if (tab === 'glossary') renderGlossary()
  }

  function collapsePanel(): void {
    collapsed = true
    host.dataset.collapsed = 'true'
    resize.collapse(true)
    toggle.title = locale.panel.expand
    toggle.setAttribute('aria-label', locale.panel.expand)
    toggle.setAttribute('aria-expanded', 'false')
    toggle.innerHTML = CHEVRON_LEFT
    for (const pane of panes.values()) pane.hidden = true
  }

  toggle.addEventListener('click', () => {
    if (collapsed) activate(activeTab)
    else collapsePanel()
  })
  for (const [id, button] of tabButtons) {
    button.addEventListener('click', () => activate(id))
  }

  const refresh = ({ transaction }: { transaction: Transaction }) => {
    if (transaction.docChanged && folded.size) {
      const mapped = new Set<number>()
      for (const pos of folded) {
        const result = transaction.mapping.mapResult(pos)
        if (!result.deleted && transaction.doc.nodeAt(result.pos)?.type.name === 'heading') {
          mapped.add(result.pos)
        }
      }
      folded = mapped
    }
    if (collapsed) return
    if (activeTab === 'structure' && structureDoc === transaction.before &&
        transaction.doc === editor.state.doc && isParagraphEdit(transaction)) {
      for (const item of outlineTargets) item.pos = transaction.mapping.map(item.pos)
      structureDoc = transaction.doc
      return
    }
    if (!transaction.docChanged && (activeTab === 'structure' || activeTab === 'props')) return
    if (activeTab === 'structure') renderStructure()
    else if (activeTab === 'props') renderProps()
    else if (activeTab === 'glossary') renderGlossary()
  }
  editor.on('transaction', syncStyle)
  editor.on('transaction', refresh)

  activate('structure')

  return () => {
    resize.destroy()
    delete host.dataset.collapsed
    unmountHints()
    unmountProperties()
    editor.view.dom.removeEventListener('ophx:propertieschange', refreshStyles)
    editor.off('transaction', syncStyle)
    editor.off('transaction', refresh)
    host.classList.remove('ophx-panel')
    host.replaceChildren()
  }
}
