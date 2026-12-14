import { Extension, Mark } from '@tiptap/core'
import { Code } from '@tiptap/extension-code'
import { CodeBlock } from '@tiptap/extension-code-block'

// Keep code inside surrounding emphasis, insertions and deletions.
export const OphxCode = Code.extend({
  priority: 90,
  excludes: 'code',
  addAttributes() {
    return { class: { default: null } }
  },
})

export const OphxCodeBlock = CodeBlock.extend({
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
