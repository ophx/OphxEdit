import type { DemoLang } from './demo-templates'

export interface DemoStrings {
  newDocument: string
  saveFailed: string
  saving: string
  savedLocally: string
  loadOphx: string
  modeLabel: string
  edit: string
  editTitle: string
  fill: string
  fillTitle: string
  view: string
  viewTitle: string
  saveOphx: string
  workArea: string
  workspace: string
  document: string
  templates: string
  fillHint: string
  format: string
  formatText: string
  shortcuts: string
  bold: string
  italic: string
  undo: string
  list: string
  listKey: string
  noteTitle: string
  noteText: string
  localVersion: string
  allChangesSaved: string
  spellcheck: string
  hint: string
  autosave: string
  statusEdit: string
  statusFill: string
  statusView: string
  opened: string
  exported: string
  openFailed: string
  loading: string
  openCancelled: string
  documentName: string
  languageLabel: string
  confirmUnlock: string
  confirmReplace: (title: string) => string
  words: (n: number) => string
  fieldProgress: (filled: number, total: number, missing: number) => string
}

function ruWords(n: number): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return `${n} слово`
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return `${n} слова`
  return `${n} слов`
}

export const STRINGS: Record<DemoLang, DemoStrings> = {
  en: {
    newDocument: 'New document',
    saveFailed: 'Local save failed. Download the document.',
    saving: 'Saving…',
    savedLocally: 'Saved locally',
    loadOphx: 'Open .ophx',
    modeLabel: 'Document mode',
    edit: 'Edit',
    editTitle: 'Edit the whole document',
    fill: 'Fill',
    fillTitle: 'Change only template fields',
    view: 'View',
    viewTitle: 'Read only',
    saveOphx: 'Save .ophx',
    workArea: 'WORK AREA',
    workspace: 'WORKSPACE',
    document: 'Document',
    templates: 'CONTRACT TEMPLATES',
    fillHint: 'A template opens in Fill mode: only fields are editable, Tab goes to the next field. In Edit mode you can change the agreement itself.',
    format: 'FORMAT',
    formatText: 'One portable archive with structure, styles and attachments.',
    shortcuts: 'SHORTCUTS',
    bold: 'Bold',
    italic: 'Italic',
    undo: 'Undo',
    list: 'List',
    listKey: '- + space',
    noteTitle: 'Write by meaning.',
    noteText: 'Formatting appears as you type, without breaking your flow.',
    localVersion: 'Local version',
    allChangesSaved: 'All changes saved',
    spellcheck: 'EN · browser spellcheck',
    hint: 'Tip: start a line with <kbd>##</kbd> for a heading or <kbd>-</kbd> for a list',
    autosave: 'WYSIWYM · autosave',
    statusEdit: 'Edit mode: the whole document is editable',
    statusFill: 'Fill mode: only fields change, Tab — next field',
    statusView: 'View mode enabled',
    loading: 'Loading document…',
    opened: '.ophx archive opened',
    openCancelled: 'You edited the document while the file was loading. Your edits are still here. Save them before opening the file again.',
    exported: '.ophx archive exported',
    openFailed: 'Could not open .ophx file',
    documentName: 'Document',
    languageLabel: 'Language',
    confirmUnlock: 'The main document blocks are locked. An older editor may have added these locks. Unlock them for editing? You can undo this change.',
    confirmReplace: (title) => `Open "${title}"? The current document will be replaced.`,
    words: (n) => `${n} word${n === 1 ? '' : 's'}`,
    fieldProgress: (filled, total, missing) => missing
      ? `Filled ${filled} of ${total} · ${missing} required left`
      : `Filled ${filled} of ${total} · all required done`,
  },
  ru: {
    newDocument: 'Новый документ',
    saveFailed: 'Не удалось сохранить локально. Скачайте документ.',
    saving: 'Сохранение…',
    savedLocally: 'Сохранено локально',
    loadOphx: 'Загрузить .ophx',
    modeLabel: 'Режим документа',
    edit: 'Редактирование',
    editTitle: 'Править весь документ',
    fill: 'Заполнение',
    fillTitle: 'Менять только поля шаблона',
    view: 'Просмотр',
    viewTitle: 'Только чтение',
    saveOphx: 'Сохранить .ophx',
    workArea: 'РАБОЧАЯ ОБЛАСТЬ',
    workspace: 'РАБОЧАЯ СРЕДА',
    document: 'Документ',
    templates: 'ШАБЛОНЫ ДОГОВОРОВ',
    fillHint: 'Шаблон открывается в режиме «Заполнение»: меняются только поля, Tab — к следующему полю. В режиме «Редактирование» можно править сам договор.',
    format: 'ФОРМАТ',
    formatText: 'Один переносимый архив со структурой, стилями и вложениями.',
    shortcuts: 'БЫСТРЫЕ КОМАНДЫ',
    bold: 'Жирный',
    italic: 'Курсив',
    undo: 'Отменить',
    list: 'Список',
    listKey: '- + пробел',
    noteTitle: 'Пишите по смыслу.',
    noteText: 'Форматирование появляется по мере ввода, не мешая потоку мысли.',
    localVersion: 'Локальная версия',
    allChangesSaved: 'Все изменения сохранены',
    spellcheck: 'RU · Проверка орфографии браузера',
    hint: 'Подсказка: начните строку с <kbd>##</kbd> для заголовка или <kbd>-</kbd> для списка',
    autosave: 'WYSIWYM · автосохранение',
    statusEdit: 'Режим редактирования: правится весь документ',
    statusFill: 'Режим заполнения: меняются только поля, Tab — следующее поле',
    statusView: 'Режим просмотра включён',
    loading: 'Загрузка документа…',
    opened: 'Архив .ophx открыт',
    openCancelled: 'Открытие файла отменено. Вы изменили документ во время загрузки. Правки остались в редакторе. Сохраните их и откройте файл ещё раз.',
    exported: 'Архив .ophx экспортирован',
    openFailed: 'Не удалось открыть файл .ophx',
    documentName: 'Документ',
    languageLabel: 'Язык',
    confirmUnlock: 'Основные блоки документа заблокированы. Это могло произойти при загрузке в старой версии редактора. Разрешить их редактирование? Изменение можно отменить.',
    confirmReplace: (title) => `Открыть «${title}»? Текущий документ будет заменён.`,
    words: ruWords,
    fieldProgress: (filled, total, missing) => missing
      ? `Заполнено ${filled} из ${total} · обязательных осталось ${missing}`
      : `Заполнено ${filled} из ${total} · все обязательные готовы`,
  },
}

