// The reference editor reads the entire class attribute, not just its first token.
export function codeLanguage(element: Element | null): string | null {
  return /^language-(.+)$/.exec(element?.getAttribute('class') ?? '')?.[1] ?? null
}
