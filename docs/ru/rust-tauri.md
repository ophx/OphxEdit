# OPHX Editor в Rust и Tauri 2

Пример для существующего приложения Tauri 2 с Vite, JavaScript и npm. Редактор работает в WebView. Rust хранит один документ `document.ophx` в каталоге данных приложения. При первом запуске открывается пустой документ. Кнопка «Сохранить» и Ctrl/Cmd+S записывают архив, при следующем запуске он открывается автоматически.

## 1. Установите зависимости

В корне репозитория редактора соберите локальный npm-пакет

```bash
npm ci
npm run build
npm pack
```

Скопируйте `phenix1024-editor-0.9.4.tgz` в каталог `vendor` рядом с `package.json` приложения. В корне приложения выполните

```bash
npm install ./vendor/phenix1024-editor-0.9.4.tgz
npm install @tauri-apps/api@2
cargo add tempfile --manifest-path src-tauri/Cargo.toml
```

После публикации релиза первую команду можно заменить на `npm install @phenix1024/editor@0.9.4`. Для запуска ниже нужен npm-скрипт `"tauri": "tauri"` из шаблона Tauri.

## 2. Добавьте команды Rust

В `src-tauri/src/lib.rs` добавьте импорты и две команды. В существующем приложении объедините список команд с имеющимся `generate_handler!` и сохраните остальные настройки `Builder`. В минимальном проекте файл может выглядеть так.

```rust
use std::io::{ErrorKind, Write};
use std::path::PathBuf;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager};

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

#[tauri::command]
fn open_ophx(app: AppHandle) -> Result<Response, String> {
    let path = data_dir(&app)?.join("document.ophx");
    match std::fs::read(path) {
        Ok(bytes) if bytes.is_empty() => Err("Файл документа пуст".into()),
        Ok(bytes) => Ok(Response::new(bytes)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(Response::new(Vec::<u8>::new())),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn save_ophx(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Ожидался двоичный архив OPHX".into());
    };
    if bytes.is_empty() {
        return Err("Пустой архив".into());
    }
    let dir = data_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut tmp = tempfile::NamedTempFile::new_in(&dir).map_err(|e| e.to_string())?;
    tmp.write_all(bytes).map_err(|e| e.to_string())?;
    tmp.as_file().sync_all().map_err(|e| e.to_string())?;
    tmp.persist(dir.join("document.ophx")).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![open_ophx, save_ophx])
        .run(tauri::generate_context!())
        .expect("Не удалось запустить Tauri");
}
```

Путь выбирает Rust. WebView передаёт только содержимое файла. Запись идёт во временный файл рядом с целевым, затем [persist](https://docs.rs/tempfile/latest/tempfile/struct.NamedTempFile.html#method.persist) заменяет документ. Если чтение существующего архива завершается ошибкой, пример блокирует сохранение, чтобы случайно не затереть файл.

## 3. Разместите редактор

В `index.html` приложения добавьте разметку внутри `body`. Замените существующую точку входа, если она уже подключена.

```html
<header>
  <button id="save" disabled>Сохранить</button>
  <output id="status">Загрузка…</output>
</header>
<main id="workspace" inert>
  <div class="ophx-editor-column">
    <div id="toolbar"></div>
    <div id="editor" class="ophx-document-scroll"></div>
  </div>
  <aside id="panel"></aside>
</main>
<script type="module" src="/src/main.js"></script>
```

Создайте `src/app.css`

```css
body { margin: 0; height: 100vh; display: flex; flex-direction: column; }
header { display: flex; gap: 12px; align-items: center; padding: 8px; }
#workspace { display: flex; flex: 1; min-height: 0; }
.ophx-editor-column { flex: 1; }
```

## 4. Свяжите редактор с командами

Сохраните код в `src/main.js`. При передаче архива в `invoke` вторым аргументом идёт сам `Uint8Array`. Обёртка вида `{ bytes }` переключит запрос на JSON и не совпадёт с `InvokeBody::Raw`.

```js
import { invoke } from '@tauri-apps/api/core'
import { OphxEditor } from '@phenix1024/editor'
import '@phenix1024/editor/style.css'
import './app.css'

const workspace = document.querySelector('#workspace')
const button = document.querySelector('#save')
const status = document.querySelector('#status')
const editor = new OphxEditor({
  element: '#editor',
  toolbar: '#toolbar',
  panel: '#panel',
  locale: 'ru',
  mode: 'edit'
})

async function openDocument() {
  try {
    const data = await invoke('open_ophx')
    if (data.byteLength > 0) await editor.loadOphxBytes(data, 'document.ophx')
    status.textContent = data.byteLength ? 'Документ открыт' : 'Новый документ'
    workspace.inert = false
    button.disabled = false
  } catch (error) {
    status.textContent = 'Ошибка открытия. ' + String(error)
  }
}

async function save() {
  if (button.disabled) return
  button.disabled = true
  const revision = editor.currentRevision
  status.textContent = 'Сохранение…'
  try {
    const bytes = await editor.saveOphxBytes()
    await invoke('save_ophx', bytes)
    editor.markSaved(revision)
    status.textContent = editor.isDirty ? 'Остались новые правки' : 'Сохранено'
  } catch (error) {
    status.textContent = 'Ошибка записи. ' + String(error)
  } finally {
    button.disabled = false
  }
}

button.onclick = save
editor.on('saveRequest', save)
editor.on('dirtyChange', ({ dirty }) => {
  if (dirty) status.textContent = 'Есть изменения'
})
if (import.meta.hot) import.meta.hot.dispose(() => editor.destroy())
openDocument()
```

`saveOphxBytes()` создаёт архив в памяти. Только после подтверждения Rust вызывается `markSaved(revision)`. Если пользователь за это время изменил текст, редактор сохранит отметку о новых правках. Для нескольких окон приложению нужно согласовать запись одного файла между ними.

В приложении с маршрутизацией вызывайте `editor.destroy()` при размонтировании экрана. Если нужно предупреждение перед закрытием, проверяйте `editor.isDirty` в обработчике закрытия окна. Этот пример рассчитан на явное сохранение.

## 5. Проверьте работу

Запустите `npm run tauri dev`. При запуске только Vite в обычной вкладке браузера команды Rust недоступны. Введите текст, вставьте изображение, нажмите Ctrl/Cmd+S и дождитесь сообщения «Сохранено». Перезапустите приложение и проверьте текст и изображение.

Команды примера выполняют файловые операции синхронно. Для больших архивов вынесите ввод-вывод в фоновую задачу. Если у приложения уже есть собственный диалог выбора файлов, можно сохранить интерфейс редактора и заменить реализацию чтения и записи на стороне Rust.

См. [двоичные запросы и ответы Tauri 2](https://v2.tauri.app/develop/calling-rust/) и [события редактора](../events.ru.md).
