import type { Editor } from '@tiptap/core'
import type { OphxLocale } from './i18n.js'
import { defaultPopoverContainer, scrollRoots, toolbarOwners } from './dom-scope.js'
import { canEditStructure } from './extensions.js'
import { applyColumnWidths } from './table-resize.js'

function insertTable(editor: Editor, rows: number, cols: number, header: boolean) {
  editor.chain().focus().insertTable({ rows, cols, withHeaderRow: rows > 1 && header })
    .command(({ tr }) => {
      const { $from } = tr.selection
      for (let depth = $from.depth; depth > 0; depth--) {
        const table = $from.node(depth)
        if (table.type.name !== 'table') continue
        const pos = $from.before(depth)
        tr.setNodeAttribute(pos, 'width', '100%')
        applyColumnWidths(tr, table, pos, Array(cols).fill(100 / cols))
        return true
      }
      return false
    }).run()
}

export function mountTablePicker(
  editor: Editor, labels: OphxLocale['toolbar'],
  container = defaultPopoverContainer(editor.view.dom),
  button?: HTMLButtonElement, anchor?: () => HTMLElement,
) {
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const roots = scrollRoots(editor.view.dom)
  const form = doc.createElement('form')
  form.className = 'ophx-table-popover'
  form.setAttribute('role', 'dialog')
  form.setAttribute('aria-label', labels.tablePopover)
  form.hidden = true
  form.innerHTML = `
    <strong></strong><output aria-live="polite"></output>
    <div class="ophx-table-popover__grid"></div>
    <fieldset hidden disabled>
      <label class="ophx-table-popover__label"><span></span><input name="cols" type="number" min="1" max="20" value="3" required></label>
      <label class="ophx-table-popover__label"><span></span><input name="rows" type="number" min="1" max="30" value="3" required></label>
    </fieldset>
    <label class="ophx-table-popover__header"><input name="header" type="checkbox" checked></label>
    <button class="ophx-table-popover__toggle" type="button"></button>
    <button class="ophx-table-popover__insert" type="submit" hidden></button>
  `
  const grid = form.querySelector('div')!
  const output = form.querySelector('output')!
  const fields = form.querySelector('fieldset')!
  const [cols, rows, header] = form.querySelectorAll('input')
  const [toggle, submit] = form.querySelectorAll('button')
  form.querySelector('strong')!.textContent = labels.tablePopover
  cols.previousElementSibling!.textContent = labels.cols
  rows.previousElementSibling!.textContent = labels.rows
  header.parentElement!.append(' ', labels.headerRow)
  submit.textContent = labels.insertTable
  container.append(form)
  toolbarOwners.set(form, editor.view.dom)
  button?.setAttribute('aria-haspopup', 'dialog')
  button?.setAttribute('aria-expanded', 'false')

  let atCaret = false
  function position() {
    const rect = atCaret ? editor.view.coordsAtPos(editor.state.selection.from) : anchor!().getBoundingClientRect()
    form.style.left = Math.max(8, Math.min(rect.left, win.innerWidth - form.offsetWidth - 8)) + 'px'
    form.style.top = Math.max(8, Math.min(rect.bottom + 8, win.innerHeight - form.offsetHeight - 8)) + 'px'
  }

  function close() {
    form.hidden = true
    button?.setAttribute('aria-expanded', 'false')
    win.removeEventListener('resize', position)
    doc.removeEventListener('click', outside)
    for (const root of roots) root.removeEventListener('scroll', position, true)
    if (!button) {
      editor.off('destroy', close)
      form.remove()
    }
  }

  function outside(event: MouseEvent) {
    const path = event.composedPath()
    if (!path.includes(form) && !(button && path.includes(button))) close()
  }

  const cells: HTMLButtonElement[] = []
  function highlight(x: number, y: number) {
    cols.value = String(x)
    rows.value = String(y)
    output.value = x + ' × ' + y
    cells.forEach((cell, index) => {
      cell.classList.toggle('is-active', index % 10 < x && Math.floor(index / 10) < y)
      cell.tabIndex = index === (y - 1) * 10 + x - 1 ? 0 : -1
    })
  }

  for (let y = 1; y <= 8; y++) {
    for (let x = 1; x <= 10; x++) {
      const cell = doc.createElement('button')
      cell.type = 'button'
      cell.setAttribute('aria-label', labels.cols + ' ' + x + ', ' + labels.rows + ' ' + y)
      cell.onfocus = () => highlight(x, y)
      cell.onmouseenter = () => {
        if (grid.matches(':focus-within') && !cell.matches(':focus')) cell.focus({ preventScroll: true })
        else highlight(x, y)
      }
      cell.onclick = () => {
        highlight(x, y)
        form.requestSubmit()
      }
      cell.onkeydown = event => {
        const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
        const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
        if (!dx && !dy) return
        event.preventDefault()
        if (x + dx >= 1 && x + dx <= 10) cells[(y + dy - 1) * 10 + x + dx - 1]?.focus()
      }
      cells.push(cell)
      grid.append(cell)
    }
  }

  function mode(manual: boolean) {
    fields.hidden = fields.disabled = submit.hidden = !manual
    grid.hidden = output.hidden = manual
    toggle.textContent = manual ? labels.tableGrid ?? 'Choose on grid' : labels.customSize ?? 'Custom size'
    header.disabled = manual && rows.valueAsNumber < 2
    position()
    if (manual) {
      cols.focus()
      cols.select()
    } else {
      highlight(3, 3)
      grid.querySelector<HTMLButtonElement>('[tabindex="0"]')!.focus()
    }
  }
  toggle.onclick = () => mode(fields.disabled)
  rows.oninput = () => { header.disabled = rows.valueAsNumber < 2 }
  form.onmousedown = event => event.stopPropagation()
  form.onsubmit = event => {
    event.preventDefault()
    if (canEditStructure(editor)) insertTable(editor, rows.valueAsNumber, cols.valueAsNumber, header.checked)
    close()
  }
  form.onkeydown = event => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    close()
    if (atCaret) editor.view.focus()
    else button?.focus()
  }

  function open(caret = false) {
    if (!canEditStructure(editor)) return
    if (!form.hidden && !caret) return close()
    atCaret = caret || !anchor
    form.reset()
    form.hidden = false
    button?.setAttribute('aria-expanded', 'true')
    mode(false)
    win.addEventListener('resize', position)
    doc.addEventListener('click', outside)
    for (const root of roots) root.addEventListener('scroll', position, true)
    if (!button) editor.on('destroy', close)
  }
  return { open, destroy() { close(); form.remove() } }
}
