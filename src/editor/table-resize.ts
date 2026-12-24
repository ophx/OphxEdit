import type { Transaction } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { closeHistory } from '@tiptap/pm/history'
import { TableMap } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'

export function columnHint(node: Node, map: TableMap, i: number, portable = false): string {
  for (let row = 0; row < map.height; row++) {
    const offset = map.map[row * map.width + i]
    const attrs = node.nodeAt(offset)?.attrs
    if (!attrs) continue
    const index = attrs.colspan === 1 ? 0 : i - map.colCount(offset)
    const precise = !portable && attrs.layoutWidths?.length === attrs.colspan && attrs.layoutWidths[index]
    const width = attrs.colwidth?.[index] || precise || attrs.splitWidths?.[index] ||
      (attrs.colspan === 1 && attrs.width)
    if (width) return String(width)
  }
  return ''
}

// Fixed table layout normally ignores widths below the first row. Use the
// logical grid so a spanning header doesn't hide the sizes of columns below.
export function renderColumns(table: HTMLTableElement, node: Node) {
  const map = TableMap.get(node)
  const cols = table.querySelectorAll<HTMLElement>(':scope > colgroup > col')
  const width = node.attrs.width
  if (width) table.setAttribute('width', width)
  else table.removeAttribute('width')
  table.style.width = width && /^\d+$/.test(width) ? width + 'px' : width || ''
  table.style.minWidth = ''
  cols.forEach((col, i) => {
    col.style.minWidth = ''
    const width = columnHint(node, map, i)
    col.style.width = width && !width.endsWith('%') ? width + 'px' : width
  })
  table.classList.toggle('ophx-sized-grid', Array.from(cols).every(col => !!col.style.width))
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
    else if (cell.attrs.splitWidths) tr.setNodeAttribute(at, 'splitWidths', null)
    const grid = sizes.slice(left, end)
    const precise = grid.some((size, i) => size !== portable[left + i])
    if (precise || cell.attrs.layoutWidths) tr.setNodeAttribute(at, 'layoutWidths', precise ? grid : null)
  }
}

// WKWebView reports empty rectangles for <col>. Measure the visible cell
// boundaries instead, skipping grid slots occupied by earlier rowspans.
function cellGrid(table: HTMLTableElement, count: number) {
  const edges = new Array<number>(count + 1)
  const occupied = new Array<number>(count).fill(0)
  let missing = edges.length
  for (const row of Array.from(table.rows)) {
    let i = 0
    for (const cell of Array.from(row.cells)) {
      while (occupied[i] > row.rowIndex) i++
      const end = i + cell.colSpan
      if (end > count) return []
      occupied.fill(row.rowIndex + cell.rowSpan, i, end)
      const rect = cell.getBoundingClientRect()
      if (rect.width) {
        if (edges[i] == null) { edges[i] = rect.left; missing-- }
        if (edges[end] == null) { edges[end] = rect.right; missing-- }
      }
      i = end
    }
    if (!missing) break
  }
  if (edges[0] == null || edges[count] == null) return []
  // A column boundary hidden by spans in every row has no measurable edge.
  let start = 0
  for (let end = 1; end <= count; end++) {
    if (edges[end] == null) continue
    const width = (edges[end] - edges[start]) / (end - start)
    for (let j = start + 1; j < end; j++) edges[j] = edges[start] + width * (j - start)
    start = end
  }
  return edges.slice(1).map((right, i) => ({ right, width: right - edges[i] }))
}

