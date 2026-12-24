import { glossaryWidth } from './table-markup.js'
import type { NodeViewRenderer } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { closeHistory } from '@tiptap/pm/history'
import { canEditStructure } from './extensions.js'

type Edge = 'column' | 'list'

function isTerm(node: Node) {
  return node.type.name === 'ophxTerm' || node.type.name === 'ophxTermHeader'
}

// A unitless OPHX width is a pixel measurement. Keep fixed dimensions read-only.
function dimension(value: unknown, fallback: string) {
  const raw = glossaryWidth(String(value ?? '').trim()) ?? ''
  if (!/^\d+(?:\.\d+)?(?:%|px)?$/.test(raw) || !(parseFloat(raw) > 0)) return fallback
  return /^\d+(?:\.\d+)?$/.test(raw) ? raw + 'px' : raw
}

export const glossaryView: NodeViewRenderer = ({ editor, view, node, getPos }) => {
  const root = view.dom
  const win = root.ownerDocument.defaultView!
  const list = root.ownerDocument.createElement('dl')
  let current = node
  let columnWidth: string
  let listWidth: string
  let cancel: (() => void) | undefined

  function layout() {
    list.style.width = listWidth
    list.style.setProperty('--ophx-term-width', columnWidth)
  }

  function render() {
    for (const key of ['id', 'width']) {
      if (current.attrs[key] == null) list.removeAttribute(key)
      else list.setAttribute(key, current.attrs[key])
    }
    let width: string | undefined
    current.forEach(child => {
      if (isTerm(child)) width ??= child.attrs.width
    })
    columnWidth = dimension(width, '20%')
    listWidth = dimension(current.attrs.width, '100%')
    layout()
  }

  function boundary(event: MouseEvent): Edge | undefined {
    if (!canEditStructure(editor)) return
    const box = list.getBoundingClientRect()
    if (!box.width) return
    const x = event.clientX
    if (listWidth.endsWith('%') && Math.abs(x - box.right) <= 5) return 'list'
    const divider = box.left + box.width * parseFloat(columnWidth) / 100
    if (columnWidth.endsWith('%') && Math.abs(x - divider) <= 5) return 'column'
  }

  function hover(event: MouseEvent) {
    if (cancel) return
    const edge = boundary(event)
    if (edge) list.dataset.resizeEdge = edge
    else clear()
  }

  function clear() {
    if (!cancel) delete list.dataset.resizeEdge
  }

  function start(event: MouseEvent) {
    if (event.button !== 0 || cancel) return
    const edge = boundary(event)
    if (!edge) return
    const doc = view.state.doc
    const startWidth = parseFloat(edge === 'column' ? columnWidth : listWidth)
    // The rendered list already accounts for padding and nested section widths.
    const pixels = list.getBoundingClientRect().width
    const scale = (edge === 'column' ? 100 : startWidth) / pixels
    const min = edge === 'column' ? 10 : 20
    const max = edge === 'column' ? 90 : 100
    let width = startWidth
    event.preventDefault()
    event.stopPropagation()
    const controller = new win.AbortController()
    const { signal } = controller
    list.dataset.resizeEdge = edge
    root.classList.add('ophx-column-resize')
    cancel = () => {
      controller.abort()
      cancel = undefined
      root.classList.remove('ophx-column-resize')
      delete list.dataset.resizeWidth
      clear()
      layout()
    }
    const move = (e: MouseEvent) => {
      const dx = e.clientX - event.clientX
      width = dx ? Math.max(min, Math.min(max, Math.round(startWidth + dx * scale))) : startWidth
      const value = width + '%'
      if (edge === 'column') list.style.setProperty('--ophx-term-width', value)
      else list.style.width = value
      list.dataset.resizeWidth = value
    }
    win.addEventListener('mousemove', move, { signal })
    win.addEventListener('mouseup', e => {
      move(e)
      cancel?.()
      const pos = getPos()
      if (pos == null || width === startWidth || view.state.doc !== doc || !canEditStructure(editor)) return
      const tr = closeHistory(view.state.tr)
      const value = width + '%'
      if (edge === 'list') tr.setNodeAttribute(pos, 'width', value)
      else current.forEach((child, offset) => {
        if (isTerm(child)) tr.setNodeAttribute(pos + 1 + offset, 'width', value)
      })
      view.dispatch(tr)
    }, { signal })
    win.addEventListener('keydown', e => { if (e.key === 'Escape') cancel?.() }, { signal })
    win.addEventListener('blur', cancel, { signal })
    root.addEventListener('ophx:editablechange', cancel, { signal })
  }

  render()
  list.addEventListener('mousedown', start, true)
  list.addEventListener('mousemove', hover)
  list.addEventListener('mouseleave', clear)
  return {
    dom: list,
    contentDOM: list,
    ignoreMutation: mutation => mutation.type === 'attributes' && mutation.target === list,
    update(next) {
      if (next.type !== current.type) return false
      cancel?.()
      current = next
      render()
      return true
    },
    destroy() {
      cancel?.()
      list.removeEventListener('mousedown', start, true)
      list.removeEventListener('mousemove', hover)
      list.removeEventListener('mouseleave', clear)
    },
  }
}
