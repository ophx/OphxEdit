import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

const instances: OphxEditor[] = []
function create(content = '<p>Text</p>', toolbar = true) {
  const host = document.body.appendChild(document.createElement('div'))
  const element = document.body.appendChild(document.createElement('div'))
  const instance = new OphxEditor({ toolbar: toolbar ? host : undefined, element, content, editableStorageKey: null })
  instances.push(instance)
  const editor = instance.editor
  editor.view.setProps({ handleScrollToSelection: () => true })
  return { instance, editor, root: editor.view.dom, search: host.querySelector<HTMLInputElement>('input[type=search]')! }
}
afterEach(() => {
  for (const instance of instances.splice(0)) instance.destroy()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

function press(target: HTMLElement, key: string, extra: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

it.each([['b', 'strong'], ['i', 'em'], ['u', 'u'], ['d', 'del']])('toggles Ctrl+%s without a toolbar', (key, tag) => {
  const { root, editor } = create(undefined, false)
  editor.commands.setTextSelection({ from: 1, to: 5 })
  expect(press(root, key, { ctrlKey: true })).toBe(true)
  expect(editor.getHTML()).toContain(`<${tag}>Text</${tag}>`)
  press(root, key, { ctrlKey: true })
  expect(editor.getHTML()).toBe('<p>Text</p>')
})

it('searches across mark boundaries and cycles in both directions without changing text', () => {
  const { root, editor, search, instance } = create('<p>Te<strong>xt</strong></p><p>TEXT</p>')
  const before = editor.getHTML()
  expect(press(root, 'f', { ctrlKey: true })).toBe(true)
  expect(document.activeElement).toBe(search)
  search.value = 'text'
  search.dispatchEvent(new Event('input'))
  const current = () => Array.from(root.querySelectorAll('.ophx-search-current'), node => node.textContent).join('')
  press(search, 'Enter')
  expect(current()).toBe('Text')
  press(search, 'Enter')
  expect(current()).toBe('TEXT')
  press(search, 'Enter')
  expect(current()).toBe('Text')
  press(search, 'Enter', { shiftKey: true })
  expect(current()).toBe('TEXT')
  press(search, 'Escape')
  expect(root.querySelector('.ophx-search-match')).toBeNull()
  expect(document.activeElement).toBe(root)
  expect(editor.getHTML()).toBe(before)
  expect(instance.isDirty).toBe(false)
})

it('scopes find to its editor in view and fill modes and supports Russian layouts', () => {
  const a = create()
  const b = create()
  for (const mode of ['view', 'fill'] as const) {
    b.instance.setMode(mode)
    expect(press(b.root, 'а', { metaKey: true, code: 'KeyF' })).toBe(true)
    expect(document.activeElement).toBe(b.search)
    b.search.value = 'Text'
    b.search.dispatchEvent(new Event('input'))
    press(b.search, 'Enter')
    expect(b.root.querySelector('.ophx-search-current')).not.toBeNull()
    expect(a.root.querySelector('.ophx-search-match')).toBeNull()
  }
  expect(press(create(undefined, false).root, 'f', { ctrlKey: true })).toBe(false)
})

function typeText(editor: OphxEditor['editor'], text: string) {
  for (const char of text) {
    const { from, to } = editor.state.selection
    const insert = () => editor.state.tr.insertText(char, from, to)
    const handled = editor.view.someProp('handleTextInput', fn => fn(editor.view, from, to, char, insert))
    if (!handled) editor.view.dispatch(insert())
  }
}

it.each(['---', '*** ', '___ '])('inserts a separator with %s', sequence => {
  const { editor } = create('<p></p><p>Next</p>')
  typeText(editor, sequence)
  expect(editor.getHTML()).toBe('<hr><p></p><p>Next</p>')
})

it('inserts an en dash and places the caret inside paired quotes', () => {
  const { editor } = create('<p></p>')
  typeText(editor, 'A--B ""text')
  expect(editor.getHTML()).toBe('<p>A–B «text»</p>')
})

it('keeps punctuation literal in technical text', () => {
  const { editor } = create('<pre></pre>')
  typeText(editor, '---""')
  expect(editor.state.doc.firstChild?.textContent).toBe('---""')
})

it.each([
  ['## ', 'h2'], ['### ', 'h3'], ['#### ', 'h4'], ['##### ', 'h5'], ['###### ', 'h6'],
  ['- ', 'ul'], ['* ', 'ul'], ['+ ', 'ul'], ['1. ', 'ol'], ['> ', 'blockquote'],
  ['**abc**', 'strong'], ['__abc__', 'strong'], ['*abc*', 'em'], ['_abc_', 'em'], ['`abc`', 'code'],
])('converts %s to %s while typing', (input, tag) => {
  const { editor, root } = create('<p></p>')
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue(new DOMRect(30, 50, 1, 16))
  typeText(editor, input)
  expect(root.querySelector(tag)).toBeTruthy()
})

it.each([['e', 'code'], [',', 'sub'], ['.', 'sup']])('applies Ctrl+%s to selected text', (key, tag) => {
  const { editor, root } = create()
  editor.commands.setTextSelection({ from: 1, to: 5 })
  expect(press(root, key, { ctrlKey: true })).toBe(true)
  expect(editor.getHTML()).toContain(`<${tag}>Text</${tag}>`)
})

it.each([['B', 66, 'blockquote'], ['*', 56, 'ul'], ['&', 55, 'ol']] as const)(
  'handles Ctrl+Shift+%s', (key, keyCode, tag) => {
    const { root } = create()
    expect(press(root, key, { ctrlKey: true, shiftKey: true, keyCode })).toBe(true)
    expect(root.querySelector(tag)).toBeTruthy()
  })

it.each(['2', '3', '4', '5', '6'])('handles Ctrl+Alt+%s', key => {
  const { root } = create()
  expect(press(root, key, { ctrlKey: true, altKey: true })).toBe(true)
  expect(root.querySelector('h' + key)).toBeTruthy()
})

it('undoes and redoes keyboard formatting', () => {
  const { root, editor } = create()
  editor.commands.setTextSelection({ from: 1, to: 5 })
  press(root, 'b', { ctrlKey: true })
  press(root, 'z', { ctrlKey: true })
  expect(editor.getHTML()).toBe('<p>Text</p>')
  press(root, 'Z', { ctrlKey: true, shiftKey: true, keyCode: 90 })
  expect(editor.getHTML()).toBe('<p><strong>Text</strong></p>')
})

it('removes an existing semantic underline with Ctrl+U', () => {
  const { root, editor } = create('<p><ins>Text</ins></p>')
  editor.commands.setTextSelection({ from: 1, to: 5 })
  press(root, 'u', { ctrlKey: true })
  expect(editor.getHTML()).toBe('<p>Text</p>')
})

it('does not convert -- inside prose or technical text', () => {
  const { root, editor } = create('<p>Word--</p><pre>--</pre>')
  editor.commands.setTextSelection(7)
  press(root, 'Enter')
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  press(root, 'Enter')
  expect(editor.getHTML()).not.toContain('<hr>')
})

it('opens a floating search from the keyboard and counts matches across marks', () => {
  const { search, root, instance } = create('<p>Te<strong>xt</strong> TEXT</p>')
  const bar = search.closest<HTMLElement>('.ophx-toolbar__find')!
  expect(bar.hidden).toBe(true)
  press(root, 'f', { ctrlKey: true })
  expect(document.activeElement).toBe(search)
  const [prev, next, close] = bar.querySelectorAll('button')
  search.value = 'text'
  search.dispatchEvent(new Event('input'))
  expect(bar.querySelector('span')?.textContent).toBe('0 of 2')
  next.click()
  expect(bar.querySelector('span')?.textContent).toBe('1 of 2')
  prev.click()
  expect(bar.querySelector('span')?.textContent).toBe('2 of 2')
  close.click()
  expect(bar.hidden).toBe(true)
  expect(root.querySelector('.ophx-search-match')).toBeNull()
  expect(instance.isDirty).toBe(false)
})

it('toggles a checklist from the list group without losing the paragraph', () => {
  const { editor } = create('<p>Text</p><p>After</p>')
  const toggle = document.querySelector<HTMLButtonElement>('[data-action="checklist"]')!
  editor.commands.setTextSelection(2)
  toggle.click()
  expect(editor.getHTML()).toContain('<ul data-type="checklist"><li><p><input type="checkbox">Text</p></li></ul>')
  toggle.click()
  expect(editor.getHTML()).toBe('<p>Text</p><p>After</p>')
})

it('moves whole toolbar groups to More and restores the same controls on expansion', () => {
  const { editor } = create()
  const tools = document.querySelector<HTMLElement>('.ophx-toolbar__tools')!
  const more = tools.querySelector<HTMLButtonElement>('.ophx-toolbar__more')!
  const overflow = document.querySelector<HTMLElement>('.ophx-toolbar__overflow')!
  const groups = Array.from(tools.querySelectorAll<HTMLElement>('.ophx-toolbar__group'))
  const actions = (group: HTMLElement) => Array.from(group.querySelectorAll('button'), b => b.dataset.action)
  expect(groups.map(actions)).toEqual([
    ['bold', 'italic', 'underline', 'strike', 'highlight', 'clearFormatting'],
    ['code', 'sub', 'sup', 'small'], ['link'], ['ordered', 'bullet', 'checklist'],
    ['outdent', 'indent'], ['blockquote', 'pre'], ['glossary', 'table', 'image'], ['toc'],
  ])
  let width = 165
  Object.defineProperty(tools, 'clientWidth', { get: () => width })
  for (const item of Array.from(tools.children)) {
    item.getBoundingClientRect = () => new DOMRect(0, 0, 50, 30)
  }
  window.dispatchEvent(new Event('resize'))
  expect(more.hidden).toBe(false)
  expect(overflow.hidden).toBe(true)
  for (const action of ['search', 'q', 'undo', 'redo']) {
    expect(document.querySelector(`[data-action="${action}"]`)).toBeNull()
  }
  expect(overflow.firstElementChild).toBe(groups[1])
  more.click()
  expect(overflow.hidden).toBe(false)
  const code = overflow.querySelector<HTMLButtonElement>('[data-action="code"]')!
  editor.commands.setTextSelection({ from: 1, to: 5 })
  code.click()
  expect(editor.getHTML()).toContain('<code>Text</code>')
  expect(overflow.hidden).toBe(true)
  width = 1000
  window.dispatchEvent(new Event('resize'))
  expect(more.hidden).toBe(true)
  expect(tools.querySelector('[data-action="code"]')).toBe(code)
  expect(overflow.childElementCount).toBe(0)
})

it('continues a checklist on Enter and exits an empty item on the next Enter', () => {
  const { root, editor } = create('<ul data-type="checklist"><li><p><input type="checkbox" checked>Text</p></li></ul>')
  editor.commands.setTextSelection(8)
  expect(press(root, 'Enter')).toBe(true)
  expect(Array.from(root.querySelectorAll('li input'), el => (el as HTMLInputElement).checked)).toEqual([true, false])
  expect(editor.state.selection.$from.parentOffset).toBe(1)
  expect(press(root, 'Enter')).toBe(true)
  expect(root.querySelectorAll('li')).toHaveLength(1)
  expect(root.querySelectorAll(':scope > p')).toHaveLength(1)
  expect(editor.state.selection.$from.depth).toBe(1)
  expect(editor.state.selection.$from.parent.textContent).toBe('')
})

it('switches list modes in place, preserving formatting and nested items', () => {
  const { editor, root } = create('<ol><li><p>First</p><ul><li><p>Child</p></li></ul></li><li><p><strong>Second</strong></p></li></ol>')
  const button = (action: string) => document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!
  editor.commands.setTextSelection(5)
  for (const mode of ['checklist', 'bullet', 'ordered', 'bullet', 'checklist', 'ordered']) {
    button(mode).click()
    expect(button(mode).getAttribute('aria-pressed')).toBe('true')
    expect(root.querySelectorAll('li')).toHaveLength(3)
    expect(root.querySelectorAll('input')).toHaveLength(mode === 'checklist' ? 2 : 0)
    expect(root.querySelector('li > ul > li')?.textContent).toBe('Child')
    expect(root.querySelector('strong')?.textContent).toBe('Second')
    expect(editor.state.selection.$from.parentOffset).toBe(mode === 'checklist' ? 3 : 2)
  }
})

it('saves checkbox changes and splits the text at the cursor with a fresh checkbox', () => {
  const { editor, root } = create('<p>abcd</p>')
  editor.commands.setTextSelection(3)
  document.querySelector<HTMLButtonElement>('[data-action="checklist"]')!.click()
  root.querySelector('input')!.click()
  expect(editor.getHTML()).toContain('checked')
  expect(press(root, 'Enter')).toBe(true)
  expect(Array.from(root.querySelectorAll('li'), el => el.textContent)).toEqual(['ab', 'cd'])
  expect(Array.from(root.querySelectorAll('input'), el => el.checked)).toEqual([true, false])
})

it('creates one checkbox per selected paragraph and keeps the new item editable', () => {
  const { editor, root } = create('<p>One</p><p>Two</p>')
  editor.commands.setTextSelection({ from: 1, to: 9 })
  document.querySelector<HTMLButtonElement>('[data-action="checklist"]')!.click()
  expect(root.querySelectorAll('li > p > input')).toHaveLength(2)
  editor.commands.setTextSelection(editor.state.selection.to)
  press(root, 'Enter')
  editor.commands.insertContent('Three')
  expect(Array.from(root.querySelectorAll('li'), el => el.textContent)).toEqual(['One', 'Two', 'Three'])
  expect(root.querySelectorAll('input')).toHaveLength(3)
})

it('keeps the check with the text when inserting a task above it', () => {
  const { root, editor } = create('<ul data-type="checklist"><li><p><input type="checkbox" checked>Done</p></li></ul>')
  editor.commands.setTextSelection(4)
  press(root, 'Enter')
  expect(Array.from(root.querySelectorAll('input'), el => el.checked)).toEqual([false, true])
  expect(editor.state.selection.$from.parent.textContent).toBe('Done')
  expect(editor.state.selection.$from.parentOffset).toBe(1)
})

const tasks = '<ul data-type="checklist"><li><p><input type="checkbox" checked>A</p></li><li><p><input type="checkbox">B</p></li></ul><p>End</p>'

it('indents and outdents tasks with Tab and Shift+Tab without orphaning a checkbox', () => {
  const { editor, root } = create(tasks, false)
  const before = editor.getHTML()
  editor.commands.setTextSelection(10)
  expect(press(root, 'Tab')).toBe(true)
  expect(root.querySelector('li > ul > li')?.textContent).toBe('B')
  expect(press(root, 'Tab', { shiftKey: true })).toBe(true)
  expect(editor.getHTML()).toBe(before)
  press(root, 'Tab', { shiftKey: true })
  expect(editor.getHTML()).toBe(before)
})

it.each([['Backspace', 10], ['Delete', 5]] as const)('joins two tasks with %s and keeps one checkbox', (key, pos) => {
  const { editor, root, instance } = create(tasks, false)
  const before = editor.getHTML()
  editor.commands.setTextSelection(pos)
  expect(press(root, key)).toBe(true)
  expect(root.querySelectorAll('li input')).toHaveLength(1)
  expect(root.querySelector('input')?.checked).toBe(true)
  expect(root.querySelector('li')?.textContent).toBe('AB')
  expect(editor.state.selection.from).toBe(5)
  instance.undo()
  expect(editor.getHTML()).toBe(before)
})

it('turns the first task into a paragraph on Backspace without affecting the next task', () => {
  const { editor, root } = create(tasks, false)
  editor.commands.setTextSelection(4)
  expect(press(root, 'Backspace')).toBe(true)
  expect(root.querySelector(':scope > p')?.textContent).toBe('A')
  expect(root.querySelector('li')?.textContent).toBe('B')
  expect(root.querySelectorAll('input')).toHaveLength(1)
})

it('moves through cells with Tab and Shift+Tab and appends a row only at the end', () => {
  const { editor, root } = create('<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table><p>End</p>', false)
  editor.commands.setTextSelection(4)
  expect(press(root, 'Tab')).toBe(true)
  expect(editor.state.selection.$from.parent.textContent).toBe('B')
  expect(press(root, 'Tab', { shiftKey: true })).toBe(true)
  expect(editor.state.selection.$from.parent.textContent).toBe('A')
  expect(root.querySelectorAll('tr')).toHaveLength(1)
  press(root, 'Tab')
  press(root, 'Tab')
  expect(root.querySelectorAll('tr')).toHaveLength(2)
  expect(editor.state.selection.$from.parent.textContent).toBe('')
})

it('requests save with a Russian keyboard layout and ignores composing keystrokes', () => {
  const { instance, root } = create(undefined, false)
  let saves = 0
  instance.on('saveRequest', () => saves++)
  expect(press(root, 'ы', { code: 'KeyS', ctrlKey: true })).toBe(true)
  expect(press(root, 'ы', { code: 'KeyS', metaKey: true })).toBe(true)
  press(root, 'ы', { code: 'KeyS', ctrlKey: true, isComposing: true })
  expect(saves).toBe(2)
})

it.each(['Backspace', 'Delete'])('clears only the selected cells with %s and restores them on undo', key => {
  const { editor, root, instance } = create('<table><tbody><tr><td>A</td><td>B</td><td>C</td></tr></tbody></table><p>End</p>', false)
  const before = editor.getHTML()
  editor.commands.setCellSelection({ anchorCell: 2, headCell: 7 })
  expect(press(root, key)).toBe(true)
  expect(Array.from(root.querySelectorAll('td'), cell => cell.textContent)).toEqual(['', '', 'C'])
  instance.undo()
  expect(editor.getHTML()).toBe(before)
})

it('preserves task state when lifting a nested item with Backspace', () => {
  const { editor, root } = create(tasks, false)
  const before = editor.getHTML()
  editor.commands.setTextSelection(10)
  press(root, 'Tab')
  expect(press(root, 'Backspace')).toBe(true)
  expect(editor.getHTML()).toBe(before)
})

it('splits a checked task at the cursor with Enter and retains the trailing text', () => {
  const { editor, root } = create(tasks.replace('>A<', '>Alpha<'), false)
  editor.commands.setTextSelection(6)
  press(root, 'Enter')
  expect(Array.from(root.querySelectorAll('li'), li => li.textContent)).toEqual(['Al', 'pha', 'B'])
  expect(Array.from(root.querySelectorAll('input'), box => box.checked)).toEqual([true, false, false])
  expect(editor.state.selection.$from.parentOffset).toBe(1)
})

it('keeps the completed task when deleting an empty one above it', () => {
  const { editor, root } = create(tasks.replace(' checked>A', '>').replace('checkbox">B', 'checkbox" checked>B'), false)
  editor.commands.setTextSelection(4)
  press(root, 'Delete')
  expect(root.querySelectorAll('li')).toHaveLength(1)
  expect(root.querySelector('input')?.checked).toBe(true)
  expect(editor.state.selection.$from.parentOffset).toBe(1)
})

it('allows a new paragraph but blocks repeated Enter and blank soft lines', () => {
  const { editor, root } = create()
  editor.commands.setTextSelection(5)
  press(root, 'Enter')
  press(root, 'Enter')
  press(root, 'Enter', { shiftKey: true })
  typeText(editor, 'Next')
  expect(editor.getHTML()).toBe('<p>Text</p><p>Next</p>')
  press(root, 'Enter', { shiftKey: true })
  press(root, 'Enter', { shiftKey: true })
  typeText(editor, 'Line')
  expect(editor.getHTML()).toBe('<p>Text</p><p>Next<br>Line</p>')
})

it('rejects duplicate spaces before and after a formatted boundary', () => {
  const { editor } = create('<p>A <strong>B</strong></p>')
  editor.commands.setTextSelection(2)
  typeText(editor, ' ')
  editor.commands.setTextSelection(3)
  typeText(editor, ' ')
  expect(editor.getHTML()).toBe('<p>A <strong>B</strong></p>')
})

it('cleans blank clipboard paragraphs without losing marks or undo', () => {
  const { editor } = create('<p></p>')
  vi.stubGlobal('ClipboardEvent', Event)
  editor.view.pasteHTML('<p>A&nbsp;&nbsp;B</p><p><br></p><p><strong>C</strong></p>')
  expect(editor.getHTML()).toBe('<p>A B</p><p><strong>C</strong></p>')
  editor.commands.undo()
  expect(editor.getHTML()).toBe('<p></p>')
  editor.view.pasteText('One  two\n\n   \nThree')
  expect(editor.getHTML()).toBe('<p>One two</p><p>Three</p>')
})

it('keeps pasted whitespace and typed indentation inside pre', () => {
  const { editor } = create('<pre>x</pre>')
  editor.commands.setTextSelection(2)
  typeText(editor, '  ')
  vi.stubGlobal('ClipboardEvent', Event)
  editor.view.pasteText('y\n\n  z')
  expect(editor.state.doc.firstChild?.textContent).toBe('x  y\n\n  z')
})

it('blocks stacking empty paragraphs above text inside a section', () => {
  const { root, editor } = create('<section><p>Text</p></section>')
  editor.commands.setTextSelection(2)
  press(root, 'Enter')
  press(root, 'Enter')
  expect(root.querySelectorAll('section p')).toHaveLength(2)
})

it('handles virtual keyboard input without keydown', () => {
  const { root, editor } = create('<p></p>')
  const input = (inputType: string, data: string | null = null) =>
    root.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data }))
  expect(input('insertParagraph')).toBe(false)
  typeText(editor, 'A ')
  expect(input('insertText', ' ')).toBe(false)
  expect(input('insertText', 'B')).toBe(true)
})