export function mountTableResize(editor: Editor) {
  const root = editor.view.dom
  const win = root.ownerDocument.defaultView!
  let cancel: (() => void) | undefined
  let highlighted: HTMLTableElement | undefined
  function boundary(event: MouseEvent) {
    if (!canEditStructure(editor) || !(event.target instanceof Element)) return
    const target = event.target
    const table = target.matches('.tableWrapper')
      ? target.querySelector<HTMLTableElement>(':scope > table')
      : target.closest('table')
    if (!table || !root.contains(table) || target.closest('caption')) return
    const x = event.clientX
    const rect = table.getBoundingClientRect()
    const cols = Array.from(table.querySelectorAll<HTMLElement>(':scope > colgroup > col'))
    if (rect.width && Math.abs(rect.right - x) <= 5 && event.clientY >= rect.top && event.clientY <= rect.bottom) {
      return { table, cols, index: -1 }
    }
    const cell = target.closest('td,th')
    if (!cell) return
    const box = cell.getBoundingClientRect()
    if (Math.min(Math.abs(box.left - x), Math.abs(box.right - x)) > 5) return
    const index = cols[0]?.getBoundingClientRect().width
      ? cols.findIndex((col, i) => i < cols.length - 1 && Math.abs(col.getBoundingClientRect().right - x) <= 5)
      : cellGrid(table, cols.length).findIndex((col, i) => i < cols.length - 1 && Math.abs(col.right - x) <= 5)
    if (index >= 0) return { table, cols, index }
  }
  function indicate(edge?: ReturnType<typeof boundary>) {
    const next = edge?.index === -1 ? edge.table : undefined
    if (highlighted !== next) {
      highlighted?.classList.remove('ophx-table-resizing')
      highlighted = next
      highlighted?.classList.add('ophx-table-resizing')
    }
    root.classList.toggle('ophx-column-resize', !!edge)
  }
  function hover(event: MouseEvent) {
    if (!cancel) indicate(boundary(event))
  }
  function clear() {
    if (!cancel) indicate()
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
    const pixels = cols[0]?.getBoundingClientRect().width
      ? cols.map(col => col.getBoundingClientRect().width)
      : cellGrid(table, cols.length).map(col => col.width)
    const total = pixels.reduce((a, b) => a + b, 0)
    if (!total) return
    const percent = (px: number) => Number((px * 100 / total).toFixed(4))
    const outer = index === -1
    // Retain exact percentage grids. Only pixel and implicit widths need conversion.
    const proportional = cols.every(col => col.style.width.endsWith('%')) &&
      Math.abs(cols.reduce((sum, col) => sum + parseFloat(col.style.width), 0) - 100) < 0.01
    // A rendered pixel grid may be rounded. Preserve authored percentages
    // and transfer only the pointer delta between the two adjacent columns.
    const widths = proportional ? cols.map(col => parseFloat(col.style.width)) : pixels.map(percent)
    const originalLeft = widths[index]
    const originalRight = widths[index + 1]
    const left = outer ? 0 : pixels[index]
    const pair = outer ? 0 : left + pixels[index + 1]
    const available = table.parentElement!.clientWidth
    const initial = table.getBoundingClientRect().width
    let size = initial
    const min = 25
    if (widths.includes(0) || (outer ? !available : pair <= min * 2)) return
    event.preventDefault()
    event.stopPropagation()
    indicate(edge)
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
      if (outer) {
        size = Math.min(available, Math.max(min * cols.length, initial + delta))
        table.style.width = size * 100 / available + '%'
        if (proportional) return
      } else {
        const next = delta ? Math.max(min, Math.min(pair - min, left + delta)) : left
        const shift = percent(next - left)
        widths[index] = shift ? Number((originalLeft + shift).toFixed(4)) : originalLeft
        widths[index + 1] = shift ? Number((originalRight - shift).toFixed(4)) : originalRight
      }
      table.classList.add('ophx-sized-grid')
      cols.forEach((col, i) => {
        if (proportional && i !== index && i !== index + 1) return
        const width = widths[i] + '%'
        if (col.style.width !== width) col.style.width = width
      })
    }
    win.addEventListener('mousemove', move, { signal })
    win.addEventListener('mouseup', e => {
      move(e)
      cancel?.()
      if (editor.state.doc !== doc || !canEditStructure(editor)) return
      const tr = closeHistory(editor.state.tr)
      if (outer) {
        const value = Math.max(1, Math.round(size * 100 / available)) + '%'
        if (size === initial || value === node.attrs.width) return
        tr.setNodeAttribute(pos, 'width', value)
      } else if (originalLeft === widths[index]) return
      if (!outer || !proportional) applyColumnWidths(tr, node, pos, widths)
      editor.view.dispatch(tr)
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
