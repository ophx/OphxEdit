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

// A glossary participates in the table sequence only when it has a caption.
export function captionInfo(node: Node): { kind: 'table' | 'figure'; title: string } | null {
  if (node.type.name === 'table' && node.attrs.caption != null) {
    return { kind: 'table', title: node.attrs.caption.trim() }
  }
  if (node.type.name === 'ophxGlossary' && node.firstChild?.type.name === 'ophxGlossaryCaption') {
    return { kind: 'table', title: node.firstChild.textContent.trim() }
  }
  if (node.type.name === 'ophxFigure') {
    const caption = node.content.content.find(child => child.type.name === 'ophxFigcaption')
    if (caption) return { kind: 'figure', title: caption.textContent.trim() }
  }
  return null
}

export function tableCaptionSeed(doc: Node, pos: number, lang: string) {
  const numbered = sectionSettings(doc.resolve(pos)).autonumbers ?? !!doc.attrs.captionStyle
  if (numbered) return ''
  return lang === 'ru' ? 'Таблица.' : 'Table.'
}

// Keep the editor's plain prefix out of numbered content. Remember it for
// switching back in this session, without adding private markup to OPHX.
export function updateTableCaptionSeeds(tr: Transaction) {
  const doc = tr.doc
  doc.descendants((node, pos) => {
    if (node.type.name !== 'table' || node.attrs.caption == null) return
    const { caption, captionContent, captionSeed } = node.attrs
    const numbered = sectionSettings(doc.resolve(pos)).autonumbers ?? !!doc.attrs.captionStyle
    const schema = node.type.schema
    if (numbered) {
      const prefix = /^(?:Таблица|Table)\.[ \u00a0]*/.exec(caption)?.[0]
      if (!prefix || captionSeed) return
      const content = captionContent ? Fragment.fromJSON(schema, captionContent) : Fragment.from(schema.text(caption))
      const seed = content.cut(0, prefix.length)
      if (seed.textBetween(0, seed.size) !== prefix) return
      tr.setNodeAttribute(pos, 'captionSeed', seed.toJSON())
      tr.setNodeAttribute(pos, 'caption', caption.slice(prefix.length))
      if (captionContent) tr.setNodeAttribute(pos, 'captionContent', content.cut(prefix.length).toJSON())
    } else if (captionSeed) {
      const seed = Fragment.fromJSON(schema, captionSeed)
      const content = captionContent ? Fragment.fromJSON(schema, captionContent)
        : caption ? Fragment.from(schema.text(caption)) : Fragment.empty
      tr.setNodeAttribute(pos, 'caption', seed.textBetween(0, seed.size) + caption)
      tr.setNodeAttribute(pos, 'captionContent', seed.append(content).toJSON())
      tr.setNodeAttribute(pos, 'captionSeed', null)
    }
  })
}

export function numberedCaption(kind: 'table' | 'figure', title: string, index: number, style: string) {
  const ru = style.startsWith('ru-')
  const prefix = kind === 'table' ? (ru ? 'Таблица' : 'Table') : (ru ? 'Рисунок' : 'Figure')
  return prefix + ' ' + (style.endsWith('-roman') ? roman(index) : index) + '. ' + title
}

function rules(style: string, sectionsOnly: boolean, includeGlossaries = true) {
  const table = includeGlossaries ? 'table > caption::before, dl > caption::before' : 'table > caption::before'
  const format = style.slice(3)
  const ru = style.startsWith('ru-')
  return `\n/* ophx-captions ${style} */
body { counter-reset: ophx-table ophx-figure; --ophx-caption-display: ${sectionsOnly ? 'none' : 'inline'}; }
section:is([data-autonumbers="false"], [autonumbers="false"]) { --ophx-caption-display: none; }
section:is([data-autonumbers="true"], [autonumbers="true"], [autonumbers=""]) { --ophx-caption-display: inline; }
${table}, figure > figcaption::before { display: var(--ophx-caption-display); }
${table} { counter-increment: ophx-table; content: "${ru ? 'Таблица' : 'Table'} " counter(ophx-table, ${format}) ". "; }
figure > figcaption::before { counter-increment: ophx-figure; content: "${ru ? 'Рисунок' : 'Figure'} " counter(ophx-figure, ${format}) ". "; }
/* end ophx-captions */\n`
}

function managedRules(css: string) {
  if (!css.endsWith('/* end ophx-captions */\n')) return
  for (const style of styles) {
    const legacy = legacyRules(style)
    if (css.endsWith(legacy)) return { style, suffix: legacy }
    for (const sectionsOnly of [false, true]) {
      for (const includeGlossaries of [true, false]) {
        const suffix = rules(style, sectionsOnly, includeGlossaries)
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
