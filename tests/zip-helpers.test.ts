import { describe, expect, it } from 'vitest'
import {
  COMPRESSION,
  createZip,
  getEntryCompression,
  listLocalEntries,
  readZipEntryBinary,
  readZipEntryText,
} from './helpers/zip.js'

describe('zip helpers', () => {
  it('creates a ZIP and reads text and binary entries back', async () => {
    const zip = await createZip([
      { name: 'a.txt', content: 'hello', method: 'STORE' },
      { name: 'b.bin', content: new Uint8Array([1, 2, 3, 255]), method: 'DEFLATE' },
    ])

    await expect(readZipEntryText(zip, 'a.txt')).resolves.toBe('hello')
    await expect(readZipEntryBinary(zip, 'b.bin')).resolves.toEqual(new Uint8Array([1, 2, 3, 255]))
  })

  it('reports local entries in binary order', async () => {
    const zip = await createZip([
      { name: 'first.txt', content: '1' },
      { name: 'second.txt', content: '2' },
      { name: 'third.txt', content: '3' },
    ])

    const entries = await listLocalEntries(zip)
    expect(entries.map((entry) => entry.name)).toEqual(['first.txt', 'second.txt', 'third.txt'])
  })

  it('distinguishes STORE from DEFLATE per entry', async () => {
    const zip = await createZip([
      { name: 'stored.txt', content: 'stored content', method: 'STORE' },
      { name: 'deflated.txt', content: 'deflated content', method: 'DEFLATE' },
    ])

    await expect(getEntryCompression(zip, 'stored.txt')).resolves.toBe('STORE')
    await expect(getEntryCompression(zip, 'deflated.txt')).resolves.toBe('DEFLATE')

    const entries = await listLocalEntries(zip)
    const stored = entries.find((entry) => entry.name === 'stored.txt')!
    const deflated = entries.find((entry) => entry.name === 'deflated.txt')!
    expect(stored.method).toBe(COMPRESSION.STORE)
    expect(deflated.method).toBe(COMPRESSION.DEFLATE)
  })
})