it('removes blank paragraphs around pasted code but keeps blank code lines', () => {
  vi.stubGlobal('ClipboardEvent', Event)
  const { editor } = create('<p></p>')
  editor.view.pasteHTML('<p>A</p><p><br></p><pre>x\n\n  y</pre><p></p><p>B</p>')
  expect(editor.state.doc.childCount).toBe(3)
  expect(editor.state.doc.child(1).textContent).toBe('x\n\n  y')
})

it('does not replace selected text with pasted empty lines', () => {
  vi.stubGlobal('ClipboardEvent', Event)
  const { editor } = create()
  editor.commands.setTextSelection({ from: 1, to: 5 })
  editor.view.pasteHTML('<p><br></p><p><br></p>')
  expect(editor.getHTML()).toBe('<p>Text</p>')
})

it.each(['Backspace', 'Delete'])('joins words with one space on %s and undoes in one step', key => {
  const { editor, root } = create('<p>Привет красивый мир</p>')
  editor.commands.setTextSelection({ from: 8, to: 16 })
  press(root, key)
  expect(editor.getText()).toBe('Привет мир')
  expect(editor.state.selection.from).toBe(8)
  expect(editor.commands.undo()).toBe(true)
  expect(editor.getText()).toBe('Привет красивый мир')
  expect(editor.commands.redo()).toBe(true)
  expect(editor.getText()).toBe('Привет мир')
})

