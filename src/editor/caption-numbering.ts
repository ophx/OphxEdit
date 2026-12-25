import { parseHeadingCounters } from './heading-counters.js'
import { roman } from './number-format.js'
import { headingCss, headingFormat, headingsOff, romanHeadings, romanTitleHeadings, titleHeadings } from './heading-numbering.js'
import type { Transaction } from '@tiptap/pm/state'
import { Fragment, type Node } from '@tiptap/pm/model'
import { sectionSettings } from './section-attributes.js'
import { Extension } from '@tiptap/core'
import type { OphxExportOptions } from './ophx-archive.js'

export const CaptionNumbering = Extension.create({
  name: 'captionNumbering',
  addGlobalAttributes() {
    return [{
      types: ['doc'],
      attributes: {
        headingNumbering: { default: 'decimal', rendered: false },
        headingCounters: { default: null, rendered: false },
        stylesheet: { default: null, rendered: false },
        captionStyle: { default: null, rendered: false },
        glossaryStyle: { default: null, rendered: false },
        figureStyle: { default: null, rendered: false },
      },
    }]
  },
})

// Only recognize our own rules. Never inject CSS from a loaded archive into the host.
function legacyRules(style: string) {
  const ru = style.startsWith('ru-')
  const format = style.slice(3)
  return `\n/* ophx-captions ${style} */
body { counter-reset: ophx-table ophx-figure; }
table > caption { counter-increment: ophx-table; }
figure > figcaption { counter-increment: ophx-figure; }
table > caption::before { content: "${ru ? 'Таблица' : 'Table'} " counter(ophx-table, ${format}) ". "; }
figure > figcaption::before { content: "${ru ? 'Рисунок' : 'Figure'} " counter(ophx-figure, ${format}) ". "; }
/* end ophx-captions */\n`
}

const styles = ['ru-decimal', 'ru-upper-roman', 'en-decimal', 'en-upper-roman']

export type CaptionKind = 'table' | 'figure' | 'glossary'

export function captionFormat(doc: Node, kind: CaptionKind) {
  return doc.attrs[kind === 'table' ? 'captionStyle' : kind + 'Style']
}

function captionLabel(kind: CaptionKind, style: string) {
  const ru = style.startsWith('ru-')
  if (kind === 'glossary') return ru ? 'Глоссарий' : 'Glossary'
  return kind === 'figure' ? (ru ? 'Рисунок' : 'Figure') : (ru ? 'Таблица' : 'Table')
}

export function captionInfo(node: Node): { kind: CaptionKind; title: string } | null {
  if (node.type.name === 'table' && node.attrs.caption != null) {
    return { kind: 'table', title: node.attrs.caption.trim() }
  }
  if (node.type.name === 'ophxGlossary' && node.firstChild?.type.name === 'ophxGlossaryCaption') {
    return { kind: 'glossary', title: node.firstChild.textContent.trim() }
  }
  if (node.type.name === 'ophxFigure') {
    const caption = node.content.content.find(child => child.type.name === 'ophxFigcaption')
    if (caption) return { kind: 'figure', title: caption.textContent.trim() }
  }
  return null
}

export function blockCaptionSeed(doc: Node, pos: number, lang: string) {
  const kind = doc.nodeAt(pos)?.type.name === 'ophxGlossary' ? 'glossary' : 'table'
  const numbered = sectionSettings(doc.resolve(pos)).autonumbers ?? !!captionFormat(doc, kind)
  return numbered ? '' : captionLabel(kind, lang + '-') + '.'
}

