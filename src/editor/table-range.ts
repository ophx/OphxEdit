import { applyColumnWidths, columnHint } from './table-resize.js'
import { headerRowCount } from './table-header.js'
import { portableWidth } from './table-markup.js'
import type { Command, Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { CellSelection, isInTable, removeRow, selectedRect, TableMap } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'

export function deleteTableRange(kind: 'row' | 'column' | 'table', remove: Command): Command {
  return props => {
    const { editor, state, tr, dispatch } = props
    if (!canEditStructure(editor) || !isInTable(state)) return false
    const rect = selectedRect(state)
    const { top, bottom, left, right, map, tableStart } = rect
    const allRows = bottom - top === map.height
    const allColumns = right - left === map.width
    if ((kind === 'row' && allRows) || (kind === 'column' && allColumns)) return false
    if (kind === 'table' && state.selection instanceof CellSelection && !(allRows && allColumns)) return false
    if (!dispatch) return remove(props)
    closeHistory(tr)
    if (kind !== 'column') return remove(props)

    // Read the original grid before ProseMirror shrinks any spanning cells.
    const weights = columnWeights(editor, rect)
    if (!remove(props)) return false
    weights.splice(left, right - left)
    const pos = tableStart - 1
    let updated = tr.doc.nodeAt(pos)!
    // A row covered only by cells from above has no td/th of its own.
    // Remove it bottom-up so the remaining row indices stay valid.
    for (let row = updated.childCount - 1; row > 0; row--) {
      if (updated.child(row).childCount) continue
      removeRow(tr, { ...rect, table: updated, map: TableMap.get(updated) }, row)
      updated = tr.doc.nodeAt(pos)!
    }
    applyColumnWidths(tr, updated, pos, columnShares(weights))
    return true
  }
}

function columnWeights(editor: Editor, { table, map, tableStart }: ReturnType<typeof selectedRect>) {
  const hints = Array.from({ length: map.width }, (_, i) => columnHint(table, map, i))
  let weights = hints.map(hint => parseFloat(hint) || 0)
  const mixed = hints.some(Boolean) && (hints.includes('') ||
    (hints.some(hint => hint.endsWith('%')) && hints.some(hint => !hint.endsWith('%'))))
  if (mixed) {
    const wrapper = editor.view.nodeDOM(tableStart - 1)
    const cols = wrapper instanceof HTMLElement ? wrapper.querySelectorAll(':scope > table > colgroup > col') : []
    const pixels = Array.from(cols, col => col.getBoundingClientRect().width)
    if (pixels.length === map.width && pixels.every(width => width > 0)) weights = pixels
  }
  return weights
}

// Give a new column one average share. Round cumulative boundaries so
// the saved percentages and the grid displayed after reopening agree.
function columnShares(weights: number[], insertAt?: number) {
  const total = weights.reduce((sum, width) => sum + width, 0)
  const average = total / (weights.filter(Boolean).length || 1) || 1
  const grid = weights.map(width => width || average)
  if (insertAt !== undefined) grid.splice(insertAt, 0, average)
  const sum = grid.reduce((n, width) => n + width, 0)
  if (grid.length > 100) return grid.map(width => width * 100 / sum)
  let previous = 0
  let cumulative = 0
  return grid.map((width, i) => {
    cumulative += width
    const remaining = grid.length - i - 1
    const edge = Math.min(100 - remaining, Math.max(previous + 1, Math.round(cumulative * 100 / sum)))
    const share = edge - previous
    previous = edge
    return share
  })
}

export function insertTableRange(side: 'top' | 'bottom' | 'left' | 'right', insert: Command): Command {
  return props => {
    const { editor, state, tr, dispatch } = props
    if (!canEditStructure(editor) || !isInTable(state)) return false
    if (!dispatch) return insert(props)
    const rect = selectedRect(state)
    const { table, map, tableStart } = rect
    const at = rect[side]
    const rowInsertion = side === 'top' || side === 'bottom'
    const headers = headerRowCount(table)
    const pos = tableStart - 1
    closeHistory(tr)
    if (!insert(props)) return false
    const updated = tr.doc.nodeAt(pos)!
    const grid = TableMap.get(updated)
    if (rowInsertion) {
      // The first header created by Tiptap may still have an inferred group.
      const inHead = at < headers
      const start = tableStart + grid.positionAt(at, 0, updated) - 1
      tr.setNodeAttribute(start, 'inHead', inHead)
      if (at === 0 && headers && table.firstChild!.attrs.inHead == null) {
        tr.setNodeAttribute(start + updated.firstChild!.nodeSize, 'inHead', true)
      }
      updated.child(at).forEach((cell, offset) => {
        const cellPos = start + 1 + offset
        const col = grid.colCount(cellPos - tableStart)
        if (inHead && cell.type !== state.schema.nodes.tableHeader) {
          tr.setNodeMarkup(cellPos, state.schema.nodes.tableHeader, cell.attrs)
        }
        const hint = columnHint(table, map, col, true)
        const layout = columnHint(table, map, col)
        if (hint) tr.setNodeAttribute(cellPos, 'width', portableWidth(hint))
        if (layout && layout !== hint) tr.setNodeAttribute(cellPos, 'layoutWidths', [layout])
      })
    } else {
      const weights = columnWeights(editor, rect)
      applyColumnWidths(tr, updated, pos, columnShares(weights, at))
      table.forEach((row, _, i) => {
        if (i >= headers && !row.content.content.every(cell => cell.type === state.schema.nodes.tableHeader)) return
        const offset = grid.map[i * grid.width + at]
        const cell = tr.doc.nodeAt(tableStart + offset)!
        if (cell.attrs.colspan === 1 && cell.type !== state.schema.nodes.tableHeader) {
          tr.setNodeMarkup(tableStart + offset, state.schema.nodes.tableHeader, cell.attrs)
        }
      })
    }
    return true
  }
}
