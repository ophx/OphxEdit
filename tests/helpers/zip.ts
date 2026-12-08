import JSZip from 'jszip'

/** Raw compression methods in a ZIP local file header. */
export const COMPRESSION = {
  STORE: 0,
  DEFLATE: 8,
} as const

export type ZipCompression = 'STORE' | 'DEFLATE'

export interface ZipEntrySpec {
  /** Flat entry name, e.g. 'mimetype' or 'document.html'. */
  name: string
  /** Entry content. */
  content: string | Uint8Array | ArrayBuffer | Blob
  /** Compression method for this entry. Defaults to DEFLATE. */
  method?: ZipCompression
}

export interface LocalZipEntry {
  name: string
  /** Raw compression method from the local file header (0 = STORE, 8 = DEFLATE). */
  method: number
  /** Byte offset of the local file header. */
  offset: number
}

/** Creates a ZIP Blob with the given entries in order, each STORE or DEFLATE. */
export async function createZip(entries: ZipEntrySpec[]): Promise<Blob> {
  const zip = new JSZip()
  for (const entry of entries) {
    zip.file(entry.name, entry.content, {
      compression: entry.method === 'STORE' ? 'STORE' : 'DEFLATE',
    })
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip' })
}

/** Reads a text entry back from a ZIP Blob. */
export async function readZipEntryText(zip: Blob, name: string): Promise<string> {
  const entry = await findEntry(zip, name)
  return entry.async('string')
}

/** Reads a binary entry back from a ZIP Blob. */
export async function readZipEntryBinary(zip: Blob, name: string): Promise<Uint8Array> {
  const entry = await findEntry(zip, name)
  return entry.async('uint8array')
}

/**
 * Parses the raw ZIP bytes and returns the local file entries in their actual binary order.
 *
 * This inspects the real local file headers instead of relying on `Object.keys(zip.files)`,
 * which JSZip may reorder during generation. Needed to verify that, for example, `mimetype`
 * really is the first STORE entry.
 */
export async function listLocalEntries(zip: Blob): Promise<LocalZipEntry[]> {
  const data = new Uint8Array(await zip.arrayBuffer())
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const decoder = new TextDecoder('utf-8')
  const entries: LocalZipEntry[] = []
  let offset = 0

  while (offset + 30 <= data.length) {
    if (view.getUint32(offset, true) !== 0x04034b50) break
    const method = view.getUint16(offset + 8, true)
    const compressedSize = view.getUint32(offset + 18, true)
    const nameLength = view.getUint16(offset + 26, true)
    const extraLength = view.getUint16(offset + 28, true)
    const name = decoder.decode(data.subarray(offset + 30, offset + 30 + nameLength))
    entries.push({ name, method, offset })
    offset += 30 + nameLength + extraLength + compressedSize
  }

  return entries
}

/** Returns the compression method name of a single entry. */
export async function getEntryCompression(zip: Blob, name: string): Promise<ZipCompression> {
  const entries = await listLocalEntries(zip)
  const entry = entries.find((item) => item.name === name)
  if (!entry) throw new Error(`ZIP entry not found: ${name}`)
  if (entry.method === COMPRESSION.STORE) return 'STORE'
  if (entry.method === COMPRESSION.DEFLATE) return 'DEFLATE'
  throw new Error(`Unsupported compression method: ${entry.method}`)
}

/** Wraps a ZIP Blob into a File with the given name, for passing to `importOphx()`. */
export function toOphxFile(zip: Blob, name: string): File {
  return new File([zip], name, { type: 'application/zip' })
}

async function findEntry(zip: Blob, name: string) {
  const loaded = await JSZip.loadAsync(zip)
  const entry = loaded.file(name)
  if (!entry) throw new Error(`ZIP entry not found: ${name}`)
  return entry
}
