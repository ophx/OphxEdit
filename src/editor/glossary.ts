import { Node, type Editor } from '@tiptap/core'
import type { Node as ModelNode } from '@tiptap/pm/model'
import { TextSelection, type Transaction } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'
import { canEditStructure } from './extensions.js'

function move(editor: Editor, tr: Transaction, pos: number) {
  tr.setSelection(TextSelection.create(tr.doc, pos))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return true
}

export function glossaryEntries(doc: ModelNode) {
  const entries: { term: string; definition: string; pos: number }[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'ophxGlossary') return
    node.forEach((child, offset, index) => {
      if (child.type.name !== 'ophxTerm') return
      entries.push({
        term: child.textContent.trim(),
        definition: node.child(index + 1).textContent.trim(),
        pos: pos + offset + 2,
      })
    })
    return false
  })
  return entries
}

export function openGlossary(editor: Editor, title: string, pos?: number) {
  const { state } = editor
  if (pos != null) return move(editor, state.tr, pos)
  if (!canEditStructure(editor)) return false
  const { nodes } = state.schema
  const heading = nodes.heading.create({ level: 2 }, state.schema.text(title))
  const list = nodes.ophxGlossary.createAndFill()!
  const section = nodes.ophxSection.create(null, [heading, list])
  const tr = closeHistory(state.tr)
  // An empty list can have been removed by Enter, leaving its section in place.
  let existing: number | undefined
  state.doc.descendants((node, at) => {
    if (existing == null && node.type === nodes.ophxSection &&
        node.firstChild?.type === nodes.heading && node.firstChild.textContent.trim() === title) {
      existing = at + 1 + node.firstChild.nodeSize
    }
  })
  if (existing != null) tr.insert(existing, list)
  else tr.replaceRangeWith(state.selection.from, state.selection.from, section)
  const first = glossaryEntries(tr.doc)[0]
  return first ? move(editor, tr, first.pos) : false
}

function enter(editor: Editor) {
  const { state } = editor
  const { $from, empty } = state.selection
  if ($from.depth < 2 || $from.node(-1).type.name !== 'ophxGlossary') return false
  if (!canEditStructure(editor) || !empty) return true
  const list = $from.node(-1)
  const index = $from.index(-1)
  if ($from.parent.type.name !== 'ophxTerm' && $from.parent.type.name !== 'ophxDefinition') {
    return move(editor, state.tr, $from.after() + 1)
  }
  const termIndex = $from.parent.type.name === 'ophxTerm' ? index : index - 1
  const term = list.child(termIndex)
  const definition = list.child(termIndex + 1)
  const start = $from.before() - (index === termIndex ? 0 : term.nodeSize)
  const end = start + term.nodeSize + definition.nodeSize
  const tr = closeHistory(state.tr)
  if (!term.content.size && !definition.content.size) {
    const after = $from.after(-1)
    if (list.childCount === 2) tr.delete($from.before(-1), after)
    else if (list.canReplace(termIndex, termIndex + 2)) tr.delete(start, end)
    const exit = tr.mapping.map(after)
    if (tr.doc.resolve(exit).nodeAfter?.type.name !== 'paragraph') {
      tr.insert(exit, state.schema.nodes.paragraph.create())
    }
    return move(editor, tr, exit + 1)
  }
  if (index === termIndex) return move(editor, tr, start + term.nodeSize + 1)
  tr.insert(end, [state.schema.nodes.ophxTerm.create({ width: term.attrs.width }), state.schema.nodes.ophxDefinition.create()])
  return move(editor, tr, end + 1)
}

function field(name: string, tag: string) {
  return Node.create({
    name,
    content: 'inline*',
    isolating: true,
    addAttributes: () => tag === 'dt' || tag === 'dthd' ? { width: { default: null } } : {},
    parseHTML: () => [{ tag: tag === 'caption' ? 'ophx-dl-caption' : tag, context: 'ophxGlossary/' }],
    renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
  })
}

export const glossaryNodes = [
  Node.create({
    name: 'ophxGlossary',
    group: 'block',
    content: 'ophxGlossaryCaption? ((ophxTermHeader ophxDefinitionHeader)? ophxTerm ophxDefinition)+',
    addAttributes: () => ({ id: { default: null }, width: { default: null } }),
    isolating: true,
    parseHTML: () => [{ tag: 'dl' }],
    renderHTML: ({ HTMLAttributes }) => ['dl', HTMLAttributes, 0],
    addKeyboardShortcuts() {
      return { Enter: () => enter(this.editor) }
    },
  }),
  field('ophxGlossaryCaption', 'caption'),
  field('ophxTermHeader', 'dthd'),
  field('ophxDefinitionHeader', 'ddhd'),
  field('ophxTerm', 'dt'),
  field('ophxDefinition', 'dd'),
]
