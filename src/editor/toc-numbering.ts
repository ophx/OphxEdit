import { withoutBrowserGlossaries } from './glossary-markup.js'
import { withIconFallback, withoutIconFallback } from './document-styles.js'
import type { Node } from '@tiptap/pm/model'
import type { OphxExportOptions } from './ophx-archive.js'
import { captionFormat, captionInfo, numberedCaption } from './caption-numbering.js'
import { headingNumbers } from './heading-numbering.js'
import { anchorId } from './link-caption.js'
import { sectionSettings } from './section-attributes.js'
import { isTocSection } from './toc.js'

// Match the destination, not the list index: excluded sections still affect numbering.
function tocLabels(doc: Node, lang: string, links: Set<string>) {
  if (!links.size) return []

  const prefixes = new Map<string, string>()
  const headings = headingNumbers(doc)
  const counts = { table: 0, figure: 0, glossary: 0 }
  const fallback = lang === 'ru' ? 'ru-decimal' : 'en-decimal'
  doc.descendants((node, pos) => {
    if (isTocSection(node)) return false
    const { id } = node.attrs
    const number = headings.get(pos)
    if (id && number) prefixes.set(id, number)
    const caption = captionInfo(node)
    if (!caption) return !node.isTextblock
    const style = captionFormat(doc, caption.kind)
    if (sectionSettings(doc.resolve(pos)).autonumbers ?? !!style) {
      const index = ++counts[caption.kind]
      if (id) prefixes.set(id, numberedCaption(caption.kind, '', index, style || fallback).trimEnd())
    }
    return !node.isTextblock
  })
  return [...links].flatMap(href => {
    const prefix = prefixes.get(anchorId(href))
    return prefix ? [{ href, prefix }] : []
  })
}

const start = '\n/* ophx-toc-numbers */\n'
const end = '/* end-ophx-toc-numbers */\n'

// Discard stale generated rules before reading an imported stylesheet.
function withoutTocNumbers(css: string) {
  const offset = css.lastIndexOf(start)
  return offset >= 0 && css.endsWith(end) ? css.slice(0, offset) : css
}

function cssString(value: string) {
  return '"' + value.replace(/["\\\x00-\x1f\x7f]/g, char => '\\' + char.charCodeAt(0).toString(16) + ' ') + '"'
}

export function sourceStyles(styles: Record<string, string>) {
  return Object.fromEntries(Object.entries(styles).map(([name, css]) => [name, withoutIconFallback(withoutTocNumbers(withoutBrowserGlossaries(css)))]))
}

export function withDocumentRules(options: OphxExportOptions, doc: Node, lang: string, preview?: (rules: string[]) => void) {
  const styles = options.styles ?? {}
  const name = options.activeStylesheet === undefined ? Object.keys(styles)[0] : options.activeStylesheet
  if (!name || !Object.hasOwn(styles, name)) {
    preview?.([])
    return options
  }
  const links = new Set<string>()
  let hasIcon = false
  doc.descendants(node => {
    if (node.type.name === 'inlineImage') hasIcon = true
    if (!isTocSection(node)) return !hasIcon || !node.isTextblock
    node.descendants(child => {
      if (child.type.name === 'inlineImage') hasIcon = true
      if (child.type.name === 'ophxTocLink' && child.attrs.href?.startsWith('#')) {
        links.add(child.attrs.href)
      }
    })
    return false
  })
  const rules: string[] = []
  for (const { href, prefix } of tocLabels(doc, lang, links)) {
    rules.push(`section[data-type="toc"] a[href=${cssString(href)}]::before { content: ${cssString(prefix + ' ')}; }`)
  }
  preview?.(rules)
  const css = hasIcon ? withIconFallback(styles[name]) : styles[name]
  if (!rules.length && css === styles[name]) return options
  const suffix = rules.length ? start + rules.join('\n') + '\n' + end : ''
  return { ...options, styles: { ...styles, [name]: css + suffix } }
}
