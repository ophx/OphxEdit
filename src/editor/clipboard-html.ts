import { codeLanguage } from './code-language.js'
// Word frequently exports list items as paragraphs with a separate marker
// inside a conditional comment. Read the raw style before CSSOM drops mso-*.
function wordLists(root: DocumentFragment) {
  const stack: { level: number; list: HTMLElement }[] = []
  let previous: Node | null = null
  let sequence = ''
  for (const paragraph of root.querySelectorAll('p')) {
    const info = /mso-list:\s*(l\d+)\s+level(\d+)\s+(lfo\d+)/i.exec(paragraph.getAttribute('style') ?? '')
    if (!info || paragraph.closest('li')) continue
    const marker = Array.from(paragraph.querySelectorAll('span[style]'))
      .find(span => /mso-list:\s*ignore/i.test(span.getAttribute('style')!))
    // Some clipboard producers keep the entire marker inside the comment.
    const conditional = Array.from(paragraph.childNodes).find(node =>
      node.nodeType === 8 && /^\[if !supportLists\]>/i.test(node.textContent?.trim() ?? ''))
    let label = marker?.textContent.trim()
    if (!label && conditional) {
      const fragment = root.ownerDocument.createElement('template')
      fragment.innerHTML = conditional.textContent!.trim().replace(/^\[if !supportLists\]>/i, '').replace(/<!\[endif\]$/i, '')
      label = fragment.content.textContent?.trim()
    }
    if (!label) continue
    const tag = /^(?:\d+(?:\.\d+)*|[a-z]+)[.)]?$/i.test(label) && label !== 'o' ? 'ol' : 'ul'
    const level = Number(info[2])
    const id = info[1] + info[3]
    let sibling = paragraph.previousSibling
    while (sibling && (sibling.nodeType === 8 || sibling.nodeType === 3 && !sibling.textContent?.trim())) {
      sibling = sibling.previousSibling
    }
    if (previous !== sibling || sequence !== id) stack.length = 0
    sequence = id
    while (stack.length && stack.at(-1)!.level > level) stack.pop()
    if (stack.at(-1)?.level === level && stack.at(-1)?.list.localName !== tag) stack.pop()
    if (stack.at(-1)?.level !== level) {
      const list = root.ownerDocument.createElement(tag)
      const start = parseInt(label, 10)
      if (tag === 'ol' && start > 1) list.setAttribute('start', String(start))
      const parent = stack.at(-1)?.list.lastElementChild
      if (parent) parent.append(list)
      else paragraph.before(list)
      stack.push({ level, list })
    }
    marker?.remove()
    conditional?.remove()
    previous = stack[0].list
    const item = root.ownerDocument.createElement('li')
    stack.at(-1)!.list.append(item)
    item.append(paragraph)
  }
}

export function normalizeClipboardHTML(html: string, doc: Document) {
  // Preserve the slice context and OPHX-specific attributes on editor round trips.
  if (/\sdata-pm-slice\s*=/i.test(html)) return html
  const template = doc.createElement('template')
  template.innerHTML = html
  const root = template.content
  root.querySelectorAll('script,style,meta,link,base,title,xml,iframe,object,embed').forEach(node => node.remove())
  wordLists(root)
  for (const p of root.querySelectorAll('p')) {
    const level = /\bMsoHeading([1-6])\b/i.exec(p.className)?.[1]
    if (!level) continue
    const heading = root.ownerDocument.createElement('h' + level)
    for (const attr of ['id', 'style']) {
      if (p.hasAttribute(attr)) heading.setAttribute(attr, p.getAttribute(attr)!)
    }
    heading.append(...p.childNodes)
    p.replaceWith(heading)
  }
  for (const element of root.querySelectorAll<HTMLElement>('*')) {
    if (element.localName === 'o:p') {
      if (element.textContent.trim()) element.replaceWith(...element.childNodes)
      else element.remove()
      continue
    }
    if (element.hasAttribute('style')) {
      // Keep only semantic emphasis for the schema's mark parsers.
      const { fontWeight, fontStyle, textDecoration, textDecorationLine } = element.style
      element.removeAttribute('style')
      if (fontWeight) element.style.fontWeight = fontWeight
      if (fontStyle) element.style.fontStyle = fontStyle
      const decoration = textDecorationLine || textDecoration
      if (decoration.includes('underline')) element.style.textDecoration = 'underline'
      if (decoration.includes('line-through')) element.style.textDecorationLine = 'line-through'
    }
    for (const name of element.getAttributeNames()) {
      if (/^(on|xmlns|[ovw]:|data-)/i.test(name) || name === 'contenteditable') element.removeAttribute(name)
    }
    if (element.localName === 'code' && codeLanguage(element)) continue
    const language = element.localName === 'code' && element.getAttribute('class')?.match(/\blanguage-[\w+#.-]+/)?.[0]
    if (language) element.setAttribute('class', language)
    else element.removeAttribute('class')
  }
  return template.innerHTML
}
