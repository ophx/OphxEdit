import { parseCaptionContent } from './caption-numbering.js'
import { blockDecorations } from './block-decorations.js'
import { isParagraphEdit } from './paragraph-edit.js'
import { cleanPastedProse, guardBlankLine, guardSpaces, joinProseSpaces, emptyParagraphCleanup, skipBlankPaste } from './prose-spacing.js'
import { isTocSection } from './toc.js'
import { navigationKey, preserveHeadingPosition } from './navigation.js'
import { headingNumbers } from './heading-numbering.js'
import { sectionFlagAttribute } from './section-attributes.js'
import { Extension, InputRule, Mark, Node, nodeInputRule, textInputRule, type Editor } from '@tiptap/core'
import { Heading, type HeadingOptions } from '@tiptap/extension-heading'
import { Image, type ImageOptions } from '@tiptap/extension-image'
import { BulletList } from '@tiptap/extension-bullet-list'
import { GapCursor } from '@tiptap/pm/gapcursor'
import { Plugin, PluginKey, Selection, TextSelection } from '@tiptap/pm/state'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import type { Step } from '@tiptap/pm/transform'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { format, ophxEnLocale, type OphxLocale } from './i18n.js'

type OphxExtensionLabels = OphxLocale['extensions']

export const Label = Mark.create({
  name: 'label',
  inclusive: false,
  addAttributes() {
    return {
      label: {
        default: 'highlight',
        parseHTML: (element: HTMLElement) => element.dataset.label ?? 'highlight',
        renderHTML: (attributes: { label?: string }) => ({ 'data-label': attributes.label }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'mark[data-label]' }, { tag: 'mark' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['mark', HTMLAttributes, 0]
  },
})

function fieldAttributes() {
  return {
    fieldId: {
      default: '',
      parseHTML: (element: HTMLElement) => element.getAttribute('data-ophx-field') ?? '',
      renderHTML: (attributes: { fieldId?: string }) => ({ 'data-ophx-field': attributes.fieldId ?? '' }),
    },
    fieldLabel: {
      default: null,
      parseHTML: (element: HTMLElement) => element.getAttribute('data-ophx-label'),
      renderHTML: (attributes: { fieldLabel?: string | null }) =>
        attributes.fieldLabel ? { 'data-ophx-label': attributes.fieldLabel } : {},
    },
    required: {
      default: false,
      parseHTML: (element: HTMLElement) => element.getAttribute('data-ophx-required') === 'true',
      renderHTML: (attributes: { required?: boolean }) =>
        attributes.required ? { 'data-ophx-required': 'true' } : {},
    },
  }
}

const FIELD_ID_PATTERN = /^[A-Za-z0-9._-]+$/

const IMAGE_WIDTH_MIN = 50
const IMAGE_WIDTH_MAX = 1200
type ImageAlignment = 'left' | 'center' | 'right'

function parseImageWidth(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null
  const width = Number(value)
  return Number.isInteger(width) && width >= IMAGE_WIDTH_MIN && width <= IMAGE_WIDTH_MAX ? width : null
}

const imageSourceName = {
  default: null,
  parseHTML: (element: HTMLElement) => element.getAttribute('data-ophx-source'),
  renderHTML: (attributes: { sourceName?: string | null }) =>
    attributes.sourceName ? { 'data-ophx-source': attributes.sourceName } : {},
}

// The enclosing text block determines the image role on import, regardless of pixel size.
export const OphxInlineImage = Node.create({
  name: 'inlineImage',
  selectable: false,
  inline: true,
  group: 'inline',
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      title: { default: null },
      width: { default: null },
      height: { default: null },
      sourceName: imageSourceName,
    }
  },
  parseHTML() {
    return [{
      tag: 'img[src]',
      // Clipboard parsing may inherit a paragraph context even for a top-level image.
      getAttrs: element => {
        const parent = element.closest('p,h1,h2,h3,h4,h5,h6,figcaption,dt,dd,dthd,ddhd,caption,figure')
        return parent && parent.localName !== 'figure' ? {} : false
      },
      priority: 80,
    }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['img', HTMLAttributes]
  },
})

/** Image node with portable width and alignment attributes. */
export const OphxImage = Image.extend<ImageOptions & { labels: OphxExtensionLabels }>({
  addOptions() {
    return {
      ...this.parent?.(),
      labels: { ...ophxEnLocale.extensions },
    } as ImageOptions & { labels: OphxExtensionLabels }
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      sourceName: imageSourceName,
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => parseImageWidth(element.getAttribute('width')),
        renderHTML: (attributes: { width?: number | null }) => {
          const width = attributes.width
          return Number.isInteger(width) && Number(width) >= IMAGE_WIDTH_MIN && Number(width) <= IMAGE_WIDTH_MAX
            ? { width: String(width) }
            : {}
        },
      },
      alignment: {
        default: 'left' as ImageAlignment,
        parseHTML: (element: HTMLElement): ImageAlignment => {
          const value = element.getAttribute('data-ophx-align')
          return value === 'center' || value === 'right' ? value : 'left'
        },
        renderHTML: (attributes: { alignment?: ImageAlignment }) => ({
          'data-ophx-align': attributes.alignment === 'center' || attributes.alignment === 'right'
            ? attributes.alignment
            : 'left',
        }),
      },
    }
  },
  addNodeView() {
    const labels = this.options.labels
    return ({ node, getPos, editor }) => {
      let currentNode = node
      let dragStartX = 0
      let dragStartWidth = 0
      let lastWidth = 0

      const wrapper = document.createElement('div')
      wrapper.className = 'ophx-image-node'
      wrapper.contentEditable = 'false'

      const image = document.createElement('img')
      const resizeHandle = document.createElement('button')
      resizeHandle.type = 'button'
      resizeHandle.className = 'ophx-image-node__resize-handle'
      resizeHandle.setAttribute('role', 'slider')
      resizeHandle.setAttribute('aria-label', labels.imageResize)
      resizeHandle.setAttribute('aria-valuemin', String(IMAGE_WIDTH_MIN))
      resizeHandle.setAttribute('aria-valuemax', String(IMAGE_WIDTH_MAX))
      resizeHandle.title = labels.imageResizeHint
      resizeHandle.innerHTML = '<svg viewBox="0 0 12 28" aria-hidden="true"><path d="M4 3v22M8 3v22"/></svg>'
      wrapper.append(image, resizeHandle)

      const renderNode = () => {
        const src = String(currentNode.attrs.src ?? '')
        if (image.getAttribute('src') !== src) image.setAttribute('src', src)
        image.alt = currentNode.attrs.alt ?? ''
        if (currentNode.attrs.title) image.title = currentNode.attrs.title
        else image.removeAttribute('title')
        if (currentNode.attrs.width) image.width = Number(currentNode.attrs.width)
        else image.removeAttribute('width')
        if (currentNode.attrs.height) image.setAttribute('height', String(currentNode.attrs.height))
        else image.removeAttribute('height')
        const displayedWidth = Number(currentNode.attrs.width) || Math.round(image.getBoundingClientRect().width)
        resizeHandle.setAttribute('aria-valuenow', String(displayedWidth))
        resizeHandle.setAttribute('aria-valuetext', format(labels.pixels, { width: displayedWidth }))
        wrapper.dataset.ophxAlign = currentNode.attrs.alignment ?? 'left'
      }

      const updateWidth = (width: number) => {
        if (!canEditStructure(editor)) return
        const position = typeof getPos === 'function' ? getPos() : undefined
        if (typeof position !== 'number') return
        const existing = editor.state.doc.nodeAt(position)
        if (!existing || existing.type.name !== 'image') return
        const editorStyle = getComputedStyle(editor.view.dom)
        const horizontalPadding = Number.parseFloat(editorStyle.paddingLeft) + Number.parseFloat(editorStyle.paddingRight)
        const availableWidth = Math.max(IMAGE_WIDTH_MIN, editor.view.dom.clientWidth - horizontalPadding)
        const constrainedWidth = Math.min(width, IMAGE_WIDTH_MAX, Math.floor(availableWidth))
        editor.view.dispatch(editor.state.tr.setNodeMarkup(position, undefined, { ...existing.attrs, width: constrainedWidth }))
      }

      const onPointerMove = (event: PointerEvent) => {
        if (!resizeHandle.hasPointerCapture(event.pointerId)) return
        const width = Math.max(50, Math.round((dragStartWidth + event.clientX - dragStartX) / 5) * 5)
        if (width === lastWidth) return
        lastWidth = width
        updateWidth(width)
      }
      const stopDragging = (event: PointerEvent) => {
        if (resizeHandle.hasPointerCapture(event.pointerId)) resizeHandle.releasePointerCapture(event.pointerId)
      }
      resizeHandle.addEventListener('pointerdown', (event) => {
        if (!canEditStructure(editor)) return
        event.preventDefault()
        event.stopPropagation()
        dragStartX = event.clientX
        dragStartWidth = image.getBoundingClientRect().width
        lastWidth = Math.round(dragStartWidth)
        resizeHandle.setPointerCapture(event.pointerId)
      })
      resizeHandle.addEventListener('pointermove', onPointerMove)
      resizeHandle.addEventListener('pointerup', stopDragging)
      resizeHandle.addEventListener('pointercancel', stopDragging)
      resizeHandle.addEventListener('keydown', (event) => {
        if (!canEditStructure(editor)) return
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const currentWidth = Number(currentNode.attrs.width) || Math.round(image.getBoundingClientRect().width)
        const delta = event.key === 'ArrowRight' ? 10 : -10
        updateWidth(Math.max(IMAGE_WIDTH_MIN, currentWidth + delta))
      })
      image.addEventListener('load', () => {
        if (currentNode.attrs.width) return
        const width = Math.round(image.getBoundingClientRect().width)
        resizeHandle.setAttribute('aria-valuenow', String(width))
        resizeHandle.setAttribute('aria-valuetext', format(labels.pixels, { width }))
      })
      renderNode()

      return {
        dom: wrapper,
        update(updatedNode) {
          if (updatedNode.type !== currentNode.type) return false
          currentNode = updatedNode
          renderNode()
          return true
        },
        stopEvent(event) {
          return resizeHandle.contains(event.target as globalThis.Node)
        },
        ignoreMutation() {
          return true
        },
      }
    }
  },
})

