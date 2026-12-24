import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { TextSelection } from '@tiptap/pm/state'
import { canEditStructure } from './extensions.js'

const lists = new Set(['orderedList', 'bulletList', 'ophxChecklist'])

export function exitBlock(editor: Editor, force: boolean) {
  const { selection, schema } = editor.state
  if (!(selection instanceof TextSelection) || !selection.empty ||
      editor.view.composing || !canEditStructure(editor)) return false
  const { $from } = selection
  let depth = $from.depth
  while (depth) {
    const node = $from.node(depth)
    if (node.attrs.contenteditable === 'false') return false
    if (lists.has(node.type.name) || node.type === schema.nodes.blockquote || node.type === schema.nodes.codeBlock) break
    if (node.type.spec.isolating) return false
    depth--
  }
  if (!depth) return false

  const tr = closeHistory(editor.state.tr)
  const block = $from.node(depth)
  const paragraph = schema.nodes.paragraph
  if (block.type === schema.nodes.codeBlock) {
    const text = block.textContent
    const start = text.lastIndexOf('\n') + 1
    // Auto-indentation alone is still an empty line.
    if ($from.parentOffset >= start && /^[ \t]*$/.test(text.slice(start))) {
      if (start) tr.delete($from.start() + start - 1, $from.end())
      else tr.delete($from.before(depth), $from.after(depth))
    } else if (!force) return false
  } else {
    const quote = block.type === schema.nodes.blockquote
    const nested = !quote && depth > 2 && lists.has($from.node(depth - 2).type.name)
    const empty = $from.parent.type === paragraph && (!$from.parent.content.size ||
      (block.type.name === 'ophxChecklist' && $from.parent.childCount === 1 &&
       $from.parent.firstChild?.type === schema.nodes.ophxCheckbox))
    const last = $from.index(depth) === block.childCount - 1
    const simple = quote ? $from.depth === depth + 1 :
      $from.depth === depth + 2 && $from.node(depth + 1).childCount === 1
    if (empty && last && simple) {
      if (nested && !force) return editor.commands.liftListItem($from.node(depth + 1).type)
      const remove = block.childCount === 1 ? depth : depth + 1
      tr.delete($from.before(remove), $from.after(remove))
    } else if (!force) return false
    // Alt+Enter leaves the entire list, even from a nested item.
    while (force && depth > 2 && lists.has($from.node(depth - 2).type.name)) depth -= 2
  }

  const after = tr.mapping.map($from.after(depth))
  const next = tr.doc.nodeAt(after)
  if (next?.type !== paragraph || next.content.size || Object.values(next.attrs).some(Boolean)) {
    const pos = tr.doc.resolve(after)
    if (!pos.parent.canReplaceWith(pos.index(), pos.index(), paragraph)) return false
    tr.insert(after, paragraph.create())
  }
  tr.setSelection(TextSelection.create(tr.doc, after + 1)).setStoredMarks([])
  editor.view.dispatch(tr.scrollIntoView())
  return true
}
