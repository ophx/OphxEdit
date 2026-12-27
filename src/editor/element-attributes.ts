import { blockDecorations } from './block-decorations.js'
import { isParagraphEdit } from './paragraph-edit.js'
import { isTocSection } from './toc.js'
import { updateContents } from './toc-command.js'
import type { Editor } from '@tiptap/core'
import { Fragment, type Mark, type Node as ModelNode } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { closeHistory } from '@tiptap/pm/history'
import { canEditStructure } from './extensions.js'
import { anchorId } from './link-caption.js'
import type { OphxLocale } from './i18n.js'

type Choice = [string, string]
type Field = { key: string; label: string; options?: Choice[]; numeric?: boolean }
type Target = { node: ModelNode; pos: number }

function fields(locale: OphxLocale) {
  const t = locale.panel
  const auto: Choice = ['', t.inherit!]
  const flags: Choice[] = [auto, ['true', t.enabled!], ['false', t.disabled!]]
  const id = { key: 'id', label: 'ID' }
  const numbers = (start: number, end: number): Choice[] =>
    Array.from({ length: end - start + 1 }, (_, i) => [String(start + i), String(start + i)])
  const groups: Record<string, { label: string; fields: Field[] }> = {
    ophxSection: {
      label: t.section!,
      fields: [
        { key: 'includeToc', label: t.includeToc!, options: flags },
        { key: 'autonumbers', label: t.autonumbers!, options: flags },
        { key: 'pageOrientation', label: t.orientation!, options: [auto, ['portrait', t.portrait!], ['landscape', t.landscape!]] },
        { key: 'dataType', label: t.sectionType!, options: [['', '—'], ['toc', t.contents]] },
      ],
    },
    blockquote: {
      label: locale.toolbar.blockquote!,
      fields: [{ key: 'cite', label: locale.toolbar.quoteSource! }],
    },
    heading: {
      label: t.heading!,
      fields: [id, { key: 'level', label: t.level!, options: numbers(2, 6), numeric: true },
        { key: 'indent', label: t.headingIndent!, options: numbers(0, 8), numeric: true }],
    },
    table: {
      label: locale.toolbar.tableGroup!,
      fields: [id, { key: 'width', label: t.tableWidth! }],
    },
    ophxFigure: {
      label: t.figure!,
      fields: [id, { key: 'data-align', label: t.alignment!, options: [auto,
        ['left', locale.toolbar.alignLeft], ['center', locale.toolbar.alignCenter], ['right', locale.toolbar.alignRight]] }],
    },
  }
  return groups
}

function valueOf(node: ModelNode, field: Field) {
  const value = node.attrs[field.key]
  if (value === '' && (field.key === 'autonumbers' || field.key === 'includeToc')) return 'true'
  return String(value ?? '')
}

// Mark changes preserve inline formatting and do not shift document positions.
function renameAnchor(tr: Transaction, target: Target, id: string | null, t: OphxLocale['panel']) {
  const previous = target.node.attrs.id
  let error = ''
  if (id && /\s/.test(id)) return t.invalidId!
  function replace(mark: Mark) {
    const href = mark.attrs.href
    if (!previous || mark.type.name !== 'link' || !href?.startsWith('#') || anchorId(href) !== previous) return mark
    if (!id) {
      error = t.linkedId!
      return mark
    }
    return mark.type.create({ ...mark.attrs, href: '#' + encodeURIComponent(id) })
  }
  tr.doc.descendants((node, pos) => {
    if (id && node.attrs.id === id && pos !== target.pos) error = t.invalidId!
    if (!previous) return
    for (const mark of node.marks) {
      const updated = replace(mark)
      if (updated !== mark) tr.removeMark(pos, pos + node.nodeSize, mark).addMark(pos, pos + node.nodeSize, updated)
    }
    // Table captions live in an attribute outside the ProseMirror table grid.
    if (node.type.name === 'table' && node.attrs.captionContent) {
      const caption = Fragment.fromJSON(node.type.schema, node.attrs.captionContent)
      const updated = Fragment.fromArray(caption.content.map(child => child.mark(child.marks.map(replace))))
      if (!updated.eq(caption)) tr.setNodeAttribute(pos, 'captionContent', updated.toJSON())
    }
  })
  return error
}

