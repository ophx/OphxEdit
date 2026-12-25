/** Built-in locale codes. Custom languages are added via `translations` overrides. */
export type OphxLocaleCode = 'ru' | 'en'

/** User-facing strings for the editor UI. Grouped by the module that renders them. */
export interface OphxLocale {
  editor: {
    placeholder: string
    ariaLabel: string
    defaultName: string
    glossaryTerm?: string
    glossaryDefinition?: string
    glossaryTermHeader?: string
    glossaryDefinitionHeader?: string
  }
  toolbar: {
    boldLabel: string
    italicLabel: string
    underlineLabel: string
    strikeLabel: string
    bold: string
    italic: string
    underline: string
    clearFormatting?: string
    strike: string
    bulletList: string
    orderedList: string
    outdent: string
    indent: string
    link: string
    image: string
    table: string
    undo: string
    redo: string
    style: string
    stylesheet?: string
    editorStylesheet?: string
    noStyle?: string
    styleSubtitle?: string
    styleParagraph: string
    exitBlock?: string
    codeBlock?: string
    codeLanguage?: string
    codeLanguageUnset?: string
    technicalText?: string
    inlineCode?: string
    subscript?: string
    superscript?: string
    smallText?: string
    inlineQuote?: string
    styleHeading1: string
    styleHeading2: string
    styleHeading3: string
    styleHeading: string
    history: string
    search: string
    moreTools?: string
    previousMatch?: string
    nextMatch?: string
    closeSearch?: string
    matchOf?: string
    checklist?: string
    blockquote?: string
    quoteSource?: string
    highlight?: string
    deletedText?: string
    separator?: string
    searchLabel: string
    tableGrid?: string
    customSize?: string
    tablePopover: string
    rows: string
    cols: string
    headerRow: string
    repeatHeader?: string
    insertTable: string
    section?: string
    headingAutonumbers?: string
    sectionIncludeToc?: string
    textActions?: string
    tableActions: string
    editGroup?: string
    tableGroup?: string
    decimalNumbers?: string
    romanNumbers?: string
    noNumbers?: string
    headingNumbering?: string
    numbering?: string
    glossaryNumbering?: string
    figureNumbering?: string
    styleTab?: string
    removeCaption?: string
    saveCaption?: string
    convertToIcon?: string
    convertToFigure?: string
    figureCaption?: string
    glossaryCaption?: string
    deleteGlossary?: string
    tableCaption?: string
    insertGroup?: string
    deleteGroup?: string
    cellsGroup?: string
    cut?: string
    copy?: string
    paste?: string
    addRowBefore?: string
    addColumnBefore?: string
    deleteTable?: string
    clipboardUnavailable?: string
    addRow: string
    deleteRow: string
    addColumn: string
    deleteColumn: string
    mergeCells?: string
    splitCell?: string
    imageSize: string
    alignment: string
    alignImage: string
    alignLeft: string
    alignCenter: string
    alignRight: string
    imageSizeHint: string
    linkDialog: string
    linkCaption?: string
    linkSearch?: string
    linkEmpty?: string
    linkFigures?: string
    linkGlossaries?: string
    linkTables?: string
    linkSections?: string
    linkInvalid?: string
    linkAddress: string
    linkPlaceholder: string
    linkGo: string
    linkRemove: string
    linkHelp: string
    ok: string
    label: string
    labelRemove: string
    labelEdit: string
    labelName: string
    labelPlaceholder: string
    labelPresets: string
    labelAria: string
    labelSet: string
    labelTitle: string
    tocHeading?: string
    tocTables?: string
    tocFigures?: string
    tocGlossaries?: string
    toc: string
    untitled: string
  }
  extensions: {
    imageResize: string
    imageResizeHint: string
    pixels: string
    expandSection: string
    collapseSection: string
  }
  panel: {
    contents: string
    properties: string
    glossary: string
    keys: string
    expand: string
    collapse: string
    resize?: string
    noHeadings: string
    createGlossary?: string
    goGlossary?: string
    glossaryNoDefinition?: string
    glossaryNoMatches?: string
    emptyGlossary: string
    invalidProperty?: string
    deleteProperty?: string
    addProperty?: string
    propertyValue?: string
    propertyKey?: string
    customProperties?: string
    legacy?: string
    filename?: string
    documentTitle?: string
    attributes?: string
    section?: string
    heading?: string
    figure?: string
    level?: string
    alignment?: string
    inherit?: string
    enabled?: string
    disabled?: string
    headingIndent?: string
    sectionType?: string
    includeToc?: string
    autonumbers?: string
    orientation?: string
    portrait?: string
    landscape?: string
    tableWidth?: string
    invalidWidth?: string
    headingId?: string
    invalidId?: string
    linkedId?: string
    noElement?: string
    statsWords: string
    statsHeadings: string
    statsTables: string
    statsImages: string
    keysMarkdown: string
    keysShortcuts: string
  }
}

