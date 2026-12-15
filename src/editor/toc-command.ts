import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as ModelNode } from '@tiptap/pm/model'
import { captionInfo } from './caption-numbering.js'
import { canEditStructure } from './extensions.js'
import type { OphxLocale } from './i18n.js'
import { navigateTo } from './navigation.js'
import { sectionSettings } from './section-attributes.js'
import { isTocSection } from './toc.js'

interface Entry {
  level: number
  link: ModelNode
  children: Entry[]
}

export function focusOrCreateToc(editor: Editor, locale: OphxLocale) {
  const { doc, selection, schema } = editor.state
  const ids = new Map<string, number>()
  let existing: number | undefined
  doc.descendants((node, pos) => {
    if (existing !== undefined) return false
    if (isTocSection(node)) existing = pos
    if (node.attrs.id && !ids.has(node.attrs.id)) ids.set(node.attrs.id, pos)
  })
  if (existing !== undefined) {
    navigateTo(editor, existing + 1)
    return
  }
  if (!canEditStructure(editor)) return

  const tr = closeHistory(editor.state.tr)
  const root: Entry[] = []
  const tables: Entry[] = []
  const figures: Entry[] = []
  const stack: Entry[] = []
  let serial = 1
  doc.descendants((node, pos) => {
    const { level } = node.attrs
    const caption = captionInfo(node)
    if (caption ? !caption.title : node.type !== schema.nodes.heading || level < 2) return
    if (sectionSettings(doc.resolve(pos)).includeToc === false) return
    let id = node.attrs.id
    if (!id || ids.get(id) !== pos) {
      do { id = 'ophx-section-' + serial++ } while (ids.has(id))
      ids.set(id, pos)
      tr.setNodeAttribute(pos, 'id', id)
    }
    const label = caption?.title || node.textContent.trim() || locale.toolbar.untitled
    const link = schema.nodes.ophxTocLink.createChecked({ href: '#' + id }, schema.text(label))
    const entry: Entry = { level, link, children: [] }
    if (caption) {
      const entries = caption.kind === 'table' ? tables : figures
      entries.push(entry)
      return
    }
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop()
    const siblings = stack.length ? stack[stack.length - 1].children : root
    siblings.push(entry)
    stack.push(entry)
  })

  function list(entries: Entry[], dataType?: string): ModelNode {
    const items = entries.map(({ link, children }) =>
      schema.nodes.ophxTocItem.createChecked(null, children.length ? [link, list(children)] : [link]))
    return schema.nodes.ophxTocList.createChecked(dataType ? { dataType } : null, items)
  }

  const heading = (level: number, title: string) => schema.nodes.heading.createChecked({ level }, schema.text(title))
  const blocks = [heading(2, locale.toolbar.tocHeading ?? locale.toolbar.toc)]
  if (root.length) blocks.push(heading(3, locale.panel.contents), list(root, 'table-of-contents'))
  if (tables.length) blocks.push(heading(3, locale.toolbar.tocTables ?? 'List of tables'), list(tables, 'list-of-tables'))
  if (figures.length) blocks.push(heading(3, locale.toolbar.tocFigures ?? 'List of figures'), list(figures, 'list-of-figures'))
  const section = schema.nodes.ophxSection.createChecked({ dataType: 'toc' }, blocks)
  const at = selection.$from.depth ? selection.$from.after(1) : doc.content.size
  editor.view.dispatch(tr.insert(at, section))
  navigateTo(editor, at + 1)
}
