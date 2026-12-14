import { changeTableCells, isHeaderRow } from './table-cells.js'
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
  constructor(...args: ConstructorParameters<typeof TableView>) {
    super(...args)
    appendCaption(this.table, this.node)
    if (this.table.caption) this.table.caption.contentEditable = 'false'
  }
}

export const OphxTable = Table.extend({
  addCommands() {
    return {
      ...this.parent?.(),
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
    node.forEach((row, _, index) => {
      // New Tiptap tables have no group metadata. Explicit tbody rows stay in the body,
      // including tables that use th for row labels.
      const header = isHeaderRow(row, index)
      const group = header && !body.firstChild && index < node.childCount - 1
        ? table.createTHead() : body
      group.append(serializer.serializeNode(row))
    })
    return table
  },
})

const splitWidths = { default: null, rendered: false, parseHTML: () => null }

const width = {
  default: null,
  parseHTML: (cell: HTMLElement) => cell.getAttribute('width'),
}

export const OphxTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), width, splitWidths }
  },
})

export const OphxTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), width, splitWidths }
  },
})
