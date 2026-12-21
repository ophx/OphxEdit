import { Extension, Mark } from '@tiptap/core'
import { Code } from '@tiptap/extension-code'
import { canEditStructure } from './extensions.js'
import { CodeBlock, type CodeBlockOptions } from '@tiptap/extension-code-block'

// Keep code inside surrounding emphasis, insertions and deletions.
export const OphxCode = Code.extend({
  priority: 90,
  excludes: 'code',
  addAttributes() {
    return { class: { default: null } }
  },
})

export const OphxCodeBlock = CodeBlock.extend<CodeBlockOptions & { languageLabel?: string; unsetLabel?: string }>({
  addNodeView() {
    const { languageLabel = 'Language', unsetLabel = 'Attribute not set' } = this.options
    return ({ node, view, editor, getPos }) => {
      const doc = view.dom.ownerDocument
      const dom = doc.createElement('pre')
      const code = doc.createElement('code')
      const control = doc.createElement('span')
      control.className = 'ophx-code-language'
      control.contentEditable = 'false'
      const button = doc.createElement('button')
      button.type = 'button'
      button.title = languageLabel
      const input = doc.createElement('input')
      input.placeholder = languageLabel
      input.setAttribute('aria-label', languageLabel)
      input.hidden = true
      control.append(button, input)
      dom.append(code, control)

      let language: string | null
      function render(value: string | null) {
        language = value
        code.className = value ? 'language-' + value : ''
        control.dataset.label = value || unsetLabel
        button.textContent = control.dataset.label
      }
      render(node.attrs.language)
      button.onmousedown = event => event.preventDefault()
      button.onclick = () => {
        if (!canEditStructure(editor)) return
        input.value = language ?? ''
        button.hidden = true
        input.hidden = false
        input.focus()
        input.select()
      }
      function finish(commit: boolean, focus: boolean) {
        if (input.hidden) return
        const value = input.value.trim() || null
        // OPHX stores the language as a single CSS class token.
        if (commit && value && /\s/.test(value)) {
          if (focus) {
            input.setAttribute('aria-invalid', 'true')
            input.select()
            return
          }
          commit = false
        }
        input.hidden = true
        input.removeAttribute('aria-invalid')
        button.hidden = false
        const pos = getPos()
        if (commit && value !== language && typeof pos === 'number' && canEditStructure(editor)) {
          view.dispatch(view.state.tr.setNodeAttribute(pos, 'language', value))
        }
        if (focus) view.focus()
      }
      input.onkeydown = event => {
        if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return
        event.preventDefault()
        event.stopPropagation()
        finish(event.key === 'Enter', true)
      }
      input.onblur = () => finish(true, false)
      return {
        dom, contentDOM: code,
        update(updated) {
          if (updated.type !== node.type) return false
          render(updated.attrs.language)
          return true
        },
        stopEvent: event => control.contains(event.target as Node),
        ignoreMutation: mutation => control.contains(mutation.target),
      }
    }
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      wrapped: {
        default: false,
        rendered: false,
        parseHTML: element => element.firstElementChild?.localName === 'code',
      },
    }
  },
  renderHTML({ node, HTMLAttributes }) {
    if (!node.attrs.wrapped && !node.attrs.language) return ['pre', HTMLAttributes, 0]
    const attrs = node.attrs.language ? { class: 'language-' + node.attrs.language } : {}
    return ['pre', HTMLAttributes, ['code', attrs, 0]]
  },
})

export const OphxAbbreviation = Mark.create({
  name: 'abbr',
  inclusive: false,
  addAttributes() {
    return { title: { default: null } }
  },
  parseHTML() {
    return [{ tag: 'abbr[title]' }]
  },
  addMarkView() {
    return ({ view, HTMLAttributes }) => {
      const doc = view.dom.ownerDocument
      const dom = doc.createElement('abbr')
      for (const [key, value] of Object.entries(HTMLAttributes)) {
        if (value != null) dom.setAttribute(key, value)
      }
      // Suppress a second, native tooltip without changing the saved abbr.
      const contentDOM = doc.createElement('span')
      contentDOM.title = ''
      dom.append(contentDOM)
      return { dom, contentDOM }
    }
  },
  renderHTML({ HTMLAttributes }) {
    return ['abbr', HTMLAttributes, 0]
  },
})

export const inlineTextMarks = ['sub', 'sup', 'small', 'q', 'cite'].map(tag => Mark.create({
  name: tag,
  excludes: tag === 'sub' || tag === 'sup' ? 'sub sup' : tag,
  parseHTML() {
    return [{ tag }]
  },
  renderHTML({ HTMLAttributes }) {
    return [tag, HTMLAttributes, 0]
  },
}))

export const TextSources = Extension.create({
  name: 'ophxTextSources',
  addGlobalAttributes() {
    return [
      { types: ['q', 'blockquote', 'ins', 'del'], attributes: { cite: { default: null } } },
      { types: ['ins', 'del'], attributes: { datetime: { default: null } } },
    ]
  },
})
