import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    sourcemap: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'editor-engine', test: /[\\/]node_modules[\\/](@tiptap|prosemirror-[^\\/]+)[\\/]/ }],
        },
      },
    },
  },
})