// Keep the editor's plain prefix out of numbered content. Remember it for
// switching back in this session, without adding private markup to OPHX.
export function updateCaptionSeeds(tr: Transaction) {
  const doc = tr.doc
  doc.descendants((node, pos) => {
    const glossary = node.type.name === 'ophxGlossaryCaption'
    const figure = node.type.name === 'ophxFigcaption'
    if (!figure && !glossary && (node.type.name !== 'table' || node.attrs.caption == null)) return
    const at = tr.mapping.map(pos)
    const { caption, captionContent, captionSeed } = node.attrs
    const kind = figure ? 'figure' : glossary ? 'glossary' : 'table'
    const style = captionFormat(doc, kind)
    const override = sectionSettings(doc.resolve(pos)).autonumbers
    const numbered = override ?? !!style
    const schema = node.type.schema
    if (glossary || figure) {
      if (numbered && !captionSeed) {
        const pattern = figure ? /^(?:Рисунок|Figure)\.[ \u00a0]*/ : /^(?:Глоссарий|Glossary|Таблица|Table)\.[ \u00a0]*/
        const prefix = pattern.exec(node.textContent)?.[0]
        if (!prefix) return
        const seed = node.content.cut(0, prefix.length)
        if (seed.textBetween(0, seed.size) !== prefix) return
        tr.setNodeAttribute(at, 'captionSeed', seed.toJSON())
        tr.delete(at + 1, at + 1 + prefix.length)
      } else if (!numbered && captionSeed) {
        tr.setNodeAttribute(at, 'captionSeed', null)
        tr.insert(at + 1, Fragment.fromJSON(schema, captionSeed))
      } else if (override == null && !style && captionFormat(tr.before, kind)) {
        // Numbered captions created or reopened without a seed only had a CSS label.
        const label = captionLabel(kind, captionFormat(tr.before, kind))
        const pattern = figure ? /^(?:Рисунок|Figure)(?=[.\s]|$)/i : /^(?:Глоссарий|Glossary)(?=[.\s]|$)/i
        if (!pattern.test(node.textContent.trimStart())) {
          tr.insert(at + 1, schema.text(label + '. '))
        }
      }
      return false
    }
    if (numbered) {
      const prefix = /^(?:Таблица|Table)\.[ \u00a0]*/.exec(caption)?.[0]
      if (!prefix || captionSeed) return
      const content = captionContent ? Fragment.fromJSON(schema, captionContent) : Fragment.from(schema.text(caption))
      const seed = content.cut(0, prefix.length)
      if (seed.textBetween(0, seed.size) !== prefix) return
      tr.setNodeAttribute(at, 'captionSeed', seed.toJSON())
      tr.setNodeAttribute(at, 'caption', caption.slice(prefix.length))
      if (captionContent) tr.setNodeAttribute(at, 'captionContent', content.cut(prefix.length).toJSON())
    } else if (captionSeed) {
      const seed = Fragment.fromJSON(schema, captionSeed)
      const content = captionContent ? Fragment.fromJSON(schema, captionContent)
        : caption ? Fragment.from(schema.text(caption)) : Fragment.empty
      tr.setNodeAttribute(at, 'caption', seed.textBetween(0, seed.size) + caption)
      tr.setNodeAttribute(at, 'captionContent', seed.append(content).toJSON())
      tr.setNodeAttribute(at, 'captionSeed', null)
    }
  })
}

export function numberedCaption(kind: CaptionKind, title: string, index: number, style: string) {
  const prefix = captionLabel(kind, style)
  return prefix + ' ' + (style.endsWith('-roman') ? roman(index) : index) + '. ' + title
}

