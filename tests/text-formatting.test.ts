import { afterEach, expect, it } from 'vitest'
import { exportOphx, importOphx } from '../src/editor/ophx-archive.js'
import { OphxEditor } from '../src/editor/ophx-editor.js'
import { createZip, readZipEntryText } from './helpers/zip.js'

const options = { specVersion: '0.4.7' }
const toolbar = document.createElement('div')
let instance: OphxEditor

function create(content = '<p>Text</p>') {
  const element = document.createElement('div')
  document.body.append(toolbar, element)
  instance = new OphxEditor({ element, toolbar, content, locale: 'ru' })
  return instance.editor
}

afterEach(() => {
  instance?.destroy()
  document.body.replaceChildren()
})

async function roundTrip(body: string) {
  create()
  await instance.loadOphx(await exportOphx(body, options))
  const saved = await instance.saveOphx()
  await instance.loadOphx(saved)
  return new DOMParser().parseFromString(instance.getHTML(), 'text/html')
}

it('keeps plain pre, wrapped code and language classes distinct with whitespace intact', async () => {
  const text = '  SELECT  1;\n\t-- test\n  '
  const doc = await roundTrip(`<pre>${text}</pre><pre><code>${text}</code></pre>
    <pre><code class="language-sql">${text}</code></pre><p>After</p>`)
  const blocks = doc.querySelectorAll('pre')
  expect(blocks).toHaveLength(3)
  for (const block of blocks) expect(block.textContent).toBe(text)
  expect(blocks[0].childElementCount).toBe(0)
  expect(blocks[1].querySelector('code')?.hasAttribute('class')).toBe(false)
  expect(blocks[2].querySelector('code')?.className).toBe('language-sql')
  expect(doc.querySelector('p')?.textContent).toBe('After')
})

it('round-trips inline meaning, title and language through the editor', async () => {
  const doc = await roundTrip('<p>H<sub>2</sub>O m<sup>3</sup> <small>note</small> <q>words</q> ' +
    '<abbr title="A &amp; B">AB</abbr> <code class="language-js">a &lt; b</code></p>')
  for (const [tag, text] of Object.entries({ sub: '2', sup: '3', small: 'note', q: 'words', abbr: 'AB' })) {
    expect(doc.querySelector(tag)?.textContent).toBe(text)
  }
  expect(doc.querySelector('abbr')?.title).toBe('A & B')
  expect(doc.querySelector('code.language-js')?.textContent).toBe('a < b')
})

it('does not extend an abbreviation when typing at its end', () => {
  const editor = create('<p><abbr title="Definition">ABC</abbr></p>')
  editor.commands.setTextSelection(4)
  editor.commands.insertContent(' text')
  expect(instance.getHTML()).toContain('ABC</abbr> text')
})

it('toggles strike across inline code and exports semantic marks only in 0.4.7', async () => {
  const editor = create('<p>one <code>two</code> three</p>')
  editor.commands.setTextSelection({ from: 1, to: 14 })
  expect(editor.commands.toggleStrike()).toBe(true)
  expect(instance.getHTML()).toContain('<s>one <code>two</code> three</s>')
  const saved = await instance.saveOphx(options)
  expect(await readZipEntryText(saved, 'document.html')).toContain('<del>one <code>two</code> three</del>')
  await instance.loadOphx(saved)
  editor.commands.setTextSelection({ from: 1, to: 14 })
  editor.commands.toggleStrike()
  expect(instance.getHTML()).toContain('one <code>two</code> three')
})

it('normalizes presentation tags for 0.4.7 without losing nested content', async () => {
  const html = '<p><b>A<i>B</i></b><u>C</u><strike>D</strike></p>'
  const doc = await importOphx(await exportOphx(html, options))
  expect(doc.html).toContain('<strong>A<em>B</em></strong><ins>C</ins><del>D</del>')
})

