import { anchorId } from './link-caption.js'
import { Plugin, type EditorState } from '@tiptap/pm/state'
import { Node } from '@tiptap/core'
import type { Node as ModelNode } from '@tiptap/pm/model'

export function isTocSection(node: ModelNode) {
  return node.type.name === 'ophxSection' && node.attrs.dataType === 'toc'
}

// Keep the first outline. Unwrap extra sections without discarding notes
// or other author content between their generated headings and lists.
export function normalizeContents(state: EditorState) {
  let first: number | undefined
  const glossaryIds = new Set<string>()
  const duplicates: number[] = []
  state.doc.descendants((node, pos) => {
    if (isTocSection(node)) {
      if (first === undefined) first = pos
      else duplicates.push(pos)
    } else if (node.type.name === 'ophxGlossary' && node.attrs.id) {
      glossaryIds.add(node.attrs.id)
    }
    return !node.isTextblock && node.type.name !== 'ophxTocList'
  })
  if (first === undefined || (!duplicates.length && !glossaryIds.size)) return null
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
  // Older editors listed glossaries as tables. Preserve unrelated links and notes.
  if (glossaryIds.size) {
    const contentStart = first + 1
    const section = tr.doc.nodeAt(first)!
    section.forEach((list, offset, index) => {
      if (list.type.name !== 'ophxTocList' || list.attrs.dataType !== 'list-of-tables') return
      const keep = list.content.content.filter(item => {
        const href = item.firstChild?.attrs.href
        return item.childCount > 1 || !href?.startsWith('#') || !glossaryIds.has(anchorId(href))
      })
      if (keep.length === list.childCount) return
      const start = tr.mapping.map(contentStart + offset)
      if (keep.length) {
        tr.replaceWith(start, start + list.nodeSize, list.type.create(list.attrs, keep))
      } else {
        const prev = index > 0 ? section.child(index - 1) : null
        const titleSize = prev?.type.name === 'heading' && prev.attrs.level === 3 ? prev.nodeSize : 0
        tr.delete(start - titleSize, start + list.nodeSize)
      }
    })
  }
  return tr.docChanged ? tr : null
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
      { tag: 'ul', context: 'ophxTocItem/', priority: 80 },
    ],
    renderHTML: ({ HTMLAttributes }) => ['ul', HTMLAttributes, 0],
  }),
  Node.create({
    name: 'ophxTocItem',
    content: 'ophxTocLink ophxTocList?',
    parseHTML: () => [{ tag: 'li', context: 'ophxTocList/', priority: 80 }],
    renderHTML: () => ['li', 0],
  }),
  Node.create({
    name: 'ophxTocLink',
    content: 'text*',
    marks: '',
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
      { tag: 'a', context: 'ophxTocItem/', priority: 80 },
    ],
    renderHTML: ({ HTMLAttributes }) => ['a', HTMLAttributes, 0],
  }),
]
