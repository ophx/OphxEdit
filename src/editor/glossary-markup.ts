// HTML parsers discard <caption> outside tables. Protect the leading OPHX
// glossary caption until the DOM has been built, leaving table captions alone.
export function protectGlossaryCaptions(html: string): string {
  return html.replace(/(<dl\b[^>]*>\s*)<caption\b([^>]*)>([\s\S]*?)<\/caption\s*>/gi,
    '$1<ophx-dl-caption$2>$3</ophx-dl-caption>')
}

// HTML parsing consumes one initial LF after <pre>. OPHX treats it as data.
function protectPreWhitespace(html: string): string {
  return html.replace(/(<pre\s*>)(?=[\r\n])/gi, '$1\n')
}

export function parseOphxHtml(html: string): Document {
  const doc = new DOMParser().parseFromString(protectPreWhitespace(protectGlossaryCaptions(html)), 'text/html')
  for (const placeholder of Array.from(doc.querySelectorAll('dl > ophx-dl-caption'))) {
    const caption = doc.createElement('caption')
    for (const attr of Array.from(placeholder.attributes)) caption.setAttribute(attr.name, attr.value)
    caption.append(...Array.from(placeholder.childNodes))
    placeholder.replaceWith(caption)
  }
  return doc
}