it('switches script position and changes paragraph style from the toolbar', () => {
  const editor = create()
  editor.commands.setTextSelection({ from: 1, to: 5 })
  const click = (selector: string) => toolbar.querySelector<HTMLButtonElement>(selector)!.click()
  click('[data-action="sub"]')
  expect(instance.getHTML()).toContain('<sub>Text</sub>')
  click('[data-action="sup"]')
  expect(instance.getHTML()).toContain('<sup>Text</sup>')
  expect(instance.getHTML()).not.toContain('<sub>')
  click('[data-action="pre"]')
  expect(instance.getHTML()).toContain('<pre>Text</pre>')
  expect(toolbar.querySelector('.ophx-toolbar__style-label')?.textContent).toBe('Блок технического текста')
  expect(toolbar.querySelector<HTMLButtonElement>('[data-action="code"]')?.disabled).toBe(true)
  click('[data-value="p"]')
  expect(instance.getHTML()).toContain('<p>Text</p>')
})

it('preserves quote sources and change metadata', async () => {
  const doc = await roundTrip('<blockquote cite="https://example.org"><p><q cite="#a">word</q> <cite>book</cite> ' +
    '<del cite="old" datetime="2026-01-01">A</del><ins cite="new" datetime="2026-01-02">B</ins></p></blockquote>')
  expect(doc.querySelector('blockquote')?.getAttribute('cite')).toBe('https://example.org')
  expect(doc.querySelector('q')?.getAttribute('cite')).toBe('#a')
  expect(doc.querySelector('cite')?.textContent).toBe('book')
  expect(doc.querySelector('del[cite="old"]')?.getAttribute('datetime')).toBe('2026-01-01')
  expect(doc.querySelector('ins[cite="new"]')?.getAttribute('datetime')).toBe('2026-01-02')
})

