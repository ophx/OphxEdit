export function tocLabels(surface: HTMLElement) {
  return Array.from(surface.querySelectorAll('section[data-type="toc"] li > a'), link =>
    link.previousSibling?.nodeValue?.trim() || null)
}
