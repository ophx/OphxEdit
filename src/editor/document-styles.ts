import { headingCss } from './heading-numbering.js'
import css from './default-document.css?raw'

/** A fresh map for each document. Keep application and toolbar CSS out of the archive. */
export function defaultDocumentStyles() {
  return { 'default.css': css + headingCss }
}
