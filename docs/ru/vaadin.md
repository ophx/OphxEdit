# OPHX Editor в Vaadin Flow

Пример для Vaadin Flow 24 с Java 17+ и npm. Страница `/ophx` открывает локальный файл, показывает редактор с панелью форматирования и свойствами, скачивает результат по кнопке или Ctrl/Cmd+S. Для этого варианта серверное хранилище не требуется. В конце показано, как заменить скачивание записью через HTTP.

## 1. Установите библиотеку

До публикации версии 0.9.3 выполните в корне репозитория редактора

```bash
npm ci
npm run build
npm pack
```

Скопируйте полученный `phenix1024-editor-0.9.3.tgz` в папку `vendor` рядом с `package.json` приложения Vaadin. В корне приложения выполните

```bash
npm install ./vendor/phenix1024-editor-0.9.3.tgz
```

После публикации вместо установки архива можно указать над классом ниже аннотацию `@NpmPackage(value = "@phenix1024/editor", version = "0.9.3")` из пакета `com.vaadin.flow.component.dependency`. Выберите один источник зависимости.

## 2. Зарегистрируйте страницу

Создайте `src/main/java/com/example/views/OphxView.java`. Замените пакет на пакет приложения, который сканирует Vaadin. Значение `@Tag` должно совпасть с именем в `customElements.define`.

```java
package com.example.views;

import com.vaadin.flow.component.Component;
import com.vaadin.flow.component.Tag;
import com.vaadin.flow.component.dependency.JsModule;
import com.vaadin.flow.router.Route;

@Route("ophx")
@Tag("ophx-view")
@JsModule("./ophx-view.js")
public class OphxView extends Component {
    public OphxView() {
        getElement().setAttribute("mode", "edit");
    }
}
```

## 3. Создайте клиентский компонент

Сохраните код в `src/main/frontend/ophx-view.js`. Если в проекте переопределён каталог frontend, используйте его. У каждого экземпляра собственный Shadow DOM. `installOphxStyles` помещает туда стили библиотеки.

```js
import { OphxEditor, installOphxStyles } from '@phenix1024/editor'

class OphxView extends HTMLElement {
  static observedAttributes = ['mode']

  connectedCallback() {
    if (this.editor) return
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' })
    root.innerHTML = `
      <style>
        :host { display: flex; flex-direction: column; width: 100%; height: 80vh; }
        .actions { display: flex; gap: 12px; align-items: center; padding: 8px; }
        .workspace { display: flex; min-height: 0; flex: 1; }
        .ophx-editor-column { flex: 1; }
      </style>
      <div class="actions">
        <input type="file" accept=".ophx" aria-label="Открыть документ">
        <button type="button">Скачать</button>
        <output role="status"></output>
      </div>
      <div class="workspace">
        <div class="ophx-editor-column">
          <div id="toolbar"></div>
          <div class="ophx-document-scroll"></div>
        </div>
        <aside></aside>
      </div>`
    this.disposeStyles = installOphxStyles(root)
    const editor = this.editor = new OphxEditor({
      element: root.querySelector('.ophx-document-scroll'),
      toolbar: root.querySelector('#toolbar'),
      panel: root.querySelector('aside'),
      locale: 'ru',
      mode: this.getAttribute('mode') || 'edit'
    })
    const picker = root.querySelector('input[type=file]')
    const button = root.querySelector('button')
    const status = root.querySelector('output')
    const run = async action => {
      if (button.disabled) return
      picker.disabled = button.disabled = true
      try {
        await action()
      } catch (error) {
        if (error.name !== 'AbortError') status.textContent = String(error)
      } finally {
        picker.disabled = button.disabled = false
      }
    }
    picker.onchange = () => {
      const file = picker.files[0]
      picker.value = ''
      if (!file || (editor.isDirty && !confirm('Открыть другой файл и отбросить правки?'))) return
      run(async () => {
        const doc = await editor.loadOphx(file)
        status.textContent = doc.title
      })
    }
    const save = () => run(async () => {
      await editor.downloadOphx()
      status.textContent = 'Файл передан браузеру'
    })
    button.onclick = save
    editor.on('saveRequest', save)
    editor.on('dirtyChange', ({ dirty }) => {
      status.textContent = dirty ? 'Есть изменения' : ''
    })
  }

  attributeChangedCallback(name, oldValue, mode) {
    if (['edit', 'fill', 'view'].includes(mode)) this.editor?.setMode(mode)
  }

  disconnectedCallback() {
    this.editor?.destroy()
    this.editor = null
    this.disposeStyles?.()
    this.disposeStyles = null
  }
}

if (!customElements.get('ophx-view')) customElements.define('ophx-view', OphxView)
```

Запустите приложение обычным способом, например `./mvnw spring-boot:run` в проекте Spring Boot. Откройте `/ophx`. Для смены режима из Java задайте `getElement().setAttribute("mode", "view")`. Режим `fill` разрешает менять только поля шаблона.

Скачивание не подтверждает запись файла на диск, поэтому пример оставляет `isDirty` без изменения. При уходе со страницы компонент освобождает редактор. Если требуется защита от потери правок при навигации, добавьте подтверждение на уровне маршрута приложения.

## 4. Сохранение на сервере Vaadin

Если у приложения уже есть HTTP API, замените определение `const save` внутри `connectedCallback` следующим фрагментом. Приложение должно предоставить URL конкретного документа и заголовки авторизации и CSRF согласно своей конфигурации. Здесь `documentUrl` и `requestHeaders` — свойства вашего компонента, а не функции библиотеки. Например, URL можно передать из Java через `getElement().setProperty("documentUrl", "/api/documents/42")`.

```js
const save = () => run(async () => {
  const url = this.documentUrl
  if (!url) throw new Error('Не задан адрес документа')
  const revision = editor.currentRevision
  const bytes = await editor.saveOphxBytes()
  const response = await fetch(url, {
    method: 'PUT',
    headers: { ...this.requestHeaders, 'Content-Type': 'application/octet-stream' },
    body: bytes
  })
  if (!response.ok) throw new Error('Ошибка записи HTTP ' + response.status)
  editor.markSaved(revision)
  status.textContent = editor.isDirty ? 'Остались новые правки' : 'Сохранено'
})
```

Для открытия с сервера вызовите следующий код после настройки компонента, когда URL уже известен. При загрузке храните редактор недоступным для ввода до получения ответа. Для серверного режима уберите локальный выбор файла, если он не должен заменять серверный документ.

```js
const openFromServer = () => run(async () => {
  const url = this.documentUrl
  if (!url) throw new Error('Не задан адрес документа')
  const response = await fetch(url, { headers: this.requestHeaders })
  if (!response.ok) throw new Error('Ошибка чтения HTTP ' + response.status)
  const bytes = await response.arrayBuffer()
  if (this.editor === editor) await editor.loadOphxBytes(bytes, 'document.ophx')
})
```

GET должен возвращать байты архива, PUT — подтверждать успех после записи. Проверяйте доступ к документу на сервере. Для параллельной работы нескольких пользователей используйте серверную версию файла, например ETag и If-Match. `currentRevision` действует только внутри экземпляра редактора.

## Проверка

Откройте файл, измените текст, скачайте архив и откройте его повторно. Проверьте переключение режима и повторный вход на страницу. Для серверного варианта проверьте, что при ошибке PUT или вводе текста во время записи индикатор несохранённых правок остаётся активным.

См. [подключение Web Components в Flow](https://vaadin.com/docs/latest/flow/component-internals/web-components) и [события редактора](../events.ru.md).
