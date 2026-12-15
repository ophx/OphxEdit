import type { Editor } from '@tiptap/core'
import type { OphxLocale } from './i18n.js'
import { searchProgress } from './extensions.js'

const groups = [
  ['bold', 'italic', 'underline', 'strike', 'highlight'],
  ['code', 'sub', 'sup', 'small'],
  ['link'],
  ['ordered', 'bullet', 'checklist'],
  ['outdent', 'indent'],
  ['blockquote', 'pre'],
  ['glossary', 'table', 'image'],
  ['toc'],
  ['q', 'clearFormatting'],
  ['undo', 'redo'],
]

export function mountToolbarLayout(host: HTMLElement, tools: HTMLElement, buttons: Map<string, HTMLButtonElement>,
  editor: Editor, t: OphxLocale['toolbar'], closeMenus: () => void) {
  const doc = host.ownerDocument
  const win = doc.defaultView!
  const format = tools.firstElementChild as HTMLElement
  const sections = groups.map(actions => {
    const group = doc.createElement('div')
    group.className = 'ophx-toolbar__group'
    group.setAttribute('role', 'group')
    if (actions.includes('undo')) group.setAttribute('aria-label', t.history)
    group.append(...actions.map(action => buttons.get(action)!))
    tools.append(group)
    return group
  })
  const find = buttons.get('search')!
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'ophx-toolbar__button ophx-toolbar__more'
  more.textContent = '⋯'
  more.title = t.moreTools!
  more.setAttribute('aria-label', more.title)
  more.setAttribute('aria-expanded', 'false')
  more.hidden = true
  tools.append(find, more)
  const overflow = doc.createElement('div')
  overflow.className = 'ophx-toolbar__overflow'
  overflow.hidden = true
  host.append(overflow)
  function hideOverflow() {
    more.setAttribute('aria-expanded', 'false')
    overflow.hidden = true
  }
  more.onmousedown = event => event.preventDefault()
  more.onclick = () => {
    if (!overflow.hidden) return hideOverflow()
    closeMenus()
    if (!bar.hidden) closeSearch()
    overflow.hidden = false
    more.setAttribute('aria-expanded', 'true')
  }
  function outsideOverflow(event: Event) {
    const path = event.composedPath()
    if (!path.includes(more) && !path.includes(overflow)) hideOverflow()
  }
  doc.addEventListener('pointerdown', outsideOverflow)
  // Close before executing the action so floating controls can anchor to More.
  overflow.addEventListener('click', event => {
    if ((event.target as Element).closest('button')) hideOverflow()
  }, true)
  let disposed = false
  let lastWidth = 0
  function layout() {
    const available = tools.clientWidth
    if (disposed || !available || available === lastWidth) return
    lastWidth = available
    hideOverflow()
    for (const section of sections) tools.insertBefore(section, find)
    more.hidden = false
    const gap = parseFloat(win.getComputedStyle(tools).columnGap) || 0
    const width = (el: HTMLElement) => el.getBoundingClientRect().width + gap
    const sizes = sections.map(width)
    let used = width(format) + width(find) - gap
    more.hidden = used + sizes.reduce((a, b) => a + b, 0) <= available
    if (more.hidden) return
    used += width(more)
    const cut = sizes.findIndex(size => (used += size) > available)
    if (cut >= 0) overflow.append(...sections.slice(cut))
  }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(layout)
  observer?.observe(tools)
  if (!observer) win.addEventListener('resize', layout)
  layout()

  const bar = doc.createElement('div')
  bar.className = 'ophx-toolbar__find'
  bar.hidden = true
  bar.setAttribute('role', 'search')
  const search = doc.createElement('input')
  search.type = 'search'
  search.className = 'ophx-toolbar__search'
  search.placeholder = t.search
  search.setAttribute('aria-label', t.searchLabel)
  const count = doc.createElement('span')
  count.setAttribute('aria-live', 'polite')
  bar.append(search, count)
  host.append(bar)
  function control(label: string, icon: string, action: () => void) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'ophx-toolbar__button'
    button.title = label
    button.setAttribute('aria-label', label)
    button.textContent = icon
    button.onmousedown = event => event.preventDefault()
    button.onclick = action
    bar.append(button)
    return button
  }
  function step(direction: 1 | -1) {
    if (editor.commands.stepSearch(direction)) {
      editor.view.dom.querySelector('.ophx-search-current')?.scrollIntoView?.({ block: 'center', inline: 'nearest' })
    }
    search.focus()
  }
  const prev = control(t.previousMatch!, '↑', () => step(-1))
  const next = control(t.nextMatch!, '↓', () => step(1))
  control(t.closeSearch!, '×', closeSearch)
  function update() {
    if (bar.hidden) return
    const { current, total } = searchProgress(editor.state)
    count.textContent = current + ' ' + t.matchOf + ' ' + total
    prev.disabled = next.disabled = !total
  }
  function closeSearch() {
    bar.hidden = true
    find.setAttribute('aria-expanded', 'false')
    search.value = ''
    editor.commands.setSearchQuery('')
    editor.view.focus()
  }
  function openSearch() {
    closeMenus()
    hideOverflow()
    bar.hidden = false
    find.setAttribute('aria-expanded', 'true')
    update()
    search.focus()
    search.select()
  }
  find.setAttribute('aria-expanded', 'false')
  find.onclick = () => bar.hidden ? openSearch() : closeSearch()
  search.oninput = () => editor.commands.setSearchQuery(search.value)
  function key(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing) return
    if (!event.shiftKey && !event.altKey && (event.ctrlKey || event.metaKey) &&
        (event.code === 'KeyF' || event.key.toLowerCase() === 'f')) {
      event.preventDefault()
      openSearch()
    } else if (event.key === 'Escape' && !overflow.hidden) {
      event.preventDefault()
      hideOverflow()
      more.focus()
    } else if (event.key === 'Escape' && !bar.hidden) {
      event.preventDefault()
      closeSearch()
    } else if (event.target === search && event.key === 'Enter') {
      event.preventDefault()
      step(event.shiftKey ? -1 : 1)
    }
  }
  const root = editor.view.dom
  root.addEventListener('keydown', key, true)
  host.addEventListener('keydown', key)
  editor.on('transaction', update)
  return {
    anchor: (button: HTMLElement) => overflow.contains(button) ? more : button,
    destroy() {
      disposed = true
      observer?.disconnect()
      win.removeEventListener('resize', layout)
      doc.removeEventListener('pointerdown', outsideOverflow)
      root.removeEventListener('keydown', key, true)
      host.removeEventListener('keydown', key)
      editor.off('transaction', update)
      if (!editor.isDestroyed && search.value) editor.commands.setSearchQuery('')
    },
  }
}
