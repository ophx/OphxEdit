import { isContentsContainer } from './toc.js'
import { headingFormat } from './heading-numbering.js'
import { sectionSettings } from './section-attributes.js'
import { closeHistory } from '@tiptap/pm/history'
import { NodeRange } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import { findWrapping } from '@tiptap/pm/transform'

export function headingSection(state: EditorState) {
  const { $from } = state.selection
  if ($from.parent.type.name !== 'heading') return null
  // The title controls the entire contents block, not just its child headings.
  const contents = $from.node(-1).type.name === 'ophxContents'
  if (contents && $from.index(-1) !== 0) return null
  const start = state.doc.resolve(contents ? $from.before(-1) : $from.before())
  const parent = start.parent
  if (parent.type.name === 'ophxSection' && parent.attrs.dataType === 'toc' && start.index() !== 0) return null
  const wrapped = parent.type.name === 'ophxSection' && start.index() === 0
  const sectionPos = wrapped ? start.before() : null

  // A sibling section beginning at the same or a higher level also ends the range.
  let end = wrapped ? start.end() : start.pos + start.nodeAfter!.nodeSize
  for (let i = start.index() + 1; !wrapped && !contents && i < parent.childCount; i++) {
    const sibling = parent.child(i)
    const first = sibling.type.name === 'ophxSection' ? sibling.firstChild : sibling
    if (sibling.type.name === 'ophxContents') break
    if (first?.type.name === 'heading' && first.attrs.level <= $from.parent.attrs.level) break
    end += sibling.nodeSize
  }
  const range = new NodeRange(start, state.doc.resolve(end), start.depth)
  const wrapping = wrapped ? null : findWrapping(range, state.schema.nodes.ophxSection)
  const canToggle = wrapped
    ? start.node(-1).canReplace(start.index(-1), start.index(-1) + 1, parent.content)
    : !!wrapping
  // The checkmarks describe effective settings even before a section exists.
  const settings = sectionSettings(start)
  const isOutline = contents || isContentsContainer(parent)
  function flag(key: 'autonumbers' | 'includeToc') {
    const defaultOn = !isOutline && (key === 'includeToc' || !!headingFormat(state.doc.attrs.headingNumbering))
    const checked = settings[key] ?? defaultOn
    return {
      checked,
      toggle: () => closeHistory(state.tr).setNodeAttribute(sectionPos!, key, !checked),
    }
  }
  return {
    wrapped, canToggle, canEditFlags: wrapped && !isOutline,
    toggle() {
      const tr = closeHistory(state.tr)
      if (wrapped && parent.attrs.dataType === 'toc') {
        return tr.setNodeMarkup(sectionPos!, state.schema.nodes.ophxContents)
      }
      if (wrapped) return tr.lift(range, start.depth - 1)
      return tr.wrap(range, wrapping!)
    },
    autonumbers: flag('autonumbers'),
    includeToc: flag('includeToc'),
  }
}