it.each([
  '<pre>  <code>x</code></pre>', '<pre><code>x</code> </pre>', '<pre>\n<code>x</code></pre>',
  '<pre><code>x</code>\t</pre>', '<pre><code><strong>x</strong></code></pre>',
  '<p><code class="other">x</code></p>', '<pre><strong>x</strong></pre>', '<pre>x<code>y</code></pre>', '<p><abbr>AB</abbr></p>'])(
  'rejects markup that would lose structure: %s', async html => {
    const zip = await createZip([
      { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
      { name: 'ophx.xml', content: '<ophx version="0.4.7"/>' },
      { name: 'meta.xml', content: '<metadata/>' },
      { name: 'document.html', content: `<!doctype html><html><head><meta charset="utf-8"><title>T</title></head><body>${html}</body></html>` },
    ])
    await expect(importOphx(zip)).rejects.toThrow(/pre|title|language-/)
    await expect(exportOphx(html, options)).rejects.toThrow(/pre|title|language-/)
  },
)

it('clears only selected inline marks and restores all of them in one undo', () => {
  const editor = create('<h2 id="intro"><strong>A<em>BC</em>D</strong></h2><p>After</p>')
  editor.view.setProps({ handleScrollToSelection: () => true })
  const before = editor.getHTML()
  editor.commands.setTextSelection({ from: 2, to: 4 })
  expect(instance.clearFormatting()).toBe(true)
  expect(editor.getHTML()).toBe('<h2 id="intro"><strong>A</strong>BC<strong>D</strong></h2><p>After</p>')
  expect(instance.clearFormatting()).toBe(false)
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
})

it('removes semantic marks across paragraphs without recreating a URL link', async () => {
  const editor = create('<p><a href="https://example.org">https://example.org</a> <abbr title="Term">X</abbr></p>' +
    '<p><del><code>Y</code></del><ins>Z</ins><mark data-label="важно">!</mark></p>')
  editor.commands.selectAll()
  expect(instance.clearFormatting()).toBe(true)
  const saved = await importOphx(await instance.saveOphx(options))
  expect(saved.html).toBe('<p>https://example.org X</p><p>YZ!</p>')
})

it('skips clearing formatting for a cursor, plain text, view and fill modes', () => {
  const editor = create('<p><strong>A</strong>B</p>')
  editor.commands.setTextSelection(1)
  expect(instance.clearFormatting()).toBe(false)
  editor.commands.setTextSelection({ from: 2, to: 3 })
  expect(instance.clearFormatting()).toBe(false)
  editor.commands.setTextSelection({ from: 1, to: 2 })
  instance.setMode('view')
  expect(instance.clearFormatting()).toBe(false)
  instance.setMode('fill')
  expect(instance.clearFormatting()).toBe(false)
  instance.setMode('edit')
})

it('inserts an empty code block at the caret and keeps newlines inside it', () => {
  const editor = create('<p>BeforeAfter</p>')
  editor.view.setProps({ handleScrollToSelection: () => true })
  editor.commands.setTextSelection(7)
  const button = toolbar.querySelector<HTMLButtonElement>('[data-action="pre"]')!
  expect(button.getAttribute('aria-label')).toContain('Блок технического текста')
  expect(toolbar.querySelector('[data-action="code"]')?.getAttribute('aria-label')).toContain('Технический текст')
  button.click()
  expect(editor.getHTML()).toContain('<p>Before</p><pre></pre><p>After</p>')
  expect(editor.state.selection.$from.parent.type.name).toBe('codeBlock')
  editor.commands.insertContent('let n = 1')
  for (let i = 0; i < 3; i++) {
    editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  }
  expect(editor.state.selection.$from.parent.textContent).toBe('let n = 1\n\n\n')
})

it('edits the code language independently of the text and restores it from OPHX', async () => {
  const editor = create('<pre>  SELECT  1</pre>')
  const badge = editor.view.dom.querySelector<HTMLButtonElement>('.ophx-code-language button')!
  const input = editor.view.dom.querySelector<HTMLInputElement>('.ophx-code-language input')!
  expect(badge.textContent).toBe('Атрибут не задан')
  const edit = (value: string, key: string) => {
    badge.click()
    input.value = value
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  }
  edit('sql', 'Enter')
  expect(badge.textContent).toBe('sql')
  edit('js', 'Escape')
  expect(badge.textContent).toBe('sql')
  badge.click()
  input.value = 'sqlite'
  input.blur()
  expect(instance.getHTML()).toContain('<pre><code class="language-sqlite">  SELECT  1</code></pre>')
  expect(instance.getHTML()).not.toContain('ophx-code-language')
  await instance.loadOphx(await instance.saveOphx(options))
  expect(editor.view.dom.querySelector('.ophx-code-language button')?.textContent).toBe('sqlite')
})

it('wraps selected paragraphs in one block quote and restores their formatting on a second click', () => {
  const editor = create('<p>Before</p><p><strong>One</strong></p><p>Two</p><p>After</p>')
  const before = editor.getHTML()
  const button = toolbar.querySelector<HTMLButtonElement>('[data-action="blockquote"]')!
  editor.commands.setTextSelection({ from: 10, to: 16 })
  button.click()
  expect(editor.getHTML()).toBe('<p>Before</p><blockquote><p><strong>One</strong></p><p>Two</p></blockquote><p>After</p>')
  expect(button.getAttribute('aria-pressed')).toBe('true')
  button.click()
  expect(editor.getHTML()).toBe(before)
  expect(button.getAttribute('aria-pressed')).toBe('false')
})

it('continues a block quote with Enter and exits on a blank paragraph', () => {
  const editor = create('<p>Quote</p><p>After</p>')
  editor.view.setProps({ handleScrollToSelection: () => true })
  editor.commands.setTextSelection(6)
  toolbar.querySelector<HTMLButtonElement>('[data-action="blockquote"]')!.click()
  const enter = () => editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  enter()
  expect(editor.isActive('blockquote')).toBe(true)
  expect(editor.state.selection.$from.parent.content.size).toBe(0)
  enter()
  expect(editor.isActive('blockquote')).toBe(false)
  expect(editor.getHTML()).toBe('<blockquote><p>Quote</p></blockquote><p></p><p>After</p>')
})

it('toggles inline code across paragraphs without merging them', () => {
  const before = '<p>Before A</p><p>B</p><p>C After</p>'
  const editor = create(before)
  editor.commands.setTextSelection({ from: 8, to: 15 })
  const button = toolbar.querySelector<HTMLButtonElement>('[data-action="code"]')!
  button.click()
  expect(editor.getHTML()).toBe('<p>Before <code>A</code></p><p><code>B</code></p><p><code>C</code> After</p>')
  button.click()
  expect(editor.getHTML()).toBe(before)
})

it('joins selected HTML lines into one literal block with the block button', async () => {
  const editor = create('<p><code>&lt;div&gt;</code></p><p>&lt;input/&gt;</p><p>&lt;/div&gt;</p><p>After</p>')
  editor.view.setProps({ handleScrollToSelection: () => true })
  const before = editor.getHTML()
  editor.commands.setTextSelection({ from: 1, to: 24 })
  toolbar.querySelector<HTMLButtonElement>('[data-action="pre"]')!.click()
  const expected = '<pre>&lt;div&gt;\n&lt;input/&gt;\n&lt;/div&gt;</pre><p>After</p>'
  expect(editor.getHTML()).toBe(expected)
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
  editor.commands.redo()
  await instance.loadOphx(await instance.saveOphx(options))
  expect(editor.getHTML()).toBe(expected)
})

it('preserves surrounding prose, indentation, line breaks and blank lines', () => {
  const editor = create('<p>Before A<br>B</p><p></p><p>C After</p>')
  editor.view.setProps({ handleScrollToSelection: () => true })
  editor.commands.insertContentAt(10, '  ')
  editor.commands.setTextSelection({ from: 8, to: 18 })
  toolbar.querySelector<HTMLButtonElement>('[data-action="pre"]')!.click()
  expect(editor.getHTML()).toBe('<p>Before </p><pre>A\n  B\n\nC</pre><p> After</p>')
})

it('keeps a single selected fragment inline with the code button', () => {
  const editor = create('<p>Before A After</p>')
  editor.commands.setTextSelection({ from: 8, to: 9 })
  toolbar.querySelector<HTMLButtonElement>('[data-action="code"]')!.click()
  expect(editor.getHTML()).toBe('<p>Before <code>A</code> After</p>')
})

function codeKey(key: string, modifiers: KeyboardEventInit = {}) {
  const view = instance.editor.view
  view.setProps({ handleScrollToSelection: () => true })
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers })
  view.dom.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
}

