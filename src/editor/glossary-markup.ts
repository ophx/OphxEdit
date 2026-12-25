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

const start = '\n/* ophx-browser-glossaries */\n'
const end = '/* end ophx-browser-glossaries */\n'

export function withoutBrowserGlossaries(css: string) {
  const offset = css.lastIndexOf(start)
  return offset >= 0 && css.endsWith(end) ? css.slice(0, offset) : css
}

// Use the final document structure so that export never needs to invent IDs.
function listPath(list: Element) {
  const path = []
  for (let el = list; el.localName !== 'body'; el = el.parentElement!) {
    let index = 1
    for (let prev = el.previousElementSibling; prev; prev = prev.previousElementSibling) {
      if (prev.localName === el.localName) index++
    }
    path.unshift(el.localName + ':nth-of-type(' + index + ')')
  }
  return 'body > ' + path.join(' > ')
}

export function withBrowserGlossaries(doc: Document, source: string) {
  const css = withoutBrowserGlossaries(source)
  const lists = Array.from(doc.body.querySelectorAll('dl > caption:first-child'), caption => {
    // HTML drops the caption tags. Keep the remaining inline text on its own line.
    for (const child of Array.from(caption.parentElement!.childNodes)) {
      if (child.nodeType === 3 && !child.textContent?.trim()) child.remove()
    }
    caption.after('\n')
    return listPath(caption.parentElement!)
  })
  if (!lists.length) return css
  const dl = ':is(' + lists.join(', ') + '):not(:has(> caption))'
  const prefix = /^dl > caption::before (\{ display: var\(--ophx-caption-display, (?:inline|none)\); counter-increment: ophx-glossary; content: [^{}\n]+\})$/m.exec(css)?.[1]
  return css + start + `/* OPHX хранит текст подписи в <dl><caption>…</caption>.
   Браузер пропускает теги <caption> вне таблицы, но сохраняет их содержимое.
   Поэтому dl::before добавляет только слово «Глоссарий» и номер. */
${dl} {
  display: block; text-align: right; white-space: pre-line;
  position: relative; overflow: clip; border-bottom: 1px solid var(--border, #dce0e3);
}
${dl}::before ${prefix ?? '{ content: none; }'}
${dl} > :is(dt, dd, dthd, ddhd) {
  display: inline-block; vertical-align: top; box-sizing: border-box;
  white-space: normal; width: 20%; overflow-wrap: anywhere; min-width: 0;
  border: 0; border-top: 1px solid var(--border, #dce0e3);
}
/* Draw continuous column borders from the first row through the last. */
${dl} > :nth-child(1 of dt, dthd)::before {
  content: ""; position: absolute; left: 0; width: 20%; height: 100%;
  margin-top: -6px; box-sizing: border-box; pointer-events: none;
  border-inline: 1px solid var(--border, #dce0e3);
}
${dl} > :nth-child(1 of dd, ddhd)::before {
  content: ""; position: absolute; right: 0; height: 100%;
  margin-top: -6px; pointer-events: none;
  border-right: 1px solid var(--border, #dce0e3);
}
${dl} > :is(dd, ddhd) { width: 80%; }
` + end
}