/** Inline template field: its textual value stays editable inside the editor. */
export const OphxInlineField = Node.create({
  name: 'ophxInlineField',
  priority: 1000,
  group: 'inline',
  inline: true,
  content: 'text*',
  defining: true,
  addAttributes: fieldAttributes,
  parseHTML() {
    return [{ tag: 'span.ophx-field[contenteditable="true"][data-ophx-field]', priority: 1000 }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', { ...HTMLAttributes, class: 'ophx-field', contenteditable: 'true' }, 0]
  },
})

/** Block template field, accepting the v2 <p> and <div> wrapper forms. */
export const OphxBlockField = Node.create({
  name: 'ophxBlockField',
  priority: 1000,
  group: 'block',
  content: 'text*',
  defining: true,
  addAttributes() {
    return {
      ...fieldAttributes(),
      tagName: {
        default: 'div',
        parseHTML: (element: HTMLElement) => element.tagName.toLowerCase(),
        renderHTML: () => ({}),
      },
    }
  },
  parseHTML() {
    return [
      { tag: 'p.ophx-field[contenteditable="true"][data-ophx-field]', priority: 1000 },
      { tag: 'div.ophx-field[contenteditable="true"][data-ophx-field]', priority: 1000 },
    ]
  },
  renderHTML({ node, HTMLAttributes }) {
    const tagName = node.attrs.tagName === 'p' ? 'p' : 'div'
    return [tagName, { ...HTMLAttributes, class: 'ophx-field', contenteditable: 'true' }, 0]
  },
})

/** Preserves a readonly inline span while allowing editable field descendants. */
export const OphxReadonlyInline = Mark.create({
  name: 'ophxReadonlyInline',
  inclusive: false,
  addAttributes() {
    return {
      className: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('class'),
        renderHTML: (attributes: { className?: string | null }) =>
          attributes.className ? { class: attributes.className } : {},
      },
    }
  },
  parseHTML() {
    return [{ tag: 'span[contenteditable="false"]', priority: 100 }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', { ...HTMLAttributes, contenteditable: 'false' }, 0]
  },
})

/** A readonly block container can still contain nested editable template fields. */
export const OphxReadonlyBlock = Node.create({
  name: 'ophxReadonlyBlock',
  priority: 1000,
  group: 'block',
  content: 'block*',
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('id'),
        renderHTML: (attributes: { id?: string | null }) => attributes.id ? { id: attributes.id } : {},
      },
      className: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('class'),
        renderHTML: (attributes: { className?: string | null }) =>
          attributes.className ? { class: attributes.className } : {},
      },
      title: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('title'),
        renderHTML: (attributes: { title?: string | null }) => attributes.title ? { title: attributes.title } : {},
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[contenteditable="false"]', priority: 1000 }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, contenteditable: 'false' }, 0]
  },
})

