import type { Command } from '@tiptap/core'
import { headerRowCount } from './table-header.js'
import { closeHistory } from '@tiptap/pm/history'
import { mergeCells, selectedRect, splitCell, TableMap } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'

type SelectionRect = ReturnType<typeof selectedRect>

// ProseMirror handles pixel colwidth arrays. OPHX also has a width string on each cell.
function columnWidths(rect: SelectionRect) {
  const { table, map, left, right, top } = rect
  const widths: (string | null)[] = []
  let resized = false
  for (let col = left; col < right;) {
    const cell = table.nodeAt(map.map[top * map.width + col])!
    const span = cell.attrs.colspan
    const width = cell.attrs.width as string | null
    const pixels = cell.attrs.colwidth as number[] | null
    if (pixels && pixels.length === span && pixels.every(value => value > 0)) {
      resized = true
      widths.push(...pixels.map(String))
    } else if (cell.attrs.splitWidths?.length === span) {
      widths.push(...cell.attrs.splitWidths)
    } else if (span === 1) {
      widths.push(width)
    } else {
      // After reopening a merged cell, recover column sizes from unmerged rows.
      const other = Array.from({ length: span }, (_, offset) => {
        for (let row = 0; row < map.height; row++) {
          const candidate = table.nodeAt(map.map[row * map.width + col + offset])!
          if (candidate.attrs.colspan === 1 && candidate.attrs.width) return candidate.attrs.width
        }
        return null
      })
      if (other.every(Boolean)) widths.push(...other)
      else {
        const amount = parseFloat(width ?? '')
        for (let i = 0; i < span; i++) {
          const part = Math.round(amount * (i + 1) / span) - Math.round(amount * i / span)
          widths.push(Number.isFinite(part) ? String(part) + (width?.endsWith('%') ? '%' : '') : null)
        }
      }
    }
    col += span
  }
  return { widths, resized }
}

function canMergeRectangle(rect: SelectionRect) {
  const { table, map, left, right, top, bottom } = rect
  const boundary = headerRowCount(table)
  if (top < boundary && bottom > boundary) return false
  const type = table.nodeAt(map.map[top * map.width + left])!.type
  for (let row = top; row < bottom; row++) {
    // A rowspan from above occupies grid slots but does not add a cell to this tr.
    let remaining = table.child(row).childCount
    for (let col = left; col < right;) {
      const offset = map.map[row * map.width + col]
      const cell = table.nodeAt(offset)!
      if (cell.type !== type) return false
      if (row > top && map.map[(row - 1) * map.width + col] !== offset) remaining--
      col += cell.attrs.colspan
    }
    if (remaining === 0) return false
  }
  return true
}

export function changeTableCells(action: 'merge' | 'split'): Command {
  return ({ state, editor, dispatch }) => {
    const command = action === 'merge' ? mergeCells : splitCell
    if (!canEditStructure(editor) || !command(state)) return false
    const rect = selectedRect(state)
    const { tableStart, top, bottom, left, right } = rect
    if (action === 'merge' && !canMergeRectangle(rect)) return false
    if (!dispatch) return true
    const { widths, resized } = columnWidths(rect)
    return command(state, tr => {
      // Keep consecutive merge/split actions independently undoable.
      closeHistory(tr)
      const updated = tr.doc.nodeAt(tableStart - 1)!
      const map = TableMap.get(updated)
      const pos = (row: number, col: number) => tableStart + map.map[row * map.width + col]
      if (action === 'merge' && widths.length > 1) {
        const unit = widths[0]?.endsWith('%') ? '%' : ''
        const compatible = widths.every(w => w && /^\d+%?$/.test(w) && w.endsWith('%') === !!unit)
        const total = widths.reduce((sum, w) => sum + parseFloat(w ?? '0'), 0)
        const first = pos(top, left)
        tr.setNodeAttribute(first, 'width', compatible ? String(total) + unit : null)
        tr.setNodeAttribute(first, 'splitWidths', widths)
        if (tr.doc.nodeAt(first)!.attrs.layoutWidths) tr.setNodeAttribute(first, 'layoutWidths', null)
        // The default merge fills additional pixel widths with zero. Keep the actual sizes.
        if (resized) tr.setNodeAttribute(first, 'colwidth', compatible && !unit ? widths.map(Number) : null)
      } else if (action === 'split') {
        for (let row = top; row < bottom; row++) {
          for (let col = left; col < right; col++) {
            const at = pos(row, col)
            const attrs = tr.doc.nodeAt(at)!.attrs
            if (attrs.width !== widths[col - left]) tr.setNodeAttribute(at, 'width', widths[col - left])
            if (attrs.layoutWidths) tr.setNodeAttribute(at, 'layoutWidths', null)
            if (attrs.splitWidths) tr.setNodeAttribute(at, 'splitWidths', null)
          }
        }
      }
      dispatch(tr)
    })
  }
}