it('preserves a nonbreaking space and formatting on either side of a deletion', () => {
  const { editor } = create('<p><strong>A</strong> x&nbsp;<em>B</em></p>')
  editor.commands.setTextSelection({ from: 3, to: 4 })
  editor.commands.deleteSelection()
  expect(editor.getHTML()).toBe('<p><strong>A</strong>&nbsp;<em>B</em></p>')
})

it('replaces a selected word with a single space between words', () => {
  const { editor } = create('<p>A x B</p>')
  editor.commands.setTextSelection({ from: 3, to: 4 })
  typeText(editor, ' ')
  expect(editor.getText()).toBe('A B')
})

it.each(['<pre>A x B</pre>', '<p><code>A x B</code></p>'])('preserves spacing in %s after deletion', content => {
  const { editor } = create(content)
  editor.commands.setTextSelection({ from: 3, to: 4 })
  editor.commands.deleteSelection()
  expect(editor.state.doc.firstChild?.textContent).toBe('A  B')
})

it('only cleans deletion joins, including multiple steps in one transaction', () => {
  const { editor } = create('<p>A x B y C</p><p>D&nbsp;&nbsp;E</p>')
  editor.view.dispatch(editor.state.tr.delete(7, 8).delete(3, 4))
  expect(editor.getHTML()).toBe('<p>A B C</p><p>D&nbsp;&nbsp;E</p>')
  editor.commands.undo()
  expect(editor.getHTML()).toBe('<p>A x B y C</p><p>D&nbsp;&nbsp;E</p>')
})

