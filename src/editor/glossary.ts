import { glossaryWidth } from './table-markup.js'
import { blockCaptionSeed } from './caption-numbering.js'
import { glossaryView } from './glossary-resize.js'
import { Fragment } from '@tiptap/pm/model'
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
        pos: pos + offset + 1,
      })
    })
    return false
  })
  return entries
}

export function insertGlossary(editor: Editor) {
  const { state } = editor
  if (!canEditStructure(editor) || editor.isActive('ophxGlossary')) return false
  const { $from } = state.selection
  // Keep compound blocks (lists, tables, title groups) intact within the nearest section.
  let depth = $from.depth
  while (depth > 1 && $from.node(depth - 1).type.name !== 'ophxSection') depth--
  const paragraph = state.selection.empty && depth === $from.depth && $from.parent.type === state.schema.nodes.paragraph
  const at = paragraph && $from.parentOffset === 0 ? $from.before()
    : depth ? $from.after(depth) : state.doc.content.size
  const end = paragraph && !$from.parent.content.size ? $from.after() : at
  const { ophxGlossary, ophxTerm, ophxDefinition } = state.schema.nodes
  const list = ophxGlossary.create(null, [ophxTerm.create(), ophxDefinition.create()])
  const tr = closeHistory(state.tr).replaceWith(at, end, list)
  return move(editor, tr, at + 2)
}

export function glossaryRow(editor: Editor) {
  const { $from } = editor.state.selection
  if ($from.depth < 2 || $from.node(-1).type.name !== 'ophxGlossary') return null
  const list = $from.node(-1)
  const first = list.firstChild?.type.name === 'ophxGlossaryCaption' ? 1 : 0
  const index = $from.index(-1)
  if (index < first) return null
  const inTerm = (index - first) % 2 === 0
  const termIndex = inTerm ? index : index - 1
  const term = list.child(termIndex)
  const definition = list.child(termIndex + 1)
  const start = $from.before() - (inTerm ? 0 : term.nodeSize)
  const end = start + term.nodeSize + definition.nodeSize
  const header = term.type.name === 'ophxTermHeader'
  return { list, first, index, termIndex, term, definition, start, end, inTerm, header }
}

function insertRow(editor: Editor, at: number, term: ModelNode) {
  const { schema, tr } = editor.state
  const pair = [schema.nodes.ophxTerm.create({ width: term.attrs.width }), schema.nodes.ophxDefinition.create()]
  return move(editor, closeHistory(tr).insert(at, pair), at + 1)
}

export function glossaryActions(editor: Editor) {
  const row = glossaryRow(editor)
  if (!row || !canEditStructure(editor)) return null
  const { list, first, termIndex, term, definition, start, end, header } = row
  const { schema, selection: { $from } } = editor.state
  const { nodes } = schema
  const listPos = $from.before(-1)
  const replacement = Fragment.fromArray([
    (header ? nodes.ophxTerm : nodes.ophxTermHeader).create(term.attrs, term.content),
    (header ? nodes.ophxDefinition : nodes.ophxDefinitionHeader).create(null, definition.content),
  ])
  return {
    header,
    canToggle: list.canReplace(termIndex, termIndex + 2, replacement),
    canDelete: list.canReplace(termIndex, termIndex + 2),
    toggleHeader() {
      const tr = closeHistory(editor.state.tr).replaceWith(start, end, replacement)
      return move(editor, tr, $from.pos)
    },
    caption() {
      const tr = editor.state.tr
      const at = listPos + 1
      if (first) return move(editor, tr, at + list.firstChild!.nodeSize - 1)
      const seed = blockCaptionSeed(tr.doc, listPos, editor.view.dom.lang)
      const caption = nodes.ophxGlossaryCaption.create(null, seed ? schema.text(seed) : null)
      return move(editor, closeHistory(tr).insert(at, caption), at + caption.nodeSize - 1)
    },
    before: () => insertRow(editor, start, term),
    after: () => insertRow(editor, end, term),
    deleteRow() {
      const tr = closeHistory(editor.state.tr).delete(start, end)
      const next = termIndex + 2 < list.childCount ? start
        : start - list.child(termIndex - 1).nodeSize - list.child(termIndex - 2).nodeSize
      return move(editor, tr, next + 1)
    },
    deleteList() {
      const tr = closeHistory(editor.state.tr).delete(listPos, listPos + list.nodeSize)
      const at = tr.mapping.map(listPos)
      const parent = tr.doc.resolve(at).parent
      if (!parent.childCount || (parent === tr.doc && parent.childCount === 1 && parent.firstChild?.type.name === 'ophxHgroup')) {
        tr.insert(at, nodes.paragraph.create())
      }
      tr.setSelection(TextSelection.near(tr.doc.resolve(at)))
      editor.view.dispatch(tr.scrollIntoView())
      editor.view.focus()
    },
  }
}

