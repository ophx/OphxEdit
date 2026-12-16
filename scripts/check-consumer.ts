// Use package self-references so exports and built declarations are checked
// without the demo's vite/client wildcard declaration for CSS.
import { OphxEditor, type OphxEditorOptions } from '@phenix1024/editor'
import { OphxEditor as StandaloneEditor } from '@phenix1024/editor/standalone'
import { installOphxStyles } from '@phenix1024/editor/styles'
import '@phenix1024/editor/style.css'

export async function checkConsumer(options: OphxEditorOptions, root: ShadowRoot) {
  const dispose = installOphxStyles(root)
  const editor = new OphxEditor(options)
  const bytes: Uint8Array = await editor.saveOphxBytes()
  editor.destroy()
  const restored = new StandaloneEditor(options)
  await restored.loadOphxBytes(bytes, 'test.ophx')
  restored.destroy()
  dispose()
}
