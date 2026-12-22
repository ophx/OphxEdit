import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

let instance: OphxEditor
function create() {
  if (!globalThis.ClipboardEvent) vi.stubGlobal('ClipboardEvent', Event)
  const element = document.body.appendChild(document.createElement('div'))
  instance = new OphxEditor({ element, content: '<p></p>' })
  instance.editor.view.setProps({ handleScrollToSelection: () => true })
  return instance.editor.view
}
afterEach(() => {
  instance.destroy()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('turns Word paragraphs into editable headings and nested lists, removing conditional markers', () => {
  const view = create()
  const item = (level: number, marker: string, text: string) =>
    `<p class="MsoListParagraph" style="mso-list:l0 level${level} lfo1"><!--[if !supportLists]--><span style="font-family:Symbol"><span style="mso-list:Ignore">${marker}<span>&nbsp; </span></span></span><!--[endif]-->${text}<o:p>&nbsp;</o:p></p>`
  view.pasteHTML('<html><head><style>.MsoHeading2{font-size:30pt}</style></head><body><p class="MsoHeading2">Title</p>' +
    item(1, '3.', 'First') + item(2, '·', '<b>Nested</b>') + item(1, '4.', 'Second') + '</body></html>')
  expect(instance.getHTML()).toContain('<h2>Title</h2><ol start="3"><li><p>First</p><ul><li><p><strong>Nested</strong></p></li></ul></li><li><p>Second</p></li></ol>')
})

it('retains semantic emphasis, links and browser images without page-specific styles or locked spans', () => {
  create().pasteHTML(`<p contenteditable="false"><span style="font-family:Arial;color:red;font-weight:700;font-style:italic;text-decoration-line:underline">Text</span>
    <a href="https://example.org">Link</a></p><img src="https://example.org/photo.png" alt="Photo">
    <table><tr><td style="background:red">Cell</td></tr></table>`)
  const html = instance.getHTML()
  for (const tag of ['strong', 'em', 'u', 'table']) expect(html).toContain('<' + tag + '>')
  expect(html).toContain('href="https://example.org"')
  expect(html).toContain('src="https://example.org/photo.png"')
  expect(html).not.toMatch(/contenteditable|Arial|red|style=/)
})

it('pastes plain text on Ctrl+Shift+V even when the clipboard also supplies Word markup', () => {
  const view = create()
  view.dom.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ctrlKey: true, shiftKey: true, key: 'V', keyCode: 86 }))
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: {
    files: [], types: ['text/plain','text/html'],
    getData: (type: string) => type === 'text/html' ? '<p><b>Text</b></p>' : type === 'text/plain' ? 'Text' : '',
  } })
  view.dom.dispatchEvent(event)
  expect(instance.getHTML()).toBe('<p>Text</p>')
})

it('reads hidden Office list markers without moving intervening text or guessing ordinary numbers', () => {
  const view = create()
  const item = (text: string) => `<p style="mso-list: l1 level1 lfo2"><!--[if !supportLists]><span style="mso-list:Ignore">•&nbsp;</span><![endif]-->${text}</p>`
  view.pasteHTML(item('One') + 'Between' + item('Two') + '<p>3. Ordinary text</p>')
  expect(instance.getHTML()).toContain('<ul><li><p>One</p></li></ul><p>Between</p><ul><li><p>Two</p></li></ul><p>3. Ordinary text</p>')
})

it('preserves OPHX-only attributes on an internal clipboard round trip', () => {
  const view = create()
  instance.setContent('<p data-indent="2"><mark data-label="note">Note</mark></p>')
  instance.editor.commands.selectAll()
  const { dom } = view.serializeForClipboard(view.state.selection.content())
  view.pasteHTML(dom.innerHTML)
  expect(instance.getHTML()).toContain('<p data-indent="2"><mark data-label="note">Note</mark></p>')
})

it('preserves multiword language names when pasting technical text', () => {
  const view = create()
  view.pasteHTML('<pre><code class="language-Visual Basic">Example</code></pre>')
  expect(instance.getHTML()).toContain('class="language-Visual Basic"')
})

