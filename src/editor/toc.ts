import { DOMSerializer } from '@tiptap/pm/model'
import { Plugin, type EditorState } from '@tiptap/pm/state'
import { Mark, Node } from '@tiptap/core'
import type { Node as ModelNode } from '@tiptap/pm/model'

export function isTocSection(node: ModelNode) {
  return node.type.name === 'ophxSection' && node.attrs.dataType === 'toc'
}

// Keep the first outline. Unwrap extra sections without discarding notes
// or other author content between their generated headings and lists.
export function normalizeContents(state: EditorState) {
  let first: number | undefined
  const duplicates: number[] = []
  state.doc.descendants((node, pos) => {
    if (isTocSection(node)) {
      if (first === undefined) first = pos
      else duplicates.push(pos)
    }
    return !node.isTextblock && node.type.name !== 'ophxTocList'
  })
  if (!duplicates.length) return null
  const tr = state.tr
  for (const pos of duplicates.reverse()) {
    const section = tr.doc.nodeAt(pos)!
    const keep: ModelNode[] = []
    section.forEach((child, _, index) => {
      if (child.type.name === 'ophxTocList') return
      if (child.type.name === 'heading' && (
        (index === 0 && child.attrs.level === 2) ||
        section.maybeChild(index + 1)?.type.name === 'ophxTocList'
      )) return
      keep.push(child)
    })
    tr.replaceWith(pos, pos + section.nodeSize, keep)
  }
  return tr.docChanged ? tr : null
}

function renderItem(node: ModelNode) {
  // Flatten the internal line so the link remains a direct child of li.
  const item = document.createElement('li')
  const serializer = DOMSerializer.fromSchema(node.type.schema)
  serializer.serializeFragment(node.child(0).content, {}, item)
  if (node.childCount > 1) item.append(serializer.serializeNode(node.child(1)))
  return item
}

// Ordinary listItem requires a paragraph. OPHX contents use a direct link,
// optionally followed by an untyped nested list of headings.
export const tocNodes = [
  Node.create({
    name: 'ophxTocList',
    addProseMirrorPlugins() {
      return [new Plugin({
        appendTransaction(transactions, previous, state) {
          // Deleting the visible range can leave an empty heading in the isolating section.
          const { $from, empty } = previous.selection
          if (!empty && transactions.some(tr => tr.docChanged)) {
            for (let depth = $from.depth; depth > 0; depth--) {
              const original = $from.node(depth)
              if (!isTocSection(original)) continue
              const pos = $from.before(depth)
              if (transactions.some(tr => {
                const mapped = tr.mapping.mapResult(pos)
                return mapped.deleted || mapped.pos !== pos
              })) break
              const remaining = state.doc.nodeAt(pos)
              if (!remaining || !isTocSection(remaining) || remaining.content.size >= original.content.size) break
              const child = remaining.firstChild
              if (remaining.childCount > 1 || (child && (!child.isTextblock || child.content.size))) break
              const end = pos + remaining.nodeSize
              if (state.doc.resolve(pos).parent.childCount === 1) {
                return state.tr.replaceWith(pos, end, state.schema.nodes.paragraph.create())
              }
              return state.tr.delete(pos, end)
            }
          }

          // Check changed ranges first so ordinary typing skips the full scan.
          const inserted = transactions.some(tr => tr.steps.some((step, index) => {
            const after = tr.docs[index + 1] ?? tr.doc
            let hasSection = false
            step.getMap().forEach((_, __, from, to) => {
              if (from === to) return
              after.nodesBetween(from, to, (node, pos) => {
                if (pos >= from && isTocSection(node)) hasSection = true
                return !hasSection && !node.isTextblock
              })
            })
            return hasSection
          }))
          return inserted ? normalizeContents(state) : null
        },
      })]
    },
    group: 'block',
    content: 'ophxTocItem+',
    atom: true,
    addAttributes: () => ({
      dataType: {
        default: null,
        parseHTML: element => element.getAttribute('data-type'),
        renderHTML: attrs => attrs.dataType ? { 'data-type': attrs.dataType } : {},
      },
    }),
    parseHTML: () => [
      {
        tag: ':is(nav, section)[data-type="toc"] > ul:is([data-type="table-of-contents"], [data-type="list-of-tables"], [data-type="list-of-figures"],[data-type="list-of-glossaries"])',
        priority: 80,
      },
      { tag: 'ul', context: 'ophxTocItem/|ophxTocLine/', priority: 80 },
    ],
    renderHTML: ({ HTMLAttributes }) => ['ul', HTMLAttributes, 0],
  }),
  Node.create({
    name: 'ophxTocItem',
    content: 'ophxTocLine ophxTocList?',
    parseHTML: () => [{
      tag: 'li', context: 'ophxTocList/', priority: 80,
      contentElement(item) {
        const suffix = item.querySelector(':scope > a')?.nextSibling?.nodeValue
        if (!suffix || !/^\s*\.{2,}\s*\d+\s*$/.test(suffix)) return item
        const copy = item.cloneNode(true) as HTMLElement
        copy.querySelector(':scope > a')!.nextSibling!.remove()
        return copy
      },
    }],
    renderHTML: ({ node }) => renderItem(node),
    addNodeView() {
      // ProseMirror cannot patch child content without a contentDOM.
      return ({ node }) => ({ dom: renderItem(node), update: next => node.eq(next) })
    },
  }),
  Node.create({
    name: 'ophxTocLine',
    content: 'text*',
    marks: 'ophxTocLink',
  }),
  Mark.create({
    name: 'ophxTocLink',
    addAttributes: () => ({
      href: { default: null },
      title: { default: null },
      target: { default: null },
      rel: { default: null },
      class: { default: null },
    }),
    parseHTML: () => [
      // Earlier editor builds wrapped the link in a paragraph.
      { tag: 'p', context: 'ophxTocItem/', priority: 80, skip: true },
      // Match before Tiptap Link adds its default target and rel.
      { tag: 'a', context: 'ophxTocItem/|ophxTocLine/', priority: 1100 },
    ],
    renderHTML: ({ HTMLAttributes }) => ['a', HTMLAttributes, 0],
  }),
]
