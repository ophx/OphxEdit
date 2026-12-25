import { upgradeGlossaryStyles } from './glossary-markup.js'
import { headingCss } from './heading-numbering.js'
import defaultCss from './default-document.css?raw'

/** A fresh map for each document. Keep application and toolbar CSS out of the archive. */
export function defaultDocumentStyles() {
  return { 'default.css': defaultCss + headingCss }
}

export function editorStylesheetName(styles: Record<string, string>) {
  return Object.keys(styles).find(name => /^default\d*\.css$/i.test(name) && styles[name].startsWith(defaultCss))
}

// A linked stylesheet may predate inline icons. A low-priority layer overrides
// HTML width/height hints while leaving the author's unlayered rules in control.
const iconFallback = `
@layer ophx-inline-icons {
  :where(p, h1, h2, h3, h4, h5, h6, dt, dd, dthd, ddhd, dlcaption, caption, figcaption) img:not(figure > img) {
    display: inline;
    width: auto;
    height: 1em;
    object-fit: contain;
    vertical-align: middle;
  }
}
`

export function withoutIconFallback(css: string) {
  return css.endsWith(iconFallback) ? css.slice(0, -iconFallback.length) : css
}

export function withIconFallback(css: string) {
  return css.startsWith(defaultCss) || css.endsWith(iconFallback)
    ? css : css + iconFallback
}

let nextPreview = 0

// Keep positioning, generated content and external resources out of the preview.
const appearance = /^(?:color|background-color|font(?:-family|-size|-style|-weight|-variant)?|line-height|letter-spacing|word-spacing|text-(?:align|decoration(?:-line|-color|-style|-thickness)?|indent|transform)|vertical-align|overflow-wrap|word-break|list-style-(?:type|position)|caption-side|border-(?:collapse|spacing)|box-sizing)$/
const spacing = /^(?:margin|padding)(?:-(?:top|right|bottom|left|(?:block|inline)(?:-start|-end)?))?$/
const border = /^border(?:-(?:top|right|bottom|left|(?:block|inline)(?:-start|-end)?))?(?:-width|-style|-color|-radius)?$/
const size = /^(?:min-|max-)?(?:width|height)$/

// A document may hide outline lists, but must not hide arbitrary editable blocks.
// Keep specificity unchanged so more specific rules can restore a list.
const tocList = 'ul:is([data-type="table-of-contents"],[data-type="list-of-tables"],[data-type="list-of-figures"],[data-type="list-of-glossaries"])'
const tocParent = 'section[data-type="toc"]'
const tocTarget = `:where(${tocParent} > ${tocList},${tocParent} > :is(h2,h3,h4,h5,h6):has(+ ${tocList}))`

