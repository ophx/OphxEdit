import type { Transaction } from '@tiptap/pm/state'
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

export function insertOrUpdateToc(editor: Editor, locale: OphxLocale) {
  if (!canEditStructure(editor)) return
  const tr = closeHistory(editor.state.tr)
  const at = updateContents(tr, locale, true)
  if (tr.docChanged) editor.view.dispatch(tr)
  if (at !== undefined) navigateTo(editor, at + 1)
}

// Apply section settings and refresh an existing outline in the same undo step.
export function updateContents(tr: Transaction, locale: OphxLocale, create = false) {
  const { doc, selection } = tr
  const { schema } = doc.type
  const ids = new Map<string, number>()
  let existing: number | undefined
  doc.descendants((node, pos) => {
    if (isTocSection(node)) existing ??= pos
    if (node.attrs.id && !ids.has(node.attrs.id)) ids.set(node.attrs.id, pos)
  })
  if (existing === undefined && !create) return

  const current = existing === undefined ? null : doc.nodeAt(existing)
  const links = new Map<string, ModelNode>()
  current?.descendants(node => {
    if (node.type === schema.nodes.ophxTocLink) links.set(node.attrs.href, node)
  })

  const root: Entry[] = []
  const tables: Entry[] = []
  const figures: Entry[] = []
  const glossaries: Entry[] = []
  const lists = { table: tables, figure: figures, glossary: glossaries }
  const stack: Entry[] = []
  let serial = 1
  doc.descendants((node, pos) => {
    if (isTocSection(node)) return false
    const { level } = node.attrs
    const caption = captionInfo(node)
    if (caption ? !caption.title : node.type !== schema.nodes.heading) return
    const { includeToc } = sectionSettings(doc.resolve(pos))
    if (includeToc === false) return
    let id = node.attrs.id
    if (!id || ids.get(id) !== pos) {
      do { id = 'ophx-section-' + serial++ } while (ids.has(id))
      ids.set(id, pos)
      tr.setNodeAttribute(pos, 'id', id)
    }
    const label = caption?.title || node.textContent.trim() || locale.toolbar.untitled
    const href = '#' + id
    const link = schema.nodes.ophxTocLink.createChecked(links.get(href)?.attrs ?? { href }, schema.text(label))
    const entry: Entry = { level, link, children: [] }
    if (caption) {
      lists[caption.kind].push(entry)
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
  const groups = [
    { type: 'table-of-contents', title: locale.panel.contents, entries: root },
    { type: 'list-of-tables', title: locale.toolbar.tocTables ?? 'List of tables', entries: tables },
    { type: 'list-of-figures', title: locale.toolbar.tocFigures ?? 'List of figures', entries: figures },
    { type: 'list-of-glossaries', title: locale.toolbar.tocGlossaries ?? 'List of glossaries', entries: glossaries },
  ]
  const first = current?.firstChild
  const hasTitle = first?.type === schema.nodes.heading && first.attrs.level === 2
  const blocks = [hasTitle ? first : heading(2, locale.toolbar.tocHeading ?? locale.toolbar.toc)]
  const titles = new Map<string, ModelNode>()
  // Identify renamed subheadings by their following list, even if a group is absent.
  current?.forEach((node, _, index) => {
    if (index === 0 && hasTitle) return
    if (node.type === schema.nodes.ophxTocList) return
    const next = current.maybeChild(index + 1)
    if (node.type === schema.nodes.heading && next?.type === schema.nodes.ophxTocList) {
      titles.set(next.attrs.dataType, node)
    } else {
      blocks.push(node)
    }
  })
  for (const { type, title, entries } of groups) {
    if (entries.length) blocks.push(titles.get(type) ?? heading(3, title), list(entries, type))
  }

  const section = schema.nodes.ophxSection.createChecked(current?.attrs ?? { dataType: 'toc' }, blocks)
  // Keep the current paragraph intact and stay inside the nearest section.
  // For a list, table or title group, insert after the enclosing block.
  const { $from } = selection
  let depth = $from.depth
  while (depth > 0 && $from.node(depth).type !== schema.nodes.ophxSection) depth--
  const at = existing ?? (depth === $from.depth ? $from.pos : $from.after(depth + 1))
  if (!current) tr.insert(at, section)
  else if (!current.eq(section)) tr.replaceWith(at + 1, at + current.nodeSize - 1, blocks)
  return at
}
