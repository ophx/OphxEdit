import { closeHistory } from '@tiptap/pm/history'
import { NodeRange } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import { findWrapping } from '@tiptap/pm/transform'

export function headingSection(state: EditorState) {
  const { $from } = state.selection
  if ($from.parent.type.name !== 'heading') return null
  const start = state.doc.resolve($from.before())
  const parent = start.parent
  const wrapped = parent.type.name === 'ophxSection' && start.index() === 0
  const sectionPos = wrapped ? start.before() : null

  // A sibling section beginning at the same or a higher level also ends the range.
  let end = wrapped ? start.end() : start.pos + $from.parent.nodeSize
  for (let i = start.index() + 1; !wrapped && i < parent.childCount; i++) {
    const sibling = parent.child(i)
    const first = sibling.type.name === 'ophxSection' ? sibling.firstChild : sibling
    if (first?.type.name === 'heading' && first.attrs.level <= $from.parent.attrs.level) break
    end += sibling.nodeSize
  }
  const range = new NodeRange(start, state.doc.resolve(end), start.depth)
  const wrapping = wrapped ? null : findWrapping(range, state.schema.nodes.ophxSection)
  const canToggle = wrapped
    ? start.node(-1).canReplace(start.index(-1), start.index(-1) + 1, parent.content)
    : !!wrapping
  function flag(key: 'autonumbers' | 'includeToc') {
    const value = parent.attrs[key]
    const checked = wrapped && (value === true || value === 'true' || value === '')
    return {
      checked,
      toggle: () => closeHistory(state.tr).setNodeAttribute(sectionPos!, key, !checked),
    }
  }
  return {
    wrapped, canToggle,
    toggle() {
      const tr = closeHistory(state.tr)
      if (wrapped) return tr.lift(range, start.depth - 1)
      return tr.wrap(range, wrapping!)
    },
    autonumbers: flag('autonumbers'),
    includeToc: flag('includeToc'),
  }
}
