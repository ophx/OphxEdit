import { Fragment, type Node } from '@tiptap/pm/model'
import { closeHistory } from '@tiptap/pm/history'
import { NodeSelection, TextSelection, type EditorState } from '@tiptap/pm/state'
import { iconAttributes } from './image-paste.js'
import { updateContents } from './toc-command.js'
import type { OphxLocale } from './i18n.js'

export function imageConversion(state: EditorState, locale: OphxLocale) {
  const { selection, schema } = state
  if (!(selection instanceof NodeSelection)) return null
  const { node, $from, from, to } = selection
  const { image, inlineImage, paragraph, ophxFigure, ophxFigcaption } = schema.nodes
  const parent = $from.parent

  if (node.type === inlineImage) {
    if (parent.type !== paragraph && parent.type !== schema.nodes.heading) return null
    const media = image.create({ ...node.attrs, width: null, height: null })
    const figure = ophxFigure.createChecked(null, media)
    const before = parent.content.cut(0, $from.parentOffset)
    const after = parent.content.cut($from.parentOffset + node.nodeSize)
    const container = $from.node(-1)
    const index = $from.index(-1)
    const blocks: Node[] = []
    // A list item must still start with a paragraph, even when the icon was first.
    if (before.size || parent.type === schema.nodes.heading || !container.canReplaceWith(index, index + 1, ophxFigure)) {
      blocks.push(parent.copy(before))
    }
    const pos = $from.before() + (blocks[0]?.nodeSize ?? 0)
    blocks.push(figure)
    if (after.size) blocks.push(paragraph.create(parent.type === paragraph ? parent.attrs : null, after))
    if (!container.canReplace(index, index + 1, Fragment.fromArray(blocks))) return null
    return () => {
      const tr = closeHistory(state.tr).replaceWith($from.before(), $from.after(), blocks)
      tr.setSelection(NodeSelection.create(tr.doc, pos + 1))
      if (parent.type === schema.nodes.heading) updateContents(tr, locale)
      return tr
    }
  } else if (node.type === image) {
    const wrapped = parent.type === ophxFigure
    const start = wrapped ? $from.before() : from
    const end = wrapped ? $from.after() : to
    const icon = inlineImage.create(iconAttributes(node.attrs))
    const line = paragraph.create(null, icon)
    const blocks: Node[] = []
    let caret = start + 2
    for (const child of wrapped ? parent.content.content : [node]) {
      if (child === node) blocks.push(line)
      else if (child.type === ophxFigcaption) {
        if (!child.content.size) continue
        const caption = paragraph.create(null, child.content)
        if (!blocks.length) caret += caption.nodeSize
        blocks.push(caption)
      } else return null
    }
    return () => {
      const tr = closeHistory(state.tr).replaceWith(start, end, blocks)
      tr.setSelection(TextSelection.create(tr.doc, caret))
      if (wrapped) updateContents(tr, locale)
      return tr
    }
  }
  return null
}
