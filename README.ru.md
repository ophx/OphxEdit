# OPHX Editor

[English](./README.md) | **Русский**

WYSIWYM-редактор документов для браузера на базе [Tiptap](https://tiptap.dev). Работает без фреймворков (подойдут React, Vue, Svelte, Angular или чистый JS), ему нужен только DOM-элемент. Документы сохраняются в переносимый архив `.ophx` (HTML + CSS + изображения и видео в одном ZIP).

- Заголовки, списки, отступы, таблицы, изображения с обтеканием, ссылки и цветные метки.
- Markdown-подобный ввод: `# ` даёт заголовок, `- ` маркированный список, `1. ` нумерованный.
- Готовая панель инструментов: стиль текста, поиск с подсветкой, отмена и повтор.
- Три режима: редактирование, заполнение шаблона (меняются только поля) и просмотр. Выбранный режим запоминается между перезагрузками.
- Поля шаблонов: заполняемые места в документе, сбор значений, проверка обязательных полей.

![Редактор с панелью инструментов и шаблоном договора в режиме заполнения](https://raw.githubusercontent.com/ophx/OphxEdit/main/docs/screenshot.png)

**Живое демо:** [investhold.ru/editor](https://investhold.ru/editor)

## Установка

```bash
npm i @phenix1024/editor
```

## Быстрый старт

```html
<div id="toolbar"></div>
<div id="editor"></div>
```

```ts
import { OphxEditor } from '@phenix1024/editor'
import '@phenix1024/editor/style.css'

const editor = new OphxEditor({
  element: '#editor',   // элемент или CSS-селектор
  toolbar: '#toolbar',  // необязательно: встроенная панель инструментов
  content: '<h1>Документ</h1><p>Начните писать…</p>',
  onUpdate: () => localStorage.setItem('draft', editor.getHTML()),
})
```

Готово: редактор с панелью работает. Когда редактор больше не нужен, вызовите `editor.destroy()`. Он уберёт и панель.

## Частые задачи

### Получить и задать содержимое

```ts
const html = editor.getHTML()          // для автосохранения и отправки на сервер
const json = editor.getJSON()          // структура документа Tiptap
const text = editor.getText()          // простой текст

editor.setContent('<p>Новый текст</p>')                    // onUpdate не вызывается
editor.setContent('<p>Новый текст</p>', { emitUpdate: true })
editor.clearContent()
```

### Режимы: редактирование, заполнение, просмотр

```ts
editor.setMode('edit')  // всё редактируется
editor.setMode('fill')  // меняются только поля шаблона, остальной текст заблокирован
editor.setMode('view')  // только чтение
editor.mode             // 'edit' | 'fill' | 'view'
```

| Режим | Текст документа | Поля шаблона | Панель инструментов |
| --- | --- | --- | --- |
| `edit` | редактируется | редактируются | всё доступно |
| `fill` | заблокирован | редактируются, Tab и Shift+Tab переходят между полями | доступны поиск, содержание, отмена и повтор |
| `view` | заблокирован | заблокированы | доступны поиск и содержание |

`setEditable(true)` и `setEditable(false)` по-прежнему работают как `setMode('edit')` и `setMode('view')`.

Режим сохраняется в `localStorage` и восстанавливается после перезагрузки.

| Опция | Поведение |
| --- | --- |
| `mode: 'fill'` | Начальный режим, если сохранённого значения ещё нет. |
| `editableStorageKey: 'my-key'` | Свой ключ `localStorage`, например отдельный для каждого документа. |
| `editableStorageKey: null` | Не запоминать режим: всегда используется `mode`. |

### Локализация интерфейса

Панель инструментов, поповеры и подписи редактора поддерживают две встроенные локали — `ru` и `en`. По умолчанию используется английский (`en`).

```ts
const editor = new OphxEditor({
  element: '#editor',
  locale: 'ru',   // 'en' (по умолчанию) или 'ru'
})
```

Любой другой язык или переопределение отдельных строк — через `translations` (частичный словарь `OphxLocale` поверх выбранной локали):

```ts
import { OphxEditor, type DeepPartial, type OphxLocale } from '@phenix1024/editor'

const myStrings: DeepPartial<OphxLocale> = {
  toolbar: { search: 'Найти…', undo: 'Назад' },
  editor: { placeholder: 'Пишите здесь…' },
}

const editor = new OphxEditor({
  element: '#editor',
  locale: 'en',
  translations: myStrings,
})
```

Полный тип `OphxLocale` и готовые словари `ophxEnLocale` / `ophxRuLocale` экспортируются из пакета — их можно взять за основу и перевести целиком. Определение языка браузера и переключение локали на лету остаётся на стороне приложения.

### Сохранить и открыть `.ophx`

```ts
// Скачать файл в браузере
await editor.downloadOphx({ filename: 'Договор', title: 'Договор поставки' })

// Или получить Blob, например чтобы отправить на сервер
const blob = await editor.saveOphx({ filename: 'Договор' })

// Открыть файл, выбранный пользователем
input.addEventListener('change', async () => {
  const file = input.files?.[0]
  if (!file) return
  const doc = await editor.loadOphx(file)   // { title, filename, styles, css, activeStylesheet, assets, specVersion, html, ... }
  console.log(doc.title)
  console.log(doc.specVersion)              // '0.2.0' или null для legacy-архива
})
```

После `loadOphx()` имя, заголовок и стили архива запоминаются. Следующий `saveOphx()` или `downloadOphx()` без параметров сохранит документ с теми же метаданными. Параметры, переданные явно, имеют приоритет.

### Свои действия поверх Tiptap

`editor.editor` — это исходный экземпляр Tiptap `Editor`. Через него доступны все команды и события:

```ts
editor.editor.chain().focus().toggleBold().run()
editor.editor.on('selectionUpdate', () => { /* ... */ })
```

Дополнительные расширения Tiptap передаются через `extensions: [...]`.

### Загрузка изображений на сервер

По умолчанию панель вставляет изображения как `data:` URL, а при сохранении они упаковываются в `.ophx`. Чтобы загружать их на свой сервер:

```ts
const editor = new OphxEditor({
  element: '#editor',
  toolbar: '#toolbar',
  toolbarOptions: {
    onInsertImage: async (file) => {
      const url = await uploadToServer(file)
      editor.editor.chain().focus().setImage({ src: url, alt: file.name }).run()
    },
  },
})
```

### Метки

Кнопки «Метка» на панели сейчас нет. Метку можно поставить кодом: `editor.editor.chain().focus().setMark('label', { label: 'важно' }).run()`. Метки, которые уже есть в документе, работают как раньше: клик по метке показывает её название, а в режиме редактирования там же её можно изменить или удалить. Метки сохраняются как `<mark data-label="...">`. Метки «важно» и «идея» имеют свои цвета, цвета остальных задаются в CSS:

```css
.ophx-editor-surface mark[data-label="срочно"] { background: #ffe0b3; }
```

### Поля шаблонов

Поле — это элемент с классом `ophx-field`, атрибутом `contenteditable="true"` и уникальным `data-ophx-field`:

```html
<p>Покупатель: <span class="ophx-field" contenteditable="true"
   data-ophx-field="buyer" data-ophx-label="Покупатель" data-ophx-required="true"></span></p>
```

```ts
editor.getFields()                 // [{ id, label, required, value }]
editor.getMissingRequiredFields()  // незаполненные обязательные поля

import { convertUnderscoresToFields } from '@phenix1024/editor'
const { html } = convertUnderscoresToFields('<p>ФИО: ______</p>')  // «___» превращается в поля f1, f2, …
```

Фрагменты с `contenteditable="false"` сохраняются и остаются нередактируемыми.

#### Заполнение шаблона

Типичный сценарий: автор готовит шаблон в режиме `edit`, а пользователь заполняет его в режиме `fill`.

```ts
const editor = new OphxEditor({
  element: '#editor',
  toolbar: '#toolbar',
  mode: 'fill',
  editableStorageKey: null,   // для форм режим обычно задаёт приложение, а не прошлый визит
  content: templateHtml,
})

submitButton.addEventListener('click', () => {
  const missing = editor.getMissingRequiredFields()
  if (missing.length) return alert(`Заполните: ${missing.map((f) => f.label ?? f.id).join(', ')}`)
  send(editor.getFields())    // [{ id: 'buyer', value: 'Иванов', ... }]
})
```

Что происходит в режиме заполнения:

| Действие | Результат |
| --- | --- |
| Клик по обычному тексту | Курсор не появляется: текст вне полей нельзя менять. Выделять и копировать его можно. |
| Клик по полю | Курсор встаёт в поле, поле обводится рамкой, подпись-подсказка (`data-ophx-label`) исчезает. |
| Клик вплотную к краю поля | Курсор переносится внутрь поля, ввод продолжает его значение. |
| Ввод, вставка | Только внутри поля. Вне полей ввод игнорируется. |
| Backspace, Delete, Alt+Backspace | Стирают только внутри поля, текст рядом с полем не трогают. |
| Enter | Ничего не делает: поле не разбивается на строки. |
| Tab / Shift+Tab | Следующее / предыдущее поле, его содержимое выделяется (можно сразу печатать поверх). |
| Стрелки | Перемещают курсор как обычно. За пределами поля он скрыт. |
| «Выделить всё» + удаление | Отклоняется. |
| Отмена / повтор (⌘Z / ⌘⇧Z) | Работают, в том числе кнопками панели. |

Оформление полей в этом режиме:
- все поля подсвечены голубым, незаполненные обязательные (`data-ophx-required="true"`) — красным;
- пустое поле показывает подпись из `data-ophx-label`, пока по нему не кликнули;
- активное поле получает класс `ophx-field--active`. Через него можно задать своё оформление:

```css
.ophx-editor-surface[data-ophx-mode="fill"] .ophx-field { background: #f0f7ff; }
```

Программные изменения работают в любом режиме: `setContent()` и `loadOphx()` заменяют документ целиком. Если открыть архив `.ophx` с `<body contenteditable="false">` в режиме `edit`, `loadOphx()` сам переключит редактор в `fill`. Чтобы сохранённый документ открывался как шаблон, передайте `bodyContentEditable: 'false'` в `saveOphx()` или `downloadOphx()`.

#### Свой переключатель режимов

```ts
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-mode]')
const sync = () => buttons.forEach((b) => b.classList.toggle('is-active', b.dataset.mode === editor.mode))

buttons.forEach((b) => b.addEventListener('click', () => {
  editor.setMode(b.dataset.mode as 'edit' | 'fill' | 'view')
  sync()
}))
sync()

// После открытия файла режим мог смениться автоматически
await editor.loadOphx(file)
sync()
```

#### Ограничения

- Ввод через IME (составление символов: китайский, японский, корейский, некоторые мобильные клавиатуры) обрабатывается браузером. Правки вне полей всё равно отклоняются, но поведение внутри поля может отличаться.
- Пустое поле можно заполнить кликом или через Tab. Если выделение стоит далеко от поля, ввод игнорируется.

## Фреймворки

### React

```tsx
import { useEffect, useRef } from 'react'
import { OphxEditor } from '@phenix1024/editor'
import '@phenix1024/editor/style.css'

export function DocumentEditor({ initialHtml }: { initialHtml?: string }) {
  const editorRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const editor = new OphxEditor({
      element: editorRef.current!,
      toolbar: toolbarRef.current!,
      content: initialHtml,
    })
    return () => editor.destroy()
  }, [])

  return (
    <>
      <div ref={toolbarRef} />
      <div ref={editorRef} />
    </>
  )
}
```

### Vue 3

```vue
<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { OphxEditor } from '@phenix1024/editor'
import '@phenix1024/editor/style.css'

const editorEl = ref<HTMLElement>()
const toolbarEl = ref<HTMLElement>()
let editor: OphxEditor | undefined

onMounted(() => {
  editor = new OphxEditor({ element: editorEl.value!, toolbar: toolbarEl.value! })
})
onBeforeUnmount(() => editor?.destroy())
</script>

<template>
  <div ref="toolbarEl" />
  <div ref="editorEl" />
</template>
```

Не храните экземпляр `OphxEditor` в `ref()` или `reactive()`: прокси Vue мешают работе Tiptap.

### Без сборщика (CDN)

```html
<link rel="stylesheet" href="https://unpkg.com/@phenix1024/editor@0.4.0/dist/ophx-editor.css">
<script src="https://unpkg.com/@phenix1024/editor@0.4.0/dist/ophx-editor.iife.js"></script>

<div id="toolbar"></div>
<div id="editor"></div>
<script>
  const editor = new OphxEditor.OphxEditor({ element: '#editor', toolbar: '#toolbar' })
</script>
```

Через jsDelivr: `https://cdn.jsdelivr.net/npm/@phenix1024/editor@0.4.0/dist/...`. Версию в ссылке лучше фиксировать.

### Web Components и Shadow DOM

Внутрь shadow root не проникают ни глобальные стили страницы, ни `<link>` из документа — поэтому редактору нужен CSS в том же корне, где он живёт:

```ts
import { OphxEditor, installOphxStyles } from '@phenix1024/editor'

class OphxWidget extends HTMLElement {
  private editor?: OphxEditor
  private disposeStyles?: () => void

  connectedCallback() {
    const root = this.attachShadow({ mode: 'open' })
    root.innerHTML = '<div id="toolbar"></div><div id="editor"></div>'
    this.disposeStyles = installOphxStyles(root)
    this.editor = new OphxEditor({
      element: root.querySelector<HTMLElement>('#editor')!,
      toolbar: root.querySelector<HTMLElement>('#toolbar')!,
      content: '<p>Привет</p>',
    })
  }

  disconnectedCallback() {
    this.editor?.destroy()
    this.disposeStyles?.()
  }
}
```

`installOphxStyles(root)` кладёт CSS в `root.adoptedStyleSheets` (в браузерах без constructable stylesheets — в `<style>` внутри `root`) и возвращает функцию удаления. Повторный вызов для того же корня ничего не дублирует, свой CSS добавляется рядом: `installOphxStyles(root, { css: '.ophx-label { … }' })`.

Поповеры панели (таблица, изображение, ссылка, метка) монтируются в тот же корень, что и элемент редактора: внутри shadow root — в этот shadow root, в обычном документе — по-прежнему в `document.body`. Если панель рендерится отдельно, корень задаётся явно:

```ts
new OphxEditor({ element: editorEl, toolbar: toolbarEl, popoverContainer: shadowRoot })
```

## API

### `new OphxEditor(options)`

| Опция | Тип | По умолчанию | Описание |
| --- | --- | --- | --- |
| `element` | `HTMLElement \| string` | — | Контейнер документа (обязательно). |
| `toolbar` | `HTMLElement \| string` | — | Контейнер встроенной панели инструментов. |
| `toolbarOptions` | `ToolbarOptions` | — | Настройки панели (например `onInsertImage`). |
| `contextMenu` | `boolean` | `true` | Включить контекстное меню таблицы в режиме редактирования. |
| `content` | `string \| JSON` | `'<p></p>'` | Начальное содержимое. |
| `placeholder` | `string` | из локали | Подсказка в пустом документе. |
| `mode` | `'edit' \| 'fill' \| 'view'` | `'edit'` | Начальный режим, если нет сохранённого. |
| `editable` | `boolean` | `true` | Устаревший вариант: `false` равно `mode: 'view'`. |
| `editableStorageKey` | `string \| null` | `'ophx-editor-editable'` | Ключ `localStorage` для режима; `null` отключает хранение. |
| `onUpdate` | `({ editor }) => void` | — | Вызывается при каждом изменении документа. |
| `extensions` | `Extension[]` | `[]` | Дополнительные расширения Tiptap. |
| `popoverContainer` | `ShadowRoot \| HTMLElement` | shadow root элемента редактора или `document.body` | Куда монтировать поповеры панели (таблица, изображение, ссылка, метка). |
| `locale` | `'en' \| 'ru'` | `'en'` | Встроенная локаль интерфейса. |
| `translations` | `DeepPartial<OphxLocale>` | — | Переопределить отдельные строки или добавить свою локаль. |

### Методы и свойства

| | |
| --- | --- |
| `getHTML()`, `getJSON()`, `getText()` | Содержимое документа. |
| `setContent(content, { emitUpdate? })`, `clearContent()` | Замена содержимого. |
| `setMode(mode)`, `mode` | Режим: `'edit'`, `'fill'` или `'view'`. |
| `setEditable(bool)`, `isEditable` | Короткий вариант для `edit`/`view`. `isEditable` равно `true` в `edit` и `fill`. |
| `isEmpty` | Пустой ли документ. |
| `focus(pos?)`, `blur()` | Фокус: `'start'`, `'end'`, `'all'` или позиция. |
| `undo()`, `redo()`, `canUndo()`, `canRedo()` | История изменений. |
| `setSearchQuery(query)` | Подсветка найденного текста. |
| `loadOphx(file)` | Открыть `.ophx`, возвращает `OphxDocument`. |
| `saveOphx(options?)` | Создать `.ophx` и вернуть `Blob`. |
| `downloadOphx(options?)` | Скачать `.ophx`. |
| `getFields()`, `getMissingRequiredFields()` | Поля шаблона. |
| `destroy()` | Удалить редактор и панель. |
| `editor` | Исходный Tiptap `Editor`. |

Параметры сохранения (`OphxExportOptions`): `filename` (имя без `.ophx`), `title`, `styles` (`{ 'имя.css': 'css…' }`), `assets` (файлы изображений по имени), `bodyContentEditable`.

### События

Редактор предоставляет событийный API (`apiVersion: 1`). Подписка — через
`on` / `once`, отписка — через `off` или возвращаемую функцию. Основные события:
`ready`, `change`, `dirtyChange`, `modeChange`, `saveRequest`, `documentLoaded`,
`fieldChange`, `validityChange`, `historyChange`, `error`, `destroyed`.

- [События (RU)](./docs/events.ru.md)
- [Events (EN)](./docs/events.en.md)

### Другие экспорты

- `mountToolbar(host, tiptapEditor, options?)` — смонтировать панель вручную. Возвращает функцию очистки. Опция `popoverContainer` задаёт корень для поповеров.
- `installOphxStyles(root, { css?, nonce? })` — положить CSS библиотеки в `Document` или `ShadowRoot`; возвращает функцию удаления. `ophxStyles` — тот же CSS строкой (для своих `<style>`/`CSSStyleSheet`).
- `exportOphx(html, options)`, `importOphx(file)`, `downloadBlob(blob, filename)` — работа с архивами без редактора.
- `convertUnderscoresToFields(html, prefix?)` — превращает `___` в поля шаблона.
- `isTemplateFillActive(tiptapEditor)`, `canEditStructure(tiptapEditor)` — для своей панели инструментов: включён ли режим заполнения и можно ли менять форматирование.
- Расширения Tiptap: `Label`, `CollapsibleHeading`, `Indentation`, `OphxInlineField`, `OphxBlockField`, `OphxReadonlyBlock`, `OphxReadonlyInline`, `OphxEditability`, `TemplateFill`, `TextSearch`, `WysiwymRules`.

## Повторение заголовка таблицы при печати

Поставьте курсор в любую ячейку и отметьте «Строка заголовка» на плавающей панели. Первая строка становится заголовком и попадает в `thead` при сохранении. Чтобы вернуть её в `tbody`, снимите отметку. Команда для собственной панели — `editor.editor.commands.toggleHeaderRow()`.

Переключатель недоступен для таблицы из одной строки, готового многострочного заголовка и ячеек, пересекающих границу первой и второй строк. При печати из редактора подключите CSS библиотеки. В сохранённом документе повторение зависит от поддержки `thead` браузером и от выбранного CSS.

## Свойства документа

Вкладка **Свойства** показывает название, имя файла, версию OPHX, пользовательские свойства и статистику. В режиме редактирования изменения названия и существующих текстовых свойств применяются сразу. Для новой пары имени и значения нажмите **Добавить свойство**. Имена могут повторяться. При удалении свойства удаляются и связанные с ним многоязычные подписи. Значения со вложенной XML-разметкой доступны только для чтения.

Изменения вызывают событие `change` и обновляют `isDirty`. Метаданные архива хранятся отдельно от HTML и истории отмены текста. Для их сохранения используйте `saveOphx()`. Явно переданные параметры экспорта имеют приоритет. Версия сохраняется, если при экспорте не указана другая.

## Сворачивание содержания

В списках **Таблицы** и **Рисунки** показаны непустые подписи в порядке документа. Нажмите на подпись для перехода к объекту. Разделы с `data-include-toc="false"` скрыты из списков без изменения последующих номеров. Ближайшая явно заданная настройка `data-autonumbers` имеет приоритет над стилем документа. Если нумерация включена только в разделе, используются арабские цифры.

На вкладке **Содержание** нажмите стрелку рядом с заголовком, чтобы скрыть или показать вложенные пункты. Нажмите название для перехода к заголовку. Сворачивание действует только в панели. Состояние веток сохраняется при редактировании текста и переключении вкладок. В файл OPHX оно не записывается.

## Глоссарий

Введите `#` в начале слова и начните набирать термин. В списке появятся совпадения из всех глоссариев документа, у которых заполнено определение. Выберите вариант мышью или стрелками ↑/↓ и Enter. Esc оставляет введённый текст. Редактор вставляет `<abbr title="Определение">Термин</abbr>` и пробел. При наведении на подчёркнутый термин видно определение на момент вставки.

Откройте вкладку **Глоссарий** в боковой панели, чтобы создать раздел в месте курсора или перейти к существующему термину. Enter в термине переводит курсор к определению, в определении добавляет новую пару. Enter на пустой паре удаляет её и возвращает курсор в обычный абзац. Панель собирает термины из всех списков документа. Поддерживаются простые списки `dl` с чередующимися `dt` и `dd`. Подписи глоссариев и заголовки групп пока не поддерживаются.

## Подписи ссылок

В диалоге ссылки выберите **Разделы**, **Таблицы** или **Рисунки** и найдите цель по названию. Нажмите на результат или клавишу Enter в поле поиска, чтобы выбрать первое совпадение. Если у цели нет идентификатора, редактор создаст его при вставке ссылки. Отмена уберёт ссылку вместе с новым идентификатором.

Поставьте курсор или выделите текст и нажмите **Добавить ссылку**. Выделенный текст появится в поле **Подпись**. Очистите поле, чтобы подставить адрес (HTTP, HTTPS, mailto или tel) или заголовок раздела для якоря вида `#intro`. Если заголовок не найден, подписью станет сам якорь. При выделении нескольких абзацев или встроенных объектов подпись доступна только для чтения.

## Подписи и нумерация

Нажмите правой кнопкой на ячейку и выберите **Подпись таблицы**. Введите название и сохраните его или нажмите **Удалить подпись**. Esc отменяет редактирование. При замене форматированного названия новая подпись сохраняется как обычный текст.

На вкладке **Стиль** боковой панели выберите арабские или римские цифры. По умолчанию нумерация выключена. Таблицы с подписями и рисунки с `figcaption` нумеруются отдельно по порядку в документе. Номера выводятся через CSS и не входят в текст подписи в `getHTML()`. Для сохранения нумерации в OPHX нужен активный файл стилей.

## Ширина столбцов

Перетащите внутреннюю границу, чтобы изменить ширину двух соседних столбцов. Esc отменяет перетаскивание. При отпускании кнопки мыши редактор сохраняет ширины в целых процентах с суммой 100%. Изменение можно отменить одним действием. При первом изменении таблица занимает всю ширину контейнера, а исходные размеры столбцов могут округлиться. Значение `colwidth="180pt"` читается как 240 CSS-пикселей.

## Контекстное меню таблицы

Нажмите правой кнопкой мыши на ячейку или используйте Shift+F10. В меню можно управлять строками, столбцами и заголовком, объединять и разделять ячейки, работать с буфером обмена. Правый клик внутри выделенного диапазона сохраняет выделение. Для навигации используйте стрелки, для закрытия — Esc. Меню работает и без панели инструментов. Чтобы оставить системное меню, задайте `contextMenu: false`.

Доступ к буферу обмена зависит от разрешений браузера или WebView. При передаче только текста форматирование теряется. Если запись в буфер не удалась, выделенное содержимое останется в документе.

## Объединение и разделение ячеек

Выделите прямоугольник ячеек мышью и нажмите «Объединить ячейки» на плавающей панели таблицы. Содержимое переносится по строкам слева направо. Для разделения поставьте курсор в объединённую ячейку и нажмите «Разделить ячейку». Весь текст останется в первой ячейке. Чтобы вернуть исходное распределение текста, отмените объединение.

Заголовок и тело таблицы объединяются только внутри своей группы. Для собственной панели используйте `editor.editor.can().mergeCells()`, `editor.editor.commands.mergeCells()` и соответствующие методы `splitCell()`. После повторного открытия ширины восстанавливаются по другим строкам. Если отдельных ширин в документе нет, общая ширина делится поровну.

## Технический текст и строчное форматирование

В списке стилей абзаца выберите «Технический текст» для блока `<pre>`. При преобразовании абзаца в технический текст строчное форматирование снимается. Для возврата выберите «Обычный текст». При загрузке редактор различает обычный `<pre>` и блок с вложенным `<code>`, сохраняет отступы и класс языка, например `language-sql`.

На панели доступны код в строке, нижний и верхний индексы, мелкий текст и цитаты. Для кода используйте Ctrl+E, для зачёркивания Ctrl+Shift+S. На macOS вместо Ctrl используйте ⌘. При экспорте в OPHX 0.4.7 подчёркивание и зачёркивание сохраняются как `<ins>` и `<del>`.

## Формат `.ophx`

Открывает и сохраняет архивы OPHX 0.2.0 для поддерживаемой схемы документа, описанной в разделе [совместимости](https://github.com/ophx/OphxEdit/blob/main/docs/ru/compatibility.md). Спецификация OPHX доступна на русском: https://ophx.org/spec/0.2.0/

`.ophx` — это обычный ZIP-архив с другим расширением. Если переименовать `document.ophx` в `document.zip`, его можно открыть любым архиватором:

```text
document.ophx
├── mimetype        ← application/vnd.ophx (первая запись, без сжатия)
├── ophx.xml        ← <ophx version="0.2.0"/>
├── document.html   ← документ (фиксированное имя, не зависит от имени архива)
├── default.css     ← активный стиль
├── print.css       ← альтернативный стиль (не подключён, опционально)
├── image-1.png     ← картинки
└── movie.mp4       ← видео (опционально)
```

Все файлы лежат в корне, без папок. Архив можно свободно переименовывать; документ внутри всегда называется `document.html`.

### Результат `loadOphx()` — `OphxDocument`

```ts
const doc = await editor.loadOphx(file)
doc.specVersion        // '0.2.0' для OPHX 0.2.0, null для legacy-архива
doc.filename           // предпочтительное имя без расширения
doc.title              // <title> документа
doc.html               // HTML тела, готовый для редактора
doc.styles             // { 'default.css': '…', 'print.css': '…' } — все CSS-файлы
doc.css                // текст первого стиля (удобный алиас)
doc.activeStylesheet   // 'default.css' или null — какой CSS подключён в document.html
doc.assets             // { 'image-1.png': Uint8Array, … } — байты медиафайлов по имени
doc.bodyContentEditable // 'false' для шаблона, undefined иначе
```

### Параметры `saveOphx()` / `downloadOphx()`

```ts
{
  filename,            // имя архива без `.ophx`
  title,               // <title> документа
  styles,              // { 'имя.css': 'css…' } — все CSS-файлы
  activeStylesheet,    // какой CSS подключить: undefined = первый, null = ни один
  assets,              // медиафайлы по имени
  bodyContentEditable, // 'false' сохраняет документ как шаблон
}
```

### Один активный стиль, альтернативы сохраняются

Документ OPHX 0.2.0 может содержать несколько `.css`, но в `document.html` подключается не более одного:

- `activeStylesheet: 'print.css'` — подключается только этот файл; остальные остаются альтернативами.
- `activeStylesheet: null` — ничего не подключается, но все CSS остаются в архиве.
- не указан — подключается первый стиль (обратно совместимый fallback).
- `activeStylesheet`, которого нет среди `styles`, вызывает ошибку.

Если в документе нет CSS-файлов, `editor.saveOphx()` добавляет и подключает автономный `default.css`. Существующие файлы сохраняются, включая отключённые стили. Чтобы оставить CSS без подключения, передайте `activeStylesheet: null`. При прямом вызове `exportOphx()` стиль по умолчанию создаётся для 0.4.6 и 0.4.7. В версии 0.2.0 параметр `styles: {}` по-прежнему позволяет сохранить архив без CSS.

Медиафайлы сохраняют исходные имена и байты при `loadOphx()` → `saveOphx()`: повторный импорт и экспорт не переименовывает `image-1.png` в `image-2.png` и не дублирует записи. Отсутствующий локальный ресурс вызывает ошибку. Для предпросмотра локального видео и постеров редактор создаёт временные ссылки и освобождает их при смене документа или уничтожении редактора. Воспроизведение зависит от кодеков браузера. Ключи assets должны совпадать с именами файлов внутри ZIP без URL-кодирования. При экспорте OPHX 0.4.7 для video требуется прямой src, а controls добавляется автоматически. Экспорт видео с прямой ссылкой data: или blob: не поддерживается.

### Legacy-архивы

- Старые архивы (без `mimetype`/`ophx.xml`) открываются с `specVersion: null`; импорт никогда не изменяет исходный файл.
- Любой новый экспорт создаёт архив OPHX 0.2.0.
- Несколько legacy-CSS мигрируют по правилу «первый подключённый становится активным»; остальные становятся альтернативами.
- Legacy `body contenteditable="true"` при повторном экспорте опускается (редактируемость — поведение по умолчанию).
- Legacy `<div class="ophx-field">` открывается, но при повторном экспорте требует преобразования в `<span>`/`<p>` и вызывает понятную ошибку.
- У legacy-архивов нет строгой гарантии round-trip произвольного HTML.

### Что происходит при сохранении

| Что в документе | Что попадёт в архив |
| --- | --- |
| Картинка, вставленная из буфера обмена или с компьютера | Отдельный файл `image-1.png`, `image-2.jpg`… Документ откроется где угодно, в том числе без интернета |
| Картинка по ссылке из интернета (`https://…`) | Только ссылка, сама картинка не скачивается. Если ссылка перестанет работать или нет интернета, картинки не будет. Нужна картинка внутри файла — вставьте её как файл, а не ссылкой |
| Стили, переданные в `saveOphx({ styles })` или прочитанные из открытого архива | Файлы `.css` рядом с HTML |
| Локальное видео (`video[src]`, `source`, `poster`) | Исходные файлы с исходными именами и байтами |

### Что происходит при открытии

- **Вредный код вырезается.** Из HTML удаляются `<script>` и атрибуты-обработчики (`onclick`, `onload` и т. п.). Открыть чужой `.ophx` безопасно: он не выполнит код в вашем приложении.
- **Стили не применяются сами.** Редактор читает CSS из архива и отдаёт его приложению, но на страницу не подключает: чужой CSS может сломать вёрстку всего приложения (например, правило `body { ... }` или `h1 { ... }`). Пока стили не подключены, документ выглядит в оформлении редактора, а не так, как в исходном файле.

CSS лежит в результате `loadOphx()`:

```ts
const doc = await editor.loadOphx(file)
doc.styles // { 'default.css': '...css...' } — все файлы стилей из архива
doc.css    // текст первого файла стилей, если нужен только он
```

Как применить стили, если документ должен выглядеть как в файле:

```ts
// Вариант 1. Подключить к странице. Просто, но CSS действует на всё приложение.
let archiveStyle = document.querySelector<HTMLStyleElement>('#ophx-archive-css')
if (!archiveStyle) {
  archiveStyle = document.createElement('style')
  archiveStyle.id = 'ophx-archive-css'
  document.head.append(archiveStyle)
}
archiveStyle.textContent = Object.values(doc.styles).join('\n')

// Вариант 2 (надёжнее). Держать редактор в <iframe> и подключать CSS
// внутри него — тогда стили документа не заденут интерфейс приложения.
```

Стили открытого архива редактор запоминает: при следующем `saveOphx()` / `downloadOphx()` они сохранятся обратно в файл, даже если вы их не подключали.

## Разработка

```sh
npm install
npm run dev        # демо на http://localhost:5173: шаблоны договоров и переключатель режимов
npm run typecheck
npm run build      # демо в dist-demo/, библиотека в dist/
```

## Лицензия

MIT





