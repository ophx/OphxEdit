import { expect, it } from 'vitest'
import { importOphx } from '../src/editor/ophx-archive.js'
import { referenceDocument } from './helpers/reference-document.js'

// Replace with round-trip assertions as 0.4.6 support lands.
it.each([false, true])('stops at the 0.4.6 manifest before parsing content (complex=%s)', async complex => {
  await expect(importOphx(await referenceDocument(complex))).rejects.toThrow(/0\.4\.6.*0\.2\.0/)
})