it.each(['keyboard', 'beforeinput'])('reuses a trailing empty paragraph on Enter via %s', input => {
  const { root, editor } = create('<p>Text</p><p></p>')
  editor.commands.setTextSelection(5)
  if (input === 'keyboard') press(root, 'Enter')
  else root.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertParagraph' }))
  expect(editor.state.selection.from).toBe(7)
  typeText(editor, 'Next')
  expect(editor.getHTML()).toBe('<p>Text</p><p>Next</p>')
})

it('keeps the caret inside the section when reusing its last paragraph', () => {
  const { root, editor } = create('<section><p>Text</p><p></p></section>')
  editor.commands.setTextSelection(6)
  press(root, 'Enter')
  press(root, 'Enter')
  typeText(editor, 'Next')
  expect(Array.from(root.querySelectorAll('section p'), p => p.textContent)).toEqual(['Text', 'Next'])
})

it.each([1, 5])('drops only the empty paragraph created at position %i when the caret leaves', pos => {
  const { root, editor } = create()
  editor.commands.setTextSelection(pos)
  press(root, 'Enter')
  expect(editor.state.selection.from).toBe(pos === 1 ? 1 : 7)
  expect(editor.state.selection.$from.parent.textContent).toBe('')
  editor.commands.setTextSelection(pos === 1 ? 5 : 3)
  expect(editor.getHTML()).toBe('<p>Text</p>')
  expect(editor.state.selection.from).toBe(3)
})