it('indents code, continues indentation, outdents and exits with Ctrl+Enter', () => {
  const editor = create('<pre>let x</pre>')
  editor.commands.setTextSelection(1)
  codeKey('Tab')
  expect(editor.state.selection.from).toBe(5)
  editor.commands.setTextSelection(10)
  codeKey('Enter')
  expect(editor.state.doc.firstChild?.textContent).toBe('    let x\n    ')
  codeKey('Tab', { shiftKey: true })
  expect(editor.state.doc.firstChild?.textContent).toBe('    let x\n')
  codeKey('Enter', { ctrlKey: true })
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(editor.state.doc.firstChild?.textContent).toBe('    let x\n')
})

it('indents selected lines once, skips the next line and preserves selection and OPHX whitespace', async () => {
  const editor = create('<pre><code class="language-js">a\nb\nc</code></pre>')
  editor.commands.setTextSelection({ from: 1, to: 5 })
  codeKey('Tab')
  const indented = '    a\n    b\nc'
  expect(editor.state.doc.firstChild?.textContent).toBe(indented)
  expect(editor.state.selection.empty).toBe(false)
  const file = await instance.saveOphx(options)
  codeKey('Tab', { shiftKey: true })
  expect(editor.state.doc.firstChild?.textContent).toBe('a\nb\nc')
  expect(editor.state.selection).toMatchObject({ from: 1, to: 5 })
  editor.commands.undo()
  expect(editor.state.doc.firstChild?.textContent).toBe(indented)
  await instance.loadOphx(file)
  expect(editor.state.doc.firstChild?.textContent).toBe(indented)
})

it('outdents partial indentation and imported tabs at the start of a line', () => {
  const editor = create('<pre>  a\n\tb</pre>')
  editor.commands.setTextSelection(1)
  codeKey('Tab', { shiftKey: true })
  expect(editor.state.doc.firstChild?.textContent).toBe('a\n\tb')
  editor.commands.setTextSelection(3)
  codeKey('Tab', { shiftKey: true })
  expect(editor.state.doc.firstChild?.textContent).toBe('a\nb')
})

