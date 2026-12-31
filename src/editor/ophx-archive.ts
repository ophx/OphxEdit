import { parseOphxHtml } from './glossary-markup.js'
import { normalizeTableMarkup } from './table-markup.js'
import { defaultDocumentStyles } from './document-styles.js'
import { checkSectionAttributes } from './section-attributes.js'
import type JSZip from 'jszip'
import { parseZip, type ZipEntryRecord } from './zip-validator.js'
import { validateSupportedMarkup, validateTextMarkup } from './ophx-markup.js'

export const OPHX_SPEC_VERSION_020 = '0.2.0'
export const OPHX_SPEC_VERSION_030 = '0.3.0'
export const OPHX_SPEC_VERSION_046 = '0.4.6'
export const OPHX_SPEC_VERSION_047 = '0.4.7'

/** Default version for new archives. */
export const OPHX_SPEC_VERSION = OPHX_SPEC_VERSION_047

const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/

function compareVersions(version: string, limit: string) {
  const [major, minor, patch] = version.split('.').map(Number)
  const [maxMajor, maxMinor, maxPatch] = limit.split('.').map(Number)
  return major - maxMajor || minor - maxMinor || patch - maxPatch
}

export function isSupportedVersion(version: unknown): version is string {
  return typeof version === 'string' && versionPattern.test(version) && compareVersions(version, OPHX_SPEC_VERSION) <= 0
}

/** Read properties without rewriting unknown XML elements or losing repeated keys. */
export function readOphxMetadata(xml: string) {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement
  if (root.localName !== 'metadata') throw new Error('OPHX: некорректный meta.xml')
  return Array.from(root.getElementsByTagNameNS('*', 'meta'), node => ({
    property: node.getAttribute('property') ?? '',
    value: node.textContent?.trim() ?? '',
    attributes: Object.fromEntries(Array.from(node.attributes, attr => [attr.name, attr.value])),
  }))
}

/** Required value of the `mimetype` entry in an OPHX 0.2.0 container. */
const OPHX_MIMETYPE = 'application/vnd.ophx'

export interface OphxDocument {
  /** Language from the source HTML root, independent of the editor UI locale. */
  language?: string
  /** Sanitized body HTML ready for the Tiptap schema. */
  html: string
  title: string
  /** Preferred document name, without extension (from the source File name or a fallback). */
  filename: string
  /** Local stylesheet files keyed by their exact archive filename. */
  styles: Record<string, string>
  /** Convenience alias for the first stylesheet, if present. */
  css: string
  /** Filename of the active stylesheet (a key of `styles`), or `null` when no CSS is linked. */
  activeStylesheet: string | null
  /**
   * Original media bytes keyed by their exact (decoded) archive filename. Images use data URLs
   * and local videos use temporary object URLs. `assets` keeps the source bytes and names for a lossless
   * re-export. Empty when the document has no local media.
   */
  assets: Record<string, Blob | Uint8Array | ArrayBuffer>
  bodyContentEditable?: 'true' | 'false'
  /** Original metadata XML, including unknown properties and comments. */
  metaXml?: string
  /** Container profile used for re-export, or null for a legacy archive. */
  specVersion: string | null
}

export interface OphxExportOptions {
  /** Override the document language written to <html lang>. */
  language?: string
  specVersion?: string | null
  metaXml?: string
  /** Basename used for the outer .ophx file name (not the internal HTML). */
  filename?: string
  title?: string
  /** Flat stylesheet filenames mapped to CSS source. */
  styles?: Record<string, string>
  /**
   * Filename to link in document.html. With null, exportOphx links none and editor.saveOphx uses default.css.
   * Omitted (undefined) picks the first stylesheet for backward compatibility.
   */
  activeStylesheet?: string | null
  /**
   * Files for local image references, keyed by their archive filename. For an imported
   * document these are the preserved originals; callers can also pass files for new local
   * `<img src="...">` references.
   */
  assets?: Record<string, Blob | Uint8Array | ArrayBuffer>
  /**
   * Whether the exported <body> is non-editable. OPHX 0.2.0 forbids `contenteditable="true"`
   * on the whole document, so only 'false' is supported ('true' throws); omitted means no
   * attribute (the document is editable by default).
   */
  bodyContentEditable?: 'true' | 'false'
}

const MIME_BY_EXTENSION: Record<string, string> = {
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
}