/** Substitutes `{placeholder}` tokens in a localized string. */
export function format(text: string, vars: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => (key in vars ? String(vars[key]) : `{${key}}`))
}

export const ophxEnLocale: OphxLocale = {
  editor: {
    placeholder: 'Start writing…',
    ariaLabel: 'Document editor',
    defaultName: 'Document',
    glossaryTerm: 'Term',
    glossaryDefinition: 'Description',
    glossaryTermHeader: 'Term header',
    glossaryDefinitionHeader: 'Description header',
  },
  toolbar: {
    boldLabel: 'B',
    italicLabel: 'I',
    underlineLabel: 'U',
    strikeLabel: 'S',
    bold: 'Bold (⌘/Ctrl+B)',
    italic: 'Italic (⌘/Ctrl+I)',
    underline: 'Underline (⌘/Ctrl+U)',
    clearFormatting: 'Clear formatting',
    strike: 'Strikethrough (⌘/Ctrl+Shift+S)',
    bulletList: 'Bullet list',
    orderedList: 'Numbered list',
    outdent: 'Promote heading or decrease list nesting',
    indent: 'Demote heading or increase list nesting',
    link: 'Add link',
    image: 'Insert image',
    table: 'Insert table',
    undo: 'Undo (⌘/Ctrl+Z)',
    redo: 'Redo (⌘/Ctrl+Shift+Z)',
    style: 'Text style',
    stylesheet: 'Document stylesheet',
    editorStylesheet: 'Editor style',
    noStyle: 'No style',
    styleSubtitle: 'Subtitle',
    styleParagraph: 'Text',
    exitBlock: 'Exit code block, quote or list',
    codeBlock: 'Technical text block',
    codeLanguage: 'Language',
    codeLanguageUnset: 'Language',
    technicalText: 'Technical text',
    inlineCode: 'Technical text (⌘/Ctrl+E)',
    subscript: 'Subscript',
    superscript: 'Superscript',
    smallText: 'Small print',
    inlineQuote: 'Inline quotation',
    styleHeading1: 'Title H1',
    styleHeading2: 'Heading H2',
    styleHeading3: 'Heading H3',
    styleHeading: 'Heading H{level}',
    history: 'Edit history',
    search: 'Search document…',
    moreTools: 'More tools',
    previousMatch: 'Previous match',
    nextMatch: 'Next match',
    closeSearch: 'Close search',
    matchOf: 'of',
    checklist: 'Checklist',
    blockquote: 'Block quote',
    quoteSource: 'Source (cite)',
    highlight: 'Highlight',
    deletedText: 'Mark as deleted',
    separator: 'Separator',
    searchLabel: 'Search text',
    tableGrid: 'Choose on grid',
    customSize: 'Custom size',
    tablePopover: 'Create table',
    rows: 'Rows',
    cols: 'Columns',
    headerRow: 'Header row',
    repeatHeader: 'Repeat the first row on each printed page',
    insertTable: 'Insert table',
    section: 'Section',
    headingAutonumbers: 'Automatic heading numbering',
    sectionIncludeToc: 'Include in contents',
    textActions: 'Text actions',
    tableActions: 'Table actions',
    editGroup: 'Edit',
    tableGroup: 'Table',
    decimalNumbers: 'Arabic',
    romanNumbers: 'Roman',
    noNumbers: 'No numbering',
    headingNumbering: 'Heading numbering',
    numbering: 'Table numbering',
    glossaryNumbering: 'Glossary numbering',
    figureNumbering: 'Figure numbering',
    styleTab: 'Style',
    removeCaption: 'Remove caption',
    saveCaption: 'Save',
    convertToIcon: 'Convert to icon',
    convertToFigure: 'Convert to illustration',
    figureCaption: 'Figure caption',
    glossaryCaption: 'Glossary caption',
    deleteGlossary: 'Delete glossary',
    tableCaption: 'Table caption',
    insertGroup: 'Insert',
    deleteGroup: 'Delete',
    cellsGroup: 'Cells',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    addRowBefore: 'Add row above',
    addColumnBefore: 'Add column to the left',
    deleteTable: 'Delete table',
    clipboardUnavailable: 'Clipboard access failed. Try the keyboard shortcut.',
    addRow: 'Add row below',
    deleteRow: 'Delete row',
    addColumn: 'Add column to the right',
    deleteColumn: 'Delete column',
    mergeCells: 'Merge cells',
    splitCell: 'Split cell',
    imageSize: 'Image size',
    alignment: 'Alignment',
    alignImage: 'Image alignment',
    alignLeft: 'Align left',
    alignCenter: 'Align center',
    alignRight: 'Align right',
    imageSizeHint: '{width} px · drag the side handle to resize',
    linkDialog: 'Add link',
    linkCaption: 'Caption',
    linkSearch: 'Search by title',
    linkEmpty: 'No matches',
    linkFigures: 'Figures',
    linkGlossaries: 'Glossaries',
    linkTables: 'Tables',
    linkSections: 'Sections',
    linkInvalid: 'Enter an HTTP, HTTPS, mailto or tel address, or a #fragment.',
    linkAddress: 'Link address',
    linkPlaceholder: 'https://example.com',
    linkGo: 'Open',
    linkRemove: 'Remove link',
    linkHelp: 'Click to open the link. Right-click to edit.',
    ok: 'OK',
    label: 'Label',
    labelRemove: 'Remove label',
    labelEdit: 'Edit',
    labelName: 'Label name',
    labelPlaceholder: 'For example, important',
    labelPresets: 'Quick label pick',
    labelAria: 'Label “{name}”',
    labelSet: 'Set label',
    labelTitle: 'Label: {label}',
    tocTables: 'List of tables',
    tocFigures: 'List of figures',
    tocGlossaries: 'List of glossaries',
    tocHeading: 'Table of contents',
    toc: 'Table of contents',
    untitled: 'Untitled',
  },
  extensions: {
    imageResize: 'Resize image by dragging',
    imageResizeHint: 'Drag left or right to resize',
    pixels: '{width} px',
    expandSection: 'Expand section',
    collapseSection: 'Collapse section',
  },
  panel: {
    contents: 'Contents',
    properties: 'Properties',
    glossary: 'Glossary',
    keys: 'Keys',
    expand: 'Expand panel',
    collapse: 'Collapse panel',
    resize: 'Resize panel. Drag or use arrow keys. Double-click to reset.',
    noHeadings: 'No headings yet',
    createGlossary: 'Create glossary',
    goGlossary: 'Go to glossary',
    glossaryNoDefinition: 'No definition provided',
    glossaryNoMatches: 'No matches found',
    emptyGlossary: 'No terms yet.',
    invalidProperty: 'Enter a name other than label.',
    deleteProperty: 'Delete property',
    addProperty: 'Add property',
    propertyValue: 'Value',
    propertyKey: 'Name',
    customProperties: 'Custom properties',
    legacy: 'Unversioned',
    filename: 'File',
    documentTitle: 'Document title',
    attributes: 'Attributes',
    section: 'Section',
    heading: 'Heading',
    figure: 'Figure',
    level: 'Level',
    alignment: 'Alignment',
    inherit: 'Default',
    enabled: 'On',
    disabled: 'Off',
    headingIndent: 'Indent',
    sectionType: 'Section type',
    includeToc: 'Show in contents',
    autonumbers: 'Automatic numbering',
    orientation: 'Page orientation',
    portrait: 'Portrait',
    landscape: 'Landscape',
    tableWidth: 'Width (px or %)',
    invalidWidth: 'Enter whole pixels or 1–100%.',
    headingId: 'Use heading level 2–6 for an ID.',
    invalidId: 'Use a unique ID without spaces.',
    linkedId: 'Remove incoming links before clearing the ID.',
    noElement: 'Select a heading, section, table or figure in the document.',
    statsWords: 'Words',
    statsHeadings: 'Headings',
    statsTables: 'Tables',
    statsImages: 'Images',
    keysMarkdown: 'Typing',
    keysShortcuts: 'Shortcuts',
  },
}

