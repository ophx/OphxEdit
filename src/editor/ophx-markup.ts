/**
 * Capability manifest for the OPHX 0.2.0 editor schema.
 *
 * Lists the elements and attributes that the TipTap schema preserves, so the OPHX 0.2.0
 * importer can reject valid-but-unsupported markup instead of silently dropping it.
 */

const EMPTY_SET: ReadonlySet<string> = new Set()

/** Forbidden active elements removed by sanitization; the preflight leaves them to sanitize. */
const SANITIZED_TAGS: ReadonlySet<string> = new Set(['script', 'iframe', 'object', 'embed', 'style', 'link'])

/** Element tags the editor schema preserves (OPHX 0.2.0 body content). */
const SUPPORTED_TAGS: ReadonlySet<string> = new Set([
  // Block
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'pre',
  'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'colgroup', 'col',
  'figure', 'figcaption', 'section', 'hgroup', 'div',
  // Media
  'video', 'source', 'img', 'input',
  // Inline
  'span', 'a', 'strong', 'b', 'em', 'i', 's', 'del', 'strike', 'code', 'u', 'ins', 'mark', 'br',
])

/** Attributes preserved per tag. Attributes not listed here (and not global) are rejected. */
const TAG_ATTRIBUTES: Record<string, ReadonlySet<string>> = {
  p: new Set(['data-indent', 'class', 'data-ophx-field', 'data-ophx-label', 'data-ophx-required']),
  h1: new Set(['data-collapsed', 'data-indent', 'id']),
  h2: new Set(['data-collapsed', 'data-indent', 'id']),
  h3: new Set(['data-collapsed', 'data-indent', 'id']),
  h4: new Set(['data-collapsed', 'data-indent', 'id']),
  h5: new Set(['data-collapsed', 'data-indent', 'id']),
  h6: new Set(['data-collapsed', 'data-indent', 'id']),
  ol: new Set(['start', 'type']),
  th: new Set(['colspan', 'rowspan', 'style']),
  td: new Set(['colspan', 'rowspan', 'style']),
  table: new Set(['style']),
  col: new Set(['style']),
  div: new Set(['id', 'class', 'title']),
  section: new Set(['autonumbers']),
  video: new Set(['src', 'poster', 'controls', 'width', 'height', 'preload', 'loop', 'muted', 'autoplay', 'playsinline']),
  source: new Set(['src', 'type']),
  span: new Set(['class', 'data-ophx-field', 'data-ophx-label', 'data-ophx-required']),
  a: new Set(['href', 'target', 'rel', 'class']),
  code: new Set(['class']),
  mark: new Set(['data-label']),
  img: new Set(['src', 'alt', 'title', 'width', 'data-ophx-wrap', 'data-ophx-align']),
  input: new Set(['type', 'checked']),
  ul: new Set(['data-type']),
}

/** Global attributes preserved or handled on any element. */
const GLOBAL_ATTRIBUTES: ReadonlySet<string> = new Set(['contenteditable'])

/** Attributes removed by sanitization; the preflight lets sanitization handle them. */
function isSanitizedAttribute(name: string, value: string): boolean {
  if (name.startsWith('on')) return true
  if ((name === 'href' || name === 'src' || name === 'xlink:href') && /^\s*(javascript|vbscript):/i.test(value)) return true
  if ((name === 'src' || name === 'xlink:href') && /^\s*data:(?!image\/)/i.test(value)) return true
  return false
}

/** Rejects OPHX 0.2.0 body markup that the editor schema would silently drop. */
export function validateSupportedMarkup(html: string): void {
  const document = new DOMParser().parseFromString(html, 'text/html')
  for (const child of Array.from(document.body.children)) checkElement(child, 'body')
}

function checkElement(element: Element, path: string): void {
  const tag = element.tagName.toLowerCase()
  const currentPath = `${path} > ${tag}`

  if (SANITIZED_TAGS.has(tag)) return

  if (!SUPPORTED_TAGS.has(tag)) {
    throw new Error(`Неподдерживаемый элемент <${tag}> (${currentPath}): не поддерживается текущей схемой OPHX Editor`)
  }

  if (tag === 'div' && element.getAttribute('contenteditable') !== 'false') {
    throw new Error(`Неподдерживаемый <div> (${currentPath}): поддерживается только readonly-контейнер <div contenteditable="false">`)
  }
  if (tag === 'span' && !element.hasAttribute('contenteditable') && !element.hasAttribute('data-ophx-field')) {
    throw new Error(`Неподдерживаемый <span> (${currentPath}): поддерживается только поле шаблона или readonly-фрагмент`)
  }

  if (tag === 'ul' && element.hasAttribute('data-type') && element.getAttribute('data-type') !== 'checklist') {
    throw new Error(`Неподдерживаемое значение data-type на <ul> (${currentPath}): ожидается "checklist"`)
  }

  const allowed = TAG_ATTRIBUTES[tag] ?? EMPTY_SET
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name.toLowerCase()
    if (GLOBAL_ATTRIBUTES.has(name)) continue
    if (isSanitizedAttribute(name, attribute.value)) continue
    if (!allowed.has(name)) {
      throw new Error(`Неподдерживаемый атрибут "${name}" на <${tag}> (${currentPath}): не сохраняется текущей схемой OPHX Editor`)
    }
  }

  for (const child of Array.from(element.children)) checkElement(child, currentPath)
}
