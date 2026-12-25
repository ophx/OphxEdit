import { isSupportedVersion } from './editor/ophx-archive.js'
import type { OphxEditor, OphxSetContentOptions } from './editor/ophx-editor.js'

export const STORAGE_KEY = 'ophx-editor-content'

// Prefer a pause in typing, but bound the amount of unsaved continuous input.
export function draftScheduler(save: () => void) {
  let pause: number | undefined
  let deadline: number | undefined
  function cancel() {
    window.clearTimeout(pause)
    window.clearTimeout(deadline)
    pause = deadline = undefined
  }
  function flush() {
    if (deadline === undefined) return
    cancel()
    save()
  }
  function schedule() {
    deadline ??= window.setTimeout(flush, 2000)
    window.clearTimeout(pause)
    pause = window.setTimeout(flush, 300)
  }
  return { schedule, flush, cancel, get pending() { return deadline !== undefined } }
}

interface Draft extends OphxSetContentOptions {
  html?: string
  templateId?: string | null
}

// Imported archive entries are immutable byte arrays. Encode once per file, not per keystroke.
const encoded = new WeakMap<Uint8Array, string>()
function encode(bytes: Uint8Array) {
  const cached = encoded.get(bytes)
  if (cached !== undefined) return cached
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  const value = btoa(binary)
  encoded.set(bytes, value)
  return value
}

export function storeDraft(draft: Draft & { html: string }) {
  const assets = Object.fromEntries(Object.entries(draft.assets ?? {}).map(([name, data]) => {
    if (data instanceof Blob) throw new Error('Expected imported archive bytes')
    const value = encode(data instanceof Uint8Array ? data : new Uint8Array(data))
    // Images already appear in the HTML as data URLs. Reference the bytes in the same snapshot.
    const index = draft.html.indexOf(';base64,' + value + '"')
    return [name, index < 0 ? value : [index + 8, value.length]]
  }))
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...draft, assets }))
}

function readAssets(html: string, assets: unknown) {
  if (!assets || typeof assets !== 'object' || Array.isArray(assets)) return undefined
  return Object.fromEntries(Object.entries(assets).map(([name, entry]) => {
    let value = entry
    if (Array.isArray(entry)) {
      const [start, size] = entry
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(size) ||
          start < 0 || size < 0 || start + size > html.length) throw new Error('Invalid asset reference')
      value = html.slice(start, start + size)
    }
    if (typeof value !== 'string') throw new Error('Invalid asset data')
    const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0))
    encoded.set(bytes, value)
    return [name, bytes]
  }))
}

export function readDraft(): Draft {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return {}
    if (!stored.startsWith('{')) return { html: stored }
    const { html, title, language, filename, styles, activeStylesheet, specVersion, metaXml, bodyContentEditable,
      assets, templateId, headingNumbering, captionStyle, figureStyle, glossaryStyle } = JSON.parse(stored)
    if (typeof html !== 'string') return {}
    const draft: Draft = {
      html,
      language: typeof language === 'string' ? language : undefined,
      title: typeof title === 'string' ? title : undefined,
      filename: typeof filename === 'string' && filename.trim() ? filename : undefined,
      templateId: templateId === null || typeof templateId === 'string' ? templateId : undefined,
      specVersion: specVersion === null || isSupportedVersion(specVersion) ? specVersion : undefined,
      metaXml: typeof metaXml === 'string' ? metaXml : undefined,
      bodyContentEditable: ['true', 'false'].includes(bodyContentEditable) ? bodyContentEditable : undefined,
      headingNumbering: ['', 'decimal', 'upper-roman'].includes(headingNumbering) ? headingNumbering : undefined,
      captionStyle: [null, 'ru-decimal', 'ru-upper-roman', 'en-decimal', 'en-upper-roman'].includes(captionStyle)
        ? captionStyle : undefined,
      figureStyle: [null, 'ru-decimal', 'ru-upper-roman', 'en-decimal', 'en-upper-roman'].includes(figureStyle)
        ? figureStyle : undefined,
      glossaryStyle: [null, 'ru-decimal', 'ru-upper-roman', 'en-decimal', 'en-upper-roman'].includes(glossaryStyle)
        ? glossaryStyle : undefined,
      assets: readAssets(html, assets),
    }
    if (!styles || typeof styles !== 'object' || Array.isArray(styles) ||
        !Object.keys(styles).length || !Object.entries(styles).every(([name, css]) =>
          /\.css$/i.test(name) && typeof css === 'string')) return draft
    if (activeStylesheet !== null && (typeof activeStylesheet !== 'string' ||
        !Object.hasOwn(styles, activeStylesheet))) return draft
    return { ...draft, styles, activeStylesheet }
  } catch {
    return {}
  }
}

// Older imports copied the body lock onto every top-level block. Explicit
// locks look identical, so only repair a uniformly locked body with consent.
export function recoverLockedBlocks(instance: OphxEditor, confirmRepair: () => boolean) {
  if (instance.mode !== 'edit') return
  const { state, view } = instance.editor
  const positions: number[] = []
  let hasUnlockedBlock = false
  state.doc.forEach((node, pos) => {
    if (node.type.name === 'ophxHgroup' || !('contenteditable' in node.attrs)) return
    if (node.attrs.contenteditable === 'false') positions.push(pos)
    else if (node.textContent || node.type.name === 'table') hasUnlockedBlock = true
  })
  if (!positions.length || hasUnlockedBlock || !confirmRepair()) return
  const tr = state.tr
  for (const pos of positions) tr.setNodeAttribute(pos, 'contenteditable', null)
  view.dispatch(tr)
}
