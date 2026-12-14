import './editor/ophx.css'

export {
  OphxEditor,
  OPHX_API_VERSION,
  type OphxEditorMode,
  type OphxEditorOptions,
  type OphxFieldValue,
  type OphxSetContentOptions,
  type OphxEventMap,
  type OphxEventName,
  type OphxEventHandler,
  type Unsubscribe,
  type OphxChangeOrigin,
  type OphxSaveRequestOrigin,
  type OphxModeOrigin,
  type OphxErrorOperation,
} from './editor/ophx-editor.js'
export { mountToolbar, type ToolbarOptions } from './editor/toolbar.js'
export { mountPanel, type PanelOptions } from './editor/panel.js'
export { installOphxStyles, ophxStyles, type InstallOphxStylesOptions } from './editor/styles.js'
export { ophxEnLocale, ophxRuLocale, resolveLocale, format, type DeepPartial, type OphxLocale, type OphxLocaleCode } from './editor/i18n.js'
export {
	exportOphx,
	importOphx,
	downloadBlob,
	OPHX_SPEC_VERSION,
	OPHX_SPEC_VERSION_020,
	OPHX_SPEC_VERSION_030,
	OPHX_SPEC_VERSION_046,
	OPHX_SPEC_VERSION_047,
	readOphxMetadata,
	type OphxDocument,
	type OphxExportOptions,
} from './editor/ophx-archive.js'
export {
	CollapsibleHeading,
	Indentation,
	Label,
	OphxBlockField,
	OphxEditability,
	OphxInlineField,
	OphxReadonlyBlock,
	OphxReadonlyInline,
	TemplateFill,
	TextSearch,
	WysiwymRules,
	canEditStructure,
	isTemplateFillActive,
	type TemplateFillStorage,
	isValidOphxFieldId,
} from './editor/extensions.js'
export { convertUnderscoresToFields, type UnderscoreFieldConversion } from './editor/template-fields.js'
