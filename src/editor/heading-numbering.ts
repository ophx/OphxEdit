import type { Node } from '@tiptap/pm/model'
import { sectionSettings } from './section-attributes.js'

// ProseMirror documents are immutable. Share the same numbering between the
// view, outline and toolbar, even when some headings are folded or excluded.
const cache = new WeakMap<Node, Map<number, string>>()

export function headingNumbers(doc: Node): ReadonlyMap<number, string> {
  const cached = cache.get(doc)
  if (cached) return cached
  const numbers = new Map<number, string>()
  const counters = [0, 0, 0, 0, 0]
  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return !node.isTextblock
    const index = node.attrs.level - 2
    if (index < 0 || !(sectionSettings(doc.resolve(pos)).autonumbers ?? doc.attrs.headingNumbering)) return false
    counters[index]++
    counters.fill(0, index + 1)
    numbers.set(pos, counters.slice(0, index + 1).join('.') + (index === 0 ? '.' : ''))
    return false
  })
  cache.set(doc, numbers)
  return numbers
}

// Standalone OPHX styles use CSS counters. No generated number enters document.html.
const levels = [2, 3, 4, 5, 6]
const names = levels.map(level => 'ophx-h' + level)
export const headingCss = `
body { counter-set: ${names.join(' ')}; }
body section:is([data-autonumbers="false"], [autonumbers="false"]) {
  --ophx-heading-step: 0; --ophx-heading-display: none; --ophx-heading-reset: none;
}
body section:is([data-autonumbers="true"], [autonumbers="true"], [autonumbers=""]) {
  --ophx-heading-step: 1; --ophx-heading-display: inline; --ophx-heading-reset: initial;
}
${levels.map((level, index) => {
  const reset = names.slice(index + 1).join(' ')
  const prefix = names.slice(0, index + 1).map(name => 'counter(' + name + ')').join(' "." ')
  return `body h${level} { counter-increment: ${names[index]} var(--ophx-heading-step, 1);${reset ? ' counter-set: var(--ophx-heading-reset, ' + reset + ');' : ''} }
body h${level}::before { display: var(--ophx-heading-display, inline); content: ${prefix} "${index ? '' : '.'} "; }`
}).join('\n')}
`

export const headingsOff = '\nbody { --ophx-heading-step: 0; --ophx-heading-display: none; --ophx-heading-reset: none; }\n'
