import { imageConversion } from './image-conversion.js'
import { scrollRoots } from './dom-scope.js'
import type { PasteImages } from './image-paste.js'
import { editFigureCaption } from './figure-caption.js'
import { updateContents } from './toc-command.js'
import { tableCaptionSeed } from './caption-numbering.js'
import { glossaryActions, glossaryRow } from './glossary.js'
import { headingSection } from './section-menu.js'
import { closeHistory } from '@tiptap/pm/history'
import type { Editor } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { CellSelection, isInTable, selectedRect } from '@tiptap/pm/tables'
import { canEditStructure } from './extensions.js'
import { format, type OphxLocale } from './i18n.js'
import { insertionActions } from './toolbar.js'
import { headerState, toggleTableHeader } from './table-header.js'
import { clipboardHasContent, runClipboardAction, type ClipboardAction } from './table-clipboard.js'

type MenuKind = 'image' | 'table' | 'text' | 'insert' | 'heading' | 'glossary'

type TableAction = 'addRowBefore' | 'addRowAfter' | 'deleteRow' | 'addColumnBefore' |
  'addColumnAfter' | 'deleteColumn' | 'deleteTable' | 'mergeCells' | 'splitCell'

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
  locale: OphxLocale, onClipboardError: (message: string) => void, pasteImages: PasteImages) {
  const root = editor.view.dom
  const doc = root.ownerDocument
  const win = doc.defaultView!
  const t = locale.toolbar
  const menu = doc.createElement('div')
  menu.className = 'ophx-table-menu'
  menu.setAttribute('role', 'menu')
  let listeners: AbortController | undefined

  function close() {
    collapse()
    listeners?.abort()
    listeners = undefined
    menu.remove()
  }

  function dismiss() {
    close()
    editor.view.focus()
  }

  let active: { trigger: HTMLButtonElement; panel: HTMLElement; reposition: () => void } | undefined

  function collapse() {
    if (!active) return
    active.trigger.setAttribute('aria-expanded', 'false')
    active.panel.hidden = true
    active = undefined
  }

  function submenu(label: string, ...items: HTMLButtonElement[]) {
    const trigger = doc.createElement('button')
    trigger.type = 'button'
    trigger.tabIndex = -1
    trigger.textContent = label
    trigger.setAttribute('role', 'menuitem')
    trigger.setAttribute('aria-haspopup', 'menu')
    trigger.setAttribute('aria-expanded', 'false')
    const panel = doc.createElement('div')
    panel.setAttribute('role', 'menu')
    panel.setAttribute('aria-label', label)
    panel.className = 'ophx-table-menu__submenu'
    panel.hidden = true
    panel.append(...items)
    menu.append(trigger, panel)

    const reposition = () => {
      const box = menu.getBoundingClientRect()
      const left = box.right + panel.offsetWidth <= win.innerWidth - 6
        ? box.right - 2 : box.left - panel.offsetWidth + 2
      panel.style.left = Math.max(6, left) + 'px'
      panel.style.top = Math.max(6, Math.min(trigger.getBoundingClientRect().top - 5,
        win.innerHeight - panel.offsetHeight - 6)) + 'px'
    }
    const expand = () => {
      collapse()
      trigger.setAttribute('aria-expanded', 'true')
      panel.hidden = false
      active = { trigger, panel, reposition }
      reposition()
    }
    trigger.onmouseenter = expand
    trigger.onmousedown = event => event.preventDefault()
    trigger.onclick = () => {
      expand()
      panel.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
    }
  }

  function command(action: string, label: string, enabled: boolean, run: () => void, checked?: boolean) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.tabIndex = -1
    button.dataset.command = action
    button.setAttribute('role', checked === undefined ? 'menuitem' : 'menuitemcheckbox')
    if (checked !== undefined) button.setAttribute('aria-checked', String(checked))
    button.disabled = !enabled
    button.textContent = label
    button.addEventListener('mousedown', event => event.preventDefault())
    button.addEventListener('click', event => {
      if (!menu.isConnected || button.disabled || !canEditStructure(editor)) return
      event.stopPropagation()
      run()
    })
    button.onmouseenter = () => { if (button.parentElement === menu) collapse() }
    menu.append(button)
    return button
  }

  function item(action: TableAction | ClipboardAction | 'tableCaption', label: string, enabled: boolean, checked?: boolean) {
    return command(action, label, enabled, () => {
      if (action === 'tableCaption') {
        editCaption()
        return
      }
      close()
      editor.view.focus()
      if (action === 'copy' || action === 'cut' || action === 'paste') {
        void runClipboardAction(editor, action, pasteImages).catch(() => {
          if (!editor.isDestroyed) onClipboardError(t.clipboardUnavailable!)
        })
      } else {
        editor.commands[action]()
      }
    }, checked)
  }

  function appendInsertActions() {
    for (const { action, label, title, run } of insertionActions(editor, locale)) {
      if (action === 'bullet') menu.append(doc.createElement('hr'))
      const button = command(action, title, true, () => {
        close()
        editor.view.focus()
        run()
      })
      // Only the toolbar's static SVG icons are HTML. Localized labels stay text.
      button.insertAdjacentHTML('afterbegin', label)
    }
    menu.append(doc.createElement('hr'))
  }

  function editCaption() {
    close()
    const { state, view } = editor
    const { table, tableStart } = selectedRect(state)
    const pos = tableStart - 1
    if (table.attrs.caption == null) {
      const prefix = tableCaptionSeed(state.doc, pos, view.dom.lang)
      view.dispatch(closeHistory(state.tr).setNodeAttribute(pos, 'caption', prefix))
    }
    const wrapper = view.nodeDOM(pos)
    if (!(wrapper instanceof HTMLElement)) return
    const field = wrapper.querySelector<HTMLElement>(':scope > table > caption > .ophx-caption-text')
    if (!field) return
    field.focus()
    const range = doc.createRange()
    range.selectNodeContents(field)
    range.collapse(false)
    const selection = doc.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    field.scrollIntoView?.({ block: 'nearest' })
  }

  function appendSectionActions() {
    const section = headingSection(editor.state)
    if (!section) return
    const toggle = (action: 'section' | 'autonumbers' | 'includeToc') => {
      close()
      const current = headingSection(editor.state)
      if (!current) return
      if (action === 'section' ? !current.canToggle : !current.canEditFlags) return
      const tr = action === 'section' ? current.toggle() : current[action].toggle()
      if (action === 'includeToc') updateContents(tr, locale)
      editor.view.dispatch(tr)
      editor.view.focus()
    }
    menu.append(doc.createElement('hr'))
    submenu(t.section!,
      command('section', t.section!, section.canToggle, () => toggle('section'), section.wrapped),
      command('autonumbers', t.headingAutonumbers!, section.canEditFlags, () => toggle('autonumbers'), section.autonumbers.checked),
      command('includeToc', t.sectionIncludeToc!, section.canEditFlags, () => toggle('includeToc'), section.includeToc.checked))
  }

  function appendGlossaryActions() {
    const actions = glossaryActions(editor)
    if (!actions) return
    const action = (name: string, label: string, run: () => void, enabled = true, checked?: boolean) =>
      command(name, label, enabled, () => {
        close()
        run()
      }, checked)
    menu.append(doc.createElement('hr'))
    action('toggleGlossaryRowHeader', t.headerRow, actions.toggleHeader, actions.canToggle, actions.header)
    action('glossaryCaption', t.tableCaption!, actions.caption)
    submenu(t.insertGroup!,
      action('insertGlossaryRowBefore', t.addRowBefore!, actions.before),
      action('insertGlossaryRowAfter', t.addRow, actions.after))
    submenu(t.deleteGroup!,
      action('deleteGlossaryRow', t.deleteRow, actions.deleteRow, actions.canDelete),
      action('deleteGlossaryList', t.deleteTable!, actions.deleteList))
  }

  function appendImageActions(selection: NodeSelection) {
    const { from, node, $from } = selection
    const figure = $from.parent.type.name === 'ophxFigure' ? $from.parent : null
    const wrap = node.attrs.textWrap
    const alignment = figure?.attrs['data-align'] ?? node.attrs.alignment
    menu.append(doc.createElement('hr'))
    const inline = node.type.name === 'inlineImage'
    const convert = imageConversion(editor.state, locale)
    command(inline ? 'convertToFigure' : 'convertToIcon', inline ? t.convertToFigure! : t.convertToIcon!,
      !!convert, () => {
        close()
        if (!convert || !editor.state.selection.eq(selection) || editor.state.doc !== selection.$from.doc) return
        editor.view.dispatch(convert().scrollIntoView())
        editor.view.focus()
      })
    if (inline) return
    command('figureCaption', t.figureCaption!, true, () => {
      close()
      editFigureCaption(editor, locale.panel.figure!)
    })
    menu.append(doc.createElement('hr'))
    function group(label: string) {
      const heading = doc.createElement('div')
      heading.className = 'ophx-table-menu__image-label'
      heading.textContent = label
      const row = doc.createElement('div')
      row.className = 'ophx-table-menu__image-row'
      row.setAttribute('role', 'group')
      row.setAttribute('aria-label', label)
      menu.append(heading, row)
      return { heading, row }
    }
    const wrapping = group(t.textWrap)
    const aligning = group(t.alignment)
    function choice(kind: 'wrap' | 'align', value: string, label: string, path: string) {
      const checked = kind === 'wrap' ? wrap === value : wrap === 'none' && alignment === value
      const button = command(kind + '-' + value, label, true, () => {
        close()
        const tr = closeHistory(editor.state.tr)
        let selected = from
        if (kind === 'wrap') {
          tr.setNodeAttribute(from, 'textWrap', value)
        } else {
          // OPHX 0.4.7 positions the whole figure, including its caption.
          const media = node.type.create({ ...node.attrs, textWrap: 'none', alignment: 'left' })
          if (figure) {
            tr.setNodeAttribute($from.before(), 'data-align', value)
            if (!node.eq(media)) tr.replaceWith(from, selection.to, media)
          } else {
            const block = editor.schema.nodes.ophxFigure.createChecked({ 'data-align': value }, media)
            tr.replaceWith(from, selection.to, block)
            selected++
          }
        }
        editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, selected)))
        editor.view.focus()
      }, checked)
      button.setAttribute('role', 'menuitemradio')
      button.setAttribute('aria-label', label)
      button.title = label
      button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
      const group = kind === 'wrap' ? wrapping : aligning
      group.row.append(button)
    }
    choice('wrap', 'none', t.textWrapNone, 'M3 3h18M6 7h12v10H6zM3 21h18')
    choice('wrap', 'left', t.textWrapLeft, 'M3 4h10v11H3zM16 5h5m-5 4.5h5M16 14h5M3 19h18')
    choice('wrap', 'right', t.textWrapRight, 'M11 4h10v11H11zM3 5h5m-5 4.5h5M3 14h5M3 19h18')
    choice('align', 'left', t.alignLeft, 'M3 4h18M3 9h11M3 14h18M3 19h11')
    choice('align', 'center', t.alignCenter, 'M3 4h18M7 9h10M3 14h18M7 19h10')
    choice('align', 'right', t.alignRight, 'M3 4h18M10 9h11M3 14h18M10 19h11')
    const wrapper = editor.view.nodeDOM(from)
    const image = wrapper instanceof Element ? wrapper.querySelector('img') : null
    const width = Math.round(image?.getBoundingClientRect().width || node.attrs.width || 0)
    if (width) {
      const hint = doc.createElement('span')
      hint.textContent = width + ' px'
      hint.title = format(t.imageSizeHint, { width })
      wrapping.heading.append(hint)
    }
  }

  function appendTableActions(targetRow?: number) {
    const rect = selectedRect(editor.state)
    const rows = rect.bottom - rect.top
    const columns = rect.right - rect.left
    const count = (label: string, n: number) => n > 1 ? label + ' × ' + n : label
    const header = headerState(editor.state, targetRow)!
    menu.append(doc.createElement('hr'))
    command('toggleHeaderRow', t.headerRow, header.available, () => {
      dismiss()
      editor.commands.command(toggleTableHeader(header.index))
    }, header.enabled)
    item('tableCaption', t.tableCaption!, true)
    submenu(t.cellsGroup!,
      item('mergeCells', t.mergeCells!, editor.can().mergeCells()),
      item('splitCell', t.splitCell!, editor.can().splitCell()))
    submenu(t.insertGroup!,
      item('addRowBefore', t.addRowBefore!, true),
      item('addRowAfter', t.addRow, true),
      item('addColumnBefore', t.addColumnBefore!, true),
      item('addColumnAfter', t.addColumn, true))
    submenu(t.deleteGroup!,
      item('deleteRow', count(t.deleteRow, rows), editor.can().deleteRow()),
      item('deleteColumn', count(t.deleteColumn, columns), editor.can().deleteColumn()),
      item('deleteTable', t.deleteTable!, editor.can().deleteTable()))
  }

  function open(x: number, y: number, keyboard: boolean, kind: MenuKind, targetRow?: number) {
    close()
    menu.dataset.kind = kind
    const labels = { image: t.image, glossary: locale.panel.glossary, insert: t.insertGroup, table: t.tableActions, heading: t.section, text: t.textActions }
    menu.setAttribute('aria-label', labels[kind] ?? 'Text actions')
    menu.replaceChildren()
    const { state } = editor
    const clipboard = win.navigator.clipboard
    const writable = !state.selection.empty && (typeof clipboard?.writeText === 'function' ||
      (typeof clipboard?.write === 'function' && typeof win.ClipboardItem === 'function'))
    if (kind === 'insert') appendInsertActions()
    else {
      item('copy', t.copy! + ' (Ctrl+C)', writable)
      item('cut', t.cut! + ' (Ctrl+X)', writable)
    }
    const paste = item('paste', t.paste! + ' (Ctrl+V)', !!(clipboard?.read || clipboard?.readText))
    void clipboardHasContent(win.navigator).then(hasContent => {
      if (hasContent === false) paste.disabled = true
    })
    if (kind === 'image' && state.selection instanceof NodeSelection) appendImageActions(state.selection)
    if (kind === 'glossary') appendGlossaryActions()
    if (kind === 'table') appendTableActions(targetRow)
    if (kind === 'heading') appendSectionActions()

    container.append(menu)
    const clamp = (value: number, max: number) => Math.max(6, Math.min(value, max - 6))
    const position = () => {
      menu.style.left = clamp(x, win.innerWidth - menu.offsetWidth) + 'px'
      menu.style.top = clamp(y, win.innerHeight - menu.offsetHeight) + 'px'
      active?.reposition()
    }
    position()
    menu.scrollTop = 0
    listeners = new win.AbortController()
    const { signal } = listeners
    const outside = (event: Event) => { if (!event.composedPath().includes(menu)) close() }
    doc.addEventListener('pointerdown', outside, { capture: true, signal })
    doc.addEventListener('contextmenu', outside, { capture: true, signal })
    for (const tree of scrollRoots(root)) tree.addEventListener('scroll', outside, { capture: true, signal })
    win.addEventListener('resize', position, { signal })
    win.addEventListener('blur', close, { signal })
    doc.addEventListener('keydown', event => {
      const path = event.composedPath()
      if (!path.includes(root) && !path.includes(menu)) return close()
      const focused = path[0]
      if (focused instanceof HTMLButtonElement && menu.contains(focused) && focused.matches('[role="menuitemradio"]') &&
          (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault()
        const row = focused.parentElement!
        const next = event.key === 'ArrowLeft' ? focused.previousElementSibling ?? row.lastElementChild
          : focused.nextElementSibling ?? row.firstElementChild
        if (next instanceof HTMLElement) next.focus()
      } else if (active && (event.key === 'ArrowLeft' || event.key === 'Escape')) {
        event.preventDefault()
        active.trigger.focus()
        collapse()
      } else if (event.key === 'ArrowRight' && focused instanceof HTMLButtonElement &&
          menu.contains(focused) && focused.hasAttribute('aria-haspopup')) {
        event.preventDefault()
        focused.click()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        dismiss()
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const scope = active && focused instanceof Element && active.panel.contains(focused) ? active.panel : menu
        if (scope === menu) collapse()
        const buttons = Array.from(scope.querySelectorAll<HTMLButtonElement>(':scope > button:enabled, :scope > .ophx-table-menu__image-row > button'))
        const index = buttons.findIndex(button => button.matches(':focus'))
        const last = buttons.length - 1
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? last :
          event.key === 'ArrowDown' ? (index + 1) % buttons.length : index <= 0 ? last : index - 1
        buttons[next]?.focus()
      } else if (event.key === 'Tab') close()
    }, { capture: true, signal })
    if (keyboard) menu.querySelector<HTMLButtonElement>(':scope > button:enabled')?.focus()
  }

  function hasSelectedText(event?: MouseEvent) {
    const { selection } = editor.state
    if (!(selection instanceof TextSelection) || selection.empty) return false
    if (!event || typeof doc.elementFromPoint !== 'function') return true
    const hit = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })
    return hit && hit.pos >= selection.from && hit.pos <= selection.to
  }

  function emptyParagraph(pos: number) {
    const { parent } = editor.state.doc.resolve(pos)
    return parent.type.name === 'paragraph' && parent.content.size === 0
  }

  function context(event: MouseEvent) {
    if (event.defaultPrevented || !canEditStructure(editor) || !(event.target instanceof Element)) return
    const cell = event.target.closest('td,th')
    const paragraph = event.target.closest('p')
    const heading = cell ? null : event.target.closest('.ophx-heading')
    const field = event.target.closest('dl > :is(dt,dd,dthd,ddhd)')
    const textBlock = field ?? heading?.querySelector('.ophx-heading__content') ?? heading
    let kind: MenuKind
    const image = event.target.closest('.ophx-image-node') ?? event.target.closest('img[src]')
    if (image && root.contains(image)) {
      const parent = image.parentNode!
      const pos = editor.view.posAtDOM(parent, Array.prototype.indexOf.call(parent.childNodes, image))
      if (!['image', 'inlineImage'].includes(editor.state.doc.nodeAt(pos)?.type.name ?? '')) return
      editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)))
      kind = 'image'
    } else if (textBlock && root.contains(textBlock)) {
      const { view, state } = editor
      const start = view.posAtDOM(textBlock, 0)
      const block = state.doc.resolve(start).parent
      if (!block.isTextblock) return
      const hit = typeof doc.elementFromPoint === 'function'
        ? view.posAtCoords({ left: event.clientX, top: event.clientY }) : null
      const pos = hit && hit.pos >= start && hit.pos <= start + block.content.size ? hit.pos : start
      if (state.selection.from < start || state.selection.from > start + block.content.size || !hasSelectedText(event)) {
        editor.commands.setTextSelection(pos)
      }
      kind = field ? 'glossary' : 'heading'
    } else if (cell && root.contains(cell)) {
      if (!selectTarget(editor, cell, event)) return
      kind = 'table'
    } else if (paragraph && root.contains(paragraph) && emptyParagraph(editor.view.posAtDOM(paragraph, 0))) {
      editor.commands.setTextSelection(editor.view.posAtDOM(paragraph, 0))
      kind = 'insert'
    } else if (hasSelectedText(event)) kind = 'text'
    else return
    event.preventDefault()
    // A right click inside a multi-row selection keeps the selection for merge/delete.
    const targetRow = kind === 'table' && cell
      ? editor.state.doc.resolve(editor.view.posAtDOM(cell, 0) - 1).index(-1) : undefined
    open(event.clientX, event.clientY, false, kind, targetRow)
  }
  function keyboard(event: KeyboardEvent) {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
    if (!canEditStructure(editor)) return
    const { selection } = editor.state
    let kind: MenuKind
    if (selection instanceof NodeSelection && ['image', 'inlineImage'].includes(selection.node.type.name)) kind = 'image'
    else if (glossaryRow(editor)) kind = 'glossary'
    else if (isInTable(editor.state)) kind = 'table'
    else if (selection.$from.parent.type.name === 'heading') kind = 'heading'
    else if (hasSelectedText()) kind = 'text'
    else if (selection.empty && emptyParagraph(selection.from)) kind = 'insert'
    else return
    event.preventDefault()
    const { left, bottom } = editor.view.coordsAtPos(selection.from)
    open(left, bottom, true, kind)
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
