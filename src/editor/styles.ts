import stylesheet from './ophx.css?raw'

/** Text of the library stylesheet. Useful when the editor lives inside a shadow root. */
export const ophxStyles: string = stylesheet

export interface InstallOphxStylesOptions {
  /** Extra CSS appended after the library stylesheet (for example, custom label colours). */
  css?: string
  /** `nonce` for the fallback `<style>` element when constructable stylesheets are unavailable. */
  nonce?: string
}

interface InstalledStyles {
  dispose: () => void
}

const installed = new WeakMap<Document | ShadowRoot, InstalledStyles>()
// A constructed stylesheet can only be adopted inside the document that created it.
const baseSheets = new WeakMap<Document, CSSStyleSheet>()

/**
 * Installs the library stylesheet into a document or a shadow root. Idempotent: a repeated call for
 * the same root returns the same disposer. Does not depend on bundler-specific `?inline` support.
 */
export function installOphxStyles(
  root: Document | ShadowRoot,
  options: InstallOphxStylesOptions = {},
): () => void {
  const existing = installed.get(root)
  if (existing) return existing.dispose

  const sheets: CSSStyleSheet[] = []
  const nodes: HTMLStyleElement[] = []

  const doc = 'head' in root ? root : root.ownerDocument
  const Sheet = doc.defaultView?.CSSStyleSheet
  if (Sheet?.prototype.replaceSync && 'adoptedStyleSheets' in root) {
    let baseSheet = baseSheets.get(doc)
    if (!baseSheet) {
      baseSheet = new Sheet()
      baseSheets.set(doc, baseSheet)
      baseSheet.replaceSync(ophxStyles)
    }
    sheets.push(baseSheet)
    if (options.css) {
      const extra = new Sheet()
      extra.replaceSync(options.css)
      sheets.push(extra)
    }
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, ...sheets]
  } else {
    const style = doc.createElement('style')
    style.setAttribute('data-ophx', '')
    if (options.nonce) style.nonce = options.nonce
    style.textContent = options.css ? `${ophxStyles}\n${options.css}` : ophxStyles
    const container: ParentNode = 'head' in root ? root.head : root
    container.append(style)
    nodes.push(style)
  }

  const dispose = () => {
    if (installed.get(root)?.dispose !== dispose) return
    if (sheets.length) {
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter((sheet) => !sheets.includes(sheet))
    }
    for (const node of nodes) node.remove()
    installed.delete(root)
  }

  installed.set(root, { dispose })
  return dispose
}
