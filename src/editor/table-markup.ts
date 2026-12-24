// OPHX 0.4.7 uses width="25%" or width="180" (CSS pixels). Older editors
// also wrote CSS lengths and ProseMirror wrote comma-separated pixel widths.
export function portableWidth(value: string): string | null {
  const match = /^(\d+(?:\.\d+)?)(%|px|pt)?$/i.exec(value.trim())
  if (!match) return null
  const amount = Number(match[1])
  if (match[2] === '%') return amount <= 100 ? Math.round(amount) + '%' : null
  return String(Math.round(match[2]?.toLowerCase() === 'pt' ? amount * 96 / 72 : amount))
}

export function glossaryWidth(value: string | null) {
  if (!value || !/pt$/i.test(value.trim())) return value
  return portableWidth(value) ?? value
}

function combinedWidth(widths: string[]): string | null {
  const normalized = widths.map(portableWidth)
  if (!normalized.length || normalized.some(width => !width)) return null
  const percent = normalized[0]!.endsWith('%')
  if (normalized.some(width => width!.endsWith('%') !== percent)) return null
  const total = normalized.reduce((sum, width) => sum + parseFloat(width!), 0)
  return percent ? total + '%' : String(total)
}

/** Resolve column hints before dropping colgroup. Count logical columns across rowspans. */
export function normalizeTableMarkup(doc: Document, mode: 'import' | 'export047') {
  const exporting047 = mode === 'export047'
  for (const element of doc.querySelectorAll('dl[width], dl > dt[width], dl > dthd[width]')) {
    const raw = element.getAttribute('width')!
    const width = exporting047 ? portableWidth(raw) : glossaryWidth(raw)
    if (width && width !== raw) element.setAttribute('width', width)
  }
  for (const table of Array.from(doc.querySelectorAll('table'))) {
    // Multiple groups cannot be represented by the single OPHX header/body pair.
    if (table.tBodies.length > 1 || table.querySelectorAll(':scope > thead').length > 1 ||
        table.querySelectorAll(':scope > caption').length > 1) {
      throw new Error('OPHX: в таблице допускается не более одного caption, thead и tbody')
    }
    if (table.caption?.querySelector('p,table,ul,ol,blockquote,section,figure,pre,h1,h2,h3,h4,h5,h6')) {
      throw new Error('OPHX: в caption допускается только строчная разметка')
    }
    const cols = Array.from(table.querySelectorAll<HTMLTableColElement>(':scope > colgroup > col'),
      col => col.getAttribute('width') || col.style.width)
    const tableWidth = portableWidth(table.getAttribute('width') || table.style.width)
    if (tableWidth) table.setAttribute('width', tableWidth)
    const occupiedUntil: number[] = []
    Array.from(table.rows).forEach((row, index) => {
      let column = 0
      for (const cell of Array.from(row.cells)) {
        while (occupiedUntil[column] > index) column++
        const end = column + cell.colSpan
        const hint = cell.getAttribute('colwidth')
        const explicit = portableWidth(cell.getAttribute('width') || cell.style.width)
        const fromColumns = end <= cols.length ? combinedWidth(cols.slice(column, end)) : null
        const resized = hint ? combinedWidth(hint.split(',')) : null
        const width = resized ?? explicit ?? fromColumns
        if (width) cell.setAttribute('width', width)
        // Do not let Tiptap's parseInt turn percentages or points into pixel values.
        if (exporting047 || (hint && /[^\d,]/.test(hint))) cell.removeAttribute('colwidth')
        if (exporting047) {
          const align = cell.style.textAlign
          if (align) cell.setAttribute('align', align)
          cell.style.removeProperty('text-align')
          if (width) cell.style.removeProperty('width')
          if (!cell.style.length) cell.removeAttribute('style')
        }
        if (cell.rowSpan > 1) {
          for (let i = column; i < end; i++) occupiedUntil[i] = index + cell.rowSpan
        }
        column = end
      }
    })
    for (const group of Array.from(table.querySelectorAll(':scope > colgroup'))) group.remove()
    if (exporting047) {
      table.style.removeProperty('min-width')
      if (tableWidth) table.style.removeProperty('width')
      if (!table.style.length) table.removeAttribute('style')
    }
  }
}
