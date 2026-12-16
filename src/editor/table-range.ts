import type { Command } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { CellSelection, isInTable, selectedRect } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'

export function deleteTableRange(kind: 'row' | 'column' | 'table', remove: Command): Command {
  return props => {
    const { editor, state, tr, dispatch } = props
    if (!canEditStructure(editor) || !isInTable(state)) return false
    const { top, bottom, left, right, map } = selectedRect(state)
    const allRows = bottom - top === map.height
    const allColumns = right - left === map.width
    if ((kind === 'row' && allRows) || (kind === 'column' && allColumns)) return false
    if (kind === 'table' && state.selection instanceof CellSelection && !(allRows && allColumns)) return false
    if (dispatch) closeHistory(tr)
    return remove(props)
  }
}