/** Leaf node for <source> children inside <video>, keeping src and type in order. */
export const OphxVideoSource = Node.create({
  name: 'ophxVideoSource',
  atom: true,
  inline: false,
  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('src'),
        renderHTML: (attributes: { src?: string | null }) => (attributes.src ? { src: attributes.src } : {}),
      },
      type: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('type'),
        renderHTML: (attributes: { type?: string | null }) => (attributes.type ? { type: attributes.type } : {}),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'source' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['source', HTMLAttributes]
  },
})

/** Block media node for <video>, accepting either a src attribute or <source> children. */
export const OphxVideo = Node.create({
  name: 'ophxVideo',
  group: 'block',
  content: 'ophxVideoSource*',
  defining: true,
  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('src'),
        renderHTML: (attributes: { src?: string | null }) => (attributes.src ? { src: attributes.src } : {}),
      },
      poster: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('poster'),
        renderHTML: (attributes: { poster?: string | null }) => (attributes.poster ? { poster: attributes.poster } : {}),
      },
      controls: {
        default: false,
        parseHTML: (element: HTMLElement) => element.hasAttribute('controls'),
        renderHTML: (attributes: { controls?: boolean }) => (attributes.controls ? { controls: '' } : {}),
      },
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('width'),
        renderHTML: (attributes: { width?: string | null }) => (attributes.width ? { width: attributes.width } : {}),
      },
      height: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('height'),
        renderHTML: (attributes: { height?: string | null }) => (attributes.height ? { height: attributes.height } : {}),
      },
      preload: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('preload'),
        renderHTML: (attributes: { preload?: string | null }) => (attributes.preload ? { preload: attributes.preload } : {}),
      },
      loop: {
        default: false,
        parseHTML: (element: HTMLElement) => element.hasAttribute('loop'),
        renderHTML: (attributes: { loop?: boolean }) => (attributes.loop ? { loop: '' } : {}),
      },
      muted: {
        default: false,
        parseHTML: (element: HTMLElement) => element.hasAttribute('muted'),
        renderHTML: (attributes: { muted?: boolean }) => (attributes.muted ? { muted: '' } : {}),
      },
      autoplay: {
        default: false,
        parseHTML: (element: HTMLElement) => element.hasAttribute('autoplay'),
        renderHTML: (attributes: { autoplay?: boolean }) => (attributes.autoplay ? { autoplay: '' } : {}),
      },
      playsinline: {
        default: false,
        parseHTML: (element: HTMLElement) => element.hasAttribute('playsinline'),
        renderHTML: (attributes: { playsinline?: boolean }) => (attributes.playsinline ? { playsinline: '' } : {}),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'video' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['video', HTMLAttributes, 0]
  },
})

/** <figure> wrapper for media with an optional <figcaption>. */
export const OphxFigure = Node.create({
  name: 'ophxFigure',
  group: 'block',
  content: 'block*',
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      id: { default: null },
      'data-align': { default: null },
    }
  },
  parseHTML() {
    return [{ tag: 'figure' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['figure', HTMLAttributes, 0]
  },
})

/** <figcaption> caption with inline content. */
export const OphxFigcaption = Node.create({
  name: 'ophxFigcaption',
  addNodeView: () => ({ view }) => {
    const doc = view.dom.ownerDocument
    const dom = doc.createElement('figcaption')
    const contentDOM = dom.appendChild(doc.createElement('span'))
    contentDOM.className = 'ophx-figure-caption-text'
    return { dom, contentDOM }
  },
  addKeyboardShortcuts() {
    return { Enter: () => this.editor.isActive(this.name) }
  },
  group: 'block',
  content: 'inline*',
  parseHTML() {
    return [{ tag: 'figcaption', getContent: parseCaptionContent }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['figcaption', HTMLAttributes, 0]
  },
})

/** <section> block container. */
export const OphxSection = Node.create<{ placeholder: string }>({
  name: 'ophxSection',
  group: 'block',
  content: 'block*',
  defining: true,
  isolating: true,
  addOptions: () => ({ placeholder: '' }),
  addProseMirrorPlugins() {
    const { editor, options } = this
    return [new Plugin({
      // ProseMirror can place a gap cursor here independently of the mouse handler.
      appendTransaction(_, __, state) {
        const { selection, doc } = state
        if (!(selection instanceof GapCursor) || selection.from !== 0) return null
        const section = doc.firstChild
        if (section?.type.name !== 'ophxSection' && section?.type.name !== 'ophxHgroup') return null
        const caret = Selection.findFrom(doc.resolve(1), 1, true)
        if (caret && caret.from < section.nodeSize - 1) return state.tr.setSelection(caret)
        if (!canEditStructure(editor)) return null
        const tr = state.tr.insert(1, state.schema.nodes.paragraph.create())
        return tr.setSelection(TextSelection.create(tr.doc, 2))
      },
      props: {
        decorations({ doc, selection }) {
          const { $from } = selection
          if ($from.depth < 2 || $from.parent.type !== doc.type.schema.nodes.paragraph ||
              $from.parent.content.size || !selection.empty) return null
          const section = $from.node(-1)
          if (section.type.name !== 'ophxSection' || section.childCount !== 1 || !canEditStructure(editor)) return null
          return DecorationSet.create(doc, [Decoration.node($from.before(), $from.after(), {
            class: 'is-empty', 'data-placeholder': options.placeholder,
          })])
        },
      },
    })]
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { selection, schema, tr } = this.editor.state
        const { $from } = selection
        if (!selection.empty || $from.parent.type !== schema.nodes.heading ||
            !isTocSection($from.node(-1)) || !canEditStructure(this.editor)) return false
        const after = $from.after(-1)
        if (tr.doc.nodeAt(after)?.type !== schema.nodes.paragraph) tr.insert(after, schema.nodes.paragraph.create())
        this.editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView())
        return true
      },
    }
  },
  addAttributes() {
    return {
      autonumbers: sectionFlagAttribute('autonumbers', 'autonumbers'),
      includeToc: sectionFlagAttribute('includeToc', 'include-toc'),
      pageOrientation: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('page-orientation'),
        renderHTML: attrs => attrs.pageOrientation ? { 'page-orientation': attrs.pageOrientation } : {},
      },
      dataType: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-type'),
        renderHTML: (attributes: { dataType?: string | null }) =>
          attributes.dataType ? { 'data-type': attributes.dataType } : {},
      },
    }
  },
  parseHTML() {
    return [{ tag: 'section' }, { tag: 'nav[data-type="toc"]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['section', HTMLAttributes, 0]
  },
})


