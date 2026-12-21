import { roman } from './number-format.js'

// Read only heading counters. No imported selector or generated content is
// injected into the host page. The same labels are used for folded headings,
// the side panel and links inside the document.
type Operation = [string, number]
interface Rule {
  reset?: Operation[]
  increment?: Operation[]
  set?: Operation[]
  content?: string
}
export type HeadingCounters = Record<number, Rule>

function operations(value: string, initial: number): Operation[] {
  const tokens = value.trim().split(/\s+/)
  const result: Operation[] = []
  for (let i = 0; i < tokens.length; i++) {
    const name = tokens[i]
    if (!/^[\w-]+$/.test(name) || name === 'none') return []
    const amount = /^[+-]?\d+$/.test(tokens[i + 1]) ? Number(tokens[++i]) : initial
    result.push([name, amount])
  }
  return result
}

const token = /(?:counter\(\s*([\w-]+)\s*(?:,\s*(decimal|upper-roman|lower-roman)\s*)?\)|"([^"\\]*)"|'([^'\\]*)')\s*/g

export function parseHeadingCounters(css: string): HeadingCounters | null {
  if (!/counter\(/i.test(css) || !globalThis.CSSStyleSheet?.prototype.replaceSync) return null
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  const rules: HeadingCounters = {}
  for (const rule of Array.from(sheet.cssRules)) {
    if (rule.type !== 1) continue
    const { selectorText, style } = rule as CSSStyleRule
    for (const selector of selectorText.split(',')) {
      const match = /^(?:(?:html\s+)?body\s+)?h([2-6])(::?before)?$/i.exec(selector.trim())
      if (!match && !/^(?:html|body|:root)$/i.test(selector.trim())) continue
      const level = match ? Number(match[1]) : 0
      const target = rules[level] ??= {}
      for (const key of ['reset', 'increment', 'set'] as const) {
        const value = style.getPropertyValue('counter-' + key)
        if (!value) continue
        // OPHX 0.4.7 uses --numbered as a section switch. headingNumbers
        // already skips disabled sections, so every remaining step is one.
        target[key] = key === 'increment'
          ? operations(value.replace(/\svar\(\s*--numbered\s*\)(?=\s|$)/g, ' 1'), 1)
          : operations(value, 0)
      }
      if (!match?.[2]) continue
      const content = style.getPropertyValue('content')
      if (content) target.content = content.includes('counter(') && !content.trim().replace(token, '') ? content : ''
    }
  }
  return Object.values(rules).some(rule => rule.content) ? rules : null
}

export function headingCounterLabels(rules: HeadingCounters) {
  const values = new Map<string, number>()
  function next(level: number) {
    const rule = rules[level]
    if (!rule) return ''
    for (const [name, value] of rule.reset ?? []) values.set(name, value)
    for (const [name, value] of rule.increment ?? []) values.set(name, (values.get(name) ?? 0) + value)
    for (const [name, value] of rule.set ?? []) values.set(name, value)
    return (rule.content ?? '').trim().replace(token, (_, name, format, double, single) => {
      if (!name) return double ?? single
      const number = values.get(name) ?? 0
      if (format === 'upper-roman') return roman(number)
      if (format === 'lower-roman') return roman(number).toLowerCase()
      return String(number)
    }).trim()
  }
  next(0)
  return next
}
