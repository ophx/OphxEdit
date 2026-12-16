import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { sectionSettings } from './section-attributes.js'

export function editFigureCaption(editor: Editor, label: string) {
  const { state, view } = editor
  const { selection, schema } = state
  if (!(selection instanceof NodeSelection) || selection.node.type !== schema.nodes.image) return
  const { $from, node: image, from } = selection
  const tr = closeHistory(state.tr)
  const numbered = sectionSettings(state.doc.resolve(from)).autonumbers ?? !!state.doc.attrs.captionStyle
  const caption = schema.nodes.ophxFigcaption.create(null, numbered ? null : schema.text(label + '. '))
  let caret: number
  if ($from.parent.type === schema.nodes.ophxFigure) {
    const figure = $from.parent
    let pos = $from.start()
    for (const child of figure.content.content) {
      if (child.type === caption.type) break
      pos += child.nodeSize
    }
    const existing = pos < $from.end() ? state.doc.nodeAt(pos) : null
    if (!existing) tr.insert(pos, caption)
    caret = pos + 1 + (existing ?? caption).content.size
  } else {
    const figure = schema.nodes.ophxFigure.createChecked({ 'data-align': image.attrs.alignment }, [image, caption])
    tr.replaceWith(from, selection.to, figure)
    caret = from + figure.nodeSize - 2
  }
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, caret)).scrollIntoView())
  view.focus()
}
