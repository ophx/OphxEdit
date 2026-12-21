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
    ['bold', 'italic', 'underline', 'strike', 'highlight'],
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
  for (const action of ['search', 'q', 'clearFormatting', 'undo', 'redo']) {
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
