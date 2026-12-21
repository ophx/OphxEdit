import type { Command, Editor } from '@tiptap/core'
import { DOMSerializer, type Node as ModelNode } from '@tiptap/pm/model'
import { closeHistory } from '@tiptap/pm/history'
import type { EditorState } from '@tiptap/pm/state'
import { isInTable, selectedRect } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'

function allHeaders(row: ModelNode) {
  return row.childCount > 0 && row.content.content.every(cell => cell.type.name === 'tableHeader')
}

// Preserve imported row groups until the user changes a header. Never split
// a rowspan between groups, and leave at least one row in the required tbody.
export function headerRowCount(table: ModelNode, change?: { index: number; enabled: boolean }): number {
  let count = 0
  let spanEnd = 0
  for (let i = 0; i < table.childCount - 1; i++) {
    const row = table.child(i)
    const header = change
      ? (i === change.index ? change.enabled : row.attrs.inHead || allHeaders(row))
      : (row.attrs.inHead ?? (i === 0 && allHeaders(row)))
    if (!header) break
    row.forEach(cell => { spanEnd = Math.max(spanEnd, i + cell.attrs.rowspan) })
    if (spanEnd <= i + 1) count = i + 1
  }
  return count
}

export function headerState(state: EditorState, targetRow?: number) {
  if (!isInTable(state)) return null
  const { table, tableStart, top } = selectedRect(state)
  const index = targetRow ?? top
  const row = table.maybeChild(index)
  if (!row) return null
  const enabled = index < headerRowCount(table) || allHeaders(row)
  return { table, tableStart, index, enabled, available: row.childCount > 0 }
}

export function toggleTableHeader(targetRow?: number): Command {
  return ({ state, editor, tr, dispatch }) => {
    if (!canEditStructure(editor)) return false
    const header = headerState(state, targetRow)
    if (!header?.available) return false
    if (!dispatch) return true
    const { table, tableStart, index, enabled } = header
    const type = enabled ? state.schema.nodes.tableCell : state.schema.nodes.tableHeader
    const count = headerRowCount(table, { index, enabled: !enabled })
    closeHistory(tr)
    table.forEach((row, offset, i) => {
      const pos = tableStart + offset
      if (row.attrs.inHead !== (i < count)) tr.setNodeAttribute(pos, 'inHead', i < count)
      if (i !== index) return
      row.forEach((cell, cellOffset) => {
        if (cell.type !== type) tr.setNodeMarkup(pos + 1 + cellOffset, type, cell.attrs, cell.marks)
      })
    })
    return true
  }
}

// Live tables have one editable tbody for ProseMirror. Print the serialized version
// beside it inside the non-editable wrapper, without moving any editor-owned rows.
export function mountTablePrinting(editor: Editor) {
  const win = editor.view.dom.ownerDocument.defaultView
  const copies: HTMLElement[] = []
  const clear = () => {
    for (const copy of copies) copy.remove()
    copies.length = 0
  }
  const prepare = () => {
    clear()
    const serializer = DOMSerializer.fromSchema(editor.schema)
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'table') return
      const wrapper = editor.view.nodeDOM(pos)
      if (!(wrapper instanceof HTMLElement) || !wrapper.classList.contains('tableWrapper')) return
      const copy = serializer.serializeNode(node) as HTMLTableElement
      copy.classList.add('ophx-print-table')
      copy.contentEditable = 'false'
      wrapper.append(copy)
      copies.push(copy)
      return false
    })
  }
  win?.addEventListener('beforeprint', prepare)
  win?.addEventListener('afterprint', clear)
  return () => {
    win?.removeEventListener('beforeprint', prepare)
    win?.removeEventListener('afterprint', clear)
    clear()
  }
}