it('toggles a code block back to text and tracks the active button at the caret', () => {
  const editor = create('<p>Before</p><pre><code class="language-js">a\n    b\n\nc</code></pre><p>After</p>')
  editor.view.setProps({ handleScrollToSelection: () => true })
  const button = toolbar.querySelector<HTMLButtonElement>('[data-action="pre"]')!
  const before = editor.getHTML()
  expect(button.getAttribute('aria-pressed')).toBe('false')
  editor.commands.setTextSelection(15)
  expect(button.classList.contains('is-active')).toBe(true)
  expect(button.getAttribute('aria-pressed')).toBe('true')
  button.click()
  expect(editor.getHTML()).toBe('<p>Before</p><p>a<br>    b<br><br>c</p><p>After</p>')
  expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
  expect(button.getAttribute('aria-pressed')).toBe('false')
  expect(button.classList.contains('is-active')).toBe(false)
  editor.commands.undo()
  expect(editor.getHTML()).toBe(before)
})

it('removes code formatting on a second click with the text still selected', () => {
  const editor = create('<p>Example</p>')
  editor.commands.setTextSelection({ from: 1, to: 8 })
  const button = toolbar.querySelector<HTMLButtonElement>('[data-action="pre"]')!
  button.click()
  expect(editor.state.selection.empty).toBe(false)
  expect(editor.getHTML()).toBe('<pre>Example</pre><p></p>')
  button.click()
  expect(editor.getHTML()).toBe('<p>Example</p><p></p>')
})

it('toggles joined lines back to text without moving to the following paragraph', () => {
  const editor = create('<p>A</p><p>B</p><p>After</p>')
  editor.commands.setTextSelection({ from: 1, to: 5 })
  const button = toolbar.querySelector<HTMLButtonElement>('[data-action="pre"]')!
  button.click()
  expect(button.getAttribute('aria-pressed')).toBe('true')
  button.click()
  expect(editor.getHTML()).toBe('<p>A<br>B</p><p>After</p>')
})

it.each(['\nabc', '\n\n  abc\n', '\n', '\n  ', '\n\n\n'])('preserves initial code line breaks through repeated saves: %j', async text => {
  const editor = create('<pre></pre><pre><code class="language-js"></code></pre>')
  const tr = editor.state.tr.insertText(text, 3).insertText(text, 1)
  editor.view.dispatch(tr)
  for (let i = 0; i < 2; i++) {
    await instance.loadOphx(await instance.saveOphx(options))
    expect(editor.state.doc.child(0).textContent).toBe(text)
    expect(editor.state.doc.child(1).textContent).toBe(text)
    expect(editor.state.doc.child(1).attrs.language).toBe('js')
  }
})

it.each(['Visual Basic', 'трололо  тест'])('preserves the full language name "%s" in document.html', async language => {
  const editor = create('<pre>example</pre>')
  const root = editor.view.dom
  root.querySelector<HTMLButtonElement>('.ophx-code-language button')!.click()
  const input = root.querySelector<HTMLInputElement>('.ophx-code-language input')!
  input.value = '  ' + language + '  '
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  const file = await instance.saveOphx(options)
  expect(await readZipEntryText(file, 'document.html')).toContain(`<code class="language-${language}">example</code>`)
  await instance.loadOphx(file)
  expect(editor.state.doc.firstChild?.attrs.language).toBe(language)
  expect(root.querySelector('.ophx-code-language button')?.textContent).toBe(language)
  root.querySelector<HTMLButtonElement>('.ophx-code-language button')!.click()
  const field = root.querySelector<HTMLInputElement>('.ophx-code-language input')!
  expect(field.value).toBe(language)
  field.value = '   '
  field.blur()
  expect(editor.state.doc.firstChild?.attrs.language).toBeNull()
})

it('enables the eraser for formatted selections in edit mode and preserves the heading', () => {
  const editor = create('<h2><strong>ABC</strong></h2><p>After</p>')
  editor.view.setProps({ handleScrollToSelection: () => true })
  const button = toolbar.querySelector<HTMLButtonElement>('[data-action="clearFormatting"]')!
  expect(button.title).toBe('Очистить форматирование')
  expect(button.disabled).toBe(true)
  editor.commands.setTextSelection({ from: 2, to: 3 })
  expect(button.disabled).toBe(false)
  instance.setMode('view')
  expect(button.disabled).toBe(true)
  instance.setMode('edit')
  button.click()
  expect(editor.getHTML()).toBe('<h2><strong>A</strong>B<strong>C</strong></h2><p>After</p>')
  expect(button.disabled).toBe(true)
  editor.commands.undo()
  expect(editor.getHTML()).toBe('<h2><strong>ABC</strong></h2><p>After</p>')
})
