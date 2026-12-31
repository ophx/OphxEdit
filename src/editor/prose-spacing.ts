import { focusMovedToToolbar } from './dom-scope.js'
import { Fragment, Slice, type Node, type ResolvedPos } from '@tiptap/pm/model'
import { isHistoryTransaction } from '@tiptap/pm/history'
import { Plugin, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Mapping } from '@tiptap/pm/transform'
import type { EditorView } from '@tiptap/pm/view'
import { navigationKey } from './navigation.js'

function inCode(pos: ResolvedPos) {
  return pos.parent.type.spec.code || pos.marks().some(mark => mark.type.spec.code)
}

function startsSpace(node: Node | null) {
  return /^[ \u00a0]/.test(node?.text ?? '')
}

function endsSpace(node: Node | null) {
  return /[ \u00a0]$/.test(node?.text ?? '')
}

export function guardSpaces(view: EditorView, from: number, to: number, text: string) {
  if (!/[ \u00a0]/.test(text) || view.composing) return false
  const { doc, storedMarks } = view.state
  const start = doc.resolve(from)
  if (inCode(start) || storedMarks?.some(mark => mark.type.spec.code)) return false
  let value = text.replace(/[ \u00a0]{2,}/g, ' ')
  if (endsSpace(start.nodeBefore)) value = value.replace(/^[ \u00a0]/, '')
  if (startsSpace(doc.resolve(to).nodeAfter)) value = value.replace(/[ \u00a0]$/, '')
  if (value === text) return false
  if (value || from !== to) view.dispatch(view.state.tr.insertText(value, from, to).scrollIntoView())
  return true
}

// Only inspect joins created by deletions. Imported spacing elsewhere must survive.
export function joinProseSpaces(transactions: readonly Transaction[], _old: EditorState, state: EditorState) {
  if (!transactions.some(tr => tr.docChanged)) return null
  const mapping = new Mapping()
  for (const tr of transactions) {
    if (tr.getMeta('ophxReplaceDocument') || isHistoryTransaction(tr)) return null
    mapping.appendMapping(tr.mapping)
  }

  let fix: Transaction | undefined
  mapping.maps.forEach((map, index) => {
    map.forEach((from, to, start, end) => {
      if (from === to || start !== end) return
      const join = mapping.slice(index + 1).map(start)
      const pos = fix ? fix.mapping.map(join) : join
      const $pos = (fix ?? state).doc.resolve(pos)
      const left = $pos.nodeBefore
      const right = $pos.nodeAfter
      if (!endsSpace(left) || !startsSpace(right) || $pos.parent.type.spec.code ||
          left?.marks.some(m => m.type.spec.code) || right?.marks.some(m => m.type.spec.code)) return
      // Prefer the nonbreaking space when only one side has one.
      const remove = right?.text?.startsWith('\u00a0') ? pos - 1 : pos
      fix ??= state.tr
      fix.delete(remove, remove + 1)
    })
  })
  return fix ?? null
}

function blank(node: Node) {
  return node.type.name === 'paragraph' && blankContent(node)
}

function blankContent(node: Node) {
  return node.content.content.every(child =>
    child.type.name === 'hardBreak' || (child.isText && !child.text?.trim()))
}

const proseContainers = new Set(['doc', 'ophxSection', 'tableCell', 'tableHeader'])

// Only inspect the paragraph or caption being left. Other empty blocks may be intentional.
export function emptyParagraphCleanup(canEdit: () => boolean) {
  return new Plugin({
    appendTransaction(transactions, previous, state) {
      const { $head } = previous.selection
      const type = $head.parent.type.name
      const caption = type === 'ophxFigcaption' || type === 'ophxGlossaryCaption'
      if (!caption && (type !== 'paragraph' || !proseContainers.has($head.node(-1).type.name))) return null
      const blur = transactions.find(tr => tr.getMeta('blur'))?.getMeta('blur')
      if (focusMovedToToolbar(blur?.event)) return null
      if (!blur && !transactions.some(tr => tr.selectionSet)) return null
      if (!canEdit() || transactions.some(tr => tr.getMeta('ophxReplaceDocument') || isHistoryTransaction(tr))) return null

      let pos = $head.before()
      for (const tr of transactions) {
        const mapped = tr.mapping.mapResult(pos)
        if (mapped.deleted) return null
        pos = mapped.pos
      }
      const node = state.doc.nodeAt(pos)
      if (!node || node.type !== $head.parent.type || !blankContent(node) || Object.values(node.attrs).some(Boolean)) return null
      const end = pos + node.nodeSize
      if (!blur && state.selection.from < end && state.selection.to > pos) return null
      const $pos = state.doc.resolve(pos)
      if (!$pos.parent.canReplace($pos.index(), $pos.index() + 1)) return null
      for (let depth = 0; depth <= $pos.depth; depth++) {
        if ($pos.node(depth).attrs.contenteditable === 'false') return null
      }
      const tr = state.tr.delete(pos, end).setMeta('addToHistory', false)
      const target = navigationKey.getState(state)
      if (target != null) tr.setMeta(navigationKey, tr.mapping.map(target))
      return tr
    },
  })
}