it('keeps text entered above a paragraph and removes an unused line on blur', () => {
  const { root, editor } = create()
  editor.commands.setTextSelection(1)
  press(root, 'Enter')
  typeText(editor, 'Above')
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  press(root, 'Enter')
  root.dispatchEvent(new FocusEvent('blur'))
  expect(editor.getHTML()).toBe('<p>Above</p><p>Text</p>')
})

it.each([1, 5])('removes a new paragraph at %i after typing and erasing its text', pos => {
  const { root, editor } = create()
  editor.commands.setTextSelection(pos)
  press(root, 'Enter')
  typeText(editor, 'Temporary')
  const { $from } = editor.state.selection
  expect($from.parent.textContent).toBe('Temporary')
  editor.view.dispatch(editor.state.tr.delete($from.start(), $from.end()))
  expect(editor.state.doc.childCount).toBe(2)
  if (pos === 1) editor.commands.setTextSelection(5)
  else root.dispatchEvent(new FocusEvent('blur'))
  expect(editor.getHTML()).toBe('<p>Text</p>')
})

it('keeps the insertion point in a blank paragraph for its own toolbar and dialogs', () => {
  const { root, editor, search } = create()
  editor.commands.setTextSelection(5)
  press(root, 'Enter')
  const before = editor.state.doc
  const caret = editor.state.selection.from
  for (const target of [
    search.closest('.ophx-toolbar')!.querySelector('button')!,
    document.querySelector('.ophx-link-popover__input')!,
    document.querySelector('.ophx-label-popover input')!,
  ]) {
    expect(target).toBeTruthy()
    root.dispatchEvent(new FocusEvent('blur', { relatedTarget: target }))
    expect(editor.state.doc.eq(before)).toBe(true)
    expect(editor.state.selection.from).toBe(caret)
  }
  const other = create()
  const otherButton = other.search.closest('.ophx-toolbar')!.querySelector('button')!
  root.dispatchEvent(new FocusEvent('blur', { relatedTarget: otherButton }))
  expect(editor.getHTML()).toBe('<p>Text</p>')
})