export function mountAttributeHints(editor: Editor, locale: OphxLocale) {
  const groups = fields(locale)
  // Decorations expose the attributes on hover without serializing UI hints to OPHX.
  function buildHints(documentNode: ModelNode) {
    const result: Decoration[] = []
    documentNode.descendants((node, pos) => {
      const group = groups[node.type.name]
      if (!group) return
      const lines = [group.label]
      for (const field of group.fields) {
        const value = valueOf(node, field)
        if (value) lines.push(field.label + ' · ' + (field.options?.find(([key]) => key === value)?.[1] ?? value))
      }
      result.push(Decoration.node(pos, pos + node.nodeSize, { title: lines.join('\n') }))
    })
    return blockDecorations(DecorationSet.create(documentNode, result))
  }

  const key = new PluginKey<DecorationSet>('ophxAttributeHints')
  const hints = new Plugin<DecorationSet>({
    key,
    state: {
      init: (_, state) => buildHints(state.doc),
      apply(tr, previous) {
        if (!tr.docChanged) return previous
        return isParagraphEdit(tr) ? blockDecorations(previous.map(tr.mapping, tr.doc)) : buildHints(tr.doc)
      },
    },
    props: { decorations: state => key.getState(state) },
  })
  editor.registerPlugin(hints)
  return () => { if (!editor.isDestroyed) editor.unregisterPlugin(key) }
}

export function mountAttributes(pane: HTMLElement, editor: Editor, locale: OphxLocale) {
  const doc = pane.ownerDocument
  const t = locale.panel
  const groups = fields(locale)
  function createGroup(target: Target, editable: boolean) {
    const { node, pos } = target
    const group = groups[node.type.name]
    const section = doc.createElement('section')
    section.dataset.element = node.type.name
    const heading = doc.createElement('strong')
    heading.textContent = group.label
    section.append(heading)
    const inputs = new Map<Field, HTMLInputElement | HTMLSelectElement>()
    for (const field of group.fields) {
      const label = doc.createElement('label')
      label.textContent = field.label
      const value = valueOf(node, field)
      const input = doc.createElement(field.options ? 'select' : 'input')
      input.name = field.key
      const sectionFlag = field.key === 'autonumbers' || field.key === 'includeToc'
      input.disabled = !editable || (sectionFlag && isTocSection(node))
      if (field.options) {
        const choices = field.options.some(([key]) => key === value) ? field.options : [...field.options, [value, value]]
        for (const [key, text] of choices) {
          const option = doc.createElement('option')
          option.value = key
          option.textContent = text
          input.append(option)
        }
      }
      input.value = value
      inputs.set(field, input)
      label.append(input)
      section.append(label)
    }
    return { section, inputs, node, pos, target }
  }

  function createForm(targets: Target[], editable: boolean) {
    const form = doc.createElement('form')
    const sections = targets.map(target => createGroup(target, editable))
    for (const group of sections) form.append(group.section)
    const status = doc.createElement('div')
    status.setAttribute('role', 'alert')
    const save = doc.createElement('button')
    save.type = 'submit'
    save.textContent = locale.toolbar.saveCaption!
    if (editable) form.append(status, save)
    form.onsubmit = event => {
      event.preventDefault()
      if (!editable || !canEditStructure(editor)) return
      status.textContent = ''
      const tr = closeHistory(editor.state.tr)
      let refreshContents = false
      for (const { inputs, node, pos, target } of sections) {
        if (editor.state.doc.nodeAt(pos) !== node) return
        for (const [field, input] of inputs) {
          if (input.disabled) continue
          const value = input.value.trim()
          if (value === valueOf(node, field)) continue
          if (field.key === 'id') status.textContent = renameAnchor(tr, target, value || null, t)
          if (field.key === 'width' && value && !/^(?:[1-9]\d*|[1-9]\d?%|100%)$/.test(value)) {
            status.textContent = t.invalidWidth!
          }
          if (status.textContent) {
            input.focus()
            return
          }
          const flag = field.key === 'includeToc' || field.key === 'autonumbers'
          const attr = !value ? null : field.numeric ? Number(value) : flag ? value === 'true' : value
          if (field.key === 'includeToc') refreshContents = true
          tr.setNodeAttribute(pos, field.key, attr)
        }
      }
      if (refreshContents) updateContents(tr, locale)
      if (tr.docChanged) editor.view.dispatch(tr)
    }
    return form
  }

  let previous: Target[] | undefined
  let wasEditable = false
  function render() {
    const selection = editor.state.selection
    const targets: Target[] = []
    if (selection instanceof NodeSelection && groups[selection.node.type.name]) {
      targets.push({ node: selection.node, pos: selection.from })
    }
    const { $from } = selection
    for (let depth = $from.depth; depth > 0; depth--) {
      const node = $from.node(depth)
      if (groups[node.type.name]) targets.push({ node, pos: $from.before(depth) })
    }
    const editable = canEditStructure(editor)
    if (previous?.length === targets.length && wasEditable === editable &&
        previous.every(({ node, pos }, i) => targets[i].node === node && targets[i].pos === pos)) return
    previous = targets
    wasEditable = editable
    if (targets.length) pane.replaceChildren(createForm(targets, editable))
    else {
      const empty = doc.createElement('p')
      empty.className = 'ophx-panel__empty'
      empty.textContent = t.noElement!
      pane.replaceChildren(empty)
    }
  }
  return { render }
}
