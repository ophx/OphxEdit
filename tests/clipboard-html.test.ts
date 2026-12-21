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
