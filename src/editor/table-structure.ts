import { deleteTableRange, insertTableRange } from './table-range.js'
import { closeHistory } from '@tiptap/pm/history'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { CellSelection, selectedRect } from '@tiptap/pm/tables'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { renderColumns } from './table-resize.js'
import { portableWidth } from './table-markup.js'
import type { Attributes } from '@tiptap/core'
import { headerRowCount, toggleTableHeader } from './table-header.js'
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
  private writingCaption = false

  update(node: ModelNode) {
    // Rebuilding the table on each caption transaction would discard the native caret.
    if (this.writingCaption && node.type === this.node.type) {
      this.node = node
      return true
    }
    if (!super.update(node)) return false
    renderColumns(this.table, node)
    return true
  }

  stopEvent(event: Event) {
    return event.target instanceof Node && !!this.table.caption?.contains(event.target)
  }

  ignoreMutation(mutation: Parameters<TableView['ignoreMutation']>[0]) {
    return !!this.table.caption?.contains(mutation.target) || super.ignoreMutation(mutation)
  }

  constructor(...args: ConstructorParameters<typeof TableView>) {
    super(...args)
    renderColumns(this.table, this.node)
    appendCaption(this.table, this.node)
    const caption = this.table.caption
    const view = args[2]
    if (!caption || !view) return
    caption.contentEditable = 'false'
    const field = caption.ownerDocument.createElement('span')
    field.className = 'ophx-caption-text'
    field.tabIndex = -1
    field.setAttribute('role', 'textbox')
    field.setAttribute('aria-label', view.dom.lang === 'ru' ? 'Подпись таблицы' : 'Table caption')
    field.contentEditable = String(view.editable && view.dom.dataset.ophxMode !== 'fill')
    field.append(...Array.from(caption.childNodes))
    caption.append(field)
    let first = true
    field.onfocus = () => { first = true }
    field.oninput = event => {
      if (!view.editable || view.dom.dataset.ophxMode === 'fill') return
      const pos = view.posAtDOM(this.table, 0) - 1
      if (view.state.doc.nodeAt(pos) !== this.node) return
      // WebKit leaves a placeholder break after deletion, moving the caret before caption::before.
      if (!(event as InputEvent).isComposing && field.childNodes.length === 1 && field.firstChild?.nodeName === 'BR') {
        field.replaceChildren()
        if (field.matches(':focus')) field.ownerDocument.getSelection()?.collapse(field, 0)
      }
      const schema = view.state.schema
      const parsed = ModelParser.fromSchema(schema).parse(field, {
        topNode: schema.nodes.paragraph.create(), preserveWhitespace: true,
      })
      const text = parsed.textContent
      const tr = view.state.tr
      if (first) closeHistory(tr)
      first = false
      tr.setNodeAttribute(pos, 'caption', text)
      tr.setNodeAttribute(pos, 'captionContent', text && field.childElementCount ? parsed.content.toJSON() : null)
      this.writingCaption = true
      try { view.dispatch(tr) } finally { this.writingCaption = false }
    }
    field.onblur = () => {
      if (view.isDestroyed || !view.editable || view.dom.dataset.ophxMode === 'fill' ||
          !view.dom.contains(field) || this.node.attrs.caption?.trim()) return
      const pos = view.posAtDOM(this.table, 0) - 1
      if (view.state.doc.nodeAt(pos) !== this.node) return
      view.dispatch(view.state.tr
        .setNodeAttribute(pos, 'caption', null)
        .setNodeAttribute(pos, 'captionContent', null))
    }
    field.onkeydown = event => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
          (event.code === 'KeyA' || event.key.toLowerCase() === 'a') && !event.isComposing) {
        event.preventDefault()
        event.stopPropagation()
        field.ownerDocument.getSelection()?.selectAllChildren(field)
        return
      }
      if (event.key !== 'Enter' && event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      const start = view.posAtDOM(this.table, 0)
      view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(start))))
      view.focus()
    }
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
    const parent = this.parent!()
    return {
      ...parent,
      addRowBefore: () => insertTableRange('top', parent.addRowBefore!()),
      addRowAfter: () => insertTableRange('bottom', parent.addRowAfter!()),
      addColumnBefore: () => insertTableRange('left', parent.addColumnBefore!()),
      addColumnAfter: () => insertTableRange('right', parent.addColumnAfter!()),
      deleteRow: () => deleteTableRange('row', parent.deleteRow!()),
      deleteColumn: () => deleteTableRange('column', parent.deleteColumn!()),
      deleteTable: () => deleteTableRange('table', parent.deleteTable!()),
      toggleHeaderRow: () => toggleTableHeader(),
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
          // Older documents stored the CSS label as editable caption text.
          const label = /^(?:Таблица|Table)\.[ \u00a0]*/
          if (!schema || !caption.childElementCount) {
            return { caption: (caption.textContent ?? '').replace(label, '') }
          }
          // Parse through the same mark rules as a paragraph, never inject raw caption HTML.
          const parsed = ModelParser.fromSchema(schema).parse(caption, {
            topNode: schema.nodes.paragraph.create(),
          })
          const prefix = label.exec(parsed.textContent)?.[0] ?? ''
          const content = parsed.content.cut(prefix.length)
          return { caption: content.textBetween(0, content.size), captionContent: content.toJSON() }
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
      const element = serializer.serializeNode(row) as HTMLTableRowElement
      row.forEach((cell, _, column) => {
        const { splitWidths, width, colspan } = cell.attrs
        if (!validWidths(splitWidths, width, colspan)) return
        element.cells[column].prepend(document.createComment(widthMarker + splitWidths.join(',')))
      })
      group.append(element)
    })
    return table
  },
})

// OPHX stores only the total width of a colspan. A non-rendering hint
// preserves the original grid even when no other row exposes its columns.
const widthMarker = 'ophx-columns:'
function validWidths(parts: unknown, width: string | null, span: number): parts is string[] {
  if (span < 2 || !width || !Array.isArray(parts) || parts.length !== span) return false
  const percent = width.endsWith('%')
  return parts.every(value => typeof value === 'string' && /^[1-9]\d{0,8}%?$/.test(value) &&
    value.endsWith('%') === percent) &&
    parts.reduce((sum, value) => sum + parseInt(value, 10), 0) === parseInt(width, 10)
}

const splitWidths = {
  default: null,
  rendered: false,
  parseHTML: (cell: HTMLTableCellElement) => {
    const hint = cell.firstChild
    if (hint?.nodeType !== 8 || !hint.nodeValue?.startsWith(widthMarker)) return null
    const parts = hint.nodeValue.slice(widthMarker.length).split(',')
    return validWidths(parts, cell.getAttribute('width'), cell.colSpan) ? parts : null
  },
}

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
