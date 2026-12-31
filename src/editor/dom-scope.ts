export function defaultPopoverContainer(element: HTMLElement): ShadowRoot | HTMLElement {
  const root = element.getRootNode()
  const Shadow = element.ownerDocument.defaultView?.ShadowRoot
  return Shadow && root instanceof Shadow ? root : element.ownerDocument.body
}

// Scroll events do not cross shadow boundaries. Observe the editor's scroll
// containers and any outer page scroll that moves the component itself.
export function scrollRoots(element: HTMLElement): (Document | ShadowRoot)[] {
  const roots: (Document | ShadowRoot)[] = []
  const Shadow = element.ownerDocument.defaultView?.ShadowRoot
  let root = element.getRootNode()
  while (Shadow && root instanceof Shadow) {
    roots.push(root)
    root = root.host.getRootNode()
  }
  roots.push(element.ownerDocument)
  return roots
}

// Floating toolbar dialogs can live outside the toolbar, even in a shared container.
export const toolbarOwners = new WeakMap<Element, HTMLElement>()

// A native file dialog has no relatedTarget. Ignore only its first blur.
export const pendingImagePickers = new WeakSet<HTMLElement>()

export function focusMovedToToolbar(event?: FocusEvent) {
  const target = event?.relatedTarget
  if (event?.target instanceof HTMLElement && pendingImagePickers.delete(event.target) && !target) return true
  if (!(target instanceof Element) || target.matches('input[type="search"]')) return false
  for (let node: Element | null = target; node; node = node.parentElement) {
    const owner = toolbarOwners.get(node)
    if (owner) return owner === event?.target
  }
  return false
}