it('cleans pasted quotes across marks and undoes the paste in one step', () => {
  const view = create()
  view.pasteHTML('<blockquote cite="https://example.org"><p>Первый&nbsp;&nbsp;абзац</p>' +
    '<p><br></p><p>&nbsp;</p><p>Второй&nbsp;<strong>&nbsp;абзац</strong></p></blockquote>')
  const quote = view.dom.querySelector('blockquote')!
  expect(quote.getAttribute('cite')).toBe('https://example.org')
  expect(quote.querySelectorAll('p')).toHaveLength(2)
  expect(quote.textContent?.replaceAll('\u00a0', ' ')).toBe('Первый абзацВторой абзац')
  expect(quote.querySelector('strong')?.textContent).toBe('абзац')
  expect(instance.undo()).toBe(true)
  expect(instance.getHTML()).toBe('<p></p>')
})

it('cleans nested quotes without changing code or the structure of lists and tables', () => {
  const view = create()
  view.pasteHTML('<blockquote><p></p><blockquote><p>A&nbsp;&nbsp;B</p><p></p><p>C</p></blockquote>' +
    '<pre>x\n\n  y</pre><ul><li><p>Item</p></li></ul>' +
    '<table><tbody><tr><td><p></p></td></tr></tbody></table><p></p></blockquote>')
  const quote = view.dom.querySelector('blockquote')!
  expect(quote.querySelectorAll(':scope > p')).toHaveLength(0)
  expect(quote.querySelector('blockquote')?.innerHTML).toBe('<p>A B</p><p>C</p>')
  expect(instance.getHTML()).toContain('<pre>x\n\n  y</pre>')
  expect(quote.querySelector('li p')?.textContent).toBe('Item')
  expect(quote.querySelector('td p')).not.toBeNull()
})

it('does not overwrite a selection with an empty quotation', () => {
  const view = create()
  instance.setContent('<p>Keep</p>')
  instance.editor.commands.setTextSelection({ from: 1, to: 5 })
  view.pasteHTML('<blockquote><p><br></p><p>&nbsp;</p></blockquote>')
  expect(instance.getHTML()).toBe('<p>Keep</p>')
})

it('keeps prose between two empty quotes', () => {
  const view = create()
  view.pasteHTML('<blockquote><p><br></p></blockquote><p>Keep</p><blockquote><p></p></blockquote>')
  expect(instance.getHTML()).toBe('<p>Keep</p>')
})

it.each([
  '<span>Это&nbsp;&nbsp;пример  оформленной&nbsp; цитаты</span>',
  'Это&nbsp;&nbsp;пример <strong>&nbsp;оформленной</strong>  цитаты',
  '<p>Это&#8239; пример&#8201;&#8201;оформленной&#8195;цитаты</p>',
  '<span>Это&#8194;пример&#8194;оформленной&#8194;цитаты</span>',
])('normalizes browser spacing in pasted prose: %s', html => {
  const view = create()
  view.pasteHTML(html)
  expect(instance.getText().replaceAll('\u00a0', ' ')).toBe('Это пример оформленной цитаты')
})

it('normalizes plain text pasted into an existing paragraph', () => {
  const view = create()
  instance.setContent('<p>До после</p>')
  instance.editor.commands.setTextSelection(4)
  view.pasteText('Это  пример\u2002оформленной  цитаты ')
  expect(instance.getText()).toBe('До Это пример оформленной цитаты после')
})

it.each(['<span>&nbsp;&nbsp;</span>', '<p>&nbsp;&nbsp;</p>'])('does not replace selected text with %s', html => {
  const view = create()
  instance.setContent('<p>A x B</p>')
  instance.editor.commands.setTextSelection({ from: 3, to: 4 })
  view.pasteHTML(html)
  expect(instance.getText()).toBe('A x B')
})

it('preserves formatting when normalizing a fragment without a paragraph', () => {
  const view = create()
  view.pasteHTML('<span>Это&nbsp;&nbsp;<strong>пример</strong> <code>x&nbsp;&nbsp;y</code></span>')
  expect(instance.getHTML()).toBe('<p>Это <strong>пример</strong> <code>x&nbsp;&nbsp;y</code></p>')
})