/** <ins> semantic "inserted" inline mark. */
export const OphxIns = Mark.create({
  name: 'ins',
  addKeyboardShortcuts() {
    // Match the toolbar when reopening an OPHX 0.4.7 underline.
    return {
      'Mod-u': () => canEditStructure(this.editor) && this.editor.isActive('ins') &&
        this.editor.commands.unsetMark('ins'),
    }
  },
  parseHTML() {
    return [{ tag: 'ins' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['ins', HTMLAttributes, 0]
  },
})

/** Strikethrough mark serialized as <s>; does not consume <del>. */
export const OphxStrike = Mark.create({
  name: 'strike',
  addCommands() {
    return {
      setStrike: () => ({ commands }) => commands.setMark('strike'),
      toggleStrike: () => ({ commands, editor }) =>
        editor.isActive('del') ? commands.unsetMark('del') : commands.toggleMark('strike'),
      unsetStrike: () => ({ commands }) => commands.unsetMark('strike'),
    }
  },
  parseHTML() {
    return [
      { tag: 's' },
      { tag: 'strike' },
      { style: 'text-decoration: line-through' },
      { style: 'text-decoration-line: line-through' },
    ]
  },
  renderHTML({ HTMLAttributes }) {
    return ['s', HTMLAttributes, 0]
  },
  addKeyboardShortcuts() {
    return { 'Mod-Shift-s': () => this.editor.commands.toggleStrike() }
  },
})

/** Semantic <del> "deleted" mark, serialized as <del> (separate from <s>). */
export const OphxDelete = Mark.create({
  name: 'del',
  addKeyboardShortcuts() {
    return {
      'Mod-d': () => {
        if (!canEditStructure(this.editor) || this.editor.isActive('codeBlock')) return false
        if (this.editor.isActive('strike')) return this.editor.commands.unsetMark('strike')
        return this.editor.commands.toggleMark('del')
      },
    }
  },
  parseHTML() {
    return [{ tag: 'del' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['del', HTMLAttributes, 0]
  },
})

/** <input type="checkbox"> inline leaf used by checklist items. */
export const OphxCheckbox = Node.create({
  name: 'ophxCheckbox',
  inline: true,
  group: 'inline',
  atom: true,
  selectable: false,
  addNodeView() {
    return ({ editor, node, getPos, view }) => {
      const input = view.dom.ownerDocument.createElement('input')
      input.type = 'checkbox'
      input.checked = node.attrs.checked
      input.addEventListener('mousedown', event => event.preventDefault())
      input.addEventListener('change', () => {
        const pos = getPos()
        if (typeof pos !== 'number' || !canEditStructure(editor)) {
          input.checked = node.attrs.checked
          return
        }
        editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'checked', input.checked))
      })
      return { dom: input, stopEvent: () => true }
    }
  },
  addAttributes() {
    return {
      checked: {
        default: false,
        parseHTML: (element: HTMLElement) => element.hasAttribute('checked'),
        renderHTML: (attributes: { checked?: boolean }) => (attributes.checked ? { checked: '' } : {}),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'input[type="checkbox"]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['input', { ...HTMLAttributes, type: 'checkbox' }]
  },
})

/** <ul data-type="checklist"> checklist list. */
export const OphxChecklist = Node.create({
  name: 'ophxChecklist',
  group: 'block',
  content: 'ophxChecklistItem+',
  defining: true,
  parseHTML() {
    return [{ tag: 'ul[data-type="checklist"]', priority: 1000 }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['ul', { ...HTMLAttributes, 'data-type': 'checklist' }, 0]
  },
})

function indentTask(editor: Editor, outdent: boolean) {
  const { $from, $to } = editor.state.selection
  const item = editor.schema.nodes.ophxChecklistItem
  if (!canEditStructure(editor) || $from.depth < 3 || $from.node(-1).type !== item ||
      $to.depth < 3 || $to.start(-2) !== $from.start(-2)) return false
  // Leave navigation inside table cells to the table keymap.
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.spec.tableRole) return false
  }
  if (!outdent) return editor.commands.sinkListItem(item)
  return $from.node(-3).type === item && editor.commands.liftListItem(item)
}

function deleteTaskBoundary(editor: Editor, backwards: boolean) {
  const { selection, schema, tr } = editor.state
  const { $from } = selection
  const item = schema.nodes.ophxChecklistItem
  const box = schema.nodes.ophxCheckbox
  if (!canEditStructure(editor) || !selection.empty || $from.depth < 3 || $from.node(-1).type !== item ||
      $from.index(-1) !== 0 || $from.parent.firstChild?.type !== box) return false
  // The checkbox belongs to the task. Never delete just the marker.
  if (!backwards && !$from.parentOffset) return editor.commands.setTextSelection($from.pos + 1)
  if (backwards ? $from.parentOffset > 1 : $from.parentOffset !== $from.parent.content.size) return false
  const list = $from.node(-2)
  const index = $from.index(-2)
  if (backwards && !index) {
    if ($from.node(-3).type === item) return editor.commands.liftListItem(item)
    return editor.chain().deleteRange({ from: $from.start(), to: $from.start() + 1 }).liftListItem(item).run()
  }
  if (!backwards && index === list.childCount - 1) return false
  const left = list.child(backwards ? index - 1 : index)
  const right = list.child(backwards ? index : index + 1)
  // Never flatten a nested list or remove a second paragraph by joining tasks.
  if (left.childCount !== 1 || right.childCount !== 1 ||
      left.firstChild?.firstChild?.type !== box || right.firstChild?.firstChild?.type !== box) return backwards
  const boundary = backwards ? $from.before(-1) : $from.after(-1)
  // Join across the two paragraph/item boundaries and the second marker.
  const start = boundary - 2
  if (left.firstChild.content.size === 1) {
    // Removing an empty task above a completed one must not reset its state.
    tr.delete(boundary - left.nodeSize, boundary)
  } else {
    tr.delete(start, boundary + 2 + right.firstChild.firstChild.nodeSize)
  }
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, start)).scrollIntoView())
  return true
}

