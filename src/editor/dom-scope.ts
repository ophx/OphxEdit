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
