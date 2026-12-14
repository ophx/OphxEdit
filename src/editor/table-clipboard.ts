import type { Editor } from '@tiptap/core'
import { canEditStructure } from './extensions.js'

export type ClipboardAction = 'cut' | 'copy' | 'paste'

// Only probe clipboard types when reading is already permitted. Opening a menu
// should never trigger a permission prompt or fetch the contents of a document.
export async function clipboardHasText(nav: Navigator): Promise<boolean | undefined> {
  if (!nav.clipboard?.read || !nav.permissions?.query) return undefined
  try {
    const permission = await nav.permissions.query({ name: 'clipboard-read' as PermissionName })
    if (permission.state === 'denied') return false
    if (permission.state !== 'granted') return undefined
    const items = await nav.clipboard.read()
    return items.some(item => item.types.includes('text/html') || item.types.includes('text/plain'))
  } catch {
    return undefined
  }
}

export async function runClipboardAction(editor: Editor, action: ClipboardAction) {
  const { view, state } = editor
  const win = view.dom.ownerDocument.defaultView!
  const clipboard = win.navigator.clipboard
  const stillCurrent = () => !editor.isDestroyed && canEditStructure(editor) &&
    editor.state.doc === state.doc && editor.state.selection.eq(state.selection)

  if (action === 'paste') {
    let html = ''
    let text = ''
    if (clipboard.read) {
      const items = await clipboard.read()
      const rich = items.find(item => item.types.includes('text/html'))
      const plain = items.find(item => item.types.includes('text/plain'))
      if (rich) html = await (await rich.getType('text/html')).text()
      if (!html && plain) text = await (await plain.getType('text/plain')).text()
    } else {
      text = await clipboard.readText()
    }
    if (!stillCurrent()) return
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