function rules(style: string, sectionsOnly: boolean, variant: 'separate' | 'named' | 'shared' | 'none' | 'tableLabel' = 'shared') {
  const separate = variant === 'separate' || variant === 'tableLabel'
  const table = 'table > caption::before'
  const both = variant === 'none' ? table : table + ', dl > caption::before'
  const label = variant === 'tableLabel' ? (style.startsWith('ru-') ? 'Таблица' : 'Table')
    : (style.startsWith('ru-') ? 'Глоссарий' : 'Glossary')
  const glossary = separate || variant === 'named'
    ? `\ndl > caption::before { ${separate ? 'counter-increment: ophx-glossary; ' : ''}content: "${label} " counter(${separate ? 'ophx-glossary' : 'ophx-table'}, ${style.slice(3)}) ". "; }` : ''
  const format = style.slice(3)
  const ru = style.startsWith('ru-')
  return `\n/* ophx-captions ${style} */
body { counter-reset: ophx-table ophx-figure${separate ? ' ophx-glossary' : ''}; --ophx-caption-display: ${sectionsOnly ? 'none' : 'inline'}; }
section:is([data-autonumbers="false"], [autonumbers="false"]) { --ophx-caption-display: none; }
section:is([data-autonumbers="true"], [autonumbers="true"], [autonumbers=""]) { --ophx-caption-display: inline; }
${both}, figure > figcaption::before { display: var(--ophx-caption-display); }
${separate ? table : both} { counter-increment: ophx-table; content: "${ru ? 'Таблица' : 'Table'} " counter(ophx-table, ${format}) ". "; }${glossary}
figure > figcaption::before { counter-increment: ophx-figure; content: "${ru ? 'Рисунок' : 'Figure'} " counter(ophx-figure, ${format}) ". "; }
/* end ophx-captions */\n`
}

// Undefined glossary recreates the old shared counter solely for matching archived CSS.
function splitRules(table: string | null, figure: string | null, fallback: string, glossary?: string | null) {
  const shared = glossary === undefined
  const block = (kind: CaptionKind, style: string | null, selector: string) => {
    const value = style ?? fallback
    const label = captionLabel(kind, value)
    return `${selector} { display: var(--ophx-caption-display, ${style ? 'inline' : 'none'}); counter-increment: ophx-${kind}; content: "${label} " counter(ophx-${kind}, ${value.slice(3)}) ". "; }`
  }
  return `
/* ophx-captions ${table ?? 'none'} ${figure ?? 'none'} ${shared ? '' : (glossary ?? 'none') + ' '}${fallback} */
body { counter-reset: ophx-table ophx-figure${shared ? '' : ' ophx-glossary'}; }
section:is([data-autonumbers="false"], [autonumbers="false"]) { --ophx-caption-display: none; }
section:is([data-autonumbers="true"], [autonumbers="true"], [autonumbers=""]) { --ophx-caption-display: inline; }
${block('table', table, shared ? 'table > caption::before, dl > caption::before' : 'table > caption::before')}${shared ? '' : '\n' + block('glossary', glossary, 'dl > dlcaption::before')}
${block('figure', figure, 'figure > figcaption::before')}
/* end ophx-captions */
`
}

function managedRules(css: string) {
  if (!css.endsWith('/* end ophx-captions */\n')) return
  const offset = css.lastIndexOf('\n/* ophx-captions ')
  const header = /^\n\/\* ophx-captions ([a-z-]+) ([a-z-]+) (?:([a-z-]+) )?((?:ru|en)-decimal) \*\//.exec(css.slice(offset))
  if (header) {
    const [, table, figure, glossary, fallback] = header
    const glossaryStyle = glossary === 'none' ? null : glossary
    if (glossaryStyle && !styles.includes(glossaryStyle)) return
    const style = table === 'none' ? null : table
    const figureStyle = figure === 'none' ? null : figure
    if ((style && !styles.includes(style)) || (figureStyle && !styles.includes(figureStyle))) return
    const current = splitRules(style, figureStyle, fallback, glossaryStyle)
    const legacy = current.replace('dl > dlcaption::before', 'dl > caption::before')
    const suffix = [current, legacy, legacy.replace('dl > caption::before', 'dl > caption::before, dl > ophx-dl-caption::before')]
      .find(rule => css.endsWith(rule))
    if (suffix) return { style, figureStyle, glossaryStyle: glossaryStyle === undefined ? style : glossaryStyle, suffix }
    return
  }
  for (const style of styles) {
    const legacy = legacyRules(style)
    if (css.endsWith(legacy)) return { style, figureStyle: style, glossaryStyle: null, suffix: legacy }
    for (const sectionsOnly of [false, true]) {
      for (const variant of ['tableLabel', 'separate', 'named', 'shared', 'none'] as const) {
        const suffix = rules(style, sectionsOnly, variant)
        if (css.endsWith(suffix)) return { style: sectionsOnly ? null : style, figureStyle: sectionsOnly ? null : style,
          glossaryStyle: sectionsOnly || variant === 'none' ? null : style, suffix }
      }
    }
  }
}

