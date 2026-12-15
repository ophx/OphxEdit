import { headingCss } from './heading-numbering.js'
import css from './default-document.css?raw'

/** A fresh map for each document. Keep application and toolbar CSS out of the archive. */
export function defaultDocumentStyles() {
  return { 'default.css': css + headingCss }
}

let nextPreview = 0

/** Preview document typography only. Never mount raw archive CSS in the host page. */
export function mountDocumentPreview(surface: HTMLElement) {
  const doc = surface.ownerDocument
  const root = surface.getRootNode()
  const style = doc.createElement('style')
  const id = String(++nextPreview)
  surface.dataset.ophxPreview = id
  style.dataset.ophxPreviewStyle = id
  const scope = `[data-ophx-preview="${id}"]`
  const container = 'host' in root ? root : doc.head
  container.appendChild(style)
  return {
    update(css: string) {
      style.textContent = ''
      const Sheet = doc.defaultView?.CSSStyleSheet
      if (!css || !Sheet?.prototype.replaceSync) return
      const sheet = new Sheet()
      sheet.replaceSync(css)
      const rules: string[] = []
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule.type !== 1) continue
        const { selectorText, style: declarations } = rule as CSSStyleRule
        const selectors = selectorText.split(',').map(part => part.trim())
          .filter(part => /^[\w.*#-]+(?:[ >]+[\w.*#-]+)*$/.test(part))
          .map(part => /^body\b/.test(part) ? part.replace(/^body\b/, scope) : scope + ' ' + part)
        if (!selectors.length) continue
        const values: string[] = []
        for (const key of Array.from(declarations)) {
          if (!/^(color|background-color|font(-family|-size|-style|-weight)?|line-height|letter-spacing|text-(align|decoration|indent|transform))$/.test(key)) continue
          values.push(key + ':' + declarations.getPropertyValue(key))
        }
        if (values.length) rules.push(selectors.join(',') + '{' + values.join(';') + '}')
      }
      style.textContent = rules.join('\n')
    },
    destroy() {
      style.remove()
      delete surface.dataset.ophxPreview
    },
  }
}
