import type { Transaction } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { closeHistory } from '@tiptap/pm/history'
import { TableMap } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'

// Fixed table layout normally ignores widths below the first row. Use the
// logical grid so a spanning header doesn't hide the sizes of columns below.
export function renderColumns(table: HTMLTableElement, node: Node) {
  const map = TableMap.get(node)
  const cols = table.querySelectorAll<HTMLElement>(':scope > colgroup > col')
  table.style.width = ''
  table.style.minWidth = ''
  cols.forEach((col, i) => {
    col.style.minWidth = ''
    col.style.width = ''
    for (let row = 0; row < map.height; row++) {
      const offset = map.map[row * map.width + i]
      const attrs = node.nodeAt(offset)?.attrs
      if (!attrs) continue
      const index = attrs.colspan === 1 ? 0 : i - map.colCount(offset)
      const precise = attrs.layoutWidths?.length === attrs.colspan && attrs.layoutWidths[index]
      const width = attrs.colwidth?.[index] || precise || attrs.splitWidths?.[index] ||
        (attrs.colspan === 1 && attrs.width)
      if (width) {
        col.style.width = String(width).endsWith('%') ? width : width + 'px'
        break
      }
    }
  })
  table.classList.toggle('ophx-sized-grid', Array.from(cols).every(col => !!col.style.width))
}

function commit(editor: Editor, table: Node, pos: number, widths: number[]) {
  const tr = closeHistory(editor.state.tr)
  applyColumnWidths(tr, table, pos, widths)
  editor.view.dispatch(tr)
}

export function applyColumnWidths(tr: Transaction, table: Node, pos: number, widths: number[]) {
  const map = TableMap.get(table)
  // Keep the measured grid for layout. OPHX stores whole percentages, so
  // round cumulative edges only when writing the portable cell attributes.
  const sizes = widths.map(value => value + '%')
  const edges = [0]
  let sum = 0
  for (const width of widths) {
    sum += width
    edges.push(Math.round(sum))
  }
  const portable = widths.map((_, i) => (edges[i + 1] - edges[i]) + '%')
  for (const offset of new Set(map.map)) {
    const cell = table.nodeAt(offset)!
    const left = map.colCount(offset)
    const end = left + cell.attrs.colspan
    const width = (edges[end] - edges[left]) + '%'
    const at = pos + 1 + offset
    if (cell.attrs.width !== width) tr.setNodeAttribute(at, 'width', width)
    if (cell.attrs.colwidth) tr.setNodeAttribute(at, 'colwidth', null)
    if (end - left > 1) tr.setNodeAttribute(at, 'splitWidths', portable.slice(left, end))
    const grid = sizes.slice(left, end)
    const precise = grid.some((size, i) => size !== portable[left + i])
    if (precise || cell.attrs.layoutWidths) tr.setNodeAttribute(at, 'layoutWidths', precise ? grid : null)
  }
}

export function mountTableResize(editor: Editor) {
  const root = editor.view.dom
  const win = root.ownerDocument.defaultView!
  let cancel: (() => void) | undefined
  function boundary(event: MouseEvent) {
    if (!canEditStructure(editor) || !(event.target instanceof Element)) return
    const cell = event.target.closest('td,th')
    const table = cell?.closest('table')
    if (!cell || !table || !root.contains(table)) return
    const box = cell.getBoundingClientRect()
    const x = event.clientX
    if (Math.min(Math.abs(box.left - x), Math.abs(box.right - x)) > 5) return
    const cols = Array.from(table.querySelectorAll<HTMLElement>(':scope > colgroup > col'))
    const index = cols.findIndex((col, i) => i < cols.length - 1 &&
      Math.abs(col.getBoundingClientRect().right - x) <= 5)
    if (index >= 0) return { table, cols, index }
  }
  function hover(event: MouseEvent) {
    if (!cancel) root.classList.toggle('ophx-column-resize', !!boundary(event))
  }
  function clear() {
    root.classList.remove('ophx-column-resize')
  }
  function start(event: MouseEvent) {
    if (event.button !== 0 || cancel) return
    const edge = boundary(event)
    if (!edge) return
    const { cols, index, table } = edge
    const doc = editor.state.doc
    const pos = editor.view.posAtDOM(table, 0) - 1
    const node = doc.nodeAt(pos)
    if (!node || node.type.spec.tableRole !== 'table' || TableMap.get(node).width !== cols.length) return
    const pixels = cols.map(col => col.getBoundingClientRect().width)
    const total = pixels.reduce((a, b) => a + b, 0)
    if (!total) return
    const percent = (px: number) => Number((px * 100 / total).toFixed(4))
    const widths = pixels.map(percent)
    const left = pixels[index]
    const pair = left + pixels[index + 1]
    const min = 25
    if (pair <= min * 2 || widths.includes(0)) return
    event.preventDefault()
    event.stopPropagation()
    root.classList.add('ophx-column-resize')
    const controller = new win.AbortController()
    const signal = controller.signal
    cancel = () => {
      controller.abort()
      cancel = undefined
      clear()
      if (editor.state.doc === doc) renderColumns(table, node)
    }
    const move = (e: MouseEvent) => {
      const delta = e.clientX - event.clientX
      const next = delta ? Math.max(min, Math.min(pair - min, left + delta)) : left
      widths[index] = percent(next)
      widths[index + 1] = percent(pair - next)
      table.classList.add('ophx-sized-grid')
      cols.forEach((col, i) => {
        const width = widths[i] + '%'
        if (col.style.width !== width) col.style.width = width
      })
    }
    win.addEventListener('mousemove', move, { signal })
    win.addEventListener('mouseup', e => {
      move(e)
      cancel?.()
      if (percent(left) !== widths[index] && editor.state.doc === doc && canEditStructure(editor)) {
        commit(editor, node, pos, widths)
      }
    }, { signal })
    win.addEventListener('keydown', e => { if (e.key === 'Escape') cancel?.() }, { signal })
    win.addEventListener('blur', cancel, { signal })
    root.addEventListener('ophx:editablechange', cancel, { signal })
  }
  const abort = () => cancel?.()
  editor.on('update', abort)
  root.addEventListener('mousedown', start, true)
  root.addEventListener('mousemove', hover)
  root.addEventListener('mouseleave', clear)
  return () => {
    abort()
    clear()
    editor.off('update', abort)
    root.removeEventListener('mousedown', start, true)
    root.removeEventListener('mousemove', hover)
    root.removeEventListener('mouseleave', clear)
  }
}
