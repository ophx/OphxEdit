import { closeHistory } from '@tiptap/pm/history'
import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { CellSelection, isInTable, selectedRect } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'
import type { OphxLocale } from './i18n.js'
import { headerState } from './table-header.js'
import { clipboardHasText, runClipboardAction, type ClipboardAction } from './table-clipboard.js'

type TableAction = 'addRowBefore' | 'addRowAfter' | 'deleteRow' | 'addColumnBefore' |
  'addColumnAfter' | 'deleteColumn' | 'deleteTable' | 'toggleHeaderRow' | 'mergeCells' | 'splitCell'

function selectTarget(editor: Editor, cell: Element, event: MouseEvent) {
  const { state, view } = editor
  const selection = state.selection
  const start = view.posAtDOM(cell, 0)
  const node = state.doc.nodeAt(start - 1)
  if (!node || !['cell', 'header_cell'].includes(node.type.spec.tableRole)) return false
  if (selection instanceof CellSelection) {
    let inside = false
    selection.forEachCell((_, pos) => { if (pos === start - 1) inside = true })
    if (inside) return true
  }
  const doc = cell.ownerDocument
  const hit = typeof doc.elementFromPoint === 'function'
    ? view.posAtCoords({ left: event.clientX, top: event.clientY }) : null
  const pos = hit && hit.pos >= start && hit.pos < start + node.nodeSize - 1 ? hit.pos : start
  if (!(selection instanceof CellSelection) && !selection.empty &&
      (hit ? pos >= selection.from && pos <= selection.to :
        selection.from >= start && selection.to < start + node.nodeSize - 1)) return true
  view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(pos))))
  return isInTable(editor.state)
}

