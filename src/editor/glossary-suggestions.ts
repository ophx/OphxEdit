import { scrollRoots } from './dom-scope.js'
import type { OphxLocale } from './i18n.js'
import type { Editor } from '@tiptap/core'
import type { Transaction } from '@tiptap/pm/state'
import { TextSelection } from '@tiptap/pm/state'
import { closeHistory, isHistoryTransaction } from '@tiptap/pm/history'
import { canEditStructure } from './extensions.js'
import { glossaryEntries } from './glossary.js'

const excluded = new Set([
  'ophxGlossary', 'ophxInlineField', 'ophxBlockField', 'ophxReadonlyInline', 'ophxReadonlyBlock',
])

function trigger(editor: Editor) {
  const { selection, schema } = editor.state
  if (!(selection instanceof TextSelection) || !selection.empty || !canEditStructure(editor)) return
  const { $from } = selection
  if (!$from.parent.type.allowsMarkType(schema.marks.abbr)) return
  for (let depth = $from.depth; depth > 0; depth--) {
    const type = $from.node(depth).type
    if (type.spec.code || excluded.has(type.name)) return
  }
  const before = $from.nodeBefore
  if (!before?.text || before.marks.some(mark => ['link', 'code', 'abbr'].includes(mark.type.name))) return
  const hash = before.text.lastIndexOf('#')
  if (hash < 0) return
  const from = $from.pos - before.text.length + hash
  const offset = from - $from.start()
  const preceding = $from.parent.textBetween(Math.max(0, offset - 1), offset, '', '\uFFFC')
  if (preceding && !/[\s([{«“]/.test(preceding)) return
  return { from, query: before.text.slice(hash + 1).toLowerCase(), marks: before.marks }
}

export function mountGlossarySuggestions(editor: Editor, container: HTMLElement | ShadowRoot, labels: OphxLocale['panel']) {
  const root = editor.view.dom
  const doc = root.ownerDocument
  const win = doc.defaultView!
  const destroyTooltip = mountTermTooltip(editor, container, labels)
  const list = doc.createElement('div')
  list.className = 'ophx-glossary-suggestions'
  list.id = 'ophx-terms-' + editor.instanceId
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-label', labels.glossary)
  let active = 0
  let listeners: AbortController | undefined
  let entries: ReturnType<typeof glossaryEntries> = []
  let matches: typeof entries = []
  let start = -1

  function close() {
    start = -1
    entries = []
    hide()
  }

  function hide() {
    if (!listeners) return
    listeners.abort()
    listeners = undefined
    list.remove()
    list.replaceChildren()
    root.removeAttribute('aria-activedescendant')
    root.removeAttribute('aria-controls')
    matches = []
  }

  function position() {
    if (!listeners) return
    const box = editor.view.coordsAtPos(editor.state.selection.from)
    const below = win.innerHeight - box.bottom - 12
    const above = box.top - 12
    const down = below >= list.scrollHeight || below >= above
    list.style.maxHeight = Math.max(0, Math.min(256, down ? below : above)) + 'px'
    list.style.left = Math.max(6, Math.min(box.left, win.innerWidth - list.offsetWidth - 6)) + 'px'
    list.style.top = (down ? box.bottom + 5 : box.top - list.offsetHeight - 5) + 'px'
  }

  function highlight(index: number) {
    list.children[active]?.setAttribute('aria-selected', 'false')
    active = (index + matches.length) % matches.length
    const item = list.children[active] as HTMLElement
    item.setAttribute('aria-selected', 'true')
    root.setAttribute('aria-activedescendant', item.id)
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight
    }
  }

  function accept(index: number) {
    const match = trigger(editor)
    const entry = matches[index]
    if (!match || match.from !== start || !entry) return close()
    const { state, view } = editor
    const mark = state.schema.marks.abbr.create({ title: entry.definition })
    const term = state.schema.text(entry.term, mark.addToSet(match.marks))
    const space = state.schema.text(' ', match.marks)
    const { from: end, $from } = state.selection
    const hasSpace = $from.nodeAfter?.text?.startsWith(' ')
    const tr = closeHistory(state.tr)
    tr.replaceWith(start, end + (hasSpace ? 1 : 0), [term, space])
    tr.setSelection(TextSelection.create(tr.doc, start + term.nodeSize + 1))
    tr.setStoredMarks(match.marks)
    close()
    view.dispatch(tr.scrollIntoView())
    view.focus()
  }

  function keydown(event: KeyboardEvent) {
    if (event.isComposing || editor.view.composing || event.altKey || event.ctrlKey || event.metaKey) return
    if (!['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) return
    if (!matches.length && event.key !== 'Escape') return close()
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') close()
    else if (event.key === 'Enter') accept(active)
    else highlight(active + (event.key === 'ArrowDown' ? 1 : -1))
  }

  function update({ transaction }: { transaction: Transaction }) {
    if (!transaction.docChanged) {
      if (transaction.selectionSet) close()
      return
    }
    if (transaction.getMeta('preventUpdate') !== undefined || isHistoryTransaction(transaction)) return close()
    const match = trigger(editor)
    if (!match) return close()
    // Only start a session if this edit inserted the trigger. Keep the
    // candidates while filtering so Backspace can recover from zero matches.
    if (match.from !== start) {
      close()
      const inverse = transaction.mapping.invert()
      if (inverse.map(match.from, -1) !== inverse.map(match.from + 1, 1)) return
      entries = glossaryEntries(editor.state.doc).filter(entry => entry.term)
      start = match.from
    }
    matches = entries.filter(entry => entry.term.toLowerCase().includes(match.query))
    list.replaceChildren()
    if (!matches.length) {
      root.removeAttribute('aria-activedescendant')
      const empty = doc.createElement('div')
      empty.setAttribute('role', 'status')
      empty.textContent = labels.glossaryNoMatches ?? labels.emptyGlossary
      list.append(empty)
    }
    matches.forEach(({ term, definition }, index) => {
      const item = doc.createElement('button')
      item.type = 'button'
      item.tabIndex = -1
      item.id = list.id + '-' + index
      item.setAttribute('role', 'option')
      item.setAttribute('aria-selected', 'false')
      const title = doc.createElement('strong')
      title.textContent = term
      item.title = definition
      item.append(title, doc.createTextNode(definition))
      item.onmousedown = event => event.preventDefault()
      item.onclick = () => accept(index)
      list.append(item)
    })
    if (!listeners) {
      container.append(list)
      root.setAttribute('aria-controls', list.id)
      listeners = new win.AbortController()
      const { signal } = listeners
      root.addEventListener('keydown', keydown, { capture: true, signal })
      root.addEventListener('blur', close, { signal })
      root.addEventListener('ophx:editablechange', close, { signal })
      win.addEventListener('resize', position, { signal })
      for (const tree of scrollRoots(root)) tree.addEventListener('scroll', position, { capture: true, signal })
      doc.addEventListener('pointerdown', event => {
        if (!event.composedPath().includes(list)) close()
      }, { capture: true, signal })
    }
    position()
    if (matches.length) highlight(0)
  }

  editor.on('transaction', update)
  return () => {
    destroyTooltip()
    editor.off('transaction', update)
    close()
  }
}

function mountTermTooltip(editor: Editor, container: HTMLElement | ShadowRoot, labels: OphxLocale['panel']) {
  const root = editor.view.dom
  const doc = root.ownerDocument
  const win = doc.defaultView!
  const tip = doc.createElement('div')
  tip.className = 'ophx-term-tooltip'
  tip.setAttribute('role', 'tooltip')
  let current: HTMLElement | null = null
  let listeners: AbortController | undefined

  function hide() {
    listeners?.abort()
    listeners = undefined
    current = null
    tip.remove()
  }

  function show(event: MouseEvent) {
    if (event.buttons || !(event.target instanceof Element)) return
    const term = event.target.closest<HTMLElement>('abbr[title]')
    if (!term || term === current) return
    hide()
    current = term
    const name = term.textContent?.trim()
    const definition = term.title.trim() ||
      glossaryEntries(editor.state.doc).find(entry => entry.term === name && entry.definition)?.definition
    tip.textContent = definition || labels.glossaryNoDefinition || 'No definition provided'
    container.append(tip)
    const box = Array.from(term.getClientRects()).find(rect => event.clientY >= rect.top && event.clientY <= rect.bottom)
      ?? term.getBoundingClientRect()
    const left = box.left + (box.width - tip.offsetWidth) / 2
    const above = box.top - tip.offsetHeight - 7
    tip.style.left = Math.max(8, Math.min(left, win.innerWidth - tip.offsetWidth - 8)) + 'px'
    tip.style.top = Math.max(8, above >= 8 ? above : Math.min(box.bottom + 7, win.innerHeight - tip.offsetHeight - 8)) + 'px'
    listeners = new win.AbortController()
    const { signal } = listeners
    term.addEventListener('mouseleave', hide, { signal })
    root.addEventListener('pointerdown', hide, { signal })
    doc.addEventListener('keydown', hide, { signal, capture: true })
    win.addEventListener('blur', hide, { signal })
    win.addEventListener('resize', hide, { signal })
    for (const tree of scrollRoots(root)) tree.addEventListener('scroll', hide, { signal, capture: true })
  }

  root.addEventListener('mouseover', show)
  editor.on('update', hide)
  return () => {
    root.removeEventListener('mouseover', show)
    editor.off('update', hide)
    hide()
  }
}