export function guardBlankLine(view: EditorView, softBreak: boolean, canEdit: boolean) {
  if (view.composing) return false
  const { empty, $from } = view.state.selection
  if (!empty || !$from.depth || $from.parent.type.name !== 'paragraph') return false
  // Lists, subtitles and quotes use Enter on an empty paragraph to exit the block.
  if (!proseContainers.has($from.node(-1).type.name)) return false
  const atStart = $from.parentOffset === 0
  if (!softBreak && canEdit && (atStart || $from.parentOffset === $from.parent.content.size) &&
      !blank($from.parent) && $from.parent.attrs.contenteditable !== 'false') {
    const sibling = $from.node(-1).maybeChild($from.index(-1) + (atStart ? -1 : 1))
    const pos = atStart ? $from.before() : $from.after()
    const tr = view.state.tr
    let caret = pos + 1
    if (sibling && blank(sibling)) {
      if (sibling.attrs.contenteditable === 'false') return true
      if (atStart) caret -= sibling.nodeSize
    } else {
      tr.insert(pos, view.state.schema.nodes.paragraph.create())
    }
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, caret)).scrollIntoView())
    return true
  }
  if (blank($from.parent)) return true
  const before = $from.nodeBefore
  const after = $from.nodeAfter
  if (before?.type.name === 'hardBreak' || after?.type.name === 'hardBreak') return true
  if (softBreak) return !before
  if (before) return false
  const previous = $from.node(-1).maybeChild($from.index(-1) - 1)
  return !!previous && blank(previous)
}

function blankProse(node: Node): boolean {
  return node.type.name === 'blockquote' ? node.content.content.every(blankProse) : blank(node)
}

// A clipboard containing only empty lines must not replace selected prose.
export function skipBlankPaste(view: EditorView, _event: ClipboardEvent, slice: Slice) {
  const selection = view.state.selection
  if (inCode(selection.$from) || !slice.content.size) return false
  return slice.content.content.every(node => {
    if (node.isText) return !selection.empty && !node.text?.trim() && !node.marks.some(mark => mark.type.spec.code)
    return blankProse(node) && (!selection.empty || node.type.name === 'blockquote' || !node.textContent)
  })
}

function cleanInline(content: Fragment, spaceBefore: boolean, spaceAfter: boolean) {
  const children: Node[] = []
  let space = spaceBefore
  content.forEach((child, _, index) => {
    if (child.type.name === 'hardBreak' && (!children.length || children.at(-1)?.type === child.type)) return
    if (child.isText && !child.marks.some(mark => mark.type.spec.code)) {
      // Browsers can mix nonbreaking and typographic spaces in a single run.
      let text = child.text!.replace(/\p{Zs}+/gu, run =>
        run === '\u00a0' || run === '\u202f' || run === '\u2009' ? run : ' ')
      if (space) text = text.replace(/^\p{Zs}/u, '')
      if (spaceAfter && index === content.childCount - 1) {
        text = text.replace(/\p{Zs}$/u, '')
      }
      if (!text) return
      child = child.type.schema.text(text, child.marks)
    }
    children.push(child)
    space = /\p{Zs}$/u.test(child.text ?? '')
  })
  return Fragment.fromArray(children)
}

// Only descend into quotes. Other containers can require structural paragraphs.
function cleanBlocks(content: Fragment, spaceBefore: boolean, spaceAfter: boolean): Fragment {
  const blocks = content.content
  const kept = blocks.filter(node => !blankProse(node))
  if (!kept.length) {
    const first = blocks[0]
    return first?.type.name === 'paragraph'
      ? Fragment.from(first.copy(cleanInline(first.content, spaceBefore, spaceAfter)))
      : content
  }
  return Fragment.fromArray(kept.map((node, i) => {
    const before = spaceBefore && i === 0
    const after = spaceAfter && i === kept.length - 1
    if (node.type.name === 'blockquote') return node.copy(cleanBlocks(node.content, before, after))
    if (node.type.name === 'paragraph') return node.copy(cleanInline(node.content, before, after))
    return node
  }))
}

export function cleanPastedProse(slice: Slice, view: EditorView) {
  const { $from, $to } = view.state.selection
  if (inCode($from) || !slice.content.size) return slice
  // Partial HTML selections can arrive as bare text and marks, without a paragraph.
  if (slice.content.content.every(node => node.isInline)) {
    const content = cleanInline(slice.content, endsSpace($from.nodeBefore), startsSpace($to.nodeAfter))
    return content.size ? new Slice(content, slice.openStart, slice.openEnd) : slice
  }
  const content = cleanBlocks(slice.content,
    slice.openStart > 0 && endsSpace($from.nodeBefore),
    slice.openEnd > 0 && startsSpace($to.nodeAfter))
  // Removing an empty quote can expose a shallower paragraph at either edge.
  const limit = Slice.maxOpen(content)
  return new Slice(content, Math.min(slice.openStart, limit.openStart), Math.min(slice.openEnd, limit.openEnd))
}
