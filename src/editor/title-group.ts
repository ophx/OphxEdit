import { Node, type Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { TextSelection, type Transaction } from '@tiptap/pm/state'
import { canEditStructure } from './extensions.js'

export const OphxDocumentRoot = Node.create({
  name: 'doc',
  topNode: true,
  content: 'ophxHgroup? block+',
})

export const OphxDocumentTitle = Node.create({
  name: 'documentTitle',
  content: 'inline*',
  addAttributes: () => ({ id: { default: null } }),
  parseHTML: () => [{ tag: 'hgroup > h1', priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ['h1', HTMLAttributes, 0],
})

function focusAt(editor: Editor, tr: Transaction, pos: number) {
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView())
  editor.view.focus()
  return true
}

export function editTitleGroup(editor: Editor, action: 'title' | 'subtitle' | 'enter') {
  if (!canEditStructure(editor)) return false
  const { schema, doc, selection } = editor.state
  const first = doc.firstChild
  const group = first?.type === schema.nodes.ophxHgroup ? first : null
  const tr = closeHistory(editor.state.tr)
  if (action === 'title') {
    if (group) return false
    const title = schema.nodes.documentTitle.create()
    tr.insert(0, schema.nodes.ophxHgroup.createChecked(null, title))
    return focusAt(editor, tr, 2)
  }
  if (!group) return false
  const { $from, empty } = selection
  const inside = $from.node(1) === group
  const title = schema.nodes.documentTitle
  const paragraph = schema.nodes.paragraph
  if (action === 'subtitle') {
    // Imported documents may have introductory paragraphs before H1.
    let at = inside ? $from.after() : group.nodeSize - 1
    group.forEach((child, offset) => {
      if (child.type === title) at = Math.max(at, 1 + offset + child.nodeSize)
    })
    tr.insert(at, paragraph.create())
    return focusAt(editor, tr, at + 1)
  }

  if (!empty || !inside) return false
  const after = $from.after()
  const next = group.maybeChild($from.index(1) + 1)
  if ($from.parent.type === title) {
    if (!next) tr.insert(after, paragraph.create())
    return focusAt(editor, tr, after + 1)
  }

  const blank = !$from.parent.content.size
  if (blank) tr.delete($from.before(), after)
  if (next) return focusAt(editor, tr, tr.mapping.map(after) + 1)

  // Reuse an empty body paragraph, leaving any existing body text intact.
  const end = tr.doc.firstChild!.nodeSize
  const body = tr.doc.maybeChild(1)
  if (body?.type !== paragraph || body.content.size) tr.insert(end, paragraph.create())
  return focusAt(editor, tr, end + 1)
}

export const OphxHgroup = Node.create({
  name: 'ophxHgroup',
  content: 'paragraph* documentTitle paragraph*',
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: 'hgroup' }],
  renderHTML: ({ HTMLAttributes }) => ['hgroup', HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return { Enter: () => editTitleGroup(this.editor, 'enter') }
  },
})
