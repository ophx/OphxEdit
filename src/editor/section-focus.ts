import type { Editor } from '@tiptap/core'
import { Selection, TextSelection } from '@tiptap/pm/state'
import { canEditStructure } from './extensions.js'

// Margins belong to the parent in the DOM. Only consider the two blocks
// bordering the click, so a table across the gap cannot take the caret.
function adjacentBlocks(container: Element, y: number) {
  let above: Element | undefined
  let below: Element | undefined
  for (const child of container.children) {
    if (child.matches('.ProseMirror-widget, .ProseMirror-gapcursor')) continue
    const rect = child.getBoundingClientRect()
    if (!rect.height) continue
    if (rect.top >= y) {
      below = child
      break
    }
    if (rect.bottom <= y) above = child
    else if (child.matches('.tableWrapper, table, dl')) return { above, below, beside: child }
  }
  return { above, below }
}

export function focusSection(editor: Editor, event: MouseEvent) {
  const { view } = editor
  const container = event.target
  if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey ||
      !(container instanceof Element)) return false

  const y = event.clientY
  const wrapper = container.matches('.tableWrapper')
  if (!wrapper && container !== view.dom && !container.matches('section, hgroup')) return false
  const { above, below, beside } = wrapper
    ? { above: undefined, below: undefined, beside: container }
    : adjacentBlocks(container, y)
  const block = beside ?? (!above ? below : !below && above.matches('dl') ? above : undefined)
  const grid = block?.matches('table, dl') ? block : block?.querySelector(':scope > table')
  if (grid && canEditStructure(editor)) {
    const rect = grid.getBoundingClientRect()
    const outside = event.clientX < rect.left || event.clientX > rect.right
    // Keep margin clicks out of ProseMirror's gap cursor handler.
    if (outside && y <= rect.bottom) {
      event.preventDefault()
      return true
    }
    const glossary = grid.matches('dl')
    const before = y < rect.top
    const after = glossary && !outside && y > rect.bottom
    if ((before || after) && (glossary || container === view.dom || wrapper)) {
      const start = view.posAtDOM(grid, 0) - 1
      const $start = view.state.doc.resolve(start)
      const node = $start.nodeAfter
      const parent = $start.parent
      const atEdge = before ? $start.index() === 0 : $start.index() === parent.childCount - 1
      if (node && atEdge && (parent === view.state.doc || (glossary && parent.type.name === 'ophxSection'))) {
        event.preventDefault()
        const pos = before ? start : start + node.nodeSize
        const tr = view.state.tr.insert(pos, view.state.schema.nodes.paragraph.create())
        view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)))
        view.focus()
        return true
      }
    }
  }
  if (wrapper) return false
  const nearerAbove = !!above && (!below || y - above.getBoundingClientRect().bottom <= below.getBoundingClientRect().top - y)
  const previous = above?.matches('section, hgroup') ? above : null
  const next = below?.matches('section, hgroup') ? below : null
  const section = (nearerAbove ? previous ?? next : next ?? previous) ?? container
  if (section === view.dom) return false

  const start = view.posAtDOM(section, 0)
  const tr = view.state.tr
  const parent = tr.doc.resolve(start).parent
  if (parent.type.name !== 'ophxSection' && parent.type.name !== 'ophxHgroup') return false
  let edge = start
  let direction = 1
  if (section === previous) {
    edge += parent.content.size
    direction = -1
  } else if (section === container && (above || below)) {
    const child = nearerAbove ? above! : below!
    const index = Array.prototype.indexOf.call(container.childNodes, child)
    edge = view.posAtDOM(container, index + (nearerAbove ? 1 : 0))
    direction = nearerAbove ? -1 : 1
  }

  const end = start + parent.content.size
  const find = (dir: number) => {
    const caret = Selection.findFrom(tr.doc.resolve(edge), dir, true)
    return caret && caret.from > start && caret.from < end ? caret : null
  }
  let caret = find(direction) ?? find(-direction)
  if (!caret && canEditStructure(editor)) {
    tr.insert(edge, view.state.schema.nodes.paragraph.create())
    caret = Selection.near(tr.doc.resolve(edge + 1))
  }
  if (!caret) return false
  event.preventDefault()
  view.dispatch(tr.setSelection(caret))
  if (view.editable) view.focus()
  return true
}
