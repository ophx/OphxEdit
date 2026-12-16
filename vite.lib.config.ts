import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: 'src/index.ts',
      formats: ['es', 'cjs'],
      fileName: (format) => format === 'es' ? 'ophx-editor.js' : 'ophx-editor.cjs',
      cssFileName: 'ophx-editor',
    },
    rollupOptions: {
      external: [
        '@tiptap/core',
        '@tiptap/starter-kit',
        '@tiptap/extension-bullet-list',
        '@tiptap/extension-code',
        '@tiptap/extension-code-block',
        '@tiptap/extension-heading',
        '@tiptap/extension-underline',
        '@tiptap/extension-link',
        '@tiptap/extension-image',
        '@tiptap/extension-placeholder',
        '@tiptap/extension-table',
        '@tiptap/extension-table-row',
        '@tiptap/extension-table-header',
        '@tiptap/extension-table-cell',
        '@tiptap/pm/gapcursor',
        '@tiptap/pm/history',
        '@tiptap/pm/tables',
        '@tiptap/pm/model',
        '@tiptap/pm/state',
        '@tiptap/pm/transform',
        '@tiptap/pm/view',
        'jszip',
      ],
    },
    outDir: 'dist',
    emptyOutDir: false,
  },
})
