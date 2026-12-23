import type { Editor } from '@tiptap/core'
import { PluginKey, Selection } from '@tiptap/pm/state'

export const navigationKey = new PluginKey<number | null>('ophxNavigation')

// A shorter document can clamp scrollTop before the browser paints the fold.
// Keep just enough room below the document to hold the clicked heading in place.
export function preserveHeadingPosition(surface: HTMLElement, heading: HTMLElement, toggle: () => void) {
  const doc = surface.ownerDocument
  const scroll = surface.closest<HTMLElement>('.ophx-document-scroll') ?? doc.scrollingElement
  if (!scroll) return toggle()
  const before = heading.getBoundingClientRect().top
  toggle()
  if (!heading.isConnected) return
  surface.style.removeProperty('--ophx-navigation-space')
  const delta = heading.getBoundingClientRect().top - before
  const top = scroll.scrollTop + delta
  const extra = Math.ceil(top + scroll.clientHeight - scroll.scrollHeight)
  if (extra > 0) surface.style.setProperty('--ophx-navigation-space', extra + 'px')
  scroll.scrollTop = top
}

export function navigateTo(editor: Editor, pos: number) {
  const { state, view } = editor
  const node = state.doc.nodeAt(pos)
  if (!node) return
  const tr = state.tr.setMeta(navigationKey, pos)
  const caret = Selection.findFrom(state.doc.resolve(pos), 1, true)
  const inside = caret && caret.from < pos + node.nodeSize
  if (inside) tr.setSelection(caret)
  else if (!state.selection.empty) tr.setSelection(Selection.near(state.selection.$from))
  view.dispatch(tr)

  const target = view.nodeDOM(navigationKey.getState(view.state) ?? pos)
  if (!(target instanceof view.dom.ownerDocument.defaultView!.HTMLElement)) return
  if (editor.isEditable && inside) {
    view.focus()
  } else {
    // Read-only blocks and figures without text have no editable caret.
    if (!target.hasAttribute('tabindex')) {
      target.tabIndex = -1
      target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true })
    }
    target.focus({ preventScroll: true })
  }
  const surface = view.dom
  const scroll = surface.closest<HTMLElement>('.ophx-document-scroll')
  surface.style.removeProperty('--ophx-navigation-space')
  if (scroll) {
    const top = target.getBoundingClientRect().top - scroll.getBoundingClientRect().top
      + scroll.scrollTop - scroll.clientTop
    // Allow the last block to reach the top without moving the surrounding application.
    const extra = Math.ceil(top + scroll.clientHeight - scroll.scrollHeight)
    if (extra > 0) surface.style.setProperty('--ophx-navigation-space', extra + 'px')
    scroll.scrollTop = top
  } else {
    const win = surface.ownerDocument.defaultView!
    const offset = parseFloat(win.getComputedStyle(target).scrollMarginTop) || 0
    const extra = Math.ceil(win.innerHeight - offset - (surface.getBoundingClientRect().bottom - target.getBoundingClientRect().top))
    if (extra > 0) surface.style.setProperty('--ophx-navigation-space', extra + 'px')
    target.scrollIntoView?.({ block: 'start', inline: 'nearest' })
  }
}

export function navigateToId(editor: Editor, id: string) {
  if (!id) return
  let found: number | undefined
  editor.state.doc.descendants((node, pos) => {
    if (found !== undefined) return false
    if (node.attrs.id === id) found = pos
  })
  if (found === undefined && id === 'top') {
    editor.state.doc.descendants((node, pos) => {
      if (found !== undefined) return false
      if (node.type.name === 'documentTitle') found = pos
    })
  }
  if (found !== undefined) navigateTo(editor, found)
}