function tab(editor: Editor, backwards: boolean) {
  const { state } = editor
  if (!state.selection.empty || !canEditStructure(editor)) return false
  const row = glossaryRow(editor)
  if (!row) return false
  const { index, first, list, end, term } = row
  const { $from } = state.selection
  if (backwards) {
    if (index === first) return false
    return move(editor, state.tr, $from.before() - list.child(index - 1).nodeSize + 1)
  }
  if (index + 1 === list.childCount) return insertRow(editor, end, term)
  return move(editor, state.tr, $from.after() + 1)
}

function enter(editor: Editor) {
  const { state } = editor
  const { $from, empty } = state.selection
  if ($from.depth < 2 || $from.node(-1).type.name !== 'ophxGlossary') return false
  if (!canEditStructure(editor) || !empty) return true
  const row = glossaryRow(editor)
  if (!row || row.header) return move(editor, state.tr, $from.after() + 1)
  const { list, termIndex, term, definition, start, end, inTerm } = row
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
  if (inTerm) return move(editor, tr, start + term.nodeSize + 1)
  return insertRow(editor, end, term)
}

const widthAttribute = {
  default: null,
  parseHTML: (element: HTMLElement) => glossaryWidth(element.getAttribute('width')),
}

function field(name: string, tag: string) {
  return Node.create({
    name,
    content: 'inline*',
    isolating: true,
    addAttributes() {
      if (tag === 'caption') return { captionSeed: { default: null, rendered: false, parseHTML: () => null } }
      if (tag === 'dt' || tag === 'dthd') return { width: widthAttribute }
      return {}
    },
    // Keep the caret inside a real text container after the generated prefix.
    addNodeView: tag === 'caption' ? () => ({ view }) => {
      const doc = view.dom.ownerDocument
      const dom = doc.createElement('caption')
      const contentDOM = dom.appendChild(doc.createElement('span'))
      contentDOM.className = 'ophx-glossary-caption-text'
      return { dom, contentDOM }
    } : undefined,
    parseHTML: () => [{ tag: tag === 'caption' ? 'ophx-dl-caption' : tag, context: 'ophxGlossary/' }],
    renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
  })
}

export const glossaryList = Node.create({
  name: 'ophxGlossary',
  addNodeView: () => glossaryView,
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
  addAttributes: () => ({ id: { default: null }, width: widthAttribute }),
  isolating: true,
  parseHTML: () => [{ tag: 'dl' }],
  renderHTML: ({ HTMLAttributes }) => ['dl', HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return {
      Enter: () => enter(this.editor),
      Tab: () => tab(this.editor, false),
      'Shift-Tab': () => tab(this.editor, true),
    }
  },
})

export const glossaryFields = [
  field('ophxGlossaryCaption', 'caption'),
  field('ophxTermHeader', 'dthd'),
  field('ophxDefinitionHeader', 'ddhd'),
  field('ophxTerm', 'dt'),
  field('ophxDefinition', 'dd'),
]
