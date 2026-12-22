import { DecorationSet } from '@tiptap/pm/view'

// Only for node decorations on blocks. ProseMirror already applies the block's
// own attributes before requesting decorations for its inline content. Scanning
// all sibling decorations for every paragraph makes long documents quadratic.
export function blockDecorations(set: DecorationSet): DecorationSet {
  if (set === DecorationSet.empty) return set
  // DecorationGroup checks instanceof DecorationSet when combining plugins.
  // Leave the original set and the shared empty singleton untouched.
  const view: DecorationSet = Object.create(set)
  view.forChild = (offset, node) => {
    if (node.isTextblock) return DecorationSet.empty
    const child = set.forChild(offset, node)
    return child instanceof DecorationSet ? blockDecorations(child) : child
  }
  return view
}
