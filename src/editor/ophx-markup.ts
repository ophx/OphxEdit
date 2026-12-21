import { codeLanguage } from './code-language.js'
import { parseOphxHtml } from './glossary-markup.js'
/**
 * Capability manifest for the OPHX editor schema.
 *
 * Lists the elements and attributes that the TipTap schema preserves, so the OPHX
 * importer can reject valid-but-unsupported markup instead of silently dropping it.
 */

const EMPTY_SET: ReadonlySet<string> = new Set()

/** Forbidden active elements removed by sanitization; the preflight leaves them to sanitize. */
const SANITIZED_TAGS: ReadonlySet<string> = new Set(['script', 'iframe', 'object', 'embed', 'style', 'link'])

/** Element tags the editor schema preserves (OPHX body content). */
const SUPPORTED_TAGS: ReadonlySet<string> = new Set([
  // Block
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'pre',
  'hr', 'table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td', 'colgroup', 'col',
  'dl', 'dt', 'dd', 'dthd', 'ddhd', 'figure', 'figcaption', 'section', 'hgroup', 'div',
  // Media
  'video', 'source', 'img', 'input',
  // Inline
  'abbr', 'q', 'cite', 'small', 'sub', 'sup', 'span', 'a', 'strong', 'b', 'em', 'i', 's', 'del', 'strike', 'code', 'u', 'ins', 'mark', 'br',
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
  dl: new Set(['width', 'id']),
  dt: new Set(['width']),
  dthd: new Set(['width']),
  ol: new Set(['start', 'type']),
  th: new Set(['colspan', 'rowspan', 'style', 'width', 'align', 'colwidth']),
  td: new Set(['colspan', 'rowspan', 'style', 'width', 'align', 'colwidth']),
  figure: new Set(['id', 'data-align']),
  table: new Set(['style', 'id', 'width']),
  col: new Set(['style', 'width']),
  div: new Set(['id', 'class', 'title']),
  section: new Set(['autonumbers', 'include-toc', 'data-autonumbers', 'data-include-toc', 'data-type', 'page-orientation']),
  video: new Set(['src', 'poster', 'controls', 'width', 'height', 'preload', 'loop', 'muted', 'autoplay', 'playsinline']),
  source: new Set(['src', 'type']),
  span: new Set(['class', 'data-ophx-field', 'data-ophx-label', 'data-ophx-required']),
  a: new Set(['href', 'target', 'rel', 'class']),
  q: new Set(['cite']),
  blockquote: new Set(['cite']),
  ins: new Set(['cite', 'datetime']),
  del: new Set(['cite', 'datetime']),
  abbr: new Set(['title']),
  code: new Set(['class']),
  mark: new Set(['data-label']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'data-ophx-wrap', 'data-ophx-align']),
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

export function validateTextMarkup(document: Document, strict: boolean): void {
  if (document.body.querySelector('abbr:not([title])')) throw new Error('OPHX: для <abbr> требуется title')
  if (!strict) return
  for (const pre of Array.from(document.body.querySelectorAll('pre'))) {
    const code = pre.firstElementChild
    if (!code) continue
    if (code.localName !== 'code' || pre.childElementCount !== 1 || code.childElementCount ||
        Array.from(pre.childNodes).some(child => child.nodeType === 3 && child.textContent?.length)) {
      throw new Error('OPHX: в <pre> допускается только текст или один <code> с текстом')
    }
  }
  for (const code of Array.from(document.body.querySelectorAll('code[class]'))) {
    if (!codeLanguage(code)) throw new Error('OPHX: для <code> требуется класс language-<имя>')
  }
}

/** Rejects OPHX body markup that the editor schema would silently drop. */
export function validateSupportedMarkup(html: string, strict: boolean): void {
  const document = parseOphxHtml(html)
  validateTextMarkup(document, strict)
  const problems: string[] = []
  for (const child of Array.from(document.body.children)) checkElement(child, 'body', problems)
  if (problems.length > 0) {
    const list = problems.map((problem, index) => `${index + 1}. ${problem}`).join('\n')
    throw new Error(`Неподдерживаемая разметка OPHX (${problems.length} проблем(ы)):\n${list}`)
  }
}

function checkElement(element: Element, path: string, problems: string[]): void {
  const tag = element.tagName.toLowerCase()
  const currentPath = `${path} > ${tag}`

  if (SANITIZED_TAGS.has(tag)) return

  if (!SUPPORTED_TAGS.has(tag)) {
    problems.push(`неподдерживаемый элемент <${tag}> (${currentPath}): не поддерживается текущей схемой OPHX Editor`)
    return
  }

  if (tag === 'dl') {
    const tags = Array.from(element.children, child => child.localName)
    if (!/^(caption )?((dthd ddhd )?dt dd )+$/.test(tags.join(' ') + ' ') ||
        Array.from(element.childNodes).some(node => node.nodeType === 3 && node.textContent?.trim())) {
      problems.push(`ожидаются пары <dt> и <dd> (${currentPath})`)
    }
  }
  if ((['dt', 'dd', 'dthd', 'ddhd'].includes(tag) || (tag === 'caption' && element.parentElement?.localName === 'dl')) && (element.parentElement?.localName !== 'dl' ||
      element.querySelector('p, div, section, table, dl, ul, ol, figure, pre, blockquote, h1, h2, h3, h4, h5, h6'))) {
    problems.push(`ожидается строчное содержимое внутри <dl> (${currentPath})`)
  }
  if (tag === 'figure' && element.hasAttribute('data-align') &&
      !['left', 'center', 'right'].includes(element.getAttribute('data-align')!)) {
    problems.push(`недопустимое значение data-align (${currentPath})`)
  }
  if (tag === 'div' && element.getAttribute('contenteditable') !== 'false') {
    problems.push(`неподдерживаемый <div> (${currentPath}): поддерживается только readonly-контейнер <div contenteditable="false">`)
  }
  if (tag === 'span' && !element.hasAttribute('contenteditable') && !element.hasAttribute('data-ophx-field')) {
    problems.push(`неподдерживаемый <span> (${currentPath}): поддерживается только поле шаблона или readonly-фрагмент`)
  }

  const allowed = TAG_ATTRIBUTES[tag] ?? EMPTY_SET
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name.toLowerCase()
    if (GLOBAL_ATTRIBUTES.has(name)) continue
    if (tag === 'a' && name === 'title' && element.closest('section[data-type="toc"] > ul[data-type]')) continue
    if (isSanitizedAttribute(name, attribute.value)) continue
    if (!allowed.has(name)) {
      problems.push(`неподдерживаемый атрибут "${name}" на <${tag}> (${currentPath}): не сохраняется текущей схемой OPHX Editor`)
    }
  }

  for (const child of Array.from(element.children)) checkElement(child, currentPath, problems)
}
