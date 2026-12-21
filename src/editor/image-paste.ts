import type { Editor, JSONContent } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Transaction } from '@tiptap/pm/state'
import { canEditStructure } from './extensions.js'

// A host may attach its toolbar separately after constructing the editor.
export const toolbarImageHandlers = new WeakMap<Editor, (file: File) => void>()

export function imageFiles(data: DataTransfer): File[] {
  const files = Array.from(data.files ?? []).filter(file => file.type.startsWith('image/'))
  if (files.length) return files
  return Array.from(data.items ?? []).flatMap(item => {
    const file = item.kind === 'file' && item.type.startsWith('image/') && item.getAsFile()
    return file ? [file] : []
  })
}

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

// A standalone HTML file may have no stylesheet. Give icons a proportional
// fallback size without carrying over the illustration's resized width.
export function iconAttributes(attrs: Record<string, unknown>) {
  return { ...attrs, width: null, height: 16 }
}

// A new file has no document context. Existing HTML keeps its explicit image role.
async function imageContent(file: File, limit: number): Promise<JSONContent> {
  const src = await readImage(file)
  const attrs = { src, alt: file.name }
  const image = new Image()
  if (typeof image.decode === 'function') {
    image.src = src
    try {
      await image.decode()
      const { naturalWidth: width, naturalHeight: height } = image
      if (width > 0 && height > 0 && width <= limit && height <= limit) {
        return { type: 'inlineImage', attrs: iconAttributes(attrs) }
      }
      if (width && height) return { type: 'ophxFigure', content: [{ type: 'image', attrs }] }
    } catch {
      // Preserve the existing block insertion fallback for undecodable files.
    }
  }
  return { type: 'image', attrs }
}

export const pickerImageHandlers = new WeakMap<Editor, (file: File) => void>()

export type PasteImages = (files: File[], html: string) => boolean

// Browsers may offer both a bitmap and HTML for the same clipboard item.
// Keep structured HTML (especially tables) on ProseMirror's normal paste path.
export function pasteImages(editor: Editor, files: File[], html: string, signal: AbortSignal,
  onInsertImage: ((file: File) => void) | undefined, onError: (error: unknown) => void, dropPos?: number, inlineImageMaxSize = 64) {
  if (!files.length || !canEditStructure(editor)) return false
  if (dropPos == null ? editor.isActive('codeBlock') : editor.state.doc.resolve(dropPos).parent.type.spec.code) return false
  if (html) {
    const template = editor.view.dom.ownerDocument.createElement('template')
    template.innerHTML = html
    const fragment = template.content
    if (fragment.querySelector('table,figure,ul,ol,dl') ||
        fragment.textContent?.trim() || fragment.querySelectorAll('img').length > files.length) return false
  }

  const handler = toolbarImageHandlers.get(editor) ?? onInsertImage
  let start = dropPos ?? editor.state.selection.from
  let end = dropPos ?? editor.state.selection.to
  function mapRange({ transaction }: { transaction: Transaction }) {
    start = transaction.mapping.map(start)
    end = Math.max(start, transaction.mapping.map(end, -1))
  }
  async function insert() {
    if (handler) {
      // Host callbacks insert at the current selection, just like the file picker.
      if (dropPos != null) editor.commands.setTextSelection(dropPos)
      for (const file of files) {
        if (signal.aborted || !canEditStructure(editor)) return
        await handler(file)
      }
      return
    }
    editor.on('transaction', mapRange)
    try {
      const images = await Promise.all(files.map(file => imageContent(file, inlineImageMaxSize)))
      if (signal.aborted || editor.isDestroyed || !canEditStructure(editor)) return
      editor.chain().command(({ tr }) => {
        closeHistory(tr)
        return true
      }).insertContentAt({ from: start, to: end }, images).run()
    } finally {
      editor.off('transaction', mapRange)
    }
  }
  void insert().catch(error => { if (!signal.aborted) onError(error) })
  return true
}

