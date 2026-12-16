import type { Transaction } from '@tiptap/pm/state'
import { ReplaceStep } from '@tiptap/pm/transform'

// Only fast-path typing and deletion inside one paragraph. A split, paste of
// blocks, attribute change or multi-step command still needs a full refresh.
export function isParagraphEdit(tr: Transaction) {
  if (tr.steps.length !== 1) return false
  const step = tr.steps[0]
  if (!(step instanceof ReplaceStep) || step.slice.openStart || step.slice.openEnd) return false
  const start = tr.before.resolve(step.from)
  if (start.parent.type.name !== 'paragraph' || step.to > start.end()) return false
  const content = step.slice.content
  return !content.size || (content.childCount === 1 && content.firstChild!.isText)
}