// Work on the export DOM only. An empty field, anchor or inline image can have
// no visible text and still carry document data.
function omitBlankParagraphs(body: HTMLElement) {
  for (const container of [body, ...body.querySelectorAll('section, blockquote, li, td, th, hgroup')]) {
    const children = Array.from(container.children)
    const blanks = children.filter(child => child.localName === 'p' && !child.hasAttributes() &&
      Array.from(child.childNodes).every(node => node.nodeType === 3
        ? !node.textContent?.trim()
        : node instanceof HTMLBRElement && !node.hasAttributes()))
    if (!blanks.length || container.closest('[contenteditable="false"], [data-ophx-field]')) continue

    // A title group is optional and cannot replace the required body block.
    // List items must start with a paragraph, including parents of nested lists.
    const blocks = container === body ? children.filter(child => child.localName !== 'hgroup') : children
    const keep = container.localName === 'li' || blocks.length === blanks.length ? blocks[0] : null
    for (const paragraph of blanks) {
      if (paragraph !== keep) paragraph.remove()
    }
  }
}

// Only indent structural children. Whitespace in inline runs and code is document data.
const containers = new Set(['body', 'section', 'hgroup', 'blockquote', 'div', 'ul', 'ol', 'li',
  'table', 'colgroup', 'thead', 'tbody', 'tr', 'td', 'th', 'dl', 'figure'])
const blocks = new Set([...containers, 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'hr',
  'caption', 'col', 'dlcaption', 'dthd', 'ddhd', 'dt', 'dd', 'figcaption'])

function formatBlocks(parent: Element, indent: string, pretty: boolean) {
  if (!containers.has(parent.localName) || !parent.childElementCount || parent.hasAttribute('data-ophx-field')) return
  const children = Array.from(parent.children)
  if (children.length === 1 && children[0].localName === 'p' && ['li', 'th', 'td'].includes(parent.localName)) return
  const nested = indent + '  '
  for (const child of children) formatBlocks(child, nested, pretty)
  if (children.some(child => !blocks.has(child.localName) &&
      !(parent.localName === 'figure' && ['img', 'video'].includes(child.localName)))) return
  const gaps = Array.from(parent.childNodes).filter(node => node.nodeType !== 1)
  if (gaps.some(node => node.nodeType !== 3 || /[^ \t\r\n]/.test(node.textContent ?? ''))) return
  for (const gap of gaps) {
    if (pretty || gap.textContent === '\n' + nested || gap.textContent === '\n' + indent) gap.remove()
  }
  if (pretty) {
    for (const child of children) child.before('\n' + nested)
    parent.append('\n' + indent)
  }
}

