const defaultWidth = 264
const minWidth = 240
const maxWidth = 640
const editorReserve = 320

/** Resize the right-hand panel without changing the document or other editor instances. */
export function mountPanelResize(host: HTMLElement, editorRoot: HTMLElement, label: string) {
  const doc = host.ownerDocument
  const win = doc.defaultView!
  const parent = host.parentElement
  const originalWidth = host.style.width
  const handle = doc.createElement('div')
  handle.className = 'ophx-panel__resize'
  handle.tabIndex = 0
  handle.title = label
  handle.setAttribute('role', 'separator')
  handle.setAttribute('aria-label', label)
  handle.setAttribute('aria-orientation', 'vertical')
  host.append(handle)

  let preferred = Math.round(host.getBoundingClientRect().width) || defaultWidth
  let width = preferred
  let maximum = maxWidth
  let minimum = minWidth
  let cancel: (() => void) | undefined

  function apply(value: number) {
    width = Math.min(maximum, Math.max(minimum, Math.round(value)))
    if (!handle.hidden) host.style.width = width + 'px'
    handle.setAttribute('aria-valuenow', String(width))
  }

  function measure() {
    const available = parent?.clientWidth || win.innerWidth
    const shared = parent?.contains(editorRoot)
    maximum = Math.min(maxWidth, available, shared ? Math.max(minWidth, available - editorReserve) : available)
    minimum = Math.min(minWidth, maximum)
    handle.setAttribute('aria-valuemin', String(minimum))
    handle.setAttribute('aria-valuemax', String(maximum))
    apply(cancel ? width : preferred)
  }

  function commit(value: number) {
    apply(value)
    preferred = width
  }

  handle.onpointerdown = event => {
    if (handle.hidden || cancel || event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    const { pointerId, clientX } = event
    const initial = width
    const controller = new win.AbortController()
    const { signal } = controller
    host.dataset.resizing = 'true'
    handle.focus({ preventScroll: true })
    // Only native pointer events have an active pointer that the browser can capture.
    if (event.isTrusted) handle.setPointerCapture?.(pointerId)
    function finish() {
      controller.abort()
      cancel = undefined
      if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId)
      delete host.dataset.resizing
    }
    cancel = () => {
      apply(preferred)
      finish()
    }
    win.addEventListener('pointermove', e => {
      if (e.pointerId === pointerId) apply(initial + clientX - e.clientX)
    }, { signal })
    win.addEventListener('pointerup', e => {
      if (e.pointerId !== pointerId) return
      commit(initial + clientX - e.clientX)
      finish()
    }, { signal })
    win.addEventListener('pointercancel', e => {
      if (e.pointerId === pointerId) cancel?.()
    }, { signal })
    handle.addEventListener('lostpointercapture', cancel, { signal })
    win.addEventListener('blur', cancel, { signal })
    win.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        cancel?.()
      }
    }, { signal })
  }
  handle.ondblclick = () => commit(defaultWidth)
  handle.onkeydown = event => {
    if (handle.hidden || cancel || event.ctrlKey || event.metaKey || event.altKey) return
    const step = event.shiftKey ? 40 : 10
    switch (event.key) {
      case 'ArrowLeft': commit(width + step); break
      case 'ArrowRight': commit(width - step); break
      case 'Home': commit(minimum); break
      case 'End': commit(maximum); break
      default: return
    }
    event.preventDefault()
  }

  const observer = parent && win.ResizeObserver ? new win.ResizeObserver(measure) : null
  if (parent) observer?.observe(parent)
  if (!observer) win.addEventListener('resize', measure)
  measure()
  return {
    collapse(collapsed: boolean) {
      if (collapsed === handle.hidden) return
      cancel?.()
      handle.hidden = collapsed
      if (collapsed) host.style.removeProperty('width')
      else measure()
    },
    destroy() {
      cancel?.()
      observer?.disconnect()
      win.removeEventListener('resize', measure)
      handle.remove()
      host.style.width = originalWidth
    },
  }
}
