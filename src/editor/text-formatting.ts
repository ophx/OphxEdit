import { codeLanguage } from './code-language.js'
import { closeHistory } from '@tiptap/pm/history'
import { Extension, Mark, type Editor } from '@tiptap/core'
import { Code } from '@tiptap/extension-code'
import { canEditStructure } from './extensions.js'
import { CodeBlock, type CodeBlockOptions } from '@tiptap/extension-code-block'

export function canClearFormatting(editor: Editor): boolean {
  const { selection, doc } = editor.state
  if (selection.empty || !canEditStructure(editor)) return false
  return selection.ranges.some(({ $from, $to }) => {
    let found = false
    doc.nodesBetween($from.pos, $to.pos, node => {
      if (node.isInline && node.marks.length) found = true
      return !found
    })
    return found
  })
}

export function clearSelectedFormatting(editor: Editor): boolean {
  if (!canClearFormatting(editor)) return false
  return editor.chain()
    .command(({ tr }) => { closeHistory(tr); return true })
    .unsetAllMarks({ ignoreClearable: true }).setMeta('preventAutolink', true).run()
}

// Keep code inside surrounding emphasis, insertions and deletions.
export const OphxCode = Code.extend({
  priority: 90,
  excludes: 'code',
  addAttributes() {
    return { class: { default: null } }
  },
})

const codeIndent = '    '

function editCodeLines(editor: Editor, key: 'Tab' | 'Shift-Tab' | 'Enter') {
  const { selection, schema, tr } = editor.state
  const { $from, $to, empty } = selection
  if ($from.parent.type !== schema.nodes.codeBlock || !$from.sameParent($to) ||
      !canEditStructure(editor) || editor.view.composing) return false

  const text = $from.parent.textContent
  const before = text.slice(0, $from.parentOffset)
  const start = before.lastIndexOf('\n') + 1
  closeHistory(tr)
  if (key === 'Enter') {
    const indent = /^[ \t]*/.exec(before.slice(start))![0]
    tr.insertText('\n' + indent)
  } else if (key === 'Tab' && empty) {
    tr.insertText(codeIndent)
  } else {
    // At column zero the last line is outside the selection. Work backwards
    // so positions stay valid and ProseMirror maps both ends of the selection.
    const lines = text.slice(start, $to.parentOffset).split('\n')
    let pos = $to.pos
    for (let i = lines.length - 1; i >= 0; i--) {
      pos -= lines[i].length
      if (empty || pos < $to.pos) {
        if (key === 'Tab') tr.insertText(codeIndent, pos)
        else {
          const prefix = /^(?:\t| {1,4})/.exec(text.slice(pos - $from.start(), pos - $from.start() + 4))
          if (prefix) tr.delete(pos, pos + prefix[0].length)
        }
      }
      pos--
    }
  }
  if (tr.docChanged) editor.view.dispatch(tr.scrollIntoView())
  return true
}

export const OphxCodeBlock = CodeBlock.extend<CodeBlockOptions & { languageLabel?: string; unsetLabel?: string }>({
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: () => editCodeLines(this.editor, 'Tab'),
      'Shift-Tab': () => editCodeLines(this.editor, 'Shift-Tab'),
      Enter: () => editCodeLines(this.editor, 'Enter'),
      'Shift-Enter': () => editCodeLines(this.editor, 'Enter'),
      'Ctrl-Enter': () => canEditStructure(this.editor) && this.editor.commands.exitCode(),
    }
  },
  addNodeView() {
    const { languageLabel = 'Language', unsetLabel = languageLabel } = this.options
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
        input.hidden = true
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
      language: {
        default: this.options.defaultLanguage,
        rendered: false,
        parseHTML: element => codeLanguage(element.firstElementChild),
      },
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
