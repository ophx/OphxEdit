import type { ResolvedPos } from '@tiptap/pm/model'

const sectionFlags = ['autonumbers', 'include-toc'] as const

// Keep old string values (including a bare attribute) distinct from modern booleans.
export function sectionFlagAttribute(key: string, name: typeof sectionFlags[number]) {
  const modern = `data-${name}`
  return {
    default: null,
    parseHTML(element: HTMLElement) {
      const value = element.getAttribute(modern)
      return value === null ? element.getAttribute(name) : flagValue(value)
    },
    renderHTML(attrs: Record<string, unknown>) {
      const value = attrs[key]
      if (value == null) return {}
      return typeof value === 'boolean' ? { [modern]: String(value) } : { [name]: String(value) }
    },
  }
}

/** Resolve each flag independently. Null leaves the decision to the document style. */
export function sectionSettings(pos: ResolvedPos) {
  let autonumbers: boolean | null = null
  let includeToc: boolean | null = null
  for (let depth = pos.depth; depth > 0; depth--) {
    const node = pos.node(depth)
    if (node.type.name !== 'ophxSection') continue
    autonumbers ??= flagValue(node.attrs.autonumbers)
    includeToc ??= flagValue(node.attrs.includeToc)
    if (autonumbers !== null && includeToc !== null) break
  }
  return { autonumbers, includeToc }
}

function flagValue(value: unknown): boolean | null {
  if (value === true || value === 'true' || value === '') return true
  if (value === false || value === 'false') return false
  return null
}

export function checkSectionAttributes(doc: Document, target?: 'legacy' | 'modern') {
  for (const section of Array.from(doc.querySelectorAll('section'))) {
    const orientation = section.getAttribute('page-orientation')
    if (orientation !== null && orientation !== 'portrait' && orientation !== 'landscape') {
      throw new Error('OPHX: недопустимое значение page-orientation')
    }
    for (const name of sectionFlags) {
      const modern = `data-${name}`
      const value = section.getAttribute(modern)
      if (value !== null && value !== 'true' && value !== 'false') {
        throw new Error(`OPHX: ${modern} должен иметь значение true или false`)
      }
      const old = section.getAttribute(name)
      if (old !== null && value !== null && flagValue(old) !== flagValue(value)) {
        throw new Error(`OPHX: конфликт атрибутов ${name} и ${modern}`)
      }
      if (target === 'modern' && old !== null) {
        const converted = flagValue(old)
        if (converted === null) throw new Error(`OPHX: недопустимое значение ${name}`)
        section.setAttribute(modern, String(converted))
        section.removeAttribute(name)
      } else if (target === 'legacy' && value !== null) {
        section.setAttribute(name, value)
        section.removeAttribute(modern)
      }
    }
  }
}