/** <li> checklist item, only valid inside a checklist ul. */
export const OphxChecklistItem = Node.create({
  name: 'ophxChecklistItem',
  content: 'block+',
  defining: true,
  addKeyboardShortcuts() {
    return {
      Tab: () => indentTask(this.editor, false),
      'Shift-Tab': () => indentTask(this.editor, true),
      Backspace: () => deleteTaskBoundary(this.editor, true),
      Delete: () => deleteTaskBoundary(this.editor, false),
      Enter: () => {
        const editor = this.editor
        const { $from, $to } = editor.state.selection
        if (!canEditStructure(editor) || !$from.sameParent($to) || $from.depth < 2 ||
            $from.node(-1).type !== this.type || $from.index(-1) !== 0) return false
        const box = editor.schema.nodes.ophxCheckbox
        const hasBox = $from.parent.firstChild?.type === box
        const empty = $from.parent.content.size === (hasBox ? 1 : 0)
        if (empty && $from.node(-1).childCount === 1) {
          const nested = $from.depth >= 3 && $from.node(-3).type === this.type
          const list = $from.node(-2)
          const after = $from.after(-2)
          const next = editor.state.doc.nodeAt(after)
          if (!nested && $from.index(-2) === list.childCount - 1 &&
              next?.type === editor.schema.nodes.paragraph && !next.content.size) {
            const start = list.childCount === 1 ? $from.before(-2) : $from.before(-1)
            const tr = editor.state.tr.delete(start, list.childCount === 1 ? after : $from.after(-1))
            editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(after) + 1)).scrollIntoView())
            return true
          }
          const chain = editor.chain()
          if (hasBox && !nested) chain.deleteRange({ from: $from.start(), to: $from.start() + 1 })
          return chain.liftListItem(this.type).run()
        }
        // At the start of a task keep its checked state with the original text.
        if (hasBox && $from.pos === $to.pos && $from.parentOffset <= 1) {
          const paragraph = editor.schema.nodes.paragraph.create(null, box.create())
          const item = this.type.create(null, paragraph)
          const tr = editor.state.tr.insert($from.before(-1), item)
          editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, $from.start() + item.nodeSize + 1)).scrollIntoView())
          return true
        }
        const chain = editor.chain()
        if (hasBox && !$from.parentOffset) chain.setTextSelection({ from: $from.start() + 1, to: $to.pos })
        return chain.splitListItem(this.type).command(({ tr }) => {
          const start = tr.selection.$from.start()
          if (start === $from.start()) return false
          tr.insert(start, box.create())
          tr.setSelection(TextSelection.create(tr.doc, start + 1))
          return true
        }).run()
      },
    }
  },
  parseHTML() {
    return [{ tag: 'li', context: 'ophxChecklist/', priority: 1000 }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['li', HTMLAttributes, 0]
  },
})

/** <ul> with data-type preserved as a string (table-of-contents, list-of-tables, …). */
export const OphxBulletList = BulletList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      dataType: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-type'),
        renderHTML: (attributes: { dataType?: string | null }) =>
          attributes.dataType ? { 'data-type': attributes.dataType } : {},
      },
    }
  },
})


// In view and fill modes folding is local to the view, never a document edit.
const viewFolds = new PluginKey<ReadonlyMap<number, boolean>>('ophxViewFolds')

function foldedBlocks(state: EditorState, target: number | null | undefined, hidden: Decoration[]) {
  const overrides = viewFolds.getState(state)
  function visit(parent: ProseMirrorNode, start: number) {
    let folded: number | null = null
    parent.forEach((node, offset) => {
      const pos = start + offset
      const heading = node.type.name === 'heading'
      const first = node.type.name === 'ophxSection' || node.type.name === 'ophxHgroup'
        ? node.firstChild : node
      if (folded !== null && first?.type.name === 'heading' && first.attrs.level <= folded) folded = null
      const containsTarget = target != null && target >= pos && target < pos + node.nodeSize
      if (folded !== null && !containsTarget) {
        hidden.push(Decoration.node(pos, pos + node.nodeSize, { class: 'ophx-collapsed-content' }))
        return
      }
      if (heading) {
        const override = overrides?.get(pos)
        if (override !== undefined) {
          hidden.push(Decoration.node(pos, pos + node.nodeSize, { 'data-view-fold': String(override) }, { folded: override }))
        }
        if (folded === null && (override ?? node.attrs.collapsed)) folded = node.attrs.level
      } else if (!node.isLeaf && !node.isTextblock && !isTocSection(node)) {
        visit(node, pos + 1)
      }
    })
  }
  visit(state.doc, 0)
}

