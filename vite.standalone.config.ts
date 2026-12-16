import { defineConfig } from 'vite'

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: 'src/index.ts',
      formats: ['es', 'iife'],
      fileName: (format) => format === 'es' ? 'ophx-editor.standalone.js' : 'ophx-editor.iife.js',
      cssFileName: 'ophx-editor',
      name: 'OphxEditor',
    },
    outDir: 'dist',
    emptyOutDir: false,
    minify: true,
    sourcemap: process.env.OPHX_SOURCEMAP === 'true',
    rollupOptions: {
      // Keep local WebViews independent of additional chunk requests.
      output: { codeSplitting: false },
    },
  },
})
