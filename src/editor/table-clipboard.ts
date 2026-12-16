import { Fragment, Slice } from '@tiptap/pm/model'
import { CellSelection, isInTable, selectedRect } from '@tiptap/pm/tables'
import type { EditorView } from '@tiptap/pm/view'
import type { PasteImages } from './image-paste.js'
import type { Editor } from '@tiptap/core'
import { canEditStructure } from './extensions.js'

export type ClipboardAction = 'cut' | 'copy' | 'paste'

// Only probe clipboard types when reading is already permitted. Opening a menu
// should never trigger a permission prompt or fetch the contents of a document.
export async function clipboardHasContent(nav: Navigator): Promise<boolean | undefined> {
  if (!nav.clipboard?.read || !nav.permissions?.query) return undefined
  try {
    const permission = await nav.permissions.query({ name: 'clipboard-read' as PermissionName })
    if (permission.state === 'denied') return false
    if (permission.state !== 'granted') return undefined
    const items = await nav.clipboard.read()
    return items.some(item => item.types.some(type => type === 'text/html' || type === 'text/plain' || type.startsWith('image/')))
  } catch {
    return undefined
  }
}

export async function runClipboardAction(editor: Editor, action: ClipboardAction, pasteImages: PasteImages) {
  const { view, state } = editor
  const win = view.dom.ownerDocument.defaultView!
  const clipboard = win.navigator.clipboard
  const stillCurrent = () => !editor.isDestroyed && canEditStructure(editor) &&
    editor.state.doc === state.doc && editor.state.selection.eq(state.selection)

  if (action === 'paste') {
    const files: File[] = []
    let html = ''
    let text = ''
    if (clipboard.read) {
      const items = await clipboard.read()
      for (const item of items) {
        const mime = item.types.find(type => type.startsWith('image/'))
        if (!mime) continue
        const blob = await item.getType(mime)
        files.push(new win.File([blob], 'image.' + mime.slice(6).split('+')[0], { type: mime }))
      }
      const rich = items.find(item => item.types.includes('text/html'))
      const plain = items.find(item => item.types.includes('text/plain'))
      if (rich) html = await (await rich.getType('text/html')).text()
      if (!html && plain) text = await (await plain.getType('text/plain')).text()
    } else {
      text = await clipboard.readText()
    }
    if (!stillCurrent() || pasteImages(files, html)) return
    if (html) view.pasteHTML(html)
    else if (text) view.pasteText(text)
    return
  }

  if (state.selection.empty) return
  const { dom, text } = view.serializeForClipboard(state.selection.content())
  if (clipboard.write && win.ClipboardItem) {
    await clipboard.write([new win.ClipboardItem({
      'text/html': new win.Blob([dom.innerHTML], { type: 'text/html' }),
      'text/plain': new win.Blob([text], { type: 'text/plain' }),
    })])
  } else {
    if (!text) throw new Error('Empty text selection')
    await clipboard.writeText(text)
  }
  if (action === 'cut' && stillCurrent()) view.dispatch(state.tr.deleteSelection())
}

// Keep the rectangular grid in text/plain for spreadsheet applications.
// A spanning cell contributes text only once, at its first selected position.
export function tableClipboardText(view: EditorView) {
  if (!(view.state.selection instanceof CellSelection)) return ''
  const { table, map, left, right, top, bottom } = selectedRect(view.state)
  const seen = new Set<number>()
  const rows: string[] = []
  for (let y = top; y < bottom; y++) {
    const row: string[] = []
    for (let x = left; x < right; x++) {
      const pos = map.map[y * map.width + x]
      const cell = seen.has(pos) ? null : table.nodeAt(pos)
      seen.add(pos)
      const value = cell?.textBetween(0, cell.content.size, '\n', '\n') ?? ''
      row.push(/["\t\n\r]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value)
    }
    rows.push(row.join('\t'))
  }
  return rows.join('\n')
}

// Spreadsheet cells can contain quoted tabs, newlines and escaped quotes.
function parseGrid(text: string) {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  text = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') value += ch
      else if (text[i + 1] === '"') { value += '"'; i++ }
      else quoted = false
    } else if (ch === '"' && !value) quoted = true
    else if (ch === '\t' || ch === '\n') {
      row.push(value)
      value = ''
      if (ch === '\n') { rows.push(row); row = [] }
    } else value += ch
  }
  row.push(value)
  rows.push(row)
  if (quoted || rows.some(r => r.length !== row.length)) return null
  return rows
}

export function tableClipboardSlice(editor: Editor, text: string) {
  const { state } = editor
  if (!isInTable(state) || !canEditStructure(editor)) return null
  const cellsSelected = state.selection instanceof CellSelection
  if (!text.includes('\t') && !(cellsSelected && /[\r\n]/.test(text))) return null
  const grid = parseGrid(text)
  if (!grid) return null
  const { schema } = state
  const { tableRow, tableCell, tableHeader, paragraph } = schema.nodes
  const { table, map, top, left, bottom, right } = selectedRect(state)
  // ProseMirror repeats smaller grids across the selection. Don't repeat cell attributes.
  const repeats = cellsSelected && (bottom - top > grid.length || right - left > grid[0].length)
  const rows = grid.map((row, y) => tableRow.create(null, row.map((value, x) => {
    const pos = left + x < map.width ? map.map[(top + y) * map.width + left + x] : undefined
    const target = pos == null ? null : table.nodeAt(pos)
    const type = target?.type === tableHeader ? tableHeader : tableCell
    const attrs = !repeats && target?.attrs.colspan === 1 && target.attrs.rowspan === 1 ? target.attrs : null
    return type.create(attrs, value.split('\n').map(line => paragraph.create(null, line ? schema.text(line) : null)))
  })))
  return new Slice(Fragment.fromArray(rows), 0, 0)
}
