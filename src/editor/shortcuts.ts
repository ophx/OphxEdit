import { format, type OphxLocale } from './i18n.js'

// Use the same Mod convention as ProseMirror's keymap.
export function isAppleKeyboard(doc: Document) {
  return /Mac|iP(hone|[oa]d)/.test(doc.defaultView?.navigator.platform ?? '')
}

export function editorShortcuts(doc: Document, t: OphxLocale['toolbar']) {
  const apple = isAppleKeyboard(doc)
  const shortcuts = new Map<string, { label: string; keys: string; aria: string }>()
  function add(action: string, label: string, key: string, modifier?: 'Shift' | 'Alt') {
    const keys = apple
      ? (modifier === 'Shift' ? '⇧' : modifier === 'Alt' ? '⌥' : '') + '⌘' + key
      : ['Ctrl', modifier, key].filter(Boolean).join('+')
    const aria = [apple ? 'Meta' : 'Control', modifier, key].filter(Boolean).join('+')
    // Accept older translations that included the cross-platform shortcut.
    shortcuts.set(action, { label: label.replace(/\s*\(⌘\/Ctrl\+[^)]+\)$/, ''), keys, aria })
  }
  add('link', t.link, 'K')
  add('bold', t.bold, 'B')
  add('italic', t.italic, 'I')
  add('underline', t.underline, 'U')
  add('del', t.deletedText!, 'D')
  add('strike', t.strike, 'S', 'Shift')
  add('code', t.inlineCode ?? 'code', 'E')
  add('sub', t.subscript ?? 'Subscript', ',')
  add('sup', t.superscript ?? 'Superscript', '.')
  add('blockquote', t.blockquote ?? 'Block quote', 'B', 'Shift')
  add('bullet', t.bulletList, '8', 'Shift')
  add('ordered', t.orderedList, '7', 'Shift')
  add('p', t.styleParagraph, '0', 'Alt')
  add('2', t.styleHeading2, '2', 'Alt')
  add('3', t.styleHeading3, '3', 'Alt')
  for (const level of ['4', '5', '6']) add(level, format(t.styleHeading, { level }), level, 'Alt')
  add('pre', t.codeBlock ?? t.technicalText ?? 'pre', 'C', 'Alt')
  shortcuts.set('exitBlock', { label: t.exitBlock ?? 'Exit block', keys: apple ? '⌥Enter' : 'Alt+Enter', aria: 'Alt+Enter' })
  add('undo', t.undo, 'Z')
  add('redo', t.redo, 'Z', 'Shift')
  add('cut', t.cut ?? 'Cut', 'X')
  add('copy', t.copy ?? 'Copy', 'C')
  add('paste', t.paste ?? 'Paste', 'V')
  add('search', t.searchLabel, 'F')
  return shortcuts
}
