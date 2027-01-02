# Changelog

## 0.9.8 (2027-01-02)

### Fixed

- Preserve the selected table cells when opening the context menu in WebKit.
- Add space between a figure caption and the next image in the default document stylesheet.
- Wrap long captions to the image width so they move with the image when its alignment changes.

## 0.9.7 (2027-01-02)

### Fixed

- Keep the selection outline continuous across table grid lines.
- Keep the caret after the table caption prefix in WebKit when the last character is deleted.

## 0.9.6 (2027-01-02)

### Added

- Open the link dialog with Ctrl+K or ⌘K. The shortcut works with Russian and English keyboard layouts and appears in the toolbar tooltip and shortcut reference.
- Choose the built-in editor stylesheet or a document stylesheet in the Style panel.
- Open earlier OPHX versions and preserve their version numbers in drafts and saved documents.

### Changed

- Refresh document contents on demand. Use the Contents command after editing headings or captions.
- Export readable `document.html` while preserving significant whitespace and code blocks.
- Write glossary captions as `<dlcaption>` and continue reading legacy `<dl><caption>` markup.
- Render caption labels through CSS and remove empty captions on blur.
- Update toolbar and search icons, simplify the table deletion menu and remove the Attributes tab. Element tooltips remain available.

### Fixed

- Preserve empty paragraphs while using the toolbar or inserting an image.
- Use document styles for inline icons without rewriting the stylesheet.
- Correct glossary caption caret placement, multiline borders and numbering in standalone HTML.

## 0.9.5 (2026-12-25)

### Added

- Give glossaries their own caption labels and numbering settings. Choose decimal, Roman or no numbering independently of tables and figures.
- List captioned glossaries separately in the sidebar and document contents. Refresh existing contents to generate the new list.

### Changed

- Glossaries no longer increment table numbers. Documents with a shared counter retain the previous numbering format for glossaries.

## 0.9.4 (2026-12-24)

### Changed

- Align the built-in stylesheet for new documents and documents without a stylesheet with the OPHX 0.4.7 specification. Existing document styles, numbering, image sizing and print behavior are preserved.

## 0.9.3 (2026-12-24)

### Fixed

- Preserve the empty paragraph after a table when opening the text style menu. Selecting a heading now applies it below the table instead of inside the last cell.

## 0.9.2 (2026-12-24)

### Fixed

- Keep the keyboard focus indicator inside the selected table picker cell so it no longer overlaps neighboring cells in WebKit. Hovering over a cell shows only the selection highlight.

## 0.9.1 (2026-12-24)

### Fixed

- Keep all 10 columns and 8 rows of the table picker visible in WebKit, including Tauri on macOS. The grid no longer overlaps the header row checkbox.

## 0.9.0 (2026-12-24)

### Added

- Choose table and figure numbering independently. Captioned glossaries share the table counter. Existing documents with a shared numbering style keep it for both.
- Clear inline formatting on selected text from the toolbar.
- Press Alt+Enter to leave a code block, quote or list. Press Shift+Enter to insert a blank line in code.

### Changed

- Press Enter on the final empty line to exit a block or move an empty nested list item up one level.
- Match the default table layout, borders, cell spacing and header alignment to the OPHX 0.4.7 reference document.
- Insert a paragraph on click above a leading table or glossary, or below a final glossary. Glossaries no longer add a trailing paragraph automatically.

### Fixed

- Resize tables and adjacent columns in WebKit and Tauri when column elements report zero width.
- Keep the caret in place when clicking beside a table or glossary. Remove unused empty paragraphs when focus leaves them.
- Convert legacy glossary widths in points to pixels and preserve figure labels when numbering is disabled.
- Align formatting icons and the underline indicator in the toolbar.

## 0.8.1 (2026-12-22)

### Fixed

- Restore numbers and bullets when the host application resets list styles. Preserve custom list markers from the document stylesheet.

## 0.8.0 (2026-12-22)

### Changed

- Prevent repeated spaces and blank lines during normal typing and paste. Preserve whitespace in code blocks.
- Omit redundant empty paragraphs from OPHX exports while keeping required structural paragraphs and empty fields.
- Temporarily switch to view mode while loading a document. Restore the previous mode if loading fails.
- Save demo drafts after a 300 ms typing pause or every two seconds during continuous input.

### Fixed

- Keep undo and redo history separate when switching documents.
- Move the caret into an existing empty paragraph on Enter.
- Release the last editor's detached DOM after destruction.

### Performance

- Reuse heading numbers, folded ranges and attribute hints during paragraph edits.
- Parse the archive HTML once for validation and import. Reuse image conversions for repeated references during import and export.

## 0.7.0 (2026-12-22)

### Added

- Insert inline icons or block illustrations from the toolbar, clipboard or drag and drop. Set `inlineImageMaxSize` to adjust the default threshold of 64 pixels on both axes.
- Pick table dimensions from a grid, resize columns live and mark individual rows as headers.
- Use additional keyboard shortcuts and Markdown input rules. Hover over technical blocks to edit the language.

### Changed

- Heading and contents numbering follow the active stylesheet. The navigation panel lists headings even when excluded from the generated contents.
- Glossaries share captions and numbering with tables. Insert a glossary without splitting the current paragraph.
- The editor uses `default.css` when no stylesheet is active, including when `activeStylesheet` is null. Figure alignment is preserved without text wrapping.

### Fixed

- Preserve inline images within paragraphs, size icons relative to text in exported styles and move the caret across icons with arrow keys.
- Keep table proportions and headers during structural edits and prevent invalid cell merges.
- Preserve leading whitespace and multiword code language names. Restore editing of ordinary paragraphs in older documents and drafts.

## 0.6.0 (2026-12-16)

### Migration from 0.5.0

- The host owns document and preference storage. The editor ignores the deprecated `editableStorageKey`. Restore the initial `mode` in the constructor and persist `modeChange` events in the host.
- Load `@phenix1024/editor/style.css` or call `installOphxStyles(root)` for the document or shadow root containing the editor.
- For asynchronous saves, capture `editor.currentRevision` before export. Call `editor.markSaved(revision)` after the host confirms the write. This keeps edits made during the save marked as unsaved.

### Added

- Binary import and export with `loadOphxBytes()` and `saveOphxBytes()`. See the Russian guides for [Vaadin Flow](./docs/ru/vaadin.md) and [Rust with Tauri](./docs/ru/rust-tauri.md).
- Document title and subtitle editing in `hgroup`, image paste, drop previews and spreadsheet range copy and paste.
- Type declarations for CSS and standalone package imports.

### Changed

- Normalize rich text pasted from Word and browsers. Insert one table row or column per command regardless of selection size.
- Load archive dependencies on demand in the demo and batch draft writes to local storage.

### Fixed

- Preserve document language across archive import and export.
- Improve checklist keyboard navigation and deletion. Isolate styles, keyboard events and popovers across editor instances.