it('removes the unused paragraph when focus moves to the toolbar search field', () => {
  const { root, editor, search } = create()
  editor.commands.setTextSelection(5)
  press(root, 'Enter')
  expect(editor.state.doc.childCount).toBe(2)
  root.dispatchEvent(new FocusEvent('blur', { relatedTarget: search }))
  expect(editor.getHTML()).toBe('<p>Text</p>')
})

it('removes an existing empty paragraph on blur without touching other blank lines', () => {
  const { root, editor } = create('<p>Text</p><p></p><p>More</p><p></p>')
  editor.commands.setTextSelection(7)
  root.dispatchEvent(new FocusEvent('blur'))
  expect(editor.getHTML()).toBe('<p>Text</p><p>More</p><p></p>')
})

it('removes an original paragraph emptied by deleting its text when moving away', () => {
  const { editor } = create('<p>Old</p><p>More</p>')
  editor.commands.setTextSelection(4)
  editor.view.dispatch(editor.state.tr.delete(1, 4))
  expect(editor.getHTML()).toBe('<p></p><p>More</p>')
  editor.commands.setTextSelection(4)
  expect(editor.getHTML()).toBe('<p>More</p>')
  expect(editor.state.selection.from).toBe(2)
})

const exitCases = [
  '<pre>    Text</pre>',
  '<blockquote><p>Text</p></blockquote>',
  '<ul><li><p>Text</p></li></ul>',
  '<ol><li><p>Text</p></li></ol>',
  '<ul data-type="checklist"><li><p><input type="checkbox" checked>Text</p></li></ul>',
]
it.each(exitCases)('continues then exits %s on a blank final line', html => {
  const { root, editor } = create(html + '<p></p>')
  const before = editor.getHTML()
  editor.state.doc.descendants((node, pos) => {
    if (node.isText) editor.commands.setTextSelection(pos + node.nodeSize)
  })
  expect(press(root, 'Enter')).toBe(true)
  expect(editor.state.selection.$from.parent.type.name === 'codeBlock' || editor.state.selection.$from.depth > 1).toBe(true)
  expect(press(root, 'Enter')).toBe(true)
  expect(editor.getHTML()).toBe(before)
  expect(editor.state.selection.$from.depth).toBe(1)
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  editor.commands.insertContent('After')
  expect(root.lastElementChild?.outerHTML).toBe('<p>After</p>')
})

