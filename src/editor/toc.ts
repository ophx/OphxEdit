import { Node } from '@tiptap/core'
import type { Node as ModelNode } from '@tiptap/pm/model'

export function isTocSection(node: ModelNode) {
  return node.type.name === 'ophxContents' || (node.type.name === 'ophxSection' && node.attrs.dataType === 'toc')
}

// A section may carry the TOC type itself or wrap a standalone contents block.
export function isContentsContainer(node: ModelNode) {
  return isTocSection(node) ||
    (node.type.name === 'ophxSection' && node.firstChild?.type.name === 'ophxContents')
}

// Ordinary listItem requires a paragraph. OPHX contents use a direct link,
// optionally followed by an untyped nested list of headings.
export const tocNodes = [
  Node.create({
    name: 'ophxContents',
    group: 'block',
    content: 'block*',
    defining: true,
    isolating: true,
    parseHTML: () => [
      { tag: 'nav[data-type="toc"]', priority: 90 },
      // The archive uses a section tag for contents. Retain the section node
      // when the author supplied additional section settings.
      {
        tag: 'section[data-type="toc"]',
        priority: 90,
        getAttrs: element => element.attributes.length === 1 ? {} : false,
      },
    ],
    renderHTML: () => ['nav', { 'data-type': 'toc' }, 0],
  }),
  Node.create({
    name: 'ophxTocList',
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
        tag: ':is(nav, section)[data-type="toc"] > ul:is([data-type="table-of-contents"], [data-type="list-of-tables"], [data-type="list-of-figures"])',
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
