import { Extension } from '@tiptap/core'
import type { OphxExportOptions } from './ophx-archive.js'

export const CaptionNumbering = Extension.create({
  name: 'captionNumbering',
  addGlobalAttributes() {
    return [{
      types: ['doc'],
      attributes: { captionStyle: { default: null, rendered: false } },
    }]
  },
})

// Only recognize our own rules. Never inject CSS from a loaded archive into the host.
function rules(style: string) {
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

export function readCaptionStyle(css = '') {
  return styles.find(style => css.endsWith(rules(style))) ?? null
}

export function withCaptionStyle(options: OphxExportOptions, style: string | null) {
  const files = options.styles ?? {}
  const name = options.activeStylesheet === undefined ? Object.keys(files)[0] : options.activeStylesheet
  if (!name || !Object.hasOwn(files, name)) return options
  const css = files[name]
  const previous = readCaptionStyle(css)
  const base = previous ? css.slice(0, -rules(previous).length) : css
  const suffix = style && styles.includes(style) ? rules(style) : ''
  return { ...options, styles: { ...files, [name]: base + suffix } }
}
