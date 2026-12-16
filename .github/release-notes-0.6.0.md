OPHX Editor 0.6.0 adds binary document transfer for desktop and server integrations. Use `loadOphxBytes()` and `saveOphxBytes()` to exchange archives with your host application.

### Editing improvements

- Edit document titles and subtitles in `hgroup`.
- Paste images, preview image drops and copy table ranges to and from spreadsheets.
- Paste formatted text from Word and browsers with more consistent formatting.
- Navigate checklists with the keyboard and preserve document language when saving.

### Upgrading from 0.5.0

The host application now owns storage. The editor ignores `editableStorageKey`. Restore the initial `mode` when creating the editor and persist changes through `modeChange`.

For asynchronous saves, capture `editor.currentRevision` before export and call `editor.markSaved(revision)` after the write succeeds. Edits made while the save was in progress remain marked as unsaved.

Import `@phenix1024/editor/style.css` or call `installOphxStyles(root)` for the document or shadow root.

```sh
npm install @phenix1024/editor@0.6.0
```

[API documentation](https://github.com/ophx/OphxEdit/blob/v0.6.0/README.md) · [Vaadin Flow (RU)](https://github.com/ophx/OphxEdit/blob/v0.6.0/docs/ru/vaadin.md) · [Rust and Tauri (RU)](https://github.com/ophx/OphxEdit/blob/v0.6.0/docs/ru/rust-tauri.md)
