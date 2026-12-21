import { roman } from './number-format.js'
import { headingFormat, headingsOff, romanHeadings, romanTitleHeadings, titleHeadings } from './heading-numbering.js'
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
      attributes: { headingNumbering: { default: 'decimal', rendered: false }, captionStyle: { default: null, rendered: false } },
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

export function tableCaptionSeed(doc: Node, pos: number, lang: string, kind: 'table' | 'glossary' = 'table') {
  const numbered = sectionSettings(doc.resolve(pos)).autonumbers ?? !!doc.attrs.captionStyle
  if (numbered) return ''
  if (kind === 'glossary') return lang === 'ru' ? 'Глоссарий.' : 'Glossary.'
  return lang === 'ru' ? 'Таблица.' : 'Table.'
}

// Keep the editor's plain prefix out of numbered content. Remember it for
// switching back in this session, without adding private markup to OPHX.
export function updateTableCaptionSeeds(tr: Transaction) {
  const doc = tr.doc
  doc.descendants((node, pos) => {
    const glossary = node.type.name === 'ophxGlossaryCaption'
    if (!glossary && (node.type.name !== 'table' || node.attrs.caption == null)) return
    const at = tr.mapping.map(pos)
    const { caption, captionContent, captionSeed } = node.attrs
    const numbered = sectionSettings(doc.resolve(pos)).autonumbers ?? !!doc.attrs.captionStyle
    const schema = node.type.schema
    if (glossary) {
      if (numbered && !captionSeed) {
        const prefix = /^(?:Глоссарий|Glossary|Таблица|Table)\.[ \u00a0]*/.exec(node.textContent)?.[0]
        if (!prefix) return
        const seed = node.content.cut(0, prefix.length)
        if (seed.textBetween(0, seed.size) !== prefix) return
        tr.setNodeAttribute(at, 'captionSeed', seed.toJSON())
        tr.delete(at + 1, at + 1 + prefix.length)
      } else if (!numbered && captionSeed) {
        tr.setNodeAttribute(at, 'captionSeed', null)
        tr.insert(at + 1, Fragment.fromJSON(schema, captionSeed))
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
  const ru = style.startsWith('ru-')
  const prefix = kind === 'glossary' ? (ru ? 'Глоссарий' : 'Glossary')
    : kind === 'table' ? (ru ? 'Таблица' : 'Table') : (ru ? 'Рисунок' : 'Figure')
  return prefix + ' ' + (style.endsWith('-roman') ? roman(index) : index) + '. ' + title
}

function rules(style: string, sectionsOnly: boolean, variant: 'separate' | 'named' | 'shared' | 'none' = 'separate') {
  const separate = variant === 'separate'
  const table = 'table > caption::before'
  const both = variant === 'none' ? table : table + ', dl > caption::before'
  const glossary = separate || variant === 'named'
    ? `\ndl > caption::before { ${separate ? 'counter-increment: ophx-glossary; ' : ''}content: "${style.startsWith('ru-') ? 'Глоссарий' : 'Glossary'} " counter(${separate ? 'ophx-glossary' : 'ophx-table'}, ${style.slice(3)}) ". "; }` : ''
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

function managedRules(css: string) {
  if (!css.endsWith('/* end ophx-captions */\n')) return
  for (const style of styles) {
    const legacy = legacyRules(style)
    if (css.endsWith(legacy)) return { style, suffix: legacy }
    for (const sectionsOnly of [false, true]) {
      for (const variant of ['separate', 'named', 'shared', 'none'] as const) {
        const suffix = rules(style, sectionsOnly, variant)
        if (css.endsWith(suffix)) return { style: sectionsOnly ? null : style, suffix }
      }
    }
  }
}

function withoutCaptions(css: string) {
  const previous = managedRules(css)
  return previous ? css.slice(0, -previous.suffix.length) : css
}

export function readHeadingNumbering(css = '') {
  const base = withoutCaptions(css)
  if (base.endsWith(headingsOff)) return ''
  return base.endsWith(romanHeadings) || base.endsWith(romanTitleHeadings) ? 'upper-roman' : 'decimal'
}

export function readCaptionStyle(css = '') {
  return managedRules(css)?.style ?? null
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

export function withCaptionStyle(options: OphxExportOptions, doc: Node, lang: string) {
  const style = doc.attrs.captionStyle
  const files = options.styles ?? {}
  const name = options.activeStylesheet === undefined ? Object.keys(files)[0] : options.activeStylesheet
  if (!name || !Object.hasOwn(files, name)) return options
  const css = withoutCaptions(files[name])
  const previous = [headingsOff, romanHeadings, titleHeadings, romanTitleHeadings].find(block => css.endsWith(block))
  let base = previous ? css.slice(0, -previous.length) : css
  if (previous === headingsOff && base.endsWith(titleHeadings)) base = base.slice(0, -titleHeadings.length)
  const format = headingFormat(doc.attrs.headingNumbering)
  const headings = format === 'upper-roman' ? romanHeadings : format ? '' : headingsOff
  const effective = style || (hasForcedCaption(doc) && (lang === 'ru' ? 'ru-decimal' : 'en-decimal'))
  const suffix = effective && styles.includes(effective) ? rules(effective, !style) : ''
  return { ...options, styles: { ...files, [name]: base + headings + suffix } }
}
