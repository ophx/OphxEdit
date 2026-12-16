import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Transaction } from '@tiptap/pm/state'
import { canEditStructure } from './extensions.js'

// A host may attach its toolbar separately after constructing the editor.
export const toolbarImageHandlers = new WeakMap<Editor, (file: File) => void>()

export function clipboardImages(data: DataTransfer): File[] {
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

export type PasteImages = (files: File[], html: string) => boolean

// Browsers may offer both a bitmap and HTML for the same clipboard item.
// Keep structured HTML (especially tables) on ProseMirror's normal paste path.
export function pasteImages(editor: Editor, files: File[], html: string, signal: AbortSignal,
  onInsertImage: ((file: File) => void) | undefined, onError: (error: unknown) => void) {
  if (!files.length || !canEditStructure(editor) || editor.isActive('codeBlock')) return false
  if (html) {
    const template = editor.view.dom.ownerDocument.createElement('template')
    template.innerHTML = html
    const fragment = template.content
    if (fragment.querySelector('table,figure,ul,ol,dl') ||
        fragment.textContent?.trim() || fragment.querySelectorAll('img').length > files.length) return false
  }

  const handler = toolbarImageHandlers.get(editor) ?? onInsertImage
  let { from: start, to: end } = editor.state.selection
  function mapRange({ transaction }: { transaction: Transaction }) {
    start = transaction.mapping.map(start)
    end = Math.max(start, transaction.mapping.map(end, -1))
  }
  async function insert() {
    if (handler) {
      for (const file of files) {
        if (signal.aborted || !canEditStructure(editor)) return
        await handler(file)
      }
      return
    }
    editor.on('transaction', mapRange)
    try {
      const images = await Promise.all(files.map(async file => ({
        type: 'image', attrs: { src: await readImage(file), alt: file.name },
      })))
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
