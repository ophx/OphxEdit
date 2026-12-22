import { Fragment, Slice, type Node, type ResolvedPos } from '@tiptap/pm/model'
import { isHistoryTransaction } from '@tiptap/pm/history'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { Mapping } from '@tiptap/pm/transform'
import type { EditorView } from '@tiptap/pm/view'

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
  return node.type.name === 'paragraph' && node.content.content.every(child =>
    child.type.name === 'hardBreak' || (child.isText && !child.text?.trim()))
}

export function guardBlankLine(view: EditorView, softBreak: boolean) {
  if (view.composing) return false
  const { empty, $from } = view.state.selection
  if (!empty || !$from.depth || $from.parent.type.name !== 'paragraph') return false
  // Lists, subtitles and quotes use Enter on an empty paragraph to exit the block.
  if (!['doc', 'ophxSection', 'tableCell', 'tableHeader'].includes($from.node(-1).type.name)) return false
  if (blank($from.parent)) return true
  const before = $from.nodeBefore
  const after = $from.nodeAfter
  if (before?.type.name === 'hardBreak' || after?.type.name === 'hardBreak') return true
  if (softBreak) return !before
  const sibling = $from.node(-1).maybeChild($from.index(-1) + (before ? 1 : -1))
  return (!before || !after) && !!sibling && blank(sibling)
}

// A clipboard containing only empty lines must not replace selected prose.
export function skipBlankPaste(view: EditorView, _event: ClipboardEvent, slice: Slice) {
  return !inCode(view.state.selection.$from) && slice.content.childCount > 0 &&
    slice.content.content.every(node => blank(node) && !node.textContent)
}

// Clean clipboard prose only. Never remove structural paragraphs from cells or list items.
export function cleanPastedProse(slice: Slice, view: EditorView) {
  const { $from, $to } = view.state.selection
  if (inCode($from) || !slice.content.size) return slice
  const blocks = slice.content.content
  if (!blocks.some(node => node.type.name === 'paragraph')) return slice
  const kept = blocks.filter(node => !blank(node))
  const paragraphs = kept.length ? kept : blocks.slice(0, 1)
  const result = paragraphs.map((node, i) => {
    if (node.type.name !== 'paragraph') return node
    const children: Node[] = []
    let space = i === 0 && slice.openStart > 0 && endsSpace($from.nodeBefore)
    node.forEach((child, _, index) => {
      if (child.type.name === 'hardBreak' && (!children.length || children.at(-1)?.type === child.type)) return
      if (child.isText && !child.marks.some(mark => mark.type.spec.code)) {
        let text = child.text!.replace(/[ \u00a0]{2,}/g, ' ')
        if (space) text = text.replace(/^[ \u00a0]/, '')
        if (i === paragraphs.length - 1 && index === node.childCount - 1 && slice.openEnd && startsSpace($to.nodeAfter)) {
          text = text.replace(/[ \u00a0]$/, '')
        }
        if (!text) return
        child = node.type.schema.text(text, child.marks)
      }
      children.push(child)
      space = endsSpace(child)
    })
    return node.copy(Fragment.fromArray(children))
  })
  return new Slice(Fragment.fromArray(result), slice.openStart, slice.openEnd)
}