function withoutCaptions(css: string) {
  const previous = managedRules(css)
  return previous ? css.slice(0, -previous.suffix.length) : css
}

export function readHeadingStyle(css: string) {
  const base = withoutCaptions(css)
  if (base.endsWith(headingsOff)) return { format: '', counters: null }
  if (base.endsWith(romanHeadings) || base.endsWith(romanTitleHeadings)) {
    return { format: 'upper-roman', counters: null }
  }
  if (base.endsWith(headingCss) || base.endsWith(titleHeadings)) return { format: 'decimal', counters: null }
  const counters = parseHeadingCounters(base)
  const format = !counters ? '' : Object.values(counters).some(rule => rule.content?.includes('upper-roman'))
    ? 'upper-roman' : 'decimal'
  return { format, counters }
}

// Mark overrides on imported files so undo can restore even a plain stylesheet.
const headingOverride = `
/* ophx-heading-override */
body section[data-type="toc"] > :is(h2,h3,h4,h5,h6) { counter-increment: none; counter-set: none; }
body section[data-type="toc"] > :is(h2,h3,h4,h5,h6)::before { content: none; }
`

// Keep the author's CSS intact. Replace only a suffix generated by this editor.
function withHeadingStyle(css: string, doc: Node) {
  const format = headingFormat(doc.attrs.headingNumbering)
  const current = readHeadingStyle(css)
  if (current.format === format && !!current.counters === !!doc.attrs.headingCounters) return css
  let base = css
  for (const suffix of [headingsOff, romanHeadings, romanTitleHeadings, titleHeadings, headingCss]) {
    if (base.endsWith(suffix)) base = base.slice(0, -suffix.length)
  }
  const imported = base === css || base.endsWith(headingOverride)
  if (base.endsWith(headingOverride)) base = base.slice(0, -headingOverride.length)
  if (doc.attrs.headingCounters || (imported && !format && !parseHeadingCounters(base))) return base
  if (imported) base += headingOverride
  // Off still needs counter rules for sections explicitly opting into numbering.
  return base + (format === 'upper-roman' ? romanHeadings : headingCss) + (format ? '' : headingsOff)
}

export function readCaptionStyles(css = '') {
  const rules = managedRules(css)
  return { captionStyle: rules?.style ?? null, figureStyle: rules?.figureStyle ?? null, glossaryStyle: rules?.glossaryStyle ?? null }
}

function hasForcedCaption(doc: Node) {
  let found = false
  doc.descendants((node, pos) => {
    if (found) return false
    if (captionInfo(node)) {
      found = sectionSettings(doc.resolve(pos)).autonumbers === true
    }
  })
  return found
}

export function withCaptionStyle(options: OphxExportOptions, doc: Node, lang: string, useCurrentHeadings = true) {
  const style = styles.includes(doc.attrs.captionStyle) ? doc.attrs.captionStyle : null
  const figure = styles.includes(doc.attrs.figureStyle) ? doc.attrs.figureStyle : null
  const files = options.styles ?? {}
  const name = options.activeStylesheet === undefined ? Object.keys(files)[0] : options.activeStylesheet
  if (!name || !Object.hasOwn(files, name)) return options
  const css = withoutCaptions(files[name])
  const base = useCurrentHeadings ? withHeadingStyle(css, doc) : css
  const fallback = lang === 'ru' ? 'ru-decimal' : 'en-decimal'
  const glossary = styles.includes(doc.attrs.glossaryStyle) ? doc.attrs.glossaryStyle : null
  const suffix = style || figure || glossary || hasForcedCaption(doc)
    ? splitRules(style, figure, fallback, glossary) : ''
  return { ...options, styles: { ...files, [name]: base + suffix } }
}