export const WELCOME: Record<DemoLang, string> = {
  en: `<h1>Welcome to ophx</h1><p>This is a portable WYSIWYM editor. Write text — familiar markers automatically turn into document structure.</p><h2>Start with an idea</h2><p>Select a fragment to format it as <strong>bold</strong>, <em>italic</em> or add a link. Headings build the table of contents, and lists and tables help structure your thoughts.</p><ul><li><p>Type <strong>##</strong> and a space at the start of a line for a heading</p></li><li><p>Type <strong>-</strong> or <strong>1.</strong> for a list</p></li></ul><h2>Everything in one archive</h2><p>Export the document to .ophx: it contains HTML, CSS and media files.</p>`,
  ru: `<h1>Добро пожаловать в ophx</h1><p>Это переносимый WYSIWYM-редактор. Пишите текст — привычные маркеры автоматически превращаются в структуру документа.</p><h2>Начните с идеи</h2><p>Выделите фрагмент, чтобы оформить его как <strong>жирный</strong>, <em>курсив</em> или добавить ссылку. Заголовки формируют содержание, а списки и таблицы помогают структурировать мысли.</p><ul><li><p>Введите <strong>##</strong> и пробел в начале строки для заголовка</p></li><li><p>Введите <strong>-</strong> или <strong>1.</strong> для списка</p></li></ul><h2>Всё в одном архиве</h2><p>Экспортируйте документ в .ophx: внутри будут HTML, CSS и медиафайлы.</p>`,
}

const LANG_KEY = 'ophx-demo-lang'

export function readLang(): DemoLang {
  try {
    return localStorage.getItem(LANG_KEY) === 'ru' ? 'ru' : 'en'
  } catch {
    return 'en'
  }
}

export function writeLang(lang: DemoLang): void {
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    // Storage may be unavailable.
  }
}
