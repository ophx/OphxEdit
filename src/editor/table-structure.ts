import { Plugin } from '@tiptap/pm/state'
import { CellSelection, selectedRect } from '@tiptap/pm/tables'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { renderColumns } from './table-resize.js'
import { portableWidth } from './table-markup.js'
import type { Attributes } from '@tiptap/core'
import { headerRowCount, toggleFirstHeader } from './table-header.js'
import { changeTableCells } from './table-cells.js'
import { mergeAttributes } from '@tiptap/core'
import { Table, TableCell, TableHeader, TableRow, TableView } from '@tiptap/extension-table'
import { DOMParser as ModelParser, DOMSerializer, Fragment, type Node as ModelNode } from '@tiptap/pm/model'

// TableMap requires tableRow+ directly under the table. Row groups and captions
// belong to the serialized HTML, not to the rectangular editing grid.
export const OphxTableRow = TableRow.extend({
  addAttributes() {
    return {
      inHead: {
        default: null,
        rendered: false,
        parseHTML: row => row.parentElement?.localName === 'thead',
      },
    }
  },
})

function appendCaption(table: HTMLTableElement, node: ModelNode) {
  if (node.attrs.caption == null) return
  const caption = table.createCaption()
  const schema = node.type.schema
  if (node.attrs.captionContent) {
    const content = Fragment.fromJSON(schema, node.attrs.captionContent)
    caption.append(DOMSerializer.fromSchema(schema).serializeFragment(content))
  } else {
    caption.textContent = node.attrs.caption
  }
}

export class OphxTableView extends TableView {
  update(node: ModelNode) {
    if (!super.update(node)) return false
    renderColumns(this.table, node)
    return true
  }

  constructor(...args: ConstructorParameters<typeof TableView>) {
    super(...args)
    renderColumns(this.table, this.node)
    appendCaption(this.table, this.node)
    if (this.table.caption) this.table.caption.contentEditable = 'false'
  }
}

// Draw only the perimeter of the logical selection, including spanning cells.
function selectionOutline() {
  return new Plugin({
    props: {
      decorations(state) {
        if (!(state.selection instanceof CellSelection)) return null
        const rect = selectedRect(state)
        const edges: Decoration[] = []
        state.selection.forEachCell((cell, pos) => {
          const box = rect.map.findCell(pos - rect.tableStart)
          const sides = (['top', 'right', 'bottom', 'left'] as const)
            .filter(side => box[side] === rect[side])
          if (sides.length) {
            edges.push(Decoration.node(pos, pos + cell.nodeSize, {
              'data-ophx-selection': sides.join(' '),
            }))
          }
        })
        return DecorationSet.create(state.doc, edges)
      },
    },
  })
}

export const OphxTable = Table.extend({
  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), selectionOutline()]
  },
  addCommands() {
    return {
      ...this.parent?.(),
      toggleHeaderRow: () => toggleFirstHeader,
      mergeCells: () => changeTableCells('merge'),
      splitCell: () => changeTableCells('split'),
      mergeOrSplit: () => props => changeTableCells('merge')(props) || changeTableCells('split')(props),
    }
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      id: { default: null, parseHTML: element => element.getAttribute('id') },
      width: { default: null, parseHTML: element => element.getAttribute('width') },
      caption: { default: null, rendered: false, parseHTML: () => null },
      captionContent: { default: null, rendered: false, parseHTML: () => null },
    }
  },
  parseHTML() {
    return [
      { tag: 'table > caption', ignore: true },
      {
        tag: 'table',
        getAttrs: element => {
          const caption = (element as HTMLTableElement).caption
          if (!caption) return {}
          const schema = this.editor?.schema
          const attrs = { caption: caption.textContent ?? '' }
          if (!schema || !caption.childElementCount) return attrs
          // Parse through the same mark rules as a paragraph, never inject raw caption HTML.
          const parsed = ModelParser.fromSchema(schema).parse(caption, {
            topNode: schema.nodes.paragraph.create(),
          })
          return { ...attrs, captionContent: parsed.content.toJSON() }
        },
      },
    ]
  },
  renderHTML({ node, HTMLAttributes }) {
    const table = document.createElement('table')
    const attrs = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)
    for (const [name, value] of Object.entries(attrs)) {
      if (value != null) table.setAttribute(name, String(value))
    }
    appendCaption(table, node)
    const serializer = DOMSerializer.fromSchema(node.type.schema)
    const body = table.createTBody()
    const count = headerRowCount(node)
    const head = count ? table.createTHead() : null
    node.forEach((row, _, index) => {
      const group = head && index < count ? head : body
      group.append(serializer.serializeNode(row))
    })
    return table
  },
})

const splitWidths = { default: null, rendered: false, parseHTML: () => null }

const width = {
  default: null,
  parseHTML: (cell: HTMLElement) => cell.getAttribute('width') || unitWidth(cell),
}

// Tiptap's integer parser would silently turn 180pt or 45% into pixel counts.
function unitWidth(cell: HTMLElement) {
  const hint = cell.getAttribute('colwidth') ?? ''
  return /(%|pt|px)$/i.test(hint.trim()) ? portableWidth(hint) : null
}

function cellAttributes(parent: Attributes = {}) {
  const colwidth = {
    ...parent.colwidth,
    parseHTML: (cell: HTMLElement) => unitWidth(cell) ? null : parent.colwidth?.parseHTML?.(cell),
  }
  // The live grid retains sub-percent precision without changing OPHX attributes.
  const layoutWidths = { default: null, rendered: false, parseHTML: () => null }
  return { ...parent, colwidth, width, splitWidths, layoutWidths }
}

export const OphxTableCell = TableCell.extend({
  addAttributes() {
    return cellAttributes(this.parent?.())
  },
})

export const OphxTableHeader = TableHeader.extend({
  addAttributes() {
    return cellAttributes(this.parent?.())
  },
})
