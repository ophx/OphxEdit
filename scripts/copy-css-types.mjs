import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

mkdirSync('dist/types/editor', { recursive: true })
copyFileSync('src/editor/ophx.css.d.ts', 'dist/types/editor/ophx.css.d.ts')

const typesEntry = 'dist/types/index.d.ts'
writeFileSync(
  typesEntry,
  readFileSync(typesEntry, 'utf8').replace(/^import ['"]\.\/editor\/ophx\.css['"];\n?/m, ''),
)
