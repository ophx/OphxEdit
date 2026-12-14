import { targetTitle, type LinkTarget } from './link-targets.js'
import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'

export function anchorId(href: string) {
  try {
    return decodeURIComponent(href.slice(1))
  } catch {
    return href.slice(1)
  }
}

export function linkCaption(doc: Node, href: string) {
  if (!href.startsWith('#')) return href
  const id = anchorId(href)
  let caption = ''
  doc.descendants(node => {
    if (caption) return false
    if (node.attrs.id === id) caption = targetTitle(node)
  })
  return caption || href
}

// Replacing a selection spanning blocks or containing inline objects would
// silently discard document structure. Such selections can still be marked.
export function canReplaceCaption(selection: TextSelection) {
  return selection.$from.sameParent(selection.$to) &&
    selection.$from.parent.content.cut(selection.$from.parentOffset, selection.$to.parentOffset)
      .content.every(node => node.isText)
}

export function applyLink(editor: Editor, range: { from: number; to: number }, href: string, caption: string, target?: LinkTarget) {
  const internal = href.startsWith('#')
  const valid = internal
    ? /^#\S+$/.test(href)
    : /^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(href) && URL.canParse(href)
  if (!valid) return false
  const attrs = { href, target: internal ? '_self' : '_blank' }
  const { from, to } = range
  const selection = TextSelection.create(editor.state.doc, from, to)
  if (!editor.can().chain().setTextSelection(range).setLink(attrs).run()) return false
  const current = editor.state.doc.textBetween(from, to)
  const text = current && caption === current
    ? current
    : caption.trim() || target?.title || linkCaption(editor.state.doc, href)
  const replace = text !== current && canReplaceCaption(selection)
  const chain = editor.chain().command(({ tr }) => {
    closeHistory(tr)
    if (target && tr.doc.nodeAt(target.pos)?.attrs.id !== target.id) {
      tr.setNodeAttribute(target.pos, 'id', target.id)
    }
    if (replace) tr.insertText(text, from, to)
    return true
  })
  const end = replace ? from + text.length : to
  chain.setTextSelection({ from, to: end }).setLink(attrs)
  if (replace) chain.setTextSelection(end).unsetMark('link')
  return chain.run()
}
