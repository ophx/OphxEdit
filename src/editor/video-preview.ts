import type { NodeViewRenderer } from '@tiptap/core'
import type { OphxDocument } from './ophx-archive.js'

const mediaTypes: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', ogg: 'video/ogg',
  mov: 'video/quicktime', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif',
}

/** Only the NodeView uses temporary URLs. ProseMirror and the serializer keep archive references. */
export class VideoPreview {
  private assets: OphxDocument['assets'] = {}
  private urls = new Map<string, string>()
  private views = new Set<() => void>()

  private resolve(ref: string): string {
    if (!ref || /^(?:https?:|blob:|data:)/i.test(ref) || typeof URL.createObjectURL !== 'function') return ref
    let name: string
    try {
      name = decodeURIComponent(ref)
    } catch {
      return ref
    }
    if (!Object.hasOwn(this.assets, name)) return ref
    const cached = this.urls.get(name)
    if (cached) return cached
    const type = mediaTypes[name.split('.').pop()!.toLowerCase()] ?? ''
    const url = URL.createObjectURL(new Blob([this.assets[name] as BlobPart], { type }))
    this.urls.set(name, url)
    return url
  }

  readonly render: NodeViewRenderer = ({ node, HTMLAttributes, view }) => {
    const doc = view.dom.ownerDocument
    const dom = doc.createElement('video')
    for (const [key, value] of Object.entries(HTMLAttributes)) {
      if (key !== 'src' && key !== 'poster') dom.setAttribute(key, String(value))
    }
    const refresh = () => {
      if (node.attrs.poster) dom.poster = this.resolve(node.attrs.poster)
      if (node.attrs.src) dom.src = this.resolve(node.attrs.src)
      dom.replaceChildren()
      node.forEach(child => {
        const source = doc.createElement('source')
        if (child.attrs.type) source.type = child.attrs.type
        if (child.attrs.src) source.src = this.resolve(child.attrs.src)
        dom.append(source)
      })
      if (dom.isConnected && node.childCount && !node.attrs.src) dom.load()
    }
    refresh()
    this.views.add(refresh)
    return { dom, destroy: () => { this.views.delete(refresh) } }
  }

  replace(assets: OphxDocument['assets'], setContent: () => void) {
    const previous = new Set(this.views)
    this.clear()
    this.assets = assets
    setContent()
    // ProseMirror may reuse the same node when only the underlying file bytes changed.
    for (const refresh of previous) if (this.views.has(refresh)) refresh()
  }

  clear() {
    for (const url of this.urls.values()) URL.revokeObjectURL(url)
    this.urls.clear()
    this.assets = {}
  }
}
