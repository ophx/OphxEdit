import type { Node } from '@tiptap/pm/model'
import type { OphxLocale } from './i18n.js'

const kinds = ['section', 'table', 'figure'] as const
type Kind = typeof kinds[number]
export interface LinkTarget {
  kind: Kind
  pos: number
  id: string
  title: string
}

export function targetTitle(node: Node): string {
  if (node.type.name === 'heading') return node.textContent.trim()
  if (node.type.name === 'table') return node.attrs.caption?.trim() ?? ''
  if (node.type.name === 'ophxFigure') {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i)
      if (child.type.name === 'ophxFigcaption') return child.textContent.trim()
    }
  }
  return ''
}

function collectTargets(doc: Node, t: OphxLocale['toolbar']) {
  const targets: LinkTarget[] = []
  const used = new Set<string>()
  const claimed = new Set<string>()
  const counts = { section: 0, table: 0, figure: 0 }
  doc.descendants(node => {
    if (node.attrs.id) used.add(node.attrs.id)
  })
  doc.descendants((node, pos) => {
    const name = node.type.name
    const kind = name === 'heading' ? 'section' : name === 'ophxFigure' ? 'figure' : name === 'table' ? 'table' : null
    if (!kind) return
    const number = ++counts[kind]
    let id = node.attrs.id
    if (!id || claimed.has(id)) {
      let suffix = number
      do { id = 'ophx-' + kind + '-' + suffix++ } while (used.has(id))
      used.add(id)
    }
    claimed.add(id)
    const title = targetTitle(node) || t.untitled + ' ' + number
    targets.push({ kind, pos, id, title })
  })
  return targets
}

export function createLinkTargets(host: HTMLElement, t: OphxLocale['toolbar'], choose: (target: LinkTarget) => void) {
  const doc = host.ownerDocument
  const tabs = doc.createElement('div')
  tabs.className = 'ophx-link-targets__tabs'
  const search = doc.createElement('input')
  search.type = 'search'
  search.placeholder = t.search
  search.className = 'ophx-link-popover__input'
  search.setAttribute('aria-label', t.linkSearch!)
  const results = doc.createElement('div')
  results.className = 'ophx-link-targets__results'
  let targets: LinkTarget[] = []
  let active: Kind = 'section'
  const labels = { section: t.linkSections!, table: t.linkTables!, figure: t.linkFigures! }
  function render() {
    const query = search.value.trim().toLowerCase()
    results.replaceChildren()
    for (const target of targets) {
      if (target.kind !== active || !target.title.toLowerCase().includes(query)) continue
      const button = doc.createElement('button')
      button.type = 'button'
      button.textContent = target.title
      button.onclick = () => choose(target)
      results.append(button)
    }
    if (!results.childElementCount) results.textContent = t.linkEmpty!
    results.scrollTop = 0
    for (const button of tabs.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.kind === active))
    }
  }
  for (const kind of kinds) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.kind = kind
    button.textContent = labels[kind]
    button.onclick = () => {
      active = kind
      render()
    }
    tabs.append(button)
  }
  search.oninput = render
  search.onkeydown = event => {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    results.querySelector('button')?.click()
  }
  host.append(tabs, search, results)
  return (node: Node, id: string) => {
    targets = collectTargets(node, t)
    active = targets.find(target => target.id === id)?.kind ?? 'section'
    search.value = ''
    render()
  }
}
