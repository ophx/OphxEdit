import { Node, type Editor } from '@tiptap/core'
import type { Node as ModelNode } from '@tiptap/pm/model'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { Plugin, TextSelection, type Transaction } from '@tiptap/pm/state'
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

export function openGlossary(editor: Editor, pos?: number) {
  const { state } = editor
  if (pos != null) return move(editor, state.tr, pos)
  if (!canEditStructure(editor) || editor.isActive('ophxGlossary')) return false
  const { $from } = state.selection
  // Insert after the top-level block, keeping the paragraph or section intact.
  const at = $from.depth ? $from.after(1) : state.doc.content.size
  const { ophxGlossary, ophxTerm, ophxDefinition } = state.schema.nodes
  const list = ophxGlossary.create(null, [ophxTerm.create(), ophxDefinition.create()])
  const tr = closeHistory(state.tr).insert(at, list)
  return move(editor, tr, at + 2)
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

export const glossaryList = Node.create({
  name: 'ophxGlossary',
  addOptions: () => ({ placeholders: {} as Record<string, string> }),
  addProseMirrorPlugins() {
    const { placeholders } = this.options
    return [new Plugin({
      props: {
        decorations({ doc }) {
          const hints: Decoration[] = []
          doc.descendants((node, pos) => {
            const hint = placeholders[node.type.name]
            if (hint && !node.content.size) {
              hints.push(Decoration.node(pos, pos + node.nodeSize, { 'data-glossary-hint': hint }))
            }
            return !node.isTextblock
          })
          return DecorationSet.create(doc, hints)
        },
      },
    })]
  },
  group: 'block',
  content: 'ophxGlossaryCaption? ((ophxTermHeader ophxDefinitionHeader)? ophxTerm ophxDefinition)+',
  addAttributes: () => ({ id: { default: null }, width: { default: null } }),
  isolating: true,
  parseHTML: () => [{ tag: 'dl' }],
  renderHTML: ({ HTMLAttributes }) => ['dl', HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return { Enter: () => enter(this.editor) }
  },
})

export const glossaryFields = [
  field('ophxGlossaryCaption', 'caption'),
  field('ophxTermHeader', 'dthd'),
  field('ophxDefinitionHeader', 'ddhd'),
  field('ophxTerm', 'dt'),
  field('ophxDefinition', 'dd'),
]
