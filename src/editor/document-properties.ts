import type { Editor } from '@tiptap/core'
import type { OphxLocale } from './i18n.js'
import { canEditStructure } from './extensions.js'
import { OPHX_SPEC_VERSION, type OphxExportOptions } from './ophx-archive.js'

type Properties = Pick<OphxExportOptions, 'title' | 'filename' | 'specVersion' | 'metaXml' | 'styles' | 'activeStylesheet'>

// Metadata belongs to the archive, outside the editable HTML and clipboard.
export const documentProperties = new WeakMap<Editor, {
  read: () => Properties
  write: (patch: Pick<Properties, 'title' | 'metaXml' | 'styles' | 'activeStylesheet'>) => void
}>()

export function mountProperties(host: HTMLElement, editor: Editor, locale: OphxLocale, statistics: HTMLElement) {
  const source = documentProperties.get(editor)
  if (!source) {
    host.append(statistics)
    return () => {}
  }
  const doc = host.ownerDocument
  const t = locale.panel
  const root = editor.view.dom

  function field(label: string, value: string) {
    const wrapper = doc.createElement('label')
    wrapper.textContent = label
    const input = doc.createElement('input')
    input.value = value
    input.autocomplete = 'off'
    wrapper.append(input)
    return { wrapper, input }
  }

  function button(text: string) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.textContent = text
    return el
  }

  const render = () => {
    const { read, write } = source
    const data = read()
    const editable = canEditStructure(editor)
    const xml = new DOMParser().parseFromString(data.metaXml ?? '<metadata/>', 'application/xml')
    const metadata = xml.documentElement
    const entries = Array.from(metadata.children).filter(el =>
      el.localName === 'meta' && el.namespaceURI === metadata.namespaceURI)
    const title = field(t.documentTitle!, data.title ?? '')
    title.input.name = 'title'
    title.input.readOnly = !editable
    title.input.oninput = () => {
      if (editable && canEditStructure(editor)) write({ title: title.input.value })
    }
    const filename = doc.createElement('div')
    filename.textContent = t.filename + ' · ' + (data.filename ? data.filename.replace(/\.ophx$/i, '') + '.ophx' : '—')
    const version = doc.createElement('div')
    version.textContent = 'OPHX · ' + (data.specVersion === null ? t.legacy : data.specVersion ?? OPHX_SPEC_VERSION)
    const heading = doc.createElement('strong')
    heading.textContent = t.customProperties!
    host.replaceChildren(title.wrapper, filename, version, statistics, heading)

    function persist() {
      const declaration = data.metaXml?.match(/^<\?xml\s[^?]*\?>\s*/)?.[0] ?? ''
      write({ metaXml: declaration + new XMLSerializer().serializeToString(xml) })
    }

    function row(node?: Element) {
      const form = doc.createElement('form')
      const key = field(t.propertyKey!, node?.getAttribute('property') ?? '')
      const value = doc.createElement('textarea')
      value.rows = 2
      value.value = node?.textContent ?? ''
      value.setAttribute('aria-label', t.propertyValue!)
      value.placeholder = t.propertyValue!
      key.input.name = 'property'
      key.input.required = true
      const valid = () => {
        const name = key.input.value.trim()
        key.input.setCustomValidity(!name || name === 'label' ? t.invalidProperty! : '')
        return key.input.validity.valid
      }
      // Replacing textContent would discard embedded markup, comments or instructions.
      const readonly = !editable || !!node && Array.from(node.childNodes).some(child =>
        child.nodeType !== 3 && child.nodeType !== 4)
      key.input.readOnly = value.readOnly = readonly
      form.append(key.wrapper, value)
      form.onsubmit = event => {
        event.preventDefault()
        if (node || !canEditStructure(editor) || !valid()) return
        const added = xml.createElementNS(metadata.namespaceURI, 'meta')
        added.setAttribute('property', key.input.value.trim())
        added.textContent = value.value
        metadata.append(added)
        persist()
        render()
      }
      if (!readonly && node) {
        let original = key.input.value
        key.input.oninput = () => {
          if (!canEditStructure(editor)) return
          const next = valid() ? key.input.value.trim() : original
          if (node.getAttribute('property') === next) return
          node.setAttribute('property', next)
          persist()
        }
        key.input.onchange = () => {
          original = node.getAttribute('property') ?? ''
          key.input.value = original
          key.input.setCustomValidity('')
        }
        value.oninput = () => {
          if (!canEditStructure(editor)) return
          node.textContent = value.value
          persist()
        }
        const remove = button(t.deleteProperty!)
        remove.onclick = () => {
          if (!canEditStructure(editor)) return
          const id = node.getAttribute('id')
          if (id) {
            for (const entry of entries) {
              if (entry.getAttribute('property') === 'label' && entry.getAttribute('refines') === '#' + id) {
                entry.remove()
              }
            }
          }
          node.remove()
          persist()
          render()
        }
        form.append(remove)
      } else if (!node && editable) {
        key.input.oninput = valid
        const add = button(t.addProperty!)
        add.type = 'submit'
        form.append(add)
      }
      host.append(form)
    }

    for (const entry of entries) {
      if (entry.hasAttribute('property') && !entry.hasAttribute('refines') && entry.getAttribute('property') !== 'label') row(entry)
    }
    if (editable) row()
  }
  render()
  root.addEventListener('ophx:propertieschange', render)
  root.addEventListener('ophx:editablechange', render)
  return () => {
    root.removeEventListener('ophx:propertieschange', render)
    root.removeEventListener('ophx:editablechange', render)
  }
}