/** Creates a versioned archive, defaulting to 0.4.7. */
export async function exportOphx(html: string, options: OphxExportOptions = {}): Promise<Blob> {
  const version = options.specVersion ?? OPHX_SPEC_VERSION
  if (!isSupportedVersion(version)) {
    throw new Error(`OPHX: неподдерживаемая версия экспорта «${version}»`)
  }
  const legacy = compareVersions(version, OPHX_SPEC_VERSION_030) < 0
  const metaXml = options.metaXml ?? (!legacy ? '<metadata/>' : undefined)
  if (metaXml !== undefined) readOphxMetadata(metaXml)
  const document = parseOphxHtml(html)
  // Accept legacy HTML passed directly to the archive writer.
  for (const nav of document.querySelectorAll('nav[data-type="toc"]')) {
    const toc = document.createElement('section')
    toc.setAttribute('data-type', 'toc')
    toc.append(...nav.childNodes)
    nav.replaceWith(toc)
  }
  validateOphx20Fields(document)
  if (options.bodyContentEditable === 'true') {
    throw new Error('OPHX: bodyContentEditable="true" не поддерживается — contenteditable="true" на <body> запрещён')
  }
  validateOphx20BodyEditable(document)
  checkSectionAttributes(document, legacy ? 'legacy' : 'modern')
  if (version === OPHX_SPEC_VERSION_047) {
    normalizeTableMarkup(document, 'export047')
    validateTextMarkup(document, true)
    const semanticTags = { b: 'strong', i: 'em', u: 'ins', s: 'del', strike: 'del' }
    for (const element of Array.from(document.body.querySelectorAll('b,i,u,s,strike'))) {
      const tag = element.localName as keyof typeof semanticTags
      const replacement = document.createElement(semanticTags[tag])
      for (const attr of Array.from(element.attributes)) replacement.setAttribute(attr.name, attr.value)
      replacement.append(...Array.from(element.childNodes))
      element.replaceWith(replacement)
    }
  }
  const fallbackName = safeDocumentName(options.filename ?? options.title ?? 'Документ')
  const title = options.title ?? document.title ?? fallbackName
  const assets = normalizeAssets(options.assets ?? {})
  const reservedNames = new Set(Object.keys(assets))
  const packedNames = new Set<string>()
  const originalUris = new Map<string, string>()
  let mediaIndex = 0
  const resources: Array<{ name: string; content: string | Blob | Uint8Array | ArrayBuffer }> = []

  for (const image of Array.from(document.querySelectorAll('img[src]'))) {
    image.removeAttribute('data-ophx-wrap')
    if (version === OPHX_SPEC_VERSION_047) {
      // The image node adds these editor defaults even to unstyled imported images.
      if (image.getAttribute('data-ophx-align') === 'left' || image.parentElement?.matches('figure[data-align]')) {
        image.removeAttribute('data-ophx-align')
      }
    }
    // Imported images carry the original archive filename in data-ophx-source. When their src
    // still equals the data: URI derived from that file, restore the original name and bytes.
    const sourceName = image.getAttribute('data-ophx-source')
    if (sourceName) {
      image.removeAttribute('data-ophx-source')
      if (isFlatFilename(sourceName)) {
        const asset = assets[sourceName]
        if (asset) {
          let expected = originalUris.get(sourceName)
          if (expected === undefined) {
            expected = await imageToDataUri(sourceName, asset)
            originalUris.set(sourceName, expected)
          }
          if (image.getAttribute('src')?.trim() === expected) {
            image.setAttribute('src', encodeURIComponent(sourceName))
            if (!packedNames.has(sourceName)) {
              packedNames.add(sourceName)
              resources.push({ name: sourceName, content: asset })
            }
            continue
          }
        }
      }
    }

    const source = image.getAttribute('src')?.trim()
    if (!source || /^https?:\/\//i.test(source) || /^data:(?!image\/)/i.test(source)) continue

    if (/^data:image\//i.test(source) || /^blob:/i.test(source)) {
      try {
        const response = await fetch(source)
        if (!response.ok) throw new Error(`Не удалось прочитать изображение: ${source}`)
        const blob = await response.blob()
        if (!blob.type.startsWith('image/')) throw new Error('Вложение с data/blob URL не является изображением')
        let filename = `image-${++mediaIndex}.${extensionFor(blob.type, source)}`
        while (reservedNames.has(filename)) filename = `image-${++mediaIndex}.${extensionFor(blob.type, source)}`
        resources.push({ name: filename, content: blob })
        reservedNames.add(filename)
        packedNames.add(filename)
        image.setAttribute('src', encodeURIComponent(filename))
      } catch (error) {
        throw new Error('Не удалось добавить изображение в архив ophx', { cause: error })
      }
      continue
    }

    const filename = decodeArchiveName(source)
    if (!isFlatFilename(filename)) {
      throw new Error(`Путь изображения должен быть простым именем файла: ${source}`)
    }
    const asset = assets[filename]
    if (!asset && !packedNames.has(filename)) {
      throw new Error(`Для локального изображения «${filename}» не передан файл media`)
    }
    if (asset && !packedNames.has(filename)) {
      packedNames.add(filename)
      resources.push({ name: filename, content: asset })
    }
    image.setAttribute('src', encodeURIComponent(filename))
  }

  for (const video of Array.from(document.querySelectorAll('video'))) {
    const src = video.getAttribute('src')?.trim()
    if (version === OPHX_SPEC_VERSION_047) {
      if (!src) throw new Error('OPHX 0.4.7: для video требуется атрибут src')
      video.setAttribute('controls', '')
    }
    if (src) exportMediaReference(video, 'src', src, 'видео', assets, packedNames, resources)

    const poster = video.getAttribute('poster')?.trim()
    if (poster) exportMediaReference(video, 'poster', poster, 'poster', assets, packedNames, resources)

    for (const source of Array.from(video.querySelectorAll('source[src]'))) {
      const sourceSrc = source.getAttribute('src')?.trim()
      if (sourceSrc) exportMediaReference(source, 'src', sourceSrc, 'source', assets, packedNames, resources)
    }
  }

  const styles = normalizeStyles(options.styles ?? {})
  // The desktop editor creates a style only when the archive has no CSS files at all.
  if (!legacy && !Object.keys(styles).length) {
    Object.assign(styles, defaultDocumentStyles())
  }
  const activeStylesheet = resolveActiveStylesheet(options.activeStylesheet, Object.keys(styles))
  omitBlankParagraphs(document.body)
  for (const [filename, source] of Object.entries(styles)) resources.push({ name: filename, content: source })

  const styleLinks = activeStylesheet
    ? `<link rel="stylesheet" href="${escapeHtml(encodeURIComponent(activeStylesheet))}">`
    : ''
  const language = options.language?.trim() || document.documentElement.lang || 'ru'
  const bodyEditable = options.bodyContentEditable
    ? ` contenteditable="${options.bodyContentEditable}"`
    : ''
  formatBlocks(document.body, '  ', true)
  const serializedHtml = `<!doctype html>
<html lang="${escapeHtml(language)}">
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(title)}</title>${styleLinks ? '\n    ' + styleLinks : ''}
  </head>
  <body${bodyEditable}>${document.body.innerHTML}</body></html>`

  // The Rust writer places metadata before document.html.
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file('mimetype', OPHX_MIMETYPE, { compression: 'STORE' })
  zip.file('ophx.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="${version}"/>`, { compression: 'DEFLATE' })
  if (metaXml !== undefined) zip.file('meta.xml', metaXml, { compression: 'DEFLATE' })
  zip.file('document.html', serializedHtml, { compression: 'DEFLATE' })
  for (const resource of resources) {
    if (zip.file(resource.name)) throw new Error(`OPHX: конфликт имён файлов «${resource.name}»`)
    zip.file(resource.name, resource.content, { compression: 'DEFLATE' })
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/zip',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  })
}

/** Reads a versioned OPHX container or a legacy flat archive. */
export async function importOphx(file: Blob): Promise<OphxDocument> {
  await assertZipSignature(file)
  const data = new Uint8Array(await file.arrayBuffer())
  const entries = parseZip(data)

  const { default: JSZip } = await import('jszip')
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(data)
  } catch (error) {
    throw new Error('Не удалось прочитать ZIP-архив .ophx (шифрование и неподдерживаемые ZIP-режимы не поддерживаются)', { cause: error })
  }

  // A versioned OPHX container is detected by its mimetype and/or manifest; everything
  // else is treated as a legacy flat archive.
  const hasMimetype = entries.some((entry) => entry.name === 'mimetype')
  const hasManifest = entries.some((entry) => entry.name === 'ophx.xml')
  if (hasMimetype || hasManifest) return importVersionedArchive(zip, file, entries)
  return importLegacy(zip)
}

async function importVersionedArchive(zip: JSZip, file: Blob, entries: ZipEntryRecord[]): Promise<OphxDocument> {
  const mimetypeRecord = entries.find((entry) => entry.name === 'mimetype')
  if (!mimetypeRecord) throw new Error('OPHX: отсутствует запись mimetype')
  if (mimetypeRecord.localHeaderOffset !== 0) throw new Error('OPHX: mimetype должен быть первой локальной записью')
  if (mimetypeRecord.method !== 0) throw new Error('OPHX: mimetype должен быть сохранён без сжатия (STORE)')

  if (!entries.some((entry) => entry.name === 'ophx.xml')) throw new Error('OPHX: отсутствует запись ophx.xml')
  if (!entries.some((entry) => entry.name === 'document.html')) throw new Error('OPHX: отсутствует запись document.html')

  const mimetype = await zip.file('mimetype')!.async('string')
  if (mimetype.trim() !== OPHX_MIMETYPE) throw new Error(`OPHX: некорректный mimetype «${mimetype}»`)

  const specVersion = parseManifestVersion(await zip.file('ophx.xml')!.async('string'))
  const metaXml = await zip.file('meta.xml')?.async('string')
  if (specVersion === OPHX_SPEC_VERSION_047) {
    if (mimetype !== OPHX_MIMETYPE) throw new Error('OPHX 0.4.7: некорректный mimetype')
  }
  if ((specVersion === OPHX_SPEC_VERSION_030 || specVersion === OPHX_SPEC_VERSION_047) && metaXml === undefined) {
    throw new Error(`OPHX ${specVersion}: отсутствует запись meta.xml`)
  }
  if (metaXml !== undefined) readOphxMetadata(metaXml)

  const html = await zip.file('document.html')!.async('string')
  const parsed = await parseDocument(html, zip, 'versioned', specVersion === OPHX_SPEC_VERSION_047)
  const filename = preferredFilename(file, parsed.title)
  return {
    html: parsed.html,
    language: parsed.language,
    title: parsed.title || filename,
    filename,
    styles: parsed.styles,
    css: parsed.css,
    activeStylesheet: parsed.activeStylesheet,
    assets: parsed.assets,
    bodyContentEditable: parsed.bodyContentEditable,
    specVersion,
    metaXml,
  }
}

async function importLegacy(zip: JSZip): Promise<OphxDocument> {
  const rootFiles = Object.values(zip.files).filter((entry) => !entry.dir)
  const htmlFiles = rootFiles.filter((entry) => entry.name.toLowerCase().endsWith('.html'))
  if (htmlFiles.length !== 1) {
    if (htmlFiles.length === 0 && rootFiles.some((entry) => entry.name.toLowerCase().endsWith('.xml'))) {
      throw new Error('Обнаружен устаревший XML-вариант ophx; поддерживается только версия v2 с HTML5 внутри ZIP')
    }
    throw new Error(`В архиве должен быть ровно один HTML-файл в корне; найдено: ${htmlFiles.length}`)
  }

  const htmlFile = htmlFiles[0]
  const documentName = htmlFile.name.slice(0, -'.html'.length)
  const parsed = await parseDocument(await htmlFile.async('string'), zip, 'legacy')
  return {
    html: parsed.html,
    language: parsed.language,
    title: parsed.title || documentName,
    filename: documentName,
    styles: parsed.styles,
    css: parsed.css,
    activeStylesheet: parsed.activeStylesheet,
    assets: parsed.assets,
    bodyContentEditable: parsed.bodyContentEditable,
    specVersion: null,
  }
}

interface ParsedDocument {
  language?: string
  html: string
  title: string
  styles: Record<string, string>
  css: string
  activeStylesheet: string | null
  assets: Record<string, Blob | Uint8Array | ArrayBuffer>
  bodyContentEditable?: 'true' | 'false'
}

async function parseDocument(source: string, zip: JSZip, mode: 'versioned' | 'legacy', strict = false): Promise<ParsedDocument> {
  const document = parseOphxHtml(source)
  if (mode === 'versioned') validateSupportedMarkup(document, strict)
  if (!/^\s*<!doctype\s+html\b/i.test(source)) {
    throw new Error('Основной файл .ophx должен начинаться с <!doctype html>')
  }
  checkSectionAttributes(document)
  normalizeTableMarkup(document, 'import')
  const charset = document.querySelector('head meta[charset]')?.getAttribute('charset')?.toLowerCase()
  if (charset !== 'utf-8') throw new Error('В <head> документа требуется <meta charset="utf-8">')

  if (mode === 'versioned') {
    validateOphx20Fields(document)
    validateOphx20BodyEditable(document)
  }

  const styles: Record<string, string> = {}
  let activeStylesheet: string | null = null

  if (mode === 'versioned') {
    // Every root .css file is a stylesheet, even when it is not linked (an alternative).
    for (const entry of Object.values(zip.files)) {
      if (entry.dir || !entry.name.toLowerCase().endsWith('.css')) continue
      styles[entry.name] = await entry.async('string')
    }

    const links = Array.from(document.querySelectorAll('head link[rel~="stylesheet"]'))
    if (links.length > 1) {
      throw new Error('OPHX: в document.html допускается не более одного <link rel="stylesheet">')
    }
    if (links.length === 1) {
      const href = links[0].getAttribute('href')?.trim() ?? ''
      if (isExternalUrl(href)) throw new Error(`CSS должен быть встроенным плоским файлом архива: ${href}`)
      const filename = decodeArchiveName(href)
      if (!isFlatFilename(filename) || !filename.toLowerCase().endsWith('.css')) {
        throw new Error(`Ссылка на стиль должна указывать на плоский .css-файл: ${href}`)
      }
      if (!(filename in styles)) throw new Error(`Файл стиля «${filename}» отсутствует в архиве`)
      activeStylesheet = filename
    }
  } else {
    for (const link of Array.from(document.querySelectorAll('head link[rel~="stylesheet"][href]'))) {
      const href = link.getAttribute('href')?.trim()
      if (!href) continue
      if (isExternalUrl(href)) throw new Error(`CSS должен быть встроенным плоским файлом архива: ${href}`)
      const filename = decodeArchiveName(href)
      if (!isFlatFilename(filename) || !filename.toLowerCase().endsWith('.css')) {
        throw new Error(`Ссылка на стиль должна указывать на плоский .css-файл: ${href}`)
      }
      const styleFile = zip.file(filename)
      if (!styleFile) throw new Error(`Файл стиля «${filename}» отсутствует в архиве`)
      styles[filename] = await styleFile.async('string')
    }
    activeStylesheet = Object.keys(styles)[0] ?? null
  }

  const assets: Record<string, Blob | Uint8Array | ArrayBuffer> = {}
  const imageUris = new Map<string, string>()
  for (const image of Array.from(document.querySelectorAll('img[src]'))) {
    const sourceRef = image.getAttribute('src')?.trim()
    if (!sourceRef || isExternalUrl(sourceRef)) continue
    const filename = decodeArchiveName(sourceRef)
    if (!isFlatFilename(filename)) throw new Error(`Ссылка на изображение должна быть простым именем файла: ${sourceRef}`)
    let uri = imageUris.get(filename)
    if (uri === undefined) {
      const imageFile = zip.file(filename)
      if (!imageFile) throw new Error(`Файл изображения «${filename}» отсутствует в архиве`)
      const bytes = await imageFile.async('uint8array')
      assets[filename] = bytes
      uri = await imageToDataUri(filename, bytes)
      imageUris.set(filename, uri)
    }
    image.setAttribute('src', uri)
    image.setAttribute('data-ophx-source', filename)
  }

  for (const video of Array.from(document.querySelectorAll('video'))) {
    const src = video.getAttribute('src')?.trim()
    if (src && !isExternalUrl(src) && !src.startsWith('blob:')) await collectMediaAsset(zip, assets, src, 'видео')

    const poster = video.getAttribute('poster')?.trim()
    if (poster && !isExternalUrl(poster) && !poster.startsWith('blob:')) await collectMediaAsset(zip, assets, poster, 'poster')

    for (const source of Array.from(video.querySelectorAll('source[src]'))) {
      const sourceSrc = source.getAttribute('src')?.trim()
      if (sourceSrc && !isExternalUrl(sourceSrc) && !sourceSrc.startsWith('blob:')) await collectMediaAsset(zip, assets, sourceSrc, 'source')
    }
  }

  const bodyContentEditable = document.body.getAttribute('contenteditable')
  // The editor enforces the body restriction in fill mode. Copying it onto
  // children would turn inherited state into permanent per-block overrides.
  sanitizeDocument(document)

  formatBlocks(document.body, '  ', false)
  const styleEntries = Object.entries(styles)
  return {
    html: document.body.innerHTML,
    language: document.documentElement.lang || undefined,
    title: document.querySelector('title')?.textContent?.trim() ?? '',
    styles,
    css: styleEntries[0]?.[1] ?? '',
    activeStylesheet,
    assets,
    bodyContentEditable: bodyContentEditable === 'true' || bodyContentEditable === 'false'
      ? bodyContentEditable
      : undefined,
  }
}

function parseManifestVersion(xml: string): string {
  let document: Document
  try {
    document = new DOMParser().parseFromString(xml, 'application/xml')
  } catch {
    throw new Error('OPHX: повреждён ophx.xml')
  }
  const root = document.documentElement
  if (!root || root.tagName === 'parsererror') throw new Error('OPHX: повреждён ophx.xml')
  if (root.tagName !== 'ophx') throw new Error('OPHX: неверный корневой элемент ophx.xml')

  const version = root.getAttribute('version') ?? ''
  if (version === OPHX_SPEC_VERSION_047 && (root.childElementCount || root.textContent?.trim())) {
    throw new Error('OPHX 0.4.7: элемент ophx в ophx.xml должен быть пустым')
  }
  if (!versionPattern.test(version)) throw new Error(`OPHX: некорректная версия «${version}» в ophx.xml`)
  if (!isSupportedVersion(version)) {
    throw new Error(`Версия документа «${version}» не соответствует версии редактора OPHX Editor (до ${OPHX_SPEC_VERSION} включительно)`)
  }
  return version
}

function preferredFilename(file: Blob, fallback: string): string {
  const name = 'name' in file && typeof (file as File).name === 'string' ? (file as File).name : ''
  const basename = name.split(/[\\/]/).pop() ?? ''
  const candidate = basename.replace(/\.ophx$/i, '')
  if (candidate) return candidate
  return safeDocumentName(fallback || 'Документ')
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = window.document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function resolveActiveStylesheet(option: string | null | undefined, styleNames: string[]): string | null {
  if (option === null) return null
  if (option === undefined) return styleNames[0] ?? null
  if (!styleNames.includes(option)) throw new Error(`Активный стиль «${option}» не найден среди переданных CSS-файлов`)
  return option
}

function normalizeStyles(styles: Record<string, string>): Record<string, string> {
  const normalized: Record<string, string> = {}
  for (const [rawName, source] of Object.entries(styles)) {
    const filename = decodeArchiveName(rawName)
    if (!isFlatFilename(filename) || !filename.toLowerCase().endsWith('.css')) {
      throw new Error(`Имя файла стиля должно быть плоским и оканчиваться на .css: ${rawName}`)
    }
    if (Object.hasOwn(normalized, filename)) throw new Error(`Повторяется имя файла стиля: ${filename}`)
    normalized[filename] = source
  }
  return normalized
}

function validateOphx20Fields(document: Document): void {
  const candidates = Array.from(document.querySelectorAll('[data-ophx-field], .ophx-field'))
  const ids = new Set<string>()
  for (const element of candidates) {
    const id = element.getAttribute('data-ophx-field') ?? ''
    const tagName = element.tagName.toLowerCase()

    if (tagName === 'div' && element.classList.contains('ophx-field')) {
      throw new Error(`Поле «${id || '(без идентификатора)'}» использует устаревшую обёртку <div> — в OPHX 0.2.0 допустимы только <span> и <p>`)
    }
    if (!element.classList.contains('ophx-field') || element.getAttribute('contenteditable') !== 'true') {
      throw new Error(`Каждое поле должно иметь класс ophx-field и contenteditable="true"${id ? `: ${id}` : ''}`)
    }
    if (tagName !== 'span' && tagName !== 'p') {
      throw new Error(`Некорректная обёртка поля «${id || '(без идентификатора)'}»: допустимы только <span> и <p>`)
    }
    if (!/^[A-Za-z0-9._-]+$/.test(id)) {
      throw new Error(`Некорректный идентификатор поля: «${id || '(пусто)'}»`)
    }
    if (ids.has(id)) throw new Error(`Идентификатор поля должен быть уникальным: ${id}`)
    if (element.parentElement?.closest('[data-ophx-field]')) {
      throw new Error(`Поля не могут быть вложенными: ${id}`)
    }
    if ((element.textContent ?? '').includes('_')) {
      throw new Error(`Поле «${id}» содержит символы подчёркивания внутри тега-поля`)
    }
    ids.add(id)
  }
}

function validateOphx20BodyEditable(document: Document): void {
  if (document.documentElement.getAttribute('contenteditable') === 'true') {
    throw new Error('OPHX: contenteditable="true" на <html> запрещён')
  }
  if (document.body.getAttribute('contenteditable') === 'true') {
    throw new Error('OPHX: contenteditable="true" на <body> запрещён')
  }
}

function safeDocumentName(value: string): string {
  const name = value.trim().replace(/\.(?:ophx|html)$/i, '')
  if (!name) return 'Документ'
  if (!isFlatFilename(name) || /[\u0000-\u001f]/.test(name)) {
    throw new Error('Имя .ophx должно быть простым именем файла без каталогов')
  }
  return name
}

function isFlatFilename(value: string): boolean {
  return Boolean(value) && value !== '.' && value !== '..' && !/[\\/]/.test(value)
}

function decodeArchiveName(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new Error(`Некорректное percent-экранирование в имени ресурса: ${value}`)
  }
}

function imageMime(filename: string): string {
  const extension = filename.split('.').pop()?.toLowerCase() ?? ''
  return MIME_BY_EXTENSION[extension] ?? (extension ? `image/${extension}` : 'application/octet-stream')
}

/** Builds the data: URI the editor uses to display an image, derived from its archive bytes. */
async function imageToDataUri(filename: string, content: Blob | Uint8Array | ArrayBuffer): Promise<string> {
  const blob = new Blob([content as BlobPart], { type: imageMime(filename) })
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Не удалось прочитать изображение'))
    reader.readAsDataURL(blob)
  })
}

