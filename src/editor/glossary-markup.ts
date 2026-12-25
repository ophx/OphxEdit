// Upgrade legacy captions before the HTML parser discards their tags.
export function upgradeGlossaryCaptions(html: string): string {
  return html.replace(/(<dl\b[^>]*>\s*)<(caption|ophx-dl-caption)\b([^>]*)>([\s\S]*?)<\/\2\s*>/gi,
    '$1<dlcaption$3>$4</dlcaption>')
}

// HTML parsing consumes one initial LF after <pre>. OPHX treats it as data.
function protectPreWhitespace(html: string): string {
  return html.replace(/(<pre\s*>)(?=[\r\n])/gi, '$1\n')
}

export function parseOphxHtml(html: string): Document {
  return new DOMParser().parseFromString(protectPreWhitespace(upgradeGlossaryCaptions(html)), 'text/html')
}

const start = '\n/* ophx-browser-glossaries */\n'
const end = '/* end ophx-browser-glossaries */\n'

export function withoutBrowserGlossaries(css: string) {
  const offset = css.lastIndexOf(start)
  return offset >= 0 && css.endsWith(end) ? css.slice(0, offset) : css
}

// Older default.css files expect a lost caption and reserve an empty grid cell.
// Only migrate glossary selectors, leaving table captions and CSS content alone.
export function upgradeGlossaryStyles(css: string) {
  return withoutBrowserGlossaries(css)
    .replace(/^([ \t]*dl\s*>\s*)caption\b/gm, '$1dlcaption')
    .replace(/^([ \t]*dl\s*>\s*\*:nth-child\(1\):not\()caption\)/gm, '$1dlcaption)')
    .replace(/^[ \t]*dl:not\(:has\(> caption\)\)(?:::before)?\s*\{\s*(?:content:\s*"";\s*grid-row:\s*1;\s*grid-column:\s*1;|text-align:\s*right;)\s*\}/gm, '')
}
