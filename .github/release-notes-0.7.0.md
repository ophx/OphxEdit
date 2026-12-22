OPHX Editor 0.7.0 improves image placement, table editing and stylesheet-driven numbering.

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

### Install

```sh
npm install @phenix1024/editor@0.7.0
```

[API documentation](https://github.com/ophx/OphxEdit/blob/v0.7.0/README.md) · [Vaadin Flow (RU)](https://github.com/ophx/OphxEdit/blob/v0.7.0/docs/ru/vaadin.md) · [Rust and Tauri (RU)](https://github.com/ophx/OphxEdit/blob/v0.7.0/docs/ru/rust-tauri.md)
