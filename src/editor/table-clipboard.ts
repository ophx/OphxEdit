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
