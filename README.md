# OPHX Editor

**English** | [Русский](./README.ru.md)

[Changes in 0.9.5](./CHANGELOG.md) · [OPHX compatibility](./docs/compatibility.md) · [Vaadin Flow (RU)](./docs/ru/vaadin.md) · [Rust / Tauri (RU)](./docs/ru/rust-tauri.md)

A framework-agnostic WYSIWYM document editor for the browser, built on [Tiptap](https://tiptap.dev). It works without frameworks (React, Vue, Svelte, Angular or plain JS all work) — it only needs a DOM element. Documents are saved as a portable `.ophx` archive (HTML + CSS + images and video in a single ZIP).

- Headings, lists, indentation, tables, inline icons and aligned illustrations, links and colored labels.
- Markdown-like input: `## ` makes a heading, `- ` a bullet list, `1. ` a numbered list.
- A formatting toolbar and keyboard shortcuts for search, undo and redo.
- Three modes: edit, template fill (only fields change) and view.
- Template fields: fillable places in a document, value collection, required-field checking.

![Editor with a toolbar and a contract template in fill mode](https://raw.githubusercontent.com/ophx/OphxEdit/main/docs/screenshot-en.png)

**Live demo:** [investhold.ru/editor](https://investhold.ru/editor)

## Install

```bash
npm i @phenix1024/editor
```

## Quick Start

```html
<div id="toolbar"></div>
<div id="editor"></div>
```

```ts
import { OphxEditor } from '@phenix1024/editor'
import '@phenix1024/editor/style.css'

const editor = new OphxEditor({
  element: '#editor',   // element or CSS selector
  toolbar: '#toolbar',  // optional: built-in toolbar
  content: '<h1>Document</h1><p>Start writing…</p>',
})
```

Done: the editor with the toolbar works. When you no longer need the editor, call `editor.destroy()`. It removes the toolbar too.

## Common tasks

### Get and set content

```ts
const html = editor.getHTML()          // for autosave or sending to a server
const json = editor.getJSON()          // the Tiptap document structure
const text = editor.getText()          // plain text

editor.setContent('<p>New text</p>')                    // onUpdate is not called
editor.setContent('<p>New text</p>', { emitUpdate: true })
editor.clearContent()
```

### Modes: edit, fill, view

```ts
editor.setMode('edit')  // everything is editable
editor.setMode('fill')  // only template fields change, the rest is locked
editor.setMode('view')  // read-only
editor.mode             // 'edit' | 'fill' | 'view'
```

| Mode | Document text | Template fields | Toolbar |
| --- | --- | --- | --- |
| `edit` | editable | editable | everything available |
| `fill` | locked | editable, Tab and Shift+Tab move between fields | search, table of contents, undo and redo |
| `view` | locked | locked | search and table of contents |

`setEditable(true)` and `setEditable(false)` still work as `setMode('edit')` and `setMode('view')`.

The host application controls document and preference storage. The library works in memory. The demo saves drafts and the selected mode in `localStorage`.

As of 0.6.0, `editableStorageKey` is deprecated and ignored. To restore a mode, pass `mode` when creating the editor and persist changes with `editor.on('modeChange', ({ mode }) => …)`.

### Localization

The toolbar, popovers and labels support two built-in locales — `ru` and `en`. English is the default (`en`).

```ts
const editor = new OphxEditor({
  element: '#editor',
  locale: 'ru',   // 'en' (default) or 'ru'
})
```

Any other language, or overriding individual strings, goes through `translations` (a partial `OphxLocale` over the selected locale):

```ts
import { OphxEditor, type DeepPartial, type OphxLocale } from '@phenix1024/editor'

const myStrings: DeepPartial<OphxLocale> = {
  toolbar: { search: 'Find…', undo: 'Back' },
  editor: { placeholder: 'Type here…' },
}

const editor = new OphxEditor({
  element: '#editor',
  locale: 'en',
  translations: myStrings,
})
```

The full `OphxLocale` type and the ready-made `ophxEnLocale` / `ophxRuLocale` dictionaries are exported from the package — you can use them as a base and translate them completely. Detecting the browser language and switching the locale on the fly is up to the application.

### Save and open `.ophx`

```ts
// Download a file in the browser
await editor.downloadOphx({ filename: 'agreement', title: 'Supply agreement' })

// Or get a Blob, e.g. to send to a server
const blob = await editor.saveOphx({ filename: 'agreement' })

// Open a file the user picked
input.addEventListener('change', async () => {
  const file = input.files?.[0]
  if (!file) return
  const doc = await editor.loadOphx(file)   // { title, filename, styles, css, activeStylesheet, assets, specVersion, html, ... }
  console.log(doc.title)
  console.log(doc.specVersion)              // archive version or null for a legacy archive
})
```

Export omits optional empty paragraphs without attributes, including lines containing only whitespace or `<br>` elements. This also applies to imported documents. Template fields, anchors, images, code and required paragraphs are preserved. Saving leaves the open document and caret unchanged.

After `loadOphx()` the archive's name, title and styles are remembered. The next `saveOphx()` or `downloadOphx()` without parameters saves with the same metadata. Explicitly passed parameters take priority.

### Custom actions on top of Tiptap

`editor.editor` is the original Tiptap `Editor` instance. All commands and events are available through it:

```ts
editor.editor.chain().focus().toggleBold().run()
editor.editor.on('selectionUpdate', () => { /* ... */ })
```

Extra Tiptap extensions are passed via `extensions: [...]`.

### Pasting from Word and browsers

Pasted HTML keeps supported formatting and uses the current document styles. Word paragraphs with list metadata and markers become editable lists. Ordinary text starting with numbers remains text. Use Ctrl+Shift+V or Cmd+Shift+V to paste plain text.

### Spreadsheet clipboard

Copying a cell range provides both HTML and tab-separated text. Place the cursor in the starting cell to expand the table on paste. When a range is selected, pasted cells are clipped or repeated to fill it. Select the destination cells to paste a single column from plain text.

### Uploading images to a server

Paste screenshots and image files with Ctrl+V, Cmd+V or **Paste** in the context menu. The editor embeds the bytes in memory and packages them as separate files with unique names in `.ophx`. Mixed HTML follows the usual rich text paste path. Remote image links remain links.

Drag one or more local images into the document in edit mode. Images are inserted at the drop position in file order and can be undone together. Drops into code blocks or in view and fill modes are ignored.

To handle image files yourself, provide `toolbarOptions.onInsertImage`. It receives each file from the picker, clipboard or file drop and takes responsibility for insertion. It also works without a toolbar.

```ts
const editor = new OphxEditor({
  element: '#editor',
  toolbar: '#toolbar',
  toolbarOptions: {
    onInsertImage: async (file) => {
      const url = await uploadToServer(file)
      editor.editor.chain().focus().setImage({ src: url, alt: file.name }).run()
    },
  },
})
```

### Labels

There is no "Label" button in the toolbar right now. You can apply a label in code: `editor.editor.chain().focus().setMark('label', { label: 'important' }).run()`. Labels already present in a document still work: clicking a label shows its name, and in edit mode you can change or remove it there. Labels are saved as `<mark data-label="...">`. The "важно" and "идея" labels have their own colors; the colors of others are defined in CSS:

```css
.ophx-editor-surface mark[data-label="urgent"] { background: #ffe0b3; }
```

### Template fields

A field is an element with the class `ophx-field`, the attribute `contenteditable="true"` and a unique `data-ophx-field`:

```html
<p>Buyer: <span class="ophx-field" contenteditable="true"
   data-ophx-field="buyer" data-ophx-label="Buyer" data-ophx-required="true"></span></p>
```

```ts
editor.getFields()                 // [{ id, label, required, value }]
editor.getMissingRequiredFields()  // unfilled required fields

import { convertUnderscoresToFields } from '@phenix1024/editor'
const { html } = convertUnderscoresToFields('<p>Name: ______</p>')  // "___" becomes fields f1, f2, …
```

Fragments with `contenteditable="false"` are kept and stay non-editable.

#### Filling a template

A typical flow: an author prepares a template in `edit` mode, an end user fills it in `fill` mode.

```ts
const editor = new OphxEditor({
  element: '#editor',
  toolbar: '#toolbar',
  mode: 'fill',
  content: templateHtml,
})

submitButton.addEventListener('click', () => {
  const missing = editor.getMissingRequiredFields()
  if (missing.length) return alert(`Fill in: ${missing.map((f) => f.label ?? f.id).join(', ')}`)
  send(editor.getFields())    // [{ id: 'buyer', value: 'Ivanov', ... }]
})
```

What happens in fill mode:

| Action | Result |
| --- | --- |
| Click on ordinary text | No caret appears: text outside fields cannot be edited, but it can be selected and copied. |
| Click on a field | The caret enters the field, the field gets an outline and its label placeholder (`data-ophx-label`) disappears. |
| Click right next to a field edge | The caret moves inside the field and typing continues its value. |
| Typing, pasting | Only inside a field. Input outside fields is ignored. |
| Backspace, Delete, Alt+Backspace | Erase only inside the field; text next to the field is not touched. |
| Enter | Does nothing: a field is not split into lines. |
| Tab / Shift+Tab | Move to the next / previous field and select its content (type to overwrite). |
| Arrow keys | Move the caret as usual; outside a field it stays hidden. |
| Select all + delete | Rejected. |
| Undo / redo (⌘Z / ⌘⇧Z) | Work, including the toolbar buttons. |

Field styling in this mode:
- all fields are highlighted blue; unfilled required fields (`data-ophx-required="true"`) are red;
- an empty field shows its `data-ophx-label` placeholder until it is clicked;
- the active field gets the class `ophx-field--active`. Style it as needed:

```css
.ophx-editor-surface[data-ophx-mode="fill"] .ophx-field { background: #f0f7ff; }
```

Programmatic changes work in any mode: `setContent()` and `loadOphx()` replace the whole document. Opening an archive with `<body contenteditable="false">` in `edit` mode switches the editor to `fill` automatically. To make a saved document reopen as a template, pass `bodyContentEditable: 'false'` to `saveOphx()` or `downloadOphx()`.

#### Custom mode switcher

```ts
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-mode]')
const sync = () => buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.mode === editor.mode))

buttons.forEach((b) => b.addEventListener('click', () => {
  editor.setMode(b.dataset.mode as 'edit' | 'fill' | 'view')
  sync()
}))
sync()

// After opening a file the mode may have changed automatically.
await editor.loadOphx(file)
sync()
```

#### Limitations

- IME input (composing characters: Chinese, Japanese, Korean, some mobile keyboards) is handled by the browser. Edits outside fields are still rejected, but behavior inside a field may differ.
- An empty field can be filled by clicking or via Tab. If the selection is far from the field, typing is ignored.

## Frameworks

### React

```tsx
import { useEffect, useRef } from 'react'
import { OphxEditor } from '@phenix1024/editor'
import '@phenix1024/editor/style.css'

export function DocumentEditor({ initialHtml }: { initialHtml?: string }) {
  const editorRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const editor = new OphxEditor({
      element: editorRef.current!,
      toolbar: toolbarRef.current!,
      content: initialHtml,
    })
    return () => editor.destroy()
  }, [])

  return (
    <>
      <div ref={toolbarRef} />
      <div ref={editorRef} />
    </>
  )
}
```

### Vue 3

```vue
<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { OphxEditor } from '@phenix1024/editor'
import '@phenix1024/editor/style.css'

const editorEl = ref<HTMLElement>()
const toolbarEl = ref<HTMLElement>()
let editor: OphxEditor | undefined

onMounted(() => {
  editor = new OphxEditor({ element: editorEl.value!, toolbar: toolbarEl.value! })
})
onBeforeUnmount(() => editor?.destroy())
</script>

<template>
  <div ref="toolbarEl" />
  <div ref="editorEl" />
</template>
```

Do not store the `OphxEditor` instance in `ref()` or `reactive()`: Vue proxies interfere with Tiptap.

### Without a bundler (CDN)

The CDN links require publication of 0.9.5. Until then, run `npm run build:lib` and serve both files from your local `dist/` directory.

```html
<link rel="stylesheet" href="https://unpkg.com/@phenix1024/editor@0.9.5/dist/ophx-editor.css">
<script src="https://unpkg.com/@phenix1024/editor@0.9.5/dist/ophx-editor.iife.js"></script>

<div id="toolbar"></div>
<div id="editor"></div>
<script>
  const editor = new OphxEditor.OphxEditor({ element: '#editor', toolbar: '#toolbar' })
</script>
```

Via jsDelivr: `https://cdn.jsdelivr.net/npm/@phenix1024/editor@0.9.5/dist/...`. It is best to pin the version in the URL.

### Web Components and Shadow DOM

Neither the page's global styles nor `<link>` elements reach into a shadow root — so the editor needs its CSS in the same root where it lives:

```ts
import { OphxEditor, installOphxStyles } from '@phenix1024/editor'

class OphxWidget extends HTMLElement {
  private editor?: OphxEditor
  private disposeStyles?: () => void

  connectedCallback() {
    const root = this.attachShadow({ mode: 'open' })
    root.innerHTML = '<div id="toolbar"></div><div id="editor"></div>'
    this.disposeStyles = installOphxStyles(root)
    this.editor = new OphxEditor({
      element: root.querySelector<HTMLElement>('#editor')!,
      toolbar: root.querySelector<HTMLElement>('#toolbar')!,
      content: '<p>Hello</p>',
    })
  }

  disconnectedCallback() {
    this.editor?.destroy()
    this.disposeStyles?.()
  }
}
```

`installOphxStyles(root)` puts the CSS into `root.adoptedStyleSheets` (in browsers without constructable stylesheets — into a `<style>` inside `root`) and returns a disposer. A repeated call for the same root does not duplicate anything; extra CSS is added next to it: `installOphxStyles(root, { css: '.ophx-label { … }' })`.

The toolbar popovers (table, image, link, label) mount into the same root as the editor element: inside a shadow root — into that shadow root, in a regular document — into `document.body`. When the toolbar is rendered separately, set the root explicitly:

```ts
new OphxEditor({ element: editorEl, toolbar: toolbarEl, popoverContainer: shadowRoot })
```

## Independent scrolling

Set a height on the container and pass `#editor`, `#toolbar` and `#panel` as the `element`, `toolbar` and `panel` options. The toolbar stays above the document. The sidebar content scrolls independently of the document.

```html
<div style="display: flex; height: 70dvh">
  <div class="ophx-editor-column" style="flex: 1">
    <div id="toolbar"></div>
    <div id="editor" class="ophx-document-scroll"></div>
  </div>
  <div id="panel"></div>
</div>
```

## API

### `new OphxEditor(options)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `element` | `HTMLElement \| string` | — | Document container (required). |
| `toolbar` | `HTMLElement \| string` | — | Container for the built-in toolbar. |
| `toolbarOptions` | `ToolbarOptions` | — | Toolbar options (e.g. `onInsertImage`). |
| `contextMenu` | `boolean` | `true` | Enable the table context menu in edit mode. |
| `content` | `string \| JSON` | `'<p></p>'` | Initial content. |
| `placeholder` | `string` | locale default | Placeholder for an empty document. |
| `mode` | `'edit' \| 'fill' \| 'view'` | `'edit'` | Initial mode. |
| `editable` | `boolean` | `true` | Legacy shortcut: `false` equals `mode: 'view'`. |
| `onUpdate` | `({ editor }) => void` | — | Called on every document change. |
| `extensions` | `Extension[]` | `[]` | Extra Tiptap extensions. |
| `popoverContainer` | `ShadowRoot \| HTMLElement` | editor's shadow root or `document.body` | Where toolbar popovers (table, image, link, label) mount. |
| `locale` | `'en' \| 'ru'` | `'en'` | Built-in UI locale. |
| `translations` | `DeepPartial<OphxLocale>` | — | Override individual strings or add a custom locale. |

### Methods and properties

| | |
| --- | --- |
| `getHTML()`, `getJSON()`, `getText()` | Document content. |
| `setContent(content, { emitUpdate? })`, `clearContent()` | Replace content. |
| `setMode(mode)`, `mode` | Mode: `'edit'`, `'fill'` or `'view'`. |
| `setEditable(bool)`, `isEditable` | Shortcut for `edit`/`view`. `isEditable` is `true` in `edit` and `fill`. |
| `isEmpty` | Whether the document is empty. |
| `focus(pos?)`, `blur()` | Focus: `'start'`, `'end'`, `'all'` or a position. |
| `undo()`, `redo()`, `canUndo()`, `canRedo()` | History. |
| `setSearchQuery(query)` | Highlight matching text. |
| `loadOphx(file)` | Open an `.ophx`, returns `OphxDocument`. |
| `saveOphx(options?)` | Create an `.ophx` and return a `Blob`. |
| `loadOphxBytes(bytes, filename?)` | Open a `Uint8Array` or `ArrayBuffer`. Successful archive loads reset undo history. |
| `saveOphxBytes(options?)` | Return a `Promise<Uint8Array>` for a Rust WebView or Vaadin server. |
| `currentRevision`, `markSaved(revision?)` | [Acknowledge a specific revision](./docs/events.en.md#full-example). |
| `downloadOphx(options?)` | Download an `.ophx`. |
| `getFields()`, `getMissingRequiredFields()` | Template fields. |
| `destroy()` | Remove the editor and the toolbar. |
| `editor` | The underlying Tiptap `Editor`. |

Save options (`OphxExportOptions`): `filename` (name without `.ophx`), `title`, `styles` (`{ 'name.css': 'css…' }`), `assets` (image files by name), `bodyContentEditable`.

### Events

The editor exposes a framework-agnostic event API (`apiVersion: 1`). Subscribe
with `on` / `once`, unsubscribe with `off` or the returned function. Key events:
`ready`, `change`, `dirtyChange`, `modeChange`, `saveRequest`, `documentLoaded`,
`fieldChange`, `validityChange`, `historyChange`, `error`, `destroyed`.

- [Events (RU)](./docs/events.ru.md)
- [Events (EN)](./docs/events.en.md)

### Other exports

- `mountToolbar(host, tiptapEditor, options?)` — mount the toolbar manually. Returns a cleanup function. `popoverContainer` sets the popover root.
- `installOphxStyles(root, { css?, nonce? })` — put the library CSS into a `Document` or `ShadowRoot`; returns a disposer. `ophxStyles` is the same CSS as a string (for your own `<style>`/`CSSStyleSheet`).
- `exportOphx(html, options)`, `importOphx(file)`, `downloadBlob(blob, filename)` — archive helpers without an editor.
- `convertUnderscoresToFields(html, prefix?)` — turn `___` into template fields.
- `isTemplateFillActive(tiptapEditor)`, `canEditStructure(tiptapEditor)` — for custom toolbars: whether fill mode is on and whether formatting can be changed.
- Tiptap extensions: `Label`, `CollapsibleHeading`, `Indentation`, `OphxInlineField`, `OphxBlockField`, `OphxReadonlyBlock`, `OphxReadonlyInline`, `OphxEditability`, `TemplateFill`, `TextSearch`, `WysiwymRules`.

## Heading numbering and hierarchy

Select **Title H1** in the style menu. Press Enter in the title to create or focus the first subtitle after it. Enter on an empty subtitle removes it. Enter in the last subtitle moves the caret to the start of a body paragraph outside `hgroup`.

New subtitles always follow the title. To add another subtitle, select **Subtitle** from an existing subtitle. The table of contents excludes the title and all subtitles.

Headings H2–H6 are numbered automatically. H1 is the document title. In the **Style** tab, choose Arabic numerals (4.3.1), Roman numerals (IV.III.I) or **No numbering**. Heading numbering is independent of table and figure numbering. Explicit section settings take precedence. Numbers appear in the document and outline without becoming part of the heading text. Built-in OPHX styles display numbers through CSS. Saving the setting requires an active stylesheet.

The left arrow promotes the current heading (H3 to H2), and the right arrow demotes it (H3 to H4). Other headings keep their levels. Skipped levels have a zero counter. In lists, the right arrow nests an item under its previous sibling, and the left arrow lifts a nested item. Top-level items remain in the list.

## Repeating table headers in print

Right-click any cell and select **Header row**. The first row becomes the table header and is saved in `thead`. Clear the checkbox to move the row back to `tbody`. Custom toolbars can call `editor.editor.commands.toggleHeaderRow()`.

The switch is disabled for one-row tables, existing multi-row headers and cells spanning the first two rows. Include the library CSS when printing the editor. In exported documents, repetition depends on browser support for `thead` and the selected document stylesheet.

## Resizing the side panel

Drag the left edge of the right-hand panel or focus the edge with Tab and press ← or →. Shift increases the step from 10 to 40 px. Home and End select the minimum and maximum. Esc cancels a drag. Double-click the edge to reset to 264 px.

The usual range is 240–640 px, subject to container width. The panel remembers the preferred width while this editor is mounted, including after collapsing and reopening. The width is not stored in OPHX.

## Element attributes

Place the cursor in a heading, section, table or figure and open **Attributes**. The tab includes enclosing sections. Hover over the element to inspect its attributes. Use **Save** to apply all visible changes in one undo step. Switching elements discards unapplied changes. View and fill modes allow inspection only.

Edit section numbering, inclusion in the contents, page orientation and section type. Headings support level and indentation, tables accept whole pixels or 1–100%, and figures support alignment. Assign a unique ID to an H2–H6 heading, table or figure. Renaming it updates internal links. Remove incoming links before clearing the ID.

## Document properties

The **Properties** tab shows the title, file name, OPHX version, custom properties and statistics. In edit mode, changes to the title and existing text properties take effect immediately. Use **Add property** to commit a new name and value. Repeated names are allowed. Removing a property also removes its associated multilingual labels. Structured XML values are read-only.

Changes trigger `change` and update `isDirty`. Archive metadata is separate from the HTML and text undo history. Use `saveOphx()` to retain it. Explicit export options take precedence. The version is unchanged unless you specify another one on export.

## Collapsible contents

The **Tables** and **Figures** lists show nonempty captions in document order. Click an entry to scroll to the object. Sections with `data-include-toc="false"` are omitted without renumbering later entries. The nearest explicit `data-autonumbers` setting overrides the document style. Enabling numbering in a section uses decimal numbers if the document style is off.

In the side panel, click the arrow beside a heading to hide or show its subheadings. Click the title to jump to the heading. Folding affects only the panel and is preserved across edits and tab switches. The fold state is local to the panel and is not saved in OPHX.

## Glossary

Type `#` at the start of a word to search completed terms across all glossaries. Type part of a term to narrow the list. Click a suggestion or use ↑/↓ and Enter. Esc keeps the literal text. The editor inserts `<abbr title="Definition">Term</abbr>` followed by a space. Hover over the underlined term to see the definition captured at insertion time.

Open **Glossary** in the side panel to create a section at the cursor or navigate to existing entries. Press Enter in a term to edit its definition, then Enter to add another pair. Enter on an empty pair removes it and returns to a paragraph. The panel lists terms across all definition lists. This version supports simple `dl` lists with alternating `dt` and `dd` elements. Glossary captions and group headings are unsupported.

## Link captions

Use **Sections**, **Tables** or **Figures** in the link dialog to search by title. Click a result or press Enter in the search field to insert the first match. A missing ID is created when you choose a target. Undo removes the link and its new ID together.

Place the cursor or select text and click **Add link**. The caption starts with the selected text. Clear it to use the address (HTTP, HTTPS, mailto or tel) or the heading title for a local anchor such as `#intro`. If no matching title exists, the anchor itself is shown. Captions are read-only for selections spanning paragraphs or containing inline objects.

## Captions and numbering

Right-click a cell and choose **Table caption**. The caret moves to the end of the caption above the table. If there is no caption, the editor inserts “Table.”. You can also click the caption text to edit it directly. Changes apply immediately. Enter and Esc return to the table. To remove the caption, clear its text and leave the field. The default style aligns table captions to the right.

In **Style**, choose decimal, Roman or no numbering independently for tables, figures and glossaries. All three default to off. Captioned glossaries have a separate list in the document contents and sidebar. Their terms remain available in the **Glossary** tab. CSS generates the numbers, so `getHTML()` keeps them separate from caption text. Saving numbering in OPHX requires an active stylesheet.

## Column widths

Drag an internal column boundary to resize its two neighbors. Press Esc to cancel. Releasing the mouse saves the grid as whole percentages totaling 100% in one undo step. The first resize makes the table fill its container and may round previously unspecified or absolute column widths. Legacy `colwidth="180pt"` is read as 240 CSS pixels.

## Table context menu

Right-click a cell or press Shift+F10 to edit rows, columns and headers, merge or split cells, or use the clipboard. Right-clicking inside a selected range keeps the selection. Use the arrow keys to navigate and Esc to close. The menu works without a toolbar. Set `contextMenu: false` to keep the native menu.

Clipboard access depends on browser or WebView permissions. Text-only clipboard access loses formatting. A failed clipboard write leaves the selection intact.

## Merge and split cells

Drag across a rectangle of cells, right-click the selection and choose **Cells → Merge cells**. The editor combines content in row order. Right-click a merged cell and choose **Cells → Split cell** to keep all content in the first cell and leave the others empty. Undo the merge to restore the original distribution.

A merge must stay within the header or body group. Custom toolbars can use `editor.editor.can().mergeCells()`, `editor.editor.commands.mergeCells()` and the corresponding `splitCell()` methods. After reopening, the editor uses unmerged rows to recover column widths. If no individual widths remain, it divides the merged width evenly.

## Keyboard shortcuts and search

Use Ctrl+B/I/U for bold, italic and underline. Ctrl+D toggles the deletion mark (`<del>`). Type `--` in an empty paragraph and press Space or Enter to insert a horizontal rule.

Press Enter on the last empty line of a code block, quote or list to return to plain text. An empty nested item moves up one level. Press Alt+Enter (⌥Enter on macOS) anywhere in the block to start a paragraph after it. In code, Shift+Enter inserts a newline without leaving the block.

The toolbar stays on one line. Groups that do not fit move into the **…** menu and return when space becomes available.

Press Ctrl+F to open the search popover. It shows the current match and total number of results. Enter jumps to the next match, Shift+Enter to the previous one, and Esc clears the highlights and returns focus to the document. Without the toolbar, the host handles Ctrl+F. On macOS use ⌘ instead of Ctrl.

## Technical text and inline formatting

Hover over a toolbar button or a text style to see its keyboard shortcut, where available. The **Keys** tab lists the same shortcuts. macOS uses ⌘, ⇧ and ⌥. Windows and Linux use Ctrl, Shift and Alt.

Select text or table cells and call `editor.clearFormatting()` to remove all inline marks, including links, highlights and abbreviation definitions. The text and block structure are preserved. Undo restores the entire selection’s formatting in one step.

Choose **Technical text** from the paragraph style menu to create a `<pre>` block. Conversion removes inline formatting. Choose **Paragraph** to switch back. The editor distinguishes plain `<pre>` from a block with nested `<code>` and preserves indentation and language classes such as `language-sql`.

The toolbar supports inline code, subscript, superscript, small print and block quotes. Use Ctrl+E for inline code and Ctrl+Shift+S for strikethrough. On macOS use ⌘ instead of Ctrl. OPHX 0.4.7 exports underline and strikethrough as `<ins>` and `<del>`.

## The `.ophx` format

OPHX reference versions include [0.2.0](https://ophx.org/spec/0.2.0/index.html), [0.3.0](https://ophx.org/spec/0.3.0/index.html), [0.4.6](https://ophx.org/spec/0.4.6/index.html), [0.4.7](https://ophx.org/spec/0.4.7/index.html).

The editor accepts OPHX versions up to and including 0.4.7 in `X.Y.Z` format when the archive structure and markup are supported. It preserves intermediate versions such as 0.3.1 without guaranteeing support for every version-specific feature. After `loadOphx()`, `saveOphx()` preserves the archive version. New documents default to 0.4.7. To select a version, use `await editor.saveOphx({ specVersion: "0.3.0" })`. Versions 0.3.0 and 0.4.7 require `meta.xml`. When no properties are provided, export creates it with an empty `<metadata/>` element.

`.ophx` is a plain ZIP archive with a different extension. Rename `document.ophx` to `document.zip` and open it with any archiver:

```text
document.ophx
├── mimetype        ← application/vnd.ophx (first entry, stored uncompressed)
├── ophx.xml        ← <ophx version="0.4.7"/>
├── meta.xml        ← <metadata/>
├── document.html   ← the document (fixed name, independent of the archive name)
├── default.css     ← the active stylesheet
├── print.css       ← an alternative stylesheet (optional, not linked)
├── image-1.png     ← images
└── movie.mp4       ← video (optional)
```

All files live in the root, without folders. The archive can be renamed freely; the document inside is always `document.html`.

### The result of `loadOphx()` — `OphxDocument`

```ts
const doc = await editor.loadOphx(file)
doc.specVersion        // archive version, null for a legacy archive
doc.filename           // preferred name without extension
doc.title              // document <title>
doc.html               // body HTML ready for the editor
doc.styles             // { 'default.css': '…', 'print.css': '…' } — all CSS files
doc.css                // text of the first stylesheet (convenience alias)
doc.activeStylesheet   // 'default.css' or null — which CSS is linked in document.html
doc.assets             // { 'image-1.png': Uint8Array, … } — media bytes by name
doc.bodyContentEditable // 'false' for a template, undefined otherwise
```

### `saveOphx()` / `downloadOphx()` options

```ts
{
  filename,            // archive basename, without `.ophx`
  title,               // document <title>
  language,            // document language, e.g. en-GB. Defaults to the original language
  styles,              // { 'name.css': 'css…' } — all CSS files
  activeStylesheet,    // which CSS to link: undefined = first, null = none
  assets,              // media files by name
  bodyContentEditable, // 'false' saves the document as a template
}
```

### One active stylesheet, alternatives preserved

An OPHX 0.2.0 document may contain several `.css` files, but `document.html` links at most one:

- `activeStylesheet: 'print.css'` — links only that file; the rest stay as alternatives.
- `activeStylesheet: null` — links nothing, but all CSS files stay in the archive.
- omitted — the first stylesheet is linked (backward-compatible fallback).
- an `activeStylesheet` that is not among `styles` throws.

The editor creates and links `default.css` for new documents. It keeps the linked stylesheet on open. If no stylesheet is linked, it uses the existing `default.css` or creates one from the built-in style. Alternative files are preserved. In `editor.saveOphx()`, `activeStylesheet: null` selects `default.css`. To export without a stylesheet link, use `exportOphx()` with `activeStylesheet: null`. Direct `exportOphx()` generates the fallback from 0.3.0 onward. For earlier versions, `styles: {}` still exports an archive without CSS.

Media keeps its original names and bytes across `loadOphx()` → `saveOphx()`: importing then re-exporting does not rename `image-1.png` into `image-2.png` and does not duplicate entries. Missing local resources throw. Local video and posters use temporary browser URLs in the editor. They are released when the document is replaced or the editor is destroyed. Playback depends on browser codec support. Archive references use the original filenames. Pass decoded ZIP names as asset keys. OPHX 0.4.7 export requires a direct video src and adds controls. Direct data: and blob: video references cannot be exported.

### Legacy archives

- Old archives (without `mimetype`/`ophx.xml`) open with `specVersion: null`; importing never modifies the source file.
- By default, exporting a legacy document produces an OPHX 0.4.7 archive.
- Multiple legacy CSS links migrate to the first-linked-as-active rule; the rest become alternatives.
- Legacy `body contenteditable="true"` is dropped on re-export (editable is the default).
- Legacy `<div class="ophx-field">` opens, but re-export requires converting it to `<span>`/`<p>` and raises a clear error.
- Legacy archives have no strict guarantee of round-tripping arbitrary HTML.

### What happens on save

| In the document | In the archive |
| --- | --- |
| Image inserted from the clipboard or a file | A separate `image-1.png`, `image-2.jpg`… The document opens anywhere, even offline |
| Image by URL (`https://…`) | Only the URL; the image itself is not downloaded. If the link dies or there is no internet, the image is gone. To keep an image inside the file, insert it as a file, not a link |
| Styles passed to `saveOphx({ styles })` or read from an opened archive | `.css` files next to the HTML |
| Local video (`video[src]`, `source`, `poster`) | The original files, with their original names and bytes |

### What happens on open

- **Unsafe code is stripped.** `<script>` and event-handler attributes (`onclick`, `onload`, …) are removed from the HTML. Opening a third-party `.ophx` is safe: it cannot run code in your app.
- **Styles are not applied automatically.** The editor reads the CSS from the archive and hands it to your app, but does not inject it into the page: a third-party stylesheet can break your whole layout (e.g. a `body { ... }` or `h1 { ... }` rule). Until the styles are applied, the document renders in the editor's own styling.

The CSS is in the result of `loadOphx()`:

```ts
const doc = await editor.loadOphx(file)
doc.styles // { 'default.css': '...css...' } — all stylesheet files from the archive
doc.css    // text of the first stylesheet, if you only need that one
```

How to apply the styles if the document should look like the file:

```ts
// Option 1. Add to the page. Simple, but the CSS affects the whole app.
let archiveStyle = document.querySelector<HTMLStyleElement>('#ophx-archive-css')
if (!archiveStyle) {
  archiveStyle = document.createElement('style')
  archiveStyle.id = 'ophx-archive-css'
  document.head.append(archiveStyle)
}
archiveStyle.textContent = Object.values(doc.styles).join('\n')

// Option 2 (safer). Keep the editor inside an <iframe> and apply the CSS
// there, so document styles cannot affect the app UI.
```

The editor remembers the styles of an opened archive: the next `saveOphx()` / `downloadOphx()` writes them back into the file, even if you never applied them.

## Development

```sh
npm install
npm run dev        # demo at http://localhost:5173: contract templates and a mode switcher
npm run typecheck
npm test
npm run build      # demo in dist-demo/, library in dist/
npm run test:dist
```

For standalone source maps, run `OPHX_SOURCEMAP=true npm run build:lib` in Bash or Zsh. The demo loads JSZip on first archive use. Standalone builds include JSZip in the main file.

## License

MIT