export const ophxRuLocale: OphxLocale = {
  editor: {
    placeholder: 'Начните писать…',
    ariaLabel: 'Редактор документа',
    defaultName: 'Документ',
    glossaryTerm: 'Термин',
    glossaryDefinition: 'Описание',
    glossaryTermHeader: 'Заголовок термина',
    glossaryDefinitionHeader: 'Заголовок описания',
  },
  toolbar: {
    boldLabel: 'Ж',
    italicLabel: 'К',
    underlineLabel: 'Ч',
    strikeLabel: 'З',
    bold: 'Жирный (⌘/Ctrl+B)',
    italic: 'Курсив (⌘/Ctrl+I)',
    underline: 'Подчёркнутый (⌘/Ctrl+U)',
    clearFormatting: 'Очистить форматирование',
    strike: 'Зачёркнутый (⌘/Ctrl+Shift+S)',
    bulletList: 'Маркированный список',
    orderedList: 'Нумерованный список',
    outdent: 'Повысить уровень заголовка или уменьшить вложенность списка',
    indent: 'Понизить уровень заголовка или увеличить вложенность списка',
    link: 'Добавить ссылку',
    image: 'Вставить изображение',
    table: 'Вставить таблицу',
    undo: 'Отменить (⌘/Ctrl+Z)',
    redo: 'Повторить (⌘/Ctrl+Shift+Z)',
    style: 'Стиль текста',
    stylesheet: 'Стиль документа',
    editorStylesheet: 'Стиль редактора',
    noStyle: 'Без стиля',
    styleSubtitle: 'Подзаголовок',
    styleParagraph: 'Текст',
    exitBlock: 'Выйти из блока кода, цитаты или списка',
    codeBlock: 'Блок технического текста',
    codeLanguage: 'Язык',
    codeLanguageUnset: 'Атрибут не задан',
    technicalText: 'Технический текст',
    inlineCode: 'Технический текст (⌘/Ctrl+E)',
    subscript: 'Нижний индекс',
    superscript: 'Верхний индекс',
    smallText: 'Мелкий текст',
    inlineQuote: 'Цитата в строке',
    styleHeading1: 'Название H1',
    styleHeading2: 'Заголовок H2',
    styleHeading3: 'Заголовок H3',
    styleHeading: 'Заголовок H{level}',
    history: 'История изменений',
    search: 'Поиск по документу…',
    moreTools: 'Ещё инструменты',
    previousMatch: 'Предыдущее совпадение',
    nextMatch: 'Следующее совпадение',
    closeSearch: 'Закрыть поиск',
    matchOf: 'из',
    checklist: 'Чек-лист',
    blockquote: 'Блочная цитата',
    quoteSource: 'Источник (cite)',
    highlight: 'Подсветка',
    deletedText: 'Пометить как удалённое',
    separator: 'Разделитель',
    searchLabel: 'Поиск по тексту',
    tableGrid: 'Выбрать на сетке',
    customSize: 'Другой размер',
    tablePopover: 'Создать таблицу',
    rows: 'Строки',
    cols: 'Столбцы',
    headerRow: 'Строка заголовка',
    repeatHeader: 'Повторять первую строку на каждой странице при печати',
    insertTable: 'Вставить таблицу',
    section: 'Секция',
    headingAutonumbers: 'Автонумерация заголовков',
    sectionIncludeToc: 'Включается в оглавление',
    textActions: 'Действия с текстом',
    tableActions: 'Действия с таблицей',
    editGroup: 'Правка',
    tableGroup: 'Таблица',
    decimalNumbers: 'Арабские',
    romanNumbers: 'Римские',
    noNumbers: 'Без нумерации',
    headingNumbering: 'Нумерация заголовков',
    numbering: 'Нумерация таблиц',
    glossaryNumbering: 'Нумерация глоссариев',
    figureNumbering: 'Нумерация рисунков',
    styleTab: 'Стиль',
    removeCaption: 'Удалить подпись',
    saveCaption: 'Сохранить',
    convertToIcon: 'Преобразовать в иконку',
    convertToFigure: 'Преобразовать в иллюстрацию',
    figureCaption: 'Подпись рисунка',
    glossaryCaption: 'Подпись глоссария',
    deleteGlossary: 'Удалить глоссарий',
    tableCaption: 'Подпись таблицы',
    insertGroup: 'Вставить',
    deleteGroup: 'Удалить',
    cellsGroup: 'Ячейки',
    cut: 'Вырезать',
    copy: 'Копировать',
    paste: 'Вставить',
    addRowBefore: 'Добавить строку выше',
    addColumnBefore: 'Добавить столбец слева',
    deleteTable: 'Удалить таблицу',
    clipboardUnavailable: 'Нет доступа к буферу обмена. Попробуйте сочетание клавиш.',
    addRow: 'Добавить строку ниже',
    deleteRow: 'Удалить строку',
    addColumn: 'Добавить столбец справа',
    deleteColumn: 'Удалить столбец',
    mergeCells: 'Объединить ячейки',
    splitCell: 'Разделить ячейку',
    imageSize: 'Размер изображения',
    alignment: 'Выравнивание',
    alignImage: 'Выравнивание изображения',
    alignLeft: 'Прижать влево',
    alignCenter: 'По центру',
    alignRight: 'Прижать вправо',
    imageSizeHint: '{width} px · потяните за боковой маркер, чтобы изменить размер',
    linkDialog: 'Добавить ссылку',
    linkCaption: 'Подпись',
    linkSearch: 'Поиск по названию',
    linkEmpty: 'Ничего не найдено',
    linkFigures: 'Рисунки',
    linkGlossaries: 'Глоссарии',
    linkTables: 'Таблицы',
    linkSections: 'Разделы',
    linkInvalid: 'Введите адрес HTTP, HTTPS, mailto, tel или якорь #id.',
    linkAddress: 'Адрес ссылки',
    linkPlaceholder: 'https://example.com',
    linkGo: 'Перейти',
    linkRemove: 'Удалить ссылку',
    linkHelp: 'Левая кнопка — перейти по ссылке. Правая — редактировать.',
    ok: 'ОК',
    label: 'Метка',
    labelRemove: 'Удалить метку',
    labelEdit: 'Изменить',
    labelName: 'Название метки',
    labelPlaceholder: 'Например, важно',
    labelPresets: 'Быстрый выбор метки',
    labelAria: 'Метка «{name}»',
    labelSet: 'Установить метку',
    labelTitle: 'Метка: {label}',
    tocTables: 'Перечень таблиц',
    tocFigures: 'Перечень рисунков',
    tocGlossaries: 'Перечень глоссариев',
    tocHeading: 'Оглавление',
    toc: 'Содержание документа',
    untitled: 'Без названия',
  },
  extensions: {
    imageResize: 'Изменить размер изображения перетаскиванием',
    imageResizeHint: 'Потяните влево или вправо, чтобы изменить размер',
    pixels: '{width} пикселей',
    expandSection: 'Развернуть раздел',
    collapseSection: 'Свернуть раздел',
  },
  panel: {
    contents: 'Содержание',
    properties: 'Свойства',
    glossary: 'Глоссарий',
    keys: 'Клавиши',
    expand: 'Развернуть панель',
    collapse: 'Свернуть панель',
    resize: 'Изменить ширину панели. Перетащите границу или используйте стрелки. Двойной щелчок сбрасывает ширину.',
    noHeadings: 'Заголовков пока нет',
    createGlossary: 'Создать глоссарий',
    goGlossary: 'Перейти к глоссарию',
    glossaryNoDefinition: 'Описание не задано',
    glossaryNoMatches: 'Совпадений не найдено',
    emptyGlossary: 'Пока нет терминов.',
    invalidProperty: 'Введите имя, отличное от label.',
    deleteProperty: 'Удалить свойство',
    addProperty: 'Добавить свойство',
    propertyValue: 'Значение',
    propertyKey: 'Имя свойства',
    customProperties: 'Пользовательские свойства',
    legacy: 'Без версии',
    filename: 'Файл',
    documentTitle: 'Название документа',
    attributes: 'Атрибуты',
    section: 'Раздел',
    heading: 'Заголовок',
    figure: 'Рисунок',
    level: 'Уровень',
    alignment: 'Выравнивание',
    inherit: 'По умолчанию',
    enabled: 'Включено',
    disabled: 'Выключено',
    headingIndent: 'Отступ',
    sectionType: 'Тип раздела',
    includeToc: 'Включить в содержание',
    autonumbers: 'Автонумерация',
    orientation: 'Ориентация страницы',
    portrait: 'Книжная',
    landscape: 'Альбомная',
    tableWidth: 'Ширина (пиксели или %)',
    invalidWidth: 'Введите целое число пикселей или от 1 до 100%.',
    headingId: 'Для заголовка с ID выберите уровень 2–6.',
    invalidId: 'Укажите уникальный ID без пробелов.',
    linkedId: 'Перед удалением ID уберите ссылки на этот элемент.',
    noElement: 'Выберите в документе заголовок, раздел, таблицу или рисунок.',
    statsWords: 'Слов',
    statsHeadings: 'Заголовков',
    statsTables: 'Таблиц',
    statsImages: 'Изображений',
    keysMarkdown: 'Ввод при печати',
    keysShortcuts: 'Горячие клавиши',
  },
}

/** Deep partial: makes nested object properties optional recursively. */
export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] }

/** Picks a locale (code or full object) and merges custom `translations` over it (per group). */
export function resolveLocale(
  locale: OphxLocaleCode | OphxLocale = 'en',
  translations: DeepPartial<OphxLocale> = {},
): OphxLocale {
  const base = typeof locale === 'string' ? (locale === 'ru' ? ophxRuLocale : ophxEnLocale) : locale
  return {
    editor: { ...base.editor, ...translations.editor },
    toolbar: { ...ophxEnLocale.toolbar, ...base.toolbar, ...translations.toolbar },
    extensions: { ...base.extensions, ...translations.extensions },
    panel: { ...ophxEnLocale.panel, ...base.panel, ...translations.panel },
  }
}