export const CollapsibleHeading = Heading.extend<HeadingOptions & { labels: OphxExtensionLabels }>({
  addOptions() {
    return {
      ...this.parent?.(),
      labels: { ...ophxEnLocale.extensions },
    } as HeadingOptions & { labels: OphxExtensionLabels }
  },
  parseHTML() {
    // Older documents used H1 for section headings. Keep their text and anchors.
    return [...(this.parent?.() ?? []), { tag: 'h1', attrs: { level: 2 } }]
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      collapsed: {
        default: false,
        parseHTML: (element: HTMLElement) => element.dataset.collapsed === 'true',
        renderHTML: (attributes: { collapsed?: boolean }) =>
          attributes.collapsed ? { 'data-collapsed': 'true' } : {},
      },
      id: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('id'),
        renderHTML: (attributes: { id?: string | null }) => {
          if (attributes.id === null) return {}
          return { id: attributes.id }
        },
      },
    }
  },
  addNodeView() {
    const labels = this.options.labels
    return ({ node, getPos, editor, decorations }) => {
      let currentNode = node
      const heading = document.createElement(`h${node.attrs.level}`)
      heading.className = 'ophx-heading'

      const toggle = document.createElement('button')
      toggle.type = 'button'
      toggle.contentEditable = 'false'
      toggle.className = 'ophx-heading__toggle'
      toggle.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5.5 3.5 4.5 4.5-4.5 4.5"/></svg>'

      const content = document.createElement('span')
      content.className = 'ophx-heading__content'
      heading.append(content, toggle)

      const updateToggle = () => {
        const collapsed = decorations.find(d => d.spec.folded !== undefined)?.spec.folded ?? Boolean(currentNode.attrs.collapsed)
        toggle.setAttribute('aria-expanded', String(!collapsed))
        toggle.setAttribute('aria-label', collapsed ? labels.expandSection : labels.collapseSection)
        toggle.title = collapsed ? labels.expandSection : labels.collapseSection
        heading.dataset.collapsed = String(collapsed)
      }

      const applyHeadingAttributes = () => {
        if (currentNode.attrs.id != null) heading.id = currentNode.attrs.id
        else heading.removeAttribute('id')
        if (currentNode.attrs.indent) heading.dataset.indent = String(currentNode.attrs.indent)
        else delete heading.dataset.indent
      }

      const toggleCollapsed = (event: MouseEvent) => {
        event.preventDefault()
        event.stopPropagation()
        const position = typeof getPos === 'function' ? getPos() : undefined
        if (typeof position !== 'number') return
        const liveNode = editor.state.doc.nodeAt(position)
        if (!liveNode || liveNode.type.name !== 'heading') return
        const collapsed = toggle.getAttribute('aria-expanded') === 'true'
        const tr = canEditStructure(editor)
          ? editor.state.tr.setNodeAttribute(position, 'collapsed', collapsed).setMeta(TEMPLATE_FILL_ALLOW_META, true)
          : editor.state.tr.setMeta(viewFolds, { position, collapsed })
        preserveHeadingPosition(editor.view.dom, heading, () => editor.view.dispatch(tr))
      }

      toggle.addEventListener('mousedown', (event) => event.preventDefault())
      toggle.addEventListener('click', toggleCollapsed)
      updateToggle()
      applyHeadingAttributes()

      return {
        dom: heading,
        contentDOM: content,
        update(updatedNode, updatedDecorations) {
          if (updatedNode.type !== currentNode.type || updatedNode.attrs.level !== currentNode.attrs.level) return false
          decorations = updatedDecorations
          currentNode = updatedNode
          updateToggle()
          applyHeadingAttributes()
          return true
        },
        stopEvent(event) {
          return toggle.contains(event.target as globalThis.Node)
        },
      }
    }
  },
  addProseMirrorPlugins() {
    // Selection-only transactions reuse all heading and fold decorations.
    let cached: { doc: ProseMirrorNode; folds: ReadonlyMap<number, boolean> | undefined
      target: number | null | undefined; decorations: DecorationSet } | undefined
    return [
      new Plugin({
        key: viewFolds,
        state: {
          init: () => new Map<number, boolean>(),
          apply(tr, previous) {
            const change = tr.getMeta(viewFolds)
            if (change) return new Map(previous).set(change.position, change.collapsed)
            if (tr.docChanged || tr.getMeta(templateFillKey) !== undefined) return new Map<number, boolean>()
            return previous
          },
        },
      }),
      new Plugin({
        key: navigationKey,
        state: {
          init: () => null,
          apply(tr, previous, _old, state) {
            const target = tr.getMeta(navigationKey) ?? (tr.docChanged || tr.selectionSet ? null : previous)
            const folds = viewFolds.getState(state)
            // Paragraph text cannot change numbering or fold boundaries.
            if (cached?.doc === tr.before && cached.target == null && target == null &&
                !cached.folds?.size && !folds?.size && isParagraphEdit(tr)) {
              cached = { doc: tr.doc, folds, target, decorations: blockDecorations(cached.decorations.map(tr.mapping, tr.doc)) }
            }
            return target
          },
        },
        props: {
          decorations(state) {
            const target = navigationKey.getState(state)
            const folds = viewFolds.getState(state)
            if (cached?.doc === state.doc && cached.folds === folds && cached.target === target) return cached.decorations
            const hidden: Decoration[] = []
            if (target != null) {
              const node = state.doc.nodeAt(target)
              if (node) hidden.push(Decoration.node(target, target + node.nodeSize, { class: 'ophx-navigation-target' }))
            }
            for (const [pos, number] of headingNumbers(state.doc)) {
              hidden.push(Decoration.node(pos, pos + state.doc.nodeAt(pos)!.nodeSize, { 'data-heading-number': number }))
            }
            foldedBlocks(state, target, hidden)
            const set = DecorationSet.create(state.doc, hidden)
            const decorations = target == null ? blockDecorations(set) : set
            cached = { doc: state.doc, folds, target, decorations }
            return decorations
          },
        },
      }),
    ]
  },
})

type SearchResult = { decorations: DecorationSet; matches: Decoration[]; active: number }
const searchKey = new PluginKey<SearchResult>('ophxTextSearch')
export function searchProgress(state: EditorState) {
  const result = searchKey.getState(state)
  return { current: (result?.active ?? -1) + 1, total: result?.matches.length ?? 0 }
}

type SearchStorage = { query: string }

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    ophxSearch: {
      setSearchQuery: (query: string) => ReturnType
      stepSearch: (direction: 1 | -1) => ReturnType
    }
  }
}

export const TextSearch = Extension.create< SearchStorage >({
  name: 'ophxSearch',
  addStorage() {
    return { query: '' }
  },
  addCommands() {
    return {
      stepSearch: direction => ({ state, tr, dispatch }) => {
        if (!searchKey.getState(state)?.matches.length) return false
        if (dispatch) tr.setMeta(searchKey, direction)
        return true
      },
      setSearchQuery:
        (query: string) =>
        ({ tr, dispatch }) => {
          dispatch?.(tr.setMeta(searchKey, query))
          return true
        },
    }
  },
  addProseMirrorPlugins() {
    const extension = this
    return [
      new Plugin<SearchResult>({
        key: searchKey,
        state: {
          init: (_, state) => searchDocument(state.doc, extension.storage.query),
          apply: (transaction, result, _oldState, newState) => {
            const action = transaction.getMeta(searchKey) as string | number | undefined
            if (typeof action === 'string') extension.storage.query = action
            if (transaction.docChanged || typeof action === 'string') {
              return searchDocument(newState.doc, extension.storage.query)
            }
            if (!action || !result.matches.length) return result
            const { matches, active, decorations } = result
            const next = ((active < 0 && action < 0 ? 0 : active) + action + matches.length) % matches.length
            const { from, to } = matches[next]
            const highlight = Decoration.inline(from, to, { class: 'ophx-search-current' }, { current: true })
            const clean = decorations.remove(decorations.find(undefined, undefined, spec => spec.current))
            return { matches, active: next, decorations: clean.add(newState.doc, [highlight]) }
          },
        },
        props: {
          decorations: state => searchKey.getState(state)?.decorations,
        },
      }),
    ]
  },
})

