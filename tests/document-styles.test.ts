import { readFileSync } from 'node:fs'
import { afterEach, expect, it } from 'vitest'
import { defaultDocumentStyles, mountDocumentPreview } from '../src/editor/document-styles.js'

function preview() {
  const surface = document.createElement('div')
  surface.className = 'ophx-editor-surface'
  surface.innerHTML = '<h2>Title</h2><table><tbody><tr><td>Cell</td></tr></tbody></table><ol><li>One</li></ol>'
  document.body.append(surface)
  const controller = mountDocumentPreview(surface)
  return { ...controller, surface, css: () => document.querySelector(`[data-ophx-preview-style="${surface.dataset.ophxPreview}"]`)?.textContent }
}

afterEach(() => {
  document.body.replaceChildren()
  document.querySelectorAll('[data-ophx-preview-style]').forEach(node => node.remove())
})

it('applies document styles to headings, cells and list markers only in the active surface', () => {
  const a = preview()
  const b = preview()
  a.update(`
    html body { padding: 18px }
    body h2 { margin: 14px 0; border-bottom: 2px solid blue }
    table { width: 83%; border-collapse: collapse }
    table :is(th,td) { padding: 9px 13px; background: #abcdff }
    ol { list-style-type: lower-roman }
  `)
  const read = (selector: string) => getComputedStyle(a.surface.querySelector(selector)!)
  expect(getComputedStyle(a.surface).paddingTop).toBe('18px')
  expect(read('h2').marginTop).toBe('14px')
  expect(read('h2').borderBottomWidth).toBe('2px')
  expect(read('table').width).toBe('83%')
  expect(read('td').paddingLeft).toBe('13px')
  expect(read('td').backgroundColor).toBe('rgb(171, 205, 255)')
  expect(read('ol').listStyleType).toBe('lower-roman')
  expect(getComputedStyle(b.surface.querySelector('td')!).paddingLeft).not.toBe('13px')
  a.update('')
  expect(read('td').paddingLeft).not.toBe('13px')
})

it('scopes variables, root selectors and OPHX contents without modifying host variables', () => {
  const a = preview()
  a.update(`:root, :host { --ink: blue; --space: 8px }
    section[data-type="toc"] > h2 { color: var(--ink); margin: var(--space) }
    td { border: 1px solid var(--ink) }`)
  const css = a.css()!
  const prefix = '--doc-' + a.surface.dataset.ophxPreview + '-'
  expect(css).toContain(prefix + 'ink')
  expect(css).toContain('var(' + prefix + 'space)')
  expect(css).toContain('1px solid var(' + prefix + 'ink)')
  expect(css).toContain('section[data-type="toc"]')
  expect(css).not.toContain(':host')
})

it('discards external resources, overlay rules and selectors escaping the surface', () => {
  const a = preview()
  a.update(`@import "https://example.org/theme.css";
    body + div, body ~ aside { color: pink }
    [title="("], aside { color: red }
    p::before { content: "injected" }
    p { position: fixed; background-image: url(test.png); --unsafe: url(test.png); color: green }
  `)
  expect(a.css()).toContain('green')
  expect(a.css()).not.toMatch(/pink|red|fixed|url|unsafe|injected|example/)
})

it('keeps editor controls usable and drops stale rules when switching styles', () => {
  const a = preview()
  a.surface.innerHTML = '<h2>Title<button>Fold</button></h2><section data-type="toc"><h2>Contents</h2></section>'
  a.update('body * { padding: 37px } section[data-type="toc"] > h2 { margin-left: 35px }')
  expect(getComputedStyle(a.surface.querySelector('button')!).paddingLeft).not.toBe('37px')
  const heading = a.surface.querySelector('section h2')!
  expect(getComputedStyle(heading).marginLeft).toBe('35px')
  a.update('h2 { color: blue }')
  expect(getComputedStyle(heading).marginLeft).not.toBe('35px')
  expect(getComputedStyle(heading).color).toBe('rgb(0, 0, 255)')
})

