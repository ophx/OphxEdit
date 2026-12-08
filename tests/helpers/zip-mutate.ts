/** Low-level helpers for byte-level mutation of a ZIP in tests. */

export async function toBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer())
}

export function toBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes], { type: 'application/zip' })
}

export function setUint16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff
  bytes[offset + 1] = (value >> 8) & 0xff
}

export function setUint32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff
  bytes[offset + 1] = (value >> 8) & 0xff
  bytes[offset + 2] = (value >> 16) & 0xff
  bytes[offset + 3] = (value >>> 24) & 0xff
}

export function findEOCD(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === bytes.length) {
      return i
    }
  }
  throw new Error('EOCD not found in test bytes')
}

export function findCDEntry(bytes: Uint8Array, name: string): { offset: number; nameOffset: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = findEOCD(bytes)
  const cdOffset = view.getUint32(eocd + 16, true)
  const totalEntries = view.getUint16(eocd + 10, true)
  const decoder = new TextDecoder('utf-8')
  let offset = cdOffset
  for (let i = 0; i < totalEntries; i++) {
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const entryName = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    if (entryName === name) return { offset, nameOffset: offset + 46 }
    offset += 46 + nameLength + extraLength + commentLength
  }
  throw new Error(`CD entry not found in test bytes: ${name}`)
}

export function localHeaderOffsetOf(bytes: Uint8Array, name: string): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const { offset } = findCDEntry(bytes, name)
  return view.getUint32(offset + 42, true)
}