function searchDocument(doc: ProseMirrorNode, query: string): SearchResult {
  const matches: Decoration[] = []
  if (!query.trim()) return { matches, active: -1, decorations: DecorationSet.empty }
  const matcher = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  // Adjacent text nodes can carry different marks within a single word.
  let start = 0
  let text = ''
  function flush() {
    for (const match of text.matchAll(matcher)) {
      const from = start + match.index
      matches.push(Decoration.inline(from, from + match[0].length, { class: 'ophx-search-match' }))
    }
    text = ''
  }
  doc.descendants((node, pos) => {
    if (!node.isText) return
    if (pos !== start + text.length) flush()
    if (!text) start = pos
    text += node.text
  })
  flush()
  return { matches, active: -1, decorations: DecorationSet.create(doc, matches.slice()) }
}

export const WysiwymRules = Extension.create({
  name: 'ophxWysiwymRules',
  addKeyboardShortcuts() {
    return {
      'Mod-,': () => canEditStructure(this.editor) && this.editor.commands.toggleMark('sub'),
      'Mod-.': () => canEditStructure(this.editor) && this.editor.commands.toggleMark('sup'),
    }
  },
  addInputRules() {
    return [
      textInputRule({ find: /--$/, replace: '–' }),
      // The first two hyphens have already become an en dash when typing ---.
      nodeInputRule({ find: /^–-$/, type: this.editor.schema.nodes.horizontalRule }),
      new InputRule({
        find: /""$/,
        handler: ({ state, range }) => {
          const tr = state.tr.insertText('«»', range.from, range.to)
          tr.setSelection(TextSelection.create(tr.doc, range.from + 1))
        },
      }),
    ]
  },
  addProseMirrorPlugins() {
    const canEdit = () => canEditStructure(this.editor)
    return [
      emptyParagraphCleanup(canEdit),
      new Plugin({
        appendTransaction: joinProseSpaces,
        props: {
          handleTextInput: guardSpaces,
          handleKeyDown(view, event) {
            return event.key === 'Enter' && !event.isComposing && !event.ctrlKey && !event.metaKey &&
              !event.altKey && guardBlankLine(view, event.shiftKey, canEdit())
          },
          handleDOMEvents: {
            beforeinput(view, event) {
              if (event.isComposing || !event.cancelable || !view.editable) return false
              const { inputType, data } = event
              const { from, to } = view.state.selection
              // Virtual keyboards may send beforeinput without a keydown.
              const blocked = inputType === 'insertText' && data
                ? guardSpaces(view, from, to, data)
                : (inputType === 'insertParagraph' || inputType === 'insertLineBreak') &&
                  guardBlankLine(view, inputType === 'insertLineBreak', canEdit())
              if (blocked) event.preventDefault()
              return blocked
            },
          },
          transformPasted: cleanPastedProse,
          handlePaste: skipBlankPaste,
        },
      }),
    ]
  },
})

export const Indentation = Extension.create({
  name: 'ophxIndentation',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element: HTMLElement) => Number(element.dataset.indent ?? 0),
            renderHTML: (attributes: { indent?: number }) =>
              attributes.indent ? { 'data-indent': String(attributes.indent) } : {},
          },
        },
      },
    ]
  },
})

/** Retains v2 contenteditable overrides on schema nodes and marks. */
export const OphxEditability = Extension.create({
  name: 'ophxEditability',
  addGlobalAttributes() {
    return [
      {
        types: [
          'paragraph', 'heading', 'documentTitle', 'blockquote', 'codeBlock', 'bulletList', 'orderedList',
          'listItem', 'horizontalRule', 'image', 'table', 'tableRow', 'tableHeader', 'tableCell',
          'bold', 'italic', 'underline', 'strike', 'link', 'label',
          'code', 'sub', 'sup', 'small', 'q', 'cite', 'abbr', 'del', 'ins',
        ],
        attributes: {
          contenteditable: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute('contenteditable')
              return value === 'true' || value === 'false' ? value : null
            },
            renderHTML: (attributes: { contenteditable?: 'true' | 'false' | null }) =>
              attributes.contenteditable ? { contenteditable: attributes.contenteditable } : {},
          },
        },
      },
    ]
  },
})

export function isValidOphxFieldId(value: string): boolean {
  return FIELD_ID_PATTERN.test(value)
}

const FIELD_NODE_TYPES = new Set(['ophxInlineField', 'ophxBlockField'])
/** Transactions carrying this meta are allowed in template fill mode (UI-only changes such as collapsing). */
export const TEMPLATE_FILL_ALLOW_META = 'ophxTemplateFillAllow'
export const templateFillKey = new PluginKey('ophxTemplateFill')

export interface TemplateFillStorage {
  /** When true only the text inside template fields (.ophx-field) can change. */
  enabled: boolean
  /** Temporarily lets programmatic changes (setContent, loadOphx) through. */
  bypass: boolean
}

declare module '@tiptap/core' {
  interface Storage {
    ophxTemplateFill: TemplateFillStorage
  }
}

/** True while the editor is in template fill mode. */
export function isTemplateFillActive(editor: Editor): boolean {
  return Boolean(editor.storage.ophxTemplateFill?.enabled)
}

/** True when formatting and structure (not only field values) may be edited. */
export function canEditStructure(editor: Editor): boolean {
  return editor.isEditable && !isTemplateFillActive(editor)
}

function fieldRangeAt(doc: ProseMirrorNode, position: number): { from: number; to: number } | null {
  const $pos = doc.resolve(position)
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    if (FIELD_NODE_TYPES.has($pos.node(depth).type.name)) return { from: $pos.start(depth), to: $pos.end(depth) }
  }
  return null
}

function stepStaysInsideField(doc: ProseMirrorNode, step: Step): boolean {
  const { from, to } = step as unknown as { from?: unknown; to?: unknown }
  if (typeof from !== 'number' || typeof to !== 'number') return false
  const field = fieldRangeAt(doc, from)
  return Boolean(field && from >= field.from && to <= field.to)
}

/**
 * Clamp a range to the template field it belongs to. An empty range directly next to an inline
 * field is moved inside it (browsers often report the caret just outside an empty span).
 */
function rangeInsideField(doc: ProseMirrorNode, from: number, to: number): { from: number; to: number } | null {
  const field = fieldRangeAt(doc, from)
  if (field) return to <= field.to ? { from, to } : null
  if (from !== to) return null
  const $pos = doc.resolve(from)
  if ($pos.nodeAfter && FIELD_NODE_TYPES.has($pos.nodeAfter.type.name)) return { from: from + 1, to: from + 1 }
  if ($pos.nodeBefore && FIELD_NODE_TYPES.has($pos.nodeBefore.type.name)) return { from: from - 1, to: from - 1 }
  return null
}

