import type { Command, Editor } from '@tiptap/core'
import { DOMSerializer, type Node as ModelNode } from '@tiptap/pm/model'
import { closeHistory } from '@tiptap/pm/history'
import type { EditorState } from '@tiptap/pm/state'
import { isInTable, selectedRect } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'

// Keep at least one body row. Infer headers only for newly inserted Tiptap tables.
// Imported tbody rows may legitimately contain th cells used as row labels.
export function headerRowCount(table: ModelNode): number {
  let count = 0
  while (count < table.childCount - 1) {
    const row = table.child(count)
    const header = row.attrs.inHead ?? (count === 0 && row.childCount > 0 &&
      row.content.content.every(cell => cell.type.name === 'tableHeader'))
    if (!header) break
    count++
  }
  return count
}

export function headerState(state: EditorState) {
  if (!isInTable(state)) return null
  const { table, tableStart } = selectedRect(state)
  const count = headerRowCount(table)
  const first = table.firstChild!
  const available = table.childCount > 1 && count <= 1 &&
    first.content.content.every(cell => cell.attrs.rowspan === 1)
  return { first, tableStart, enabled: count > 0, available }
}

export const toggleFirstHeader: Command = ({ state, editor, tr, dispatch }) => {
  if (!canEditStructure(editor)) return false
  const header = headerState(state)
  if (!header?.available) return false
  if (!dispatch) return true
  const { first, enabled, tableStart } = header
  const type = enabled ? state.schema.nodes.tableCell : state.schema.nodes.tableHeader
  closeHistory(tr)
  tr.setNodeAttribute(tableStart, 'inHead', !enabled)
  first.forEach((cell, offset) => {
    if (cell.type !== type) tr.setNodeMarkup(tableStart + 1 + offset, type, cell.attrs, cell.marks)
  })
  return true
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