it.each(exitCases)('Alt+Enter exits from the middle without splitting %s', html => {
  const { root, editor } = create(html + '<p>Next</p>')
  const before = editor.getHTML()
  editor.state.doc.descendants((node, pos) => {
    if (node.text?.includes('Text')) editor.commands.setTextSelection(pos + 2)
  })
  expect(press(root, 'Enter', { altKey: true })).toBe(true)
  expect(editor.state.selection.$from.depth).toBe(1)
  expect(editor.getHTML()).toBe(before.replace('<p>Next', '<p></p><p>Next'))
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
})

it.each(['ul', 'ol', 'ul data-type="checklist"'])('lifts an empty nested item one level in %s', tag => {
  const close = tag.split(' ')[0]
  const box = tag.includes('checklist') ? '<input type="checkbox">' : ''
  const item = (text: string) => '<li><p>' + box + text + '</p>'
  const { editor, root } = create('<' + tag + '>' + item('A') + '<' + tag + '>' + item('B') +
    '</li>' + item('') + '</li></' + close + '></li></' + close + '><p></p>')
  const p = root.querySelectorAll('li p')[2]
  editor.commands.setTextSelection(editor.view.posAtDOM(p, p.childNodes.length))
  expect(press(root, 'Enter')).toBe(true)
  expect(editor.state.selection.$from.depth).toBe(3)
  expect(root.querySelectorAll(':scope > :is(ul,ol) > li')).toHaveLength(2)
  expect(root.querySelectorAll('input')).toHaveLength(box ? 3 : 0)
})