function targetFieldRange(state: EditorState): { from: number; to: number } | null {
  return rangeInsideField(state.doc, state.selection.from, state.selection.to)
}

/** The document range an input event acts on: the browser's target range, else the selection. */
function eventRange(view: EditorView, event: InputEvent): { from: number; to: number } {
  const [range] = event.getTargetRanges?.() ?? []
  if (range) {
    try {
      const from = view.posAtDOM(range.startContainer, range.startOffset)
      const to = view.posAtDOM(range.endContainer, range.endOffset)
      return { from: Math.min(from, to), to: Math.max(from, to) }
    } catch {
      // Fall back to the editor selection below.
    }
  }
  return { from: view.state.selection.from, to: view.state.selection.to }
}

/**
 * In fill mode typing and deleting are applied to the document model directly, clamped to the
 * current field. This works in empty fields and never lets the browser touch text outside fields.
 */
function handleFillInput(view: EditorView, event: InputEvent): boolean {
  const type = event.inputType
  if (type === 'insertCompositionText') return false
  const { doc } = view.state

  if (type === 'insertText' || type === 'insertReplacementText') {
    event.preventDefault()
    const text = event.data ?? event.dataTransfer?.getData('text/plain') ?? ''
    const { from, to } = eventRange(view, event)
    const target = rangeInsideField(doc, from, to) ?? targetFieldRange(view.state)
    if (target && text) view.dispatch(view.state.tr.insertText(text, target.from, target.to).scrollIntoView())
    return true
  }

  if (type.startsWith('delete')) {
    event.preventDefault()
    let { from, to } = eventRange(view, event)
    if (from === to) {
      // No target range reported: delete one character next to the cursor.
      if (type.includes('Backward')) from -= 1
      else to += 1
    }
    // Keep the side where the cursor is and cut the range at that field's boundary.
    const anchor = type.includes('Forward') ? from : to
    const field = fieldRangeAt(doc, anchor)
    if (!field) return true
    const start = Math.max(from, field.from)
    const end = Math.min(to, field.to)
    if (end > start) view.dispatch(view.state.tr.delete(start, end).scrollIntoView())
    return true
  }

  // Paragraphs, line breaks, drops etc. would change the structure around fields.
  if (type.startsWith('insert')) {
    event.preventDefault()
    return true
  }
  return false
}

/** Clicking an empty field puts the cursor inside it (an empty inline element cannot hold a caret). */
function handleFillMouseDown(view: EditorView, event: MouseEvent): boolean {
  const target = event.target instanceof Element ? event.target : null
  const fieldElement = target?.closest('.ophx-field')
  if (!fieldElement || !view.dom.contains(fieldElement) || fieldElement.textContent) return false
  event.preventDefault()
  const position = view.posAtDOM(fieldElement, 0)
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, position)))
  view.focus()
  return true
}

function activeFieldDecorations(state: EditorState): DecorationSet {
  const field = targetFieldRange(state)
  const range = field && fieldRangeAt(state.doc, field.from)
  if (!range) return DecorationSet.empty
  return DecorationSet.create(state.doc, [Decoration.node(range.from - 1, range.to + 1, { class: 'ophx-field--active' })])
}

function fieldPositions(doc: ProseMirrorNode): Array<{ from: number; to: number }> {
  const fields: Array<{ from: number; to: number }> = []
  doc.descendants((node, position) => {
    if (FIELD_NODE_TYPES.has(node.type.name)) {
      fields.push({ from: position + 1, to: position + node.nodeSize - 1 })
      return false
    }
    return true
  })
  return fields
}

function moveToField(editor: Editor, direction: 1 | -1): boolean {
  const fields = fieldPositions(editor.state.doc)
  if (!fields.length) return true
  const { from } = editor.state.selection
  const currentIndex = fields.findIndex((field) => from >= field.from && from <= field.to)
  let target: { from: number; to: number } | undefined
  if (direction === 1) {
    target = currentIndex >= 0 ? fields[currentIndex + 1] : fields.find((field) => field.from > from)
    target ??= fields[0]
  } else {
    target = currentIndex >= 0 ? fields[currentIndex - 1] : [...fields].reverse().find((field) => field.to < from)
    target ??= fields[fields.length - 1]
  }
  const { tr } = editor.state
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, target.from, target.to)).scrollIntoView())
  editor.view.focus()
  return true
}

/**
 * Template fill mode: the document stays focusable and searchable, but every change outside
 * template fields is rejected. Tab / Shift+Tab move between fields.
 */
export const TemplateFill = Extension.create<Record<string, never>, TemplateFillStorage>({
  name: 'ophxTemplateFill',
  priority: 1100,
  addStorage() {
    return { enabled: false, bypass: false }
  },
  addKeyboardShortcuts() {
    return {
      Tab: () => this.storage.enabled && moveToField(this.editor, 1),
      'Shift-Tab': () => this.storage.enabled && moveToField(this.editor, -1),
      Enter: () => this.storage.enabled,
      'Shift-Enter': () => this.storage.enabled,
    }
  },
  addProseMirrorPlugins() {
    const storage = this.storage
    return [
      new Plugin({
        key: templateFillKey,
        filterTransaction(transaction) {
          if (!storage.enabled || storage.bypass || !transaction.docChanged) return true
          if (transaction.getMeta(TEMPLATE_FILL_ALLOW_META)) return true
          return transaction.steps.every((step, index) => stepStaysInsideField(transaction.docs[index], step))
        },
        // A click right next to an inline field (outside its span) moves the cursor into the field.
        // Only pointer selections are adjusted, so arrow keys can still leave a field.
        appendTransaction(transactions, _oldState, newState) {
          if (!storage.enabled || !newState.selection.empty) return null
          if (!transactions.some((transaction) => transaction.selectionSet && transaction.getMeta('pointer'))) return null
          const { from } = newState.selection
          if (fieldRangeAt(newState.doc, from)) return null
          const target = rangeInsideField(newState.doc, from, from)
          if (!target) return null
          return newState.tr.setSelection(TextSelection.create(newState.doc, target.from))
        },
        props: {
          attributes: (): Record<string, string> => (storage.enabled ? { 'data-ophx-mode': 'fill' } : {}),
          decorations: (state) => (storage.enabled ? activeFieldDecorations(state) : DecorationSet.empty),
          handleDOMEvents: {
            beforeinput: (view, event) => storage.enabled && handleFillInput(view, event as InputEvent),
            mousedown: (view, event) => storage.enabled && handleFillMouseDown(view, event),
          },
        },
      }),
    ]
  },
})
