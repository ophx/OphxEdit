import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'

const { window } = new JSDOM('<body></body>', { url: 'https://example.test' })
for (const key of ['window', 'Event', 'CustomEvent', 'document', 'Node', 'HTMLElement', 'Element', 'MutationObserver',
  'Blob', 'File', 'FileReader', 'DOMParser', 'navigator', 'localStorage', 'getComputedStyle', 'HTMLTableElement', 'HTMLTableCellElement']) {
  Object.defineProperty(globalThis, key, { value: window[key], configurable: true })
}

const require = createRequire(import.meta.url)
const builds = {
  ESM: await import('../dist/ophx-editor.js'),
  CommonJS: require('../dist/ophx-editor.cjs'),
  standalone: await import('../dist/ophx-editor.standalone.js'),
}

for (const [name, { OphxEditor }] of Object.entries(builds)) {
  const editor = new OphxEditor({
    element: document.createElement('div'),
    content: '<table><caption>A <em>B</em></caption><thead><tr><th>Title</th></tr></thead><tbody><tr><td>Body</td></tr></tbody></table>',
  })
  try {
    const doc = new DOMParser().parseFromString(editor.getHTML(), 'text/html')
    assert.equal(doc.querySelector('table > caption > em')?.textContent, 'B')
    assert.equal(doc.querySelector('thead th')?.textContent, 'Title')
    assert.equal(doc.querySelector('tbody td')?.textContent, 'Body')
    editor.setContent('<table><tbody><tr><td>A</td><td>B</td></tr></tbody></table>')
    const positions = []
    editor.editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'tableCell') positions.push(pos)
    })
    editor.editor.commands.setCellSelection({ anchorCell: positions[0], headCell: positions[1] })
    assert.equal(editor.editor.commands.mergeCells(), true)
    assert.match(editor.getHTML(), /colspan="2"/)
    assert.equal(editor.editor.commands.splitCell(), true)
    assert.doesNotMatch(editor.getHTML(), /colspan/)
    if (name !== 'standalone') {
      // The host and editor must use the same ProseMirror selection classes.
      const { GapCursor } = name === 'ESM' ? await import('@tiptap/pm/gapcursor') : require('@tiptap/pm/gapcursor')
      editor.setContent('<hgroup><h1>Title</h1></hgroup>')
      const { view } = editor.editor
      view.dispatch(view.state.tr.setSelection(new GapCursor(view.state.doc.resolve(0))))
      assert.equal(view.state.selection.from, 2)
    }
    editor.setContent('<p>Host document</p>', { title: 'Host', specVersion: '0.4.7' })
    const revision = editor.currentRevision
    const bytes = await editor.saveOphxBytes()
    assert.ok(bytes instanceof Uint8Array)
    editor.setContent('<p>Newer edit</p>', { emitUpdate: true })
    editor.markSaved(revision)
    assert.equal(editor.isDirty, true)
    const reopened = await editor.loadOphxBytes(bytes, 'Host.ophx')
    assert.equal(reopened.filename, 'Host')
    assert.equal(editor.getText(), 'Host document')
    assert.equal(editor.canUndo(), false)
    assert.equal(editor.isDirty, false)
    console.log(name, 'OK')
  } finally {
    editor.destroy()
  }
}
window.close()
