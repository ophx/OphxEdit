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
  if (action === 'enter') {
    const { $from, empty } = selection
    if (!empty || $from.node(1) !== group) return false
    if ($from.parent.type !== schema.nodes.documentTitle) {
      tr.insert(group.nodeSize, schema.nodes.paragraph.create())
      return focusAt(editor, tr, group.nodeSize + 1)
    }
  }
  const end = group.nodeSize - 1
  const last = group.lastChild!
  if (last.type === schema.nodes.paragraph) {
    return action === 'enter' && focusAt(editor, tr, end - last.nodeSize + 1)
  }
  tr.insert(end, schema.nodes.paragraph.create())
  return focusAt(editor, tr, end + 1)
}

export const OphxHgroup = Node.create({
  name: 'ophxHgroup',
  content: 'paragraph* documentTitle paragraph?',
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: 'hgroup' }],
  renderHTML: ({ HTMLAttributes }) => ['hgroup', HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return { Enter: () => editTitleGroup(this.editor, 'enter') }
  },
})