export function mountTableMenu(editor: Editor, container: HTMLElement | ShadowRoot,
  locale: OphxLocale, onClipboardError: (message: string) => void) {
  const root = editor.view.dom
  const doc = root.ownerDocument
  const win = doc.defaultView!
  const t = locale.toolbar
  const menu = doc.createElement('div')
  menu.className = 'ophx-table-menu'
  menu.setAttribute('role', 'menu')
  menu.setAttribute('aria-label', t.tableActions)
  let listeners: AbortController | undefined

  function close() {
    listeners?.abort()
    listeners = undefined
    menu.remove()
  }

  function dismiss() {
    close()
    editor.view.focus()
  }

  function group(label: string) {
    const title = doc.createElement('div')
    title.className = 'ophx-table-menu__group'
    title.textContent = label
    title.setAttribute('role', 'presentation')
    menu.append(title)
  }

  function item(action: TableAction | ClipboardAction | 'tableCaption', label: string, enabled: boolean, checked?: boolean) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.tabIndex = -1
    button.dataset.command = action
    button.setAttribute('role', checked === undefined ? 'menuitem' : 'menuitemcheckbox')
    if (checked !== undefined) button.setAttribute('aria-checked', String(checked))
    button.disabled = !enabled
    button.textContent = label
    button.addEventListener('mousedown', event => event.preventDefault())
    button.addEventListener('click', () => {
      if (!menu.isConnected || button.disabled || !canEditStructure(editor)) return
      if (action === 'tableCaption') {
        editCaption()
        return
      }
      close()
      editor.view.focus()
      if (action === 'copy' || action === 'cut' || action === 'paste') {
        void runClipboardAction(editor, action).catch(() => {
          if (!editor.isDestroyed) onClipboardError(t.clipboardUnavailable!)
        })
      } else {
        editor.commands[action]()
      }
    })
    menu.append(button)
    return button
  }

  function editCaption() {
    const { table, tableStart } = selectedRect(editor.state)
    const form = doc.createElement('form')
    const label = doc.createElement('label')
    label.textContent = t.tableCaption!
    const input = doc.createElement('input')
    input.value = table.attrs.caption ?? ''
    label.append(input)
    const save = doc.createElement('button')
    save.type = 'submit'
    save.textContent = t.saveCaption!
    form.append(label, save)
    const apply = (value: string | null) => {
      const state = editor.state
      if (canEditStructure(editor) && state.doc.nodeAt(tableStart - 1) === table &&
          value !== table.attrs.caption) {
        const tr = closeHistory(state.tr)
        tr.setNodeAttribute(tableStart - 1, 'caption', value)
        tr.setNodeAttribute(tableStart - 1, 'captionContent', null)
        editor.view.dispatch(tr)
      }
      dismiss()
    }
    form.onsubmit = event => {
      event.preventDefault()
      if (input.value === table.attrs.caption) dismiss()
      else apply(input.value.trim() || null)
    }
    if (table.attrs.caption != null) {
      const remove = doc.createElement('button')
      remove.type = 'button'
      remove.textContent = t.removeCaption!
      remove.onclick = () => apply(null)
      form.append(remove)
    }
    menu.setAttribute('role', 'dialog')
    menu.replaceChildren(form)
    input.focus()
    input.select()
  }

  function open(x: number, y: number, keyboard: boolean) {
    close()
    menu.setAttribute('role', 'menu')
    menu.replaceChildren()
    const { state } = editor
    const rect = selectedRect(state)
    const header = headerState(state)!
    const clipboard = win.navigator.clipboard
    const writable = !state.selection.empty && (typeof clipboard?.writeText === 'function' ||
      (typeof clipboard?.write === 'function' && typeof win.ClipboardItem === 'function'))
    group(t.editGroup!)
    item('cut', t.cut!, writable)
    item('copy', t.copy!, writable)
    const paste = item('paste', t.paste!, !!(clipboard?.read || clipboard?.readText))
    void clipboardHasText(win.navigator).then(hasText => {
      if (hasText === false) paste.disabled = true
    })
    group(t.tableGroup!)
    item('tableCaption', t.tableCaption!, true)
    item('addRowBefore', t.addRowBefore!, true)
    item('addRowAfter', t.addRow, true)
    item('addColumnBefore', t.addColumnBefore!, true)
    item('addColumnAfter', t.addColumn, true)
    item('deleteRow', t.deleteRow, rect.bottom - rect.top < rect.map.height)
    item('deleteColumn', t.deleteColumn, rect.right - rect.left < rect.map.width)
    item('deleteTable', t.deleteTable!, true)
    item('toggleHeaderRow', t.headerRow, header.available, header.enabled)
    group(t.cellsGroup!)
    item('mergeCells', t.mergeCells!, editor.can().mergeCells())
    item('splitCell', t.splitCell!, editor.can().splitCell())

    container.append(menu)
    const clamp = (value: number, max: number) => Math.max(6, Math.min(value, max - 6))
    const position = () => {
      menu.style.left = clamp(x, win.innerWidth - menu.offsetWidth) + 'px'
      menu.style.top = clamp(y, win.innerHeight - menu.offsetHeight) + 'px'
    }
    position()
    menu.scrollTop = 0
    listeners = new win.AbortController()
    const { signal } = listeners
    const outside = (event: Event) => { if (!event.composedPath().includes(menu)) close() }
    doc.addEventListener('pointerdown', outside, { capture: true, signal })
    doc.addEventListener('contextmenu', outside, { capture: true, signal })
    doc.addEventListener('scroll', outside, { capture: true, signal })
    win.addEventListener('resize', position, { signal })
    win.addEventListener('blur', close, { signal })
    doc.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        dismiss()
      } else if (menu.querySelector('form')) {
        return
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>('button:enabled'))
        const index = buttons.findIndex(button => button.matches(':focus'))
        const last = buttons.length - 1
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? last :
          event.key === 'ArrowDown' ? (index + 1) % buttons.length : index <= 0 ? last : index - 1
        buttons[next]?.focus()
      } else if (event.key === 'Tab') close()
    }, { capture: true, signal })
    if (keyboard) menu.querySelector<HTMLButtonElement>('button:enabled')?.focus()
  }

  function context(event: MouseEvent) {
    if (!canEditStructure(editor)) return
    const target = event.target instanceof Element ? event.target.closest('td,th') : null
    if (!target || !root.contains(target) || !selectTarget(editor, target, event)) return
    event.preventDefault()
    open(event.clientX, event.clientY, false)
  }
  function keyboard(event: KeyboardEvent) {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
    if (!canEditStructure(editor) || !isInTable(editor.state)) return
    event.preventDefault()
    const { left, bottom } = editor.view.coordsAtPos(editor.state.selection.from)
    open(left, bottom, true)
  }
  root.addEventListener('contextmenu', context)
  root.addEventListener('keydown', keyboard)
  root.addEventListener('ophx:editablechange', close)
  editor.on('selectionUpdate', close)
  editor.on('update', close)
  return () => {
    close()
    root.removeEventListener('contextmenu', context)
    root.removeEventListener('keydown', keyboard)
    root.removeEventListener('ophx:editablechange', close)
    editor.off('selectionUpdate', close)
    editor.off('update', close)
  }
}
