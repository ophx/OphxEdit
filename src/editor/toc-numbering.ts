import { withoutBrowserGlossaries } from './glossary-markup.js'
import { withoutIconFallback } from './document-styles.js'
import type { Node } from '@tiptap/pm/model'
import { captionFormat, captionInfo, numberedCaption } from './caption-numbering.js'
import { headingNumbers } from './heading-numbering.js'
import { sectionSettings } from './section-attributes.js'
import { isTocSection } from './toc.js'

// Match the destination, not the list index: excluded sections still affect numbering.
export function tocLabels(doc: Node, lang: string) {
  const prefixes = new Map<number, string>()
  const headings = headingNumbers(doc)
  const counts = { table: 0, figure: 0, glossary: 0 }
  const fallback = lang === 'ru' ? 'ru-decimal' : 'en-decimal'
  doc.descendants((node, pos) => {
    if (isTocSection(node)) return false
    const number = headings.get(pos)
    if (number) prefixes.set(pos, number)
    const caption = captionInfo(node)
    if (!caption) return !node.isTextblock
    const style = captionFormat(doc, caption.kind)
    if (sectionSettings(doc.resolve(pos)).autonumbers ?? !!style) {
      const index = ++counts[caption.kind]
      prefixes.set(pos, numberedCaption(caption.kind, '', index, style || fallback).trimEnd())
    }
    return !node.isTextblock
  })
  return prefixes
}

// Read legacy generated suffixes without changing the archived source.
export function numberingCss(css: string) {
  return withoutIconFallback(withoutBrowserGlossaries(css))
}
