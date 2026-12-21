import { afterEach, expect, it, vi } from 'vitest'
import { OphxEditor } from '../src/editor/ophx-editor.js'

let instance: OphxEditor
afterEach(() => instance.destroy())

function setup(bounds = [0, 240, 500, 1000], tableWidth = '') {
  instance = new OphxEditor({
    element: document.createElement('div'), editableStorageKey: null,
    content: '<table' + tableWidth + '><thead><tr><th colspan="2">AB</th><th>C</th></tr></thead>' +
      '<tbody><tr><td colwidth="180pt">A</td><td width="26%">B</td><td width="50%">C</td></tr></tbody></table>',
  })
  const root = instance.editor.view.dom
  const cols = Array.from(root.querySelectorAll('col'))
  const cells = root.querySelectorAll('td')
  cols.forEach((col, i) => {
    const rect = new DOMRect(bounds[i], 20, bounds[i + 1] - bounds[i], 35)
    for (const el of [col, cells[i]]) vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(rect)
  })
  return (type: string, x: number, i = 0) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x })
    const target = type === 'mousedown' ? cells[i] : window
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
}

function widths() {
  return Array.from(instance.editor.view.dom.querySelectorAll('col'), col => col.style.width)
}

it('previews adjacent widths, then commits the grid as one undoable change', () => {
  const mouse = setup()
  expect(widths()).toEqual(['240px', '26%', '50%'])
  const before = instance.getHTML()
  expect(mouse('mousedown', 240)).toBe(true)
  mouse('mousemove', 300)
  expect(widths()).toEqual(['30%', '20%', '50%'])
  expect(instance.getHTML()).toBe(before)
  mouse('mouseup', 300)
  expect(instance.getHTML()).toContain('width="30%"')
  expect(instance.getHTML()).not.toContain('colwidth')
  instance.editor.commands.undo()
  expect(instance.getHTML()).toBe(before)
})

it('preserves spanning headers and proportional widths through OPHX 0.4.7', async () => {
  const mouse = setup()
  mouse('mousedown', 500, 1)
  mouse('mouseup', 600)
  await instance.loadOphx(await instance.saveOphx({ specVersion: '0.4.7' }))
  expect(widths()).toEqual(['24%', '36%', '40%'])
  expect(instance.editor.view.dom.querySelector('th')?.getAttribute('width')).toBe('60%')
})

it('ignores the left edge, unmeasurable tables and read-only documents', () => {
  const mouse = setup()
  vi.spyOn(instance.editor.view, 'posAtCoords').mockReturnValue(null)
  expect(mouse('mousedown', 0)).toBe(false)
  expect(mouse('mousedown', 1000, 2)).toBe(false)
  instance.setEditable(false)
  mouse('mousedown', 240)
  mouse('mousemove', 300)
  expect(widths()).toEqual(['240px', '26%', '50%'])
  mouse('mouseup', 300)
})

it('clamps a drag and cancels with Escape', () => {
  const mouse = setup()
  mouse('mousedown', 240, 1)
  mouse('mousemove', 900)
  expect(widths()).toEqual(['47.5%', '2.5%', '50%'])
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  mouse('mouseup', 900)
  expect(widths()).toEqual(['240px', '26%', '50%'])
})

it('rounds three equal columns without losing a percentage point', () => {
  const mouse = setup([0, 300, 600, 900])
  mouse('mousedown', 300)
  mouse('mouseup', 390)
  expect(widths()).toEqual(['43.3333%', '23.3333%', '33.3333%'])
  const html = new DOMParser().parseFromString(instance.getHTML(), 'text/html')
  expect(Array.from(html.querySelectorAll('td'), cell => cell.getAttribute('width')))
    .toEqual(['43%', '24%', '33%'])
})

it('discards an unfinished drag when switching to view mode', () => {
  const mouse = setup()
  mouse('mousedown', 240)
  mouse('mousemove', 300)
  instance.setEditable(false)
  mouse('mouseup', 300)
  expect(widths()).toEqual(['240px', '26%', '50%'])
})

it('tracks single pixels during a drag without expanding a narrow table on release', () => {
  const mouse = setup([0, 240, 500, 1000], ' width="75%"')
  const before = instance.getHTML()
  mouse('mousedown', 240)
  mouse('mousemove', 241)
  expect(widths()).toEqual(['24.1%', '25.9%', '50%'])
  mouse('mousemove', 243)
  expect(widths()).toEqual(['24.3%', '25.7%', '50%'])
  expect(instance.getHTML()).toBe(before)
  mouse('mouseup', 243)
  expect(widths()).toEqual(['24.3%', '25.7%', '50%'])
  expect(instance.getHTML()).toContain('<table width="75%">')
  expect(instance.getHTML()).not.toContain('24.3%')
  instance.editor.commands.undo()
  expect(widths()).toEqual(['240px', '26%', '50%'])
})

function outerSetup() {
  const mouse = setup()
  const table = instance.editor.view.dom.querySelector('table')!
  vi.spyOn(table, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 120))
  Object.defineProperty(table.parentElement!, 'clientWidth', { value: 1000 })
  const hover = () => table.querySelectorAll('td')[2].dispatchEvent(
    new MouseEvent('mousemove', { bubbles: true, clientX: 999 }))
  return { mouse, table, hover }
}

it('previews the outer edge live, scales pixel columns and undoes the entire drag', () => {
  const { mouse, table, hover } = outerSetup()
  const before = instance.getHTML()
  hover()
  expect(table.classList.contains('ophx-table-resizing')).toBe(true)
  expect(mouse('mousedown', 998, 2)).toBe(true)
  mouse('mousemove', 748)
  expect(table.style.width).toBe('75%')
  expect(widths()).toEqual(['24%', '26%', '50%'])
  expect(instance.getHTML()).toBe(before)
  mouse('mouseup', 698)
  expect(instance.editor.view.dom.querySelector('table')!.style.width).toBe('70%')
  expect(table.classList.contains('ophx-table-resizing')).toBe(false)
  instance.editor.commands.undo()
  expect(instance.getHTML()).toBe(before)
  expect(instance.editor.view.dom.querySelector('table')!.style.width).toBe('')
})

it('restores table and column proportions after an archive round trip', async () => {
  const { mouse } = outerSetup()
  mouse('mousedown', 1000, 2)
  mouse('mouseup', 650)
  await instance.loadOphx(await instance.saveOphx())
  expect(instance.editor.view.dom.querySelector('table')!.style.width).toBe('65%')
  expect(widths()).toEqual(['24%', '26%', '50%'])
})

it('limits the outer edge to the available space and cancels without changing the document', () => {
  const { mouse, table } = outerSetup()
  const before = instance.getHTML()
  mouse('mousedown', 1000, 2)
  mouse('mousemove', 1200)
  expect(table.style.width).toBe('100%')
  mouse('mousemove', 650)
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  mouse('mouseup', 650)
  expect(instance.getHTML()).toBe(before)
  expect(instance.editor.view.dom.querySelector('table')!.style.width).toBe('')
  expect(widths()).toEqual(['240px', '26%', '50%'])
})