it('restores browser typography for full document styles without resetting the editor for partial styles', () => {
  const a = preview()
  a.update('body { font-size: 14px } h2 { font-size: 21px }')
  expect(a.css()).toContain('font:revert')
  expect(getComputedStyle(a.surface.querySelector('h2')!).fontSize).toBe('21px')
  a.update('h2 { color: red }')
  expect(a.css()).not.toContain('font:revert')
})

it('restores list items after a host reset and respects the document numbering style', () => {
  const style = document.createElement('style')
  style.textContent = 'ol, ul, li { list-style: none } li { display: block }\n' +
    readFileSync('src/editor/ophx.css', 'utf8')
  document.body.append(style)
  const a = preview()
  a.surface.insertAdjacentHTML('beforeend', '<ul data-type="checklist"><li>Task</li></ul>')
  const item = a.surface.querySelector('ol > li')!
  expect(getComputedStyle(item).display).toBe('list-item')
  expect(getComputedStyle(item).listStyle).not.toBe('none')
  expect(getComputedStyle(a.surface.querySelector('ul > li')!).listStyle).toBe('none')
  a.update('ol { list-style-type: lower-roman }')
  expect(getComputedStyle(item.parentElement!).listStyleType).toBe('lower-roman')
})

it('keeps the first row border off dlcaption when previewing legacy glossary CSS', () => {
  const view = preview()
  view.surface.innerHTML = '<dl><dlcaption>Terms</dlcaption><dt>A</dt><dd>B</dd></dl>'
  view.update(`
    dl > caption { margin-bottom: 4px; }
    dl > *:nth-child(1):not(caption),
    dl > *:nth-child(2),
    dl > caption + * + * { border-top: 1px solid red; }
  `)
  const read = (tag: string) => getComputedStyle(view.surface.querySelector(tag)!)
  expect(read('dlcaption').borderTopWidth).not.toBe('1px')
  expect(read('dlcaption').marginBottom).toBe('4px')
  expect(read('dt').borderTopWidth).toBe('1px')
  expect(read('dd').borderTopWidth).toBe('1px')
  view.destroy()
})

it('uses OPHX document typography and compact table cells with the built-in stylesheet', () => {
  const view = preview()
  view.surface.querySelector('td')!.innerHTML = '<p>Cell</p>'
  view.update(defaultDocumentStyles()['default.css'])
  const read = (selector: string) => getComputedStyle(view.surface.querySelector(selector)!)
  expect(getComputedStyle(view.surface).lineHeight).toBe('normal')
  expect(getComputedStyle(view.surface).fontSize).toBe('14px')
  expect(read('table').borderCollapse).toBe('collapse')
  expect(read('td').padding).toBe('6px 8px')
  expect(read('td p').marginBottom).toBe('0px')
  expect(view.css()).toContain('font:revert')
  view.destroy()
})

it('applies image presentation from the active sheet only to document icons', () => {
  const view = preview()
  view.surface.innerHTML = '<p><img width="32"><img class="ProseMirror-separator"></p><div class="ophx-image-node"><img></div>'
  const [icon, separator, figure] = view.surface.querySelectorAll('img')
  view.update('p, img { display: inline-block } p img { height: 24px !important; object-fit: cover; object-position: 25% 75% }')
  const style = getComputedStyle(icon)
  expect(style.display).toBe('inline-block')
  expect(style.height).toBe('24px')
  expect(style.objectFit).toBe('cover')
  expect(style.objectPosition).toBe('25% 75%')
  expect(view.css()).toContain('24px !important')
  for (const other of [separator, figure, view.surface.querySelector('p')!]) {
    expect(getComputedStyle(other).display).not.toBe('inline-block')
  }
  view.update('p { color: blue }')
  expect(getComputedStyle(icon).height).not.toBe('24px')
  expect(icon.getAttribute('width')).toBe('32')
})

it('uses the document template for default inline icon sizing', () => {
  const view = preview()
  view.surface.innerHTML = '<p><img></p>'
  view.update(defaultDocumentStyles()['default.css'])
  const style = getComputedStyle(view.surface.querySelector('img')!)
  expect(style.height).toBe(style.fontSize)
  expect(style.objectFit).toBe('contain')
  expect(view.css()).toMatch(/img:not\(figure > img\)[^{]*\{[^}]*vertical-align:\s*middle/)
})
