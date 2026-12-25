# OPHX compatibility

The editor accepts OPHX versions up to and including 0.4.7 in `X.Y.Z` format when the archive structure and markup are supported. It preserves intermediate versions such as 0.3.1 without guaranteeing support for every version-specific feature.

The editor writes glossary captions as the first child of `<dl>` using `<dlcaption>`. It converts legacy `<dl><caption>` on input. Tables retain `<caption>`. This extends the published OPHX 0.4.7 vocabulary. Older readers may reject documents containing the new tag.

## Archive version

- New documents default to 0.4.7. After `loadOphx()`, `saveOphx()` preserves the version of the opened archive. To choose another version, call `await editor.saveOphx({ specVersion: '0.3.0' })`.
- The editor checks `mimetype`, `ophx.xml` and `document.html`. Versions 0.3.0 and 0.4.7 require `meta.xml`. Export creates an empty `metadata` root when no properties are supplied.
- ZIP entries support STORE and DEFLATE. The importer rejects ZIP64 and encrypted archives.
- Legacy archives without `mimetype` and `ophx.xml` open with `specVersion: null` and export as 0.4.7 by default. Convert legacy `div.ophx-field` fields to `span` or `p` before export.

## Styles and assets

Choose **Editor style** in the **Document stylesheet** menu to add and apply the built-in CSS to the current document. The editor uses `default.css` or the first available numbered name such as `default1.css` or `default2.css`. Selecting **Editor style** again reuses the same file. Existing stylesheets remain in the archive and in the menu.

The editor keeps active and alternative stylesheets and previews fonts, colors, alignment, spacing, dimensions, borders and list markers. CSS variables and selectors are scoped to the document. The preview skips external resources, pseudo-elements, `@media` rules and custom CSS counters from the file. The editor creates and links `default.css` for new documents. It keeps the linked stylesheet on open. If no stylesheet is linked, it uses the existing `default.css` or creates one from the built-in style. Alternative files are preserved. In `editor.saveOphx()`, `activeStylesheet: null` selects `default.css`. To export without a stylesheet link, use `exportOphx()` with `activeStylesheet: null`.

The active stylesheet controls H2–H6 numbering. Without recognized rules, numbers are hidden by default. Choosing a format in the side panel updates only the active file. Switching styles recalculates labels in the document, table of contents and outline.

The editor reads simple rules for `body`, `h2`–`h6` and heading `::before` separately. It supports `counter-reset`, `counter-increment`, `counter-set` and `content` with `counter()` in `decimal`, `upper-roman` and `lower-roman` formats. Numbering does not emulate complex selectors or the full CSS cascade.

The editor updates TOC link numbers in the active stylesheet while you edit. Each numbered link gets a `::before` rule with its current label. A normal save writes this CSS to the archive. Extract the linked stylesheet alongside `document.html` to see the numbers in a browser. Editing the HTML outside the editor does not recalculate TOC labels.

The active stylesheet can hide a contents list and its heading with two selectors. The links remain in the archive. This example hides the list of tables.

```css
section[data-type="toc"] > h3:has(+ ul[data-type="list-of-tables"]),
section[data-type="toc"] > ul[data-type="list-of-tables"] {
  display: none;
}
```

Referenced local images, videos and posters retain their filenames and bytes. Video playback depends on browser codecs. Export to 0.4.7 requires a direct `video[src]`. Remote links remain URLs. Extra unreferenced files may be lost on export.

When inserting a file from the toolbar, clipboard or drag and drop, the editor checks both intrinsic dimensions. Images up to 64 pixels on each side are inserted inline. Larger images become a `figure`. Set `inlineImageMaxSize` in the `OphxEditor` constructor to change the threshold. Existing documents retain image roles from their markup. A custom `onInsertImage` callback handles insertion independently.

## Supported HTML subset

- Headings `h1`–`h6` with IDs and anchor links, `hgroup`, paragraphs, quotes, lists and checkboxes. Section attributes `autonumbers` and `include-toc` control numbering and inclusion in the table of contents. The navigation panel lists all section headings, including those excluded from the document table of contents.
- Tables with editable captions, `thead` and `tbody`, figures with `figcaption`, and `dl` glossaries with `dt` and `dd` pairs and `dthd` and `ddhd` headers. OPHX 0.4.7 uses cell `width` and `align`.
- In 0.4.7, `pre` accepts plain text or one `code` element containing text. The optional language class follows the `language-<name>` convention.
- Unsupported markup such as `article` or `tfoot` triggers an import error. Sanitization strips active elements including `script` and `iframe`.

## Template fields

- Fields are `span.ophx-field` or `p.ophx-field` with `contenteditable="true"` and a non-empty unique `data-ophx-field`.
- `div.ophx-field` is rejected in OPHX 0.2.0 (it is a legacy form).
- The field ID matches `[A-Za-z0-9._-]+` and must be unique; fields cannot be nested.
- The underscore character `_` is forbidden in a field's text content (it is allowed in the field ID). The error includes the field ID.
- `data-ophx-required="true"` marks a required field. `getMissingRequiredFields()` uses `trim()`: a field containing only spaces counts as unfilled — this is an application-level UX rule, not an archive rule.
