# Changelog

## 0.6.0 (Unreleased)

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
