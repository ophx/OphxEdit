import { createZip } from './zip.js'

// Synthetic inputs following the entry order in main (202e334), not Rust-generated files.
export function referenceDocument(complex = false, version = '0.4.6') {
  const content = complex ? `
    <section data-autonumbers="true" data-include-toc="true">
      <h2 id="s1">Отчёт</h2>
      <table id="t1"><caption>Объёмы</caption>
        <thead><tr><th colspan="2">Период</th></tr></thead>
        <tbody><tr><td rowspan="2">Год</td><td>12</td></tr><tr><td>13</td></tr></tbody>
      </table>
      <p>После таблицы <abbr title="Единица измерения">ЕИ</abbr></p>
      <dl><dt>ЕИ</dt><dd>Единица измерения</dd></dl>
      <figure id="f1"><img src="pixel.png" alt="Точка"><figcaption>Точка</figcaption></figure>
    </section>` : '<p>Текст</p>'
  return createZip([
    { name: 'mimetype', content: 'application/vnd.ophx', method: 'STORE' },
    { name: 'ophx.xml', content: `<?xml version="1.0" encoding="UTF-8"?>\n<ophx version="${version}"/>` },
    { name: 'meta.xml', content: '<metadata><meta property="author">Иван</meta></metadata>' },
    { name: 'document.html', content: `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Пример</title>
      <link rel="stylesheet" href="default.css"></head><body>${content}</body></html>` },
    { name: 'default.css', content: 'table { width: 100% }' },
    ...(complex ? [{ name: 'pixel.png', content: Uint8Array.from(atob(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    ), c => c.charCodeAt(0)) }] : []),
  ])
}