// Split only top-level commas. A comma inside :is() must never introduce
// an unscoped selector when the document is embedded in another page.
function scopedSelectors(text: string, scope: string) {
  const result = new Set<string>()
  // Quoted punctuation must not change the selector list boundaries.
  if (text.includes('\\') || /["']/.test(text.replace(/"[^"(),]*"|'[^'(),]*'/g, ''))) return []
  let depth = 0
  let start = 0
  for (let i = 0; i <= text.length; i++) {
    if (text[i] === '(') depth++
    if (text[i] === ')') depth--
    if (i !== text.length && (text[i] !== ',' || depth)) continue
    const part = text.slice(start, i).trim()
    start = i + 1
    if (!part || !/^[\w.*#>+~\s:()[\]="',-]+$/.test(part) || part.includes('::')) continue
    // Do not allow siblings of the surface or host/shadow selectors.
    const root = /^(?:(?:html|:root)\s+(?:>\s*)?body|html|body|:root|:host)(?=$|\s|>)/i
    const selector = part.replace(root, '').trimStart()
    if (/^[+~]/.test(selector) || /:(?:host|root|scope)\b/.test(selector)) continue
    // Editor-only controls can live inside headings, code blocks and lists.
    const content = ':where(:not(button, button *, .ophx-code-language, .ophx-code-language *, .ProseMirror-separator))'
    result.add(selector ? scope + ' ' + selector + content : scope)
  }
  return Array.from(result)
}

function previewDeclarations(source: CSSStyleDeclaration, target: CSSStyleDeclaration, prefix: string) {
  target.cssText = ''
  const properties = new Set(Array.from(source))
  // CSSOM expands shorthands into longhands with empty values for var().
  for (const key of ['margin', 'padding', 'border', 'border-color', 'border-width', 'font',
    'border-left', 'border-right', 'border-top', 'border-bottom', 'padding-inline', 'padding-block',
    'margin-inline', 'margin-block']) {
    if (source.getPropertyValue(key).includes('var(')) properties.add(key)
  }
  for (const key of properties) {
    const variable = /^--[\w-]+$/.test(key)
    if (!variable && !appearance.test(key) && !spacing.test(key) && !border.test(key) && !size.test(key)) continue
    const value = source.getPropertyValue(key)
    if (!value || /[{};\\]|(?:url|image-set|attr)\s*\(/i.test(value)) continue
    // Keep document variables separate from the editor's own --ophx-* controls.
    const local = value.replace(/var\(\s*--/gi, 'var(' + prefix)
    target.setProperty(variable ? prefix + key.slice(2) : key, local)
  }
  return target.cssText
}

/** Apply document formatting inside this editor only. Keep the archive CSS intact. */
export function mountDocumentPreview(surface: HTMLElement) {
  const doc = surface.ownerDocument
  const root = surface.getRootNode()
  const style = doc.createElement('style')
  const id = String(++nextPreview)
  surface.dataset.ophxPreview = id
  style.dataset.ophxPreviewStyle = id
  const scope = `.ophx-editor-surface[data-ophx-preview="${id}"]`
  const container = 'host' in root ? root : doc.head
  const toc = doc.createElement('style')
  toc.dataset.ophxTocStyle = id
  container.appendChild(style)
  container.appendChild(toc)
  return {
    // Only accept rules generated from escaped link targets and labels.
    updateToc(rules: string[]) {
      const css = rules.map(rule => scope + ' ' + rule).join('\n')
      if (toc.textContent !== css) toc.textContent = css
    },
    update(css: string) {
      style.textContent = ''
      const Sheet = doc.defaultView?.CSSStyleSheet
      if (!css || !Sheet?.prototype.replaceSync) return
      const sheet = new Sheet()
      sheet.replaceSync(upgradeGlossaryStyles(css))
      const rules: string[] = []
      let hasBodyFont = false
      const target = doc.createElement('span').style
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule.type !== 1) continue
        const { selectorText, style: declarations } = rule as CSSStyleRule
        const selectors = scopedSelectors(selectorText, scope)
        if (!selectors.length) continue
        if (selectors.includes(scope) && (declarations.fontSize || declarations.fontFamily)) hasBodyFont = true
        const values = previewDeclarations(declarations, target, `--doc-${id}-`)
        if (values) rules.push(selectors.join(',') + '{' + values + '}')
        const display = declarations.getPropertyValue('display').trim().toLowerCase()
        if (['none', 'block', 'revert', 'initial', 'unset'].includes(display)) {
          const priority = declarations.getPropertyPriority('display') ? ' !important' : ''
          const targets = selectors.map(selector => selector + tocTarget)
          rules.push(targets.join(',') + '{display:' + display + priority + '}')
        }
      }
      // A standalone sheet with its own body typography expects browser defaults
      // for unspecified heading sizes and paragraph spacing, not the editor theme.
      if (hasBodyFont) {
        rules.unshift(
          scope + '{line-height:normal}',
          scope + ' :is(h1,h2,h3,h4,h5,h6){font:revert;color:inherit;letter-spacing:inherit;margin:revert}',
          scope + ' p{margin:revert}',
          scope + ' :is(ul,ol){padding-inline-start:revert;--ophx-marker-gap:0.25em}',
        )
      }
      style.textContent = rules.join('\n')
    },
    destroy() {
      toc.remove()
      style.remove()
      delete surface.dataset.ophxPreview
    },
  }
}