it('exits auto-indented code on virtual keyboard paragraph input', () => {
  const { root, editor } = create('<pre>  Text\n  </pre><p>Next</p>')
  editor.commands.setTextSelection(10)
  root.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertParagraph' }))
  expect(editor.getHTML()).toBe('<pre>  Text</pre><p></p><p>Next</p>')
})

it('Alt+Enter leaves the entire nested list and preserves the following items', () => {
  const { root, editor } = create('<ol><li><p>A</p><ul><li><p>B</p></li></ul></li><li><p>C</p></li></ol><p>Next</p>')
  editor.commands.setTextSelection(editor.view.posAtDOM(root.querySelector('ul p')!, 0))
  const before = editor.getHTML()
  press(root, 'Enter', { altKey: true })
  editor.commands.insertContent('After')
  expect(editor.getHTML()).toBe(before.replace('</ol>', '</ol><p>After</p>'))
})

it('preserves empty lines in the middle of code and leaves nonempty last lines in the block', () => {
  const { root, editor } = create('<pre>A\n\nB</pre><p>Next</p>')
  editor.commands.setTextSelection(3)
  press(root, 'Enter')
  editor.commands.setTextSelection(5)
  press(root, 'Enter')
  expect(editor.state.selection.$from.parent.type.name).toBe('codeBlock')
  expect(editor.state.doc.firstChild?.textContent).toBe('A\n\n\n\nB')
})
