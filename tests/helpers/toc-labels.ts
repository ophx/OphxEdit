// jsdom does not compute pseudo-element styles. Match the actual scoped CSS rules.
export function tocLabels(surface: HTMLElement) {
  const style = document.querySelector<HTMLStyleElement>(`[data-ophx-toc-style="${surface.dataset.ophxPreview}"]`)
  const rules = Array.from(style?.sheet?.cssRules ?? []) as CSSStyleRule[]
  return Array.from(surface.querySelectorAll('section[data-type="toc"] a'), link => {
    const rule = rules.find(rule => link.matches(rule.selectorText.replace(/::before$/, '')))
    return rule ? JSON.parse(rule.style.content).trimEnd() as string : null
  })
}