function normalizeAssets(assets: Record<string, Blob | Uint8Array | ArrayBuffer>): Record<string, Blob | Uint8Array | ArrayBuffer> {
  const normalized: Record<string, Blob | Uint8Array | ArrayBuffer> = {}
  // Asset keys are actual ZIP names. Decode only references in HTML.
  for (const [filename, content] of Object.entries(assets)) {
    if (!isFlatFilename(filename)) throw new Error(`Имя файла ресурса должно быть плоским: ${filename}`)
    normalized[filename] = content
  }
  return normalized
}

/** Reads a local video/source/poster reference from the archive and stores its original bytes. */
async function collectMediaAsset(
  zip: JSZip,
  assets: Record<string, Blob | Uint8Array | ArrayBuffer>,
  sourceRef: string,
  role: string,
): Promise<void> {
  const filename = decodeArchiveName(sourceRef)
  if (!isFlatFilename(filename)) throw new Error(`Ссылка ${role} должна быть простым именем файла: ${sourceRef}`)
  if (Object.hasOwn(assets, filename)) return
  const file = zip.file(filename)
  if (!file) throw new Error(`Файл ${role} «${filename}» отсутствует в архиве`)
  assets[filename] = await file.async('uint8array')
}

/** Packs a local video/source/poster reference on export, keeping its original name and bytes. */
function exportMediaReference(
  element: Element,
  attribute: string,
  sourceRef: string,
  role: string,
  assets: Record<string, Blob | Uint8Array | ArrayBuffer>,
  packedNames: Set<string>,
  resources: Array<{ name: string; content: string | Blob | Uint8Array | ArrayBuffer }>,
): void {
  if (/^https?:\/\//i.test(sourceRef)) return
  if (/^(?:data:|blob:)/i.test(sourceRef)) throw new Error(`data:/blob: ресурсы для ${role} пока не поддерживаются`)
  const filename = decodeArchiveName(sourceRef)
  if (!isFlatFilename(filename)) throw new Error(`Путь ${role} должен быть простым именем файла: ${sourceRef}`)
  const asset = assets[filename]
  if (!asset && !packedNames.has(filename)) throw new Error(`Для локального ${role} «${filename}» не передан файл media`)
  if (asset && !packedNames.has(filename)) {
    packedNames.add(filename)
    resources.push({ name: filename, content: asset })
  }
  element.setAttribute(attribute, encodeURIComponent(filename))
}

function isExternalUrl(value: string): boolean {
  return /^(?:data:|https?:\/\/)/i.test(value)
}

async function assertZipSignature(file: Blob): Promise<void> {
  if (file.size < 2) throw new Error('Файл не является ZIP-архивом .ophx (возможен устаревший формат)')
  const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (signature[0] !== 0x50 || signature[1] !== 0x4b) {
    throw new Error('Неподдерживаемый устаревший ophx: ожидается ZIP-архив версии v2')
  }
}

function extensionFor(mime: string, source: string): string {
  const fromMime = Object.entries(MIME_BY_EXTENSION).find(([, value]) => value === mime)?.[0]
  if (fromMime) return fromMime
  const suffix = source.match(/\.([a-z0-9]+)(?:[?#]|$)/i)?.[1]?.toLowerCase()
  return suffix && /^[a-z0-9]{1,6}$/.test(suffix) ? suffix : 'bin'
}

function sanitizeDocument(document: Document): void {
  document.querySelectorAll('script, iframe, object, embed, style, link').forEach((element) => element.remove())
  document.querySelectorAll('*').forEach((element) => {
    if (!element.hasAttributes()) return
    for (const attribute of Array.from(element.attributes)) {
      if (/^on/i.test(attribute.name)) element.removeAttribute(attribute.name)
      if (/^(href|src|xlink:href)$/i.test(attribute.name) && /^\s*(javascript|vbscript):/i.test(attribute.value)) {
        element.removeAttribute(attribute.name)
      }
      if (/^(src|xlink:href)$/i.test(attribute.name) && /^\s*data:(?!image\/)/i.test(attribute.value)) {
        element.removeAttribute(attribute.name)
      }
    }
  })
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return entities[character]
  })
}
