// @vitest-environment node
import { expect, it } from 'vitest'
import { build } from 'vite'

it('keeps demo initialization and editor styles in the production bundle', async () => {
  const result = await build({ logLevel: 'silent', build: { write: false, sourcemap: false } })
  const output = (Array.isArray(result) ? result : [result]).flatMap(r => 'output' in r ? r.output : [])
  expect(output.some(file => file.type === 'chunk' && Object.keys(file.modules)
    .some(id => id.endsWith('/src/demo.ts')))).toBe(true)
  expect(output.some(file => file.type === 'asset' && file.fileName.endsWith('.css')
    && String(file.source).includes('.ophx-toolbar'))).toBe(true)
})
