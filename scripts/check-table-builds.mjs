import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'

const { window } = new JSDOM('<body></body>', { url: 'https://example.test' })
for (const key of ['window', 'Event', 'CustomEvent', 'document', 'Node', 'HTMLElement', 'Element', 'MutationObserver',
  'DOMParser', 'navigator', 'localStorage', 'getComputedStyle', 'HTMLTableElement', 'HTMLTableCellElement']) {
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
    console.log(name, 'OK')
  } finally {
    editor.destroy()
  }
}
window.close()
