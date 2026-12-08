/**
 * Strict binary validation of OPHX 0.2.0 ZIP containers.
 *
 * Works directly on the raw bytes (Uint8Array/DataView, little-endian) and verifies the
 * local file headers, central directory and EOCD without relying on a ZIP library.
 */

export interface ZipEntryRecord {
  name: string
  method: number
  flags: number
  compressedSize: number
  uncompressedSize: number
  crc32: number
  localHeaderOffset: number
}

const SIG_LOCAL_HEADER = 0x04034b50
const SIG_CD_ENTRY = 0x02014b50
const SIG_EOCD = 0x06054b50
const SIG_ZIP64_LOCATOR = 0x07064b50

const METHOD_STORE = 0
const METHOD_DEFLATE = 8

const FLAG_ENCRYPTED = 0x0001
const FLAG_STRONG_ENCRYPTION = 0x0040

const UINT16_MAX = 0xffff
const UINT32_MAX = 0xffffffff

const ZIP64_EXTRA_FIELD_ID = 0x0001

/** Parses and validates the binary ZIP structure; returns the central directory entries. */
export function parseZip(data: Uint8Array): ZipEntryRecord[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const decoder = new TextDecoder('utf-8')

  const eocdOffset = findEOCD(view, data.length)
  if (eocdOffset < 0) throw new Error('ZIP: EOCD отсутствует или усечён')

  if (eocdOffset >= 20 && view.getUint32(eocdOffset - 20, true) === SIG_ZIP64_LOCATOR) {
    throw new Error('ZIP: ZIP64 не поддерживается')
  }

  const diskNumber = view.getUint16(eocdOffset + 4, true)
  const cdStartDisk = view.getUint16(eocdOffset + 6, true)
  const entriesOnDisk = view.getUint16(eocdOffset + 8, true)
  const totalEntries = view.getUint16(eocdOffset + 10, true)
  const cdSize = view.getUint32(eocdOffset + 12, true)
  const cdOffset = view.getUint32(eocdOffset + 16, true)

  if (diskNumber !== 0 || cdStartDisk !== 0 || entriesOnDisk !== totalEntries) {
    throw new Error('ZIP: многодисковые архивы не поддерживаются')
  }
  if ([diskNumber, cdStartDisk, entriesOnDisk, totalEntries].some((value) => value === UINT16_MAX)) {
    throw new Error('ZIP: ZIP64 не поддерживается')
  }
  if (cdSize === UINT32_MAX || cdOffset === UINT32_MAX) {
    throw new Error('ZIP: ZIP64 не поддерживается')
  }
  if (cdOffset + cdSize > eocdOffset || cdOffset + cdSize > data.length) {
    throw new Error('ZIP: central directory выходит за границы файла')
  }

  const entries: ZipEntryRecord[] = []
  const seenNames = new Set<string>()
  let offset = cdOffset

  for (let index = 0; index < totalEntries; index++) {
    if (offset + 46 > cdOffset + cdSize) throw new Error('ZIP: central directory усечён')
    if (view.getUint32(offset, true) !== SIG_CD_ENTRY) throw new Error('ZIP: повреждена запись central directory')

    const flags = view.getUint16(offset + 8, true)
    const method = view.getUint16(offset + 10, true)
    const crc32 = view.getUint32(offset + 16, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const uncompressedSize = view.getUint32(offset + 24, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const diskNumberStart = view.getUint16(offset + 34, true)
    const localHeaderOffset = view.getUint32(offset + 42, true)

    if (flags & FLAG_ENCRYPTED) throw new Error('ZIP: зашифрованные записи не поддерживаются')
    if (flags & FLAG_STRONG_ENCRYPTION) throw new Error('ZIP: сильное шифрование не поддерживается')

    if (method !== METHOD_STORE && method !== METHOD_DEFLATE) {
      throw new Error(`ZIP: неподдерживаемый метод сжатия (${method})`)
    }

    if (compressedSize === UINT32_MAX || uncompressedSize === UINT32_MAX || localHeaderOffset === UINT32_MAX) {
      throw new Error('ZIP: ZIP64 не поддерживается')
    }
    if (diskNumberStart === UINT16_MAX) throw new Error('ZIP: ZIP64 не поддерживается')
    if (diskNumberStart !== 0) throw new Error('ZIP: многодисковые архивы не поддерживаются')

    const name = decoder.decode(data.subarray(offset + 46, offset + 46 + nameLength))
    if (name.endsWith('/')) throw new Error('ZIP: каталоги не поддерживаются')
    if (/[\\/]/.test(name)) throw new Error('ZIP: вложенные каталоги не поддерживаются')
    if (seenNames.has(name)) throw new Error(`ZIP: дублирующаяся запись «${name}»`)
    seenNames.add(name)

    if (hasZip64ExtraField(view, offset + 46 + nameLength, extraLength)) {
      throw new Error('ZIP: ZIP64 не поддерживается')
    }

    if (localHeaderOffset + 30 > data.length) throw new Error(`ZIP: неверный local header offset («${name}»)`)
    if (view.getUint32(localHeaderOffset, true) !== SIG_LOCAL_HEADER) {
      throw new Error(`ZIP: повреждена сигнатура local header («${name}»)`)
    }
    const localMethod = view.getUint16(localHeaderOffset + 8, true)
    if (localMethod !== method) throw new Error(`ZIP: несовпадение метода сжатия («${name}»)`)
    const localFlags = view.getUint16(localHeaderOffset + 6, true)
    if (localFlags & FLAG_ENCRYPTED) throw new Error('ZIP: зашифрованные записи не поддерживаются')
    if (localFlags & FLAG_STRONG_ENCRYPTION) throw new Error('ZIP: сильное шифрование не поддерживается')

    entries.push({ name, method, flags, compressedSize, uncompressedSize, crc32, localHeaderOffset })
    offset += 46 + nameLength + extraLength + commentLength
  }

  if (offset !== cdOffset + cdSize) throw new Error('ZIP: размер central directory не соответствует записям')

  return entries
}

function findEOCD(view: DataView, length: number): number {
  const min = 22
  const start = Math.max(0, length - min - UINT16_MAX)
  for (let offset = length - min; offset >= start; offset--) {
    if (view.getUint32(offset, true) === SIG_EOCD && offset + min + view.getUint16(offset + 20, true) === length) {
      return offset
    }
  }
  return -1
}

function hasZip64ExtraField(view: DataView, start: number, length: number): boolean {
  let offset = start
  const end = start + length
  while (offset + 4 <= end) {
    const headerId = view.getUint16(offset, true)
    const size = view.getUint16(offset + 2, true)
    if (headerId === ZIP64_EXTRA_FIELD_ID) return true
    offset += 4 + size
  }
  return false
}
