import { headingCounterLabels } from './heading-counters.js'
import { isTocSection } from './toc.js'
import type { Node } from '@tiptap/pm/model'
import { roman } from './number-format.js'
import { sectionSettings } from './section-attributes.js'

// Older JSON documents stored a checkbox value.
export function headingFormat(value: unknown) {
  if (value === false || value === '') return ''
  return value === 'upper-roman' ? 'upper-roman' : 'decimal'
}

// ProseMirror documents are immutable. Share the same numbering between the
// view, outline and toolbar, even when some headings are folded or excluded.
const cache = new WeakMap<Node, Map<number, string>>()

export function headingNumbers(doc: Node): ReadonlyMap<number, string> {
  const cached = cache.get(doc)
  if (cached) return cached
  const numbers = new Map<number, string>()
  const format = headingFormat(doc.attrs.headingNumbering)
  const custom = doc.attrs.headingCounters && headingCounterLabels(doc.attrs.headingCounters)
  const numeral = format === 'upper-roman' ? roman : String
  const counters = [0, 0, 0, 0, 0, 0]
  doc.descendants((node, pos) => {
    if (isTocSection(node)) return false
    if (node.type.name !== 'heading') return !node.isTextblock
    const level = node.attrs.level
    const { autonumbers } = sectionSettings(doc.resolve(pos))
    if (level < 2 || !(autonumbers ?? format)) return false
    if (custom) {
      const label = custom(level)
      if (label) numbers.set(pos, label)
      return false
    }
    const index = level - 1
    counters[index]++
    counters.fill(0, index + 1)
    numbers.set(pos, counters.slice(1, level).map(numeral).join('.') + (level === 2 ? '.' : ''))
    return false
  })
  cache.set(doc, numbers)
  return numbers
}

// Standalone OPHX styles use CSS counters. No generated number enters document.html.
function headingRules(style: string, includeTitle = false) {
  const levels = includeTitle ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6]
  const names = levels.map(level => 'ophx-h' + level)
  return `
body { counter-set: ${names.join(' ')}; }
body section:is([data-autonumbers="false"], [autonumbers="false"]) {
  --ophx-heading-step: 0; --ophx-heading-display: none; --ophx-heading-reset: none;
}
body section:is([data-autonumbers="true"], [autonumbers="true"], [autonumbers=""]) {
  --ophx-heading-step: 1; --ophx-heading-display: inline; --ophx-heading-reset: initial;
}
${levels.map((level, index) => {
  const reset = names.slice(index + 1).join(' ')
  const prefix = names.slice(0, index + 1).map(name => 'counter(' + name + style + ')').join(' "." ')
  return `body h${level} { counter-increment: ${names[index]} var(--ophx-heading-step, 1);${reset ? ' counter-set: var(--ophx-heading-reset, ' + reset + ');' : ''} }
body h${level}::before { display: var(--ophx-heading-display, inline); content: ${prefix} "${index ? '' : '.'} "; }`
}).join('\n')}
`
}

export const headingCss = headingRules('')
export const romanHeadings = headingRules(', upper-roman')
export const titleHeadings = headingRules('', true)
export const romanTitleHeadings = headingRules(', upper-roman', true)
export const headingsOff = '\nbody { --ophx-heading-step: 0; --ophx-heading-display: none; --ophx-heading-reset: none; }\n'