function imageDropPosition(editor: Editor, event: DragEvent) {
  if (!canEditStructure(editor)) return null
  const view = editor.view
  const target = event.target instanceof Element ? event.target : null
  const table = target?.closest('table, .tableWrapper')
  let pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
  if (table && view.dom.contains(table)) {
    const cell = target?.closest('td, th')
    if (!cell || !table.contains(cell)) return null
    // Padding and borders can resolve to a position outside the target cell.
    const start = view.posAtDOM(cell, 0)
    const end = view.posAtDOM(cell, cell.childNodes.length)
    if (pos == null || pos < start || pos > end) pos = end
  }
  if (pos == null || editor.state.doc.resolve(pos).parent.type.spec.code) return null
  return pos
}

export function mountImageDrop(editor: Editor, container: ShadowRoot | HTMLElement,
  insert: (files: File[], html: string, pos: number) => boolean) {
  const view = editor.view
  const root = view.dom
  const win = root.ownerDocument.defaultView!
  const preview = root.ownerDocument.createElement('span')
  preview.className = 'ophx-image-drop'
  preview.setAttribute('aria-hidden', 'true')
  preview.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <g><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/>
    <path d="m3 17 5-4 3 3 5-6 5 6"/></g>
    <path d="M6 6l12 12M6 18 18 6" stroke-width="2.8"/>
  </svg>`
  let timeout: number | undefined
  function clear() {
    win.clearTimeout(timeout)
    preview.remove()
  }
  function leave(event: DragEvent) {
    if (!(event.relatedTarget instanceof Node && root.contains(event.relatedTarget))) clear()
  }
  function show(event: DragEvent, pos: number | null) {
    preview.classList.toggle('is-blocked', pos == null)
    if (pos == null) {
      const { clientX: x, clientY: y } = event
      preview.style.left = (x + 40 > win.innerWidth ? x - 36 : x + 12) + 'px'
      preview.style.top = (y < 40 ? y + 12 : y - 36) + 'px'
      preview.style.width = preview.style.height = '24px'
    } else {
      // Overlay the insertion point without moving the text under the pointer.
      const rect = view.coordsAtPos(pos)
      const cell = event.target instanceof Element ? event.target.closest('td, th') : null
      const bounds = (cell && root.contains(cell) ? cell : root).getBoundingClientRect()
      const left = Math.max(0, bounds.left) + 4
      const top = Math.max(0, bounds.top) + 4
      const right = Math.min(win.innerWidth, bounds.right) - 4
      const bottom = Math.min(win.innerHeight, bounds.bottom) - 4
      const width = Math.max(1, Math.min(144, right - left))
      const height = Math.max(1, Math.min(80, bottom - top, width * 0.65))
      preview.style.width = width + 'px'
      preview.style.height = height + 'px'
      preview.style.left = Math.max(left, Math.min(rect.left, right - width)) + 'px'
      preview.style.top = Math.max(top, Math.min(rect.top, bottom - height)) + 'px'
    }
    if (!preview.parentNode) container.append(preview)
    win.clearTimeout(timeout)
    timeout = win.setTimeout(clear, 1200)
  }

  // Capture before node views can stop the event and leave the browser free to open the file.
  function handle(event: DragEvent) {
    if (event.type === 'drop') clear()
    const data = event.dataTransfer
    if (view.dragging || !data || event.defaultPrevented) return
    if (event.type === 'dragover') {
      if (!data.types.includes('Files')) return
      if (data.items.length && !Array.from(data.items).some(item =>
        item.kind === 'file' && (!item.type || item.type.startsWith('image/')))) return
      event.preventDefault()
      // Suppress ProseMirror's second drop cursor for external images only.
      event.stopPropagation()
      const pos = imageDropPosition(editor, event)
      data.dropEffect = pos == null ? 'none' : 'copy'
      show(event, pos)
      return
    }
    const files = imageFiles(data)
    if (!files.length) return
    event.preventDefault()
    const pos = imageDropPosition(editor, event)
    if (pos != null && insert(files, '', pos)) view.focus()
  }

  root.addEventListener('dragover', handle, true)
  root.addEventListener('drop', handle, true)
  root.addEventListener('dragleave', leave, true)
  root.addEventListener('dragend', clear, true)
  win.addEventListener('blur', clear)
  return () => {
    clear()
    root.removeEventListener('dragover', handle, true)
    root.removeEventListener('drop', handle, true)
    root.removeEventListener('dragleave', leave, true)
    root.removeEventListener('dragend', clear, true)
    win.removeEventListener('blur', clear)
  }
}
