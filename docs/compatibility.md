# OPHX 0.2.0 compatibility

This page describes the editor's actual OPHX 0.2.0 support. It is not a certification statement: OPHX Editor is not certified or officially approved by the OPHX specification author.

The OPHX 0.2.0 specification: https://ophx.org/spec/0.2.0/

## Feature matrix

| Feature | Status |
| --- | --- |
| Export an OPHX 0.2.0 container | Supported |
| Import the supported OPHX 0.2.0 schema | Supported |
| `mimetype` / `ophx.xml` / `document.html` | Supported |
| STORE/DEFLATE, ZIP64 and encryption rejected | Supported |
| Active and alternative CSS | Supported |
| Images with names and bytes preserved | Supported |
| Video / source / poster in the archive | Supported |
| Local video preview | Supported for codecs available in the browser |
| `span`/`p` template fields | Supported |
| Full HTML example from the specification | Supported |
| Arbitrary HTML5 | Only the declared subset |
| Unsupported markup | Explicit error, not silent removal |
| Additional unknown files | Accepted, not preserved on re-export |
| Legacy archives | Open as `specVersion: null` |

## Supported HTML subset

The editor preserves the elements of the OPHX 0.2.0 specification example: `p`, `h1`–`h6`, `blockquote`, `ul`, `ol`, `li`, `pre`, `code`, `table` (`thead`/`tbody`/`tr`/`th`/`td`), `figure`, `figcaption`, `section`, `hgroup`, `a`, `strong`/`b`, `em`/`i`, `s`, `del`, `ins`, `u`, `img`, `video`, `source`, `input[type="checkbox"]`, `br`, `hr`, `mark`, and template fields (`span.ophx-field`, `p.ophx-field`, `div[contenteditable="false"]`).

## Additional text markup

The editor preserves `abbr[title]`, `sub`, `sup`, `small`, `q` and `cite`. It keeps the `cite` attribute on quotes and revisions and the `datetime` attribute on revisions. OPHX 0.4.7 accepts plain text in `pre` or a single nested `code` element containing text. If present, a code class must follow the `language-<name>` convention.

## Table structure

The editor keeps table rows in a single editing grid. Saved HTML separates header rows from body rows and places the inline caption first. Captions are read-only in the editing surface. A header cell inside an explicit body row stays in the body. The importer rejects duplicate captions and multiple header or body groups.

OPHX 0.4.7 export uses cell `width` and `align`. Legacy point widths are converted to CSS pixels at 96 pixels per inch. Run `npm run build` followed by `npm run test:dist` to check table serialization in the ESM, CommonJS and standalone packages.

## Heading IDs and anchors

- `id` on `h1`–`h6` is preserved as-is (including Unicode and other valid non-whitespace characters).
- Anchor links (`<a href="#...">`) pointing to such headings are preserved.
- `id` on other elements is preserved only where the capability manifest already lists it.

## Forward-compatible extensions

- `section[autonumbers]` is preserved as-is (a string, `null` when absent) as a forward-compatible extension. The editor does not perform automatic section numbering yet, and the attribute will be described in a future revision of the specification. It is not part of OPHX 0.2.0.

## Not supported

The following valid HTML5 elements are outside the declared subset and are rejected on import of an OPHX 0.2.0 document (a clear error, never a silent drop):

- `article`, `main`, `header`, `footer`, `nav`, `aside`, `details`, `summary`, `address`;
- `tfoot` (table footer rows are not preserved);
- any other element not in the capability manifest.

This is a limitation of the editor's consumer subset, not an incompatibility of the produced container: every successfully exported 0.2.0 archive is a valid OPHX 0.2.0 container.

## Template fields

- Fields are `span.ophx-field` or `p.ophx-field` with `contenteditable="true"` and a non-empty unique `data-ophx-field`.
- `div.ophx-field` is rejected in OPHX 0.2.0 (it is a legacy form).
- The field ID matches `[A-Za-z0-9._-]+` and must be unique; fields cannot be nested.
- The underscore character `_` is forbidden in a field's text content (it is allowed in the field ID). The error includes the field ID.
- `data-ophx-required="true"` marks a required field. `getMissingRequiredFields()` uses `trim()`: a field containing only spaces counts as unfilled — this is an application-level UX rule, not an archive rule.

The exact scope of the underscore rule is not enumerated here; the current implementation follows the literal wording (`_` is forbidden in a field's value, allowed in the field ID).

## Legacy archives

Old `.ophx` archives without `mimetype`/`ophx.xml` open with `specVersion: null`. Importing never modifies the source file; export defaults to OPHX 0.4.7. Pass `specVersion: "0.2.0"` for OPHX 0.2.0. Legacy has no strict guarantee of round-tripping arbitrary HTML.
