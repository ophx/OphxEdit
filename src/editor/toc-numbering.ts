import type { Node } from '@tiptap/pm/model'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { captionInfo, numberedCaption } from './caption-numbering.js'
import { headingNumbers } from './heading-numbering.js'
import { anchorId } from './link-caption.js'
import { sectionSettings } from './section-attributes.js'
import { isTocSection } from './toc.js'

// Match the destination, not the list index: excluded sections still affect numbering.
export function tocNumbering(lang: string) {
  let previous: Node | undefined
  let decorations = DecorationSet.empty
  return ({ doc }: { doc: Node }) => {
    if (previous === doc) return decorations
    previous = doc
    const links: { id: string; pos: number; size: number }[] = []
    doc.descendants((node, pos) => {
      if (!isTocSection(node)) return !node.isTextblock
      node.descendants((child, offset) => {
        if (child.type.name === 'ophxTocLink' && child.attrs.href?.startsWith('#')) {
          links.push({ id: anchorId(child.attrs.href), pos: pos + 1 + offset, size: child.nodeSize })
        }
      })
      return false
    })
    decorations = DecorationSet.empty
    if (!links.length) return decorations

    const prefixes = new Map<string, string>()
    const headings = headingNumbers(doc)
    const counts = { table: 0, figure: 0 }
    const style = doc.attrs.captionStyle
    const fallback = lang === 'ru' ? 'ru-decimal' : 'en-decimal'
    doc.descendants((node, pos) => {
      if (isTocSection(node)) return false
      const { id } = node.attrs
      const number = headings.get(pos)
      if (id && number) prefixes.set(id, number)
      // The title link uses #top because H1 has no OPHX anchor attribute.
      if (node.type.name === 'heading' && node.attrs.level === 1 && number && !prefixes.has('top')) {
        prefixes.set('top', number)
      }
      const caption = captionInfo(node)
      if (caption && (sectionSettings(doc.resolve(pos)).autonumbers ?? !!style)) {
        const index = ++counts[caption.kind]
        if (id) prefixes.set(id, numberedCaption(caption.kind, '', index, style || fallback).trimEnd())
      }
      return !node.isTextblock
    })
    const labels: Decoration[] = []
    for (const { id, pos, size } of links) {
      const prefix = prefixes.get(id)
      if (prefix) labels.push(Decoration.node(pos, pos + size, { 'data-toc-number': prefix }))
    }
    decorations = DecorationSet.create(doc, labels)
    return decorations
  }
}
