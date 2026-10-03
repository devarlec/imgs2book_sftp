# IMgToBook-minecraft-sftp — Project Memory

## Описание
Electron-приложение для конвертации изображений в Minecraft-книги с загрузкой на сервер по SFTP.

## Stack
- Electron 27 (main process)
- Bootstrap 5 + Bootstrap Icons (renderer)
- `ssh2`, `image-size`, `ffmpeg-static`, `archiver` (dependencies)
- `electron-builder` (сборка под Windows)

## Структура
```
src/
  main/main.js          — IPC handlers (локальные файлы), окно, конфиг
  main/sftp.js          — все SFTP-операции (registerSftpHandlers)
  main/clip.js          — обработка клипов ffmpeg, zip-кэш (registerClipHandlers)
  preload/preload.js     — contextBridge API
  renderer/
    index.html           — UI (вкладки Images, Clips)
    js/app.js            — файловый менеджер (фабрика createFileManager для обеих вкладок)
    js/imgsExport.js     — экспорт изображений: .mcfunction + SFTP (вкладка Images)
    js/vdsExport.js      — подготовка клипов: ffmpeg→тайлы+mp3, data.json, загрузка (вкладка Clips)
    css/styles.css       — стили
    vendor/              — Bootstrap, иконки
config.json              — SFTP, цвета (cover, font) — НЕ КОММИТИТЬ
config_example.json      — пример конфига
books/                   — сгенерированные .mcfunction
.github/workflows/       — CI сборка под Windows
```

## Команды
- `npm start` — запуск Electron
- `npm run build-win` — сборка portable (.exe)

## Конфиг SFTP (config.json → "sftp")
- `imgsPath`      — путь, куда грузятся изображения (`/plugins/Images/...`)
- `clipPath`      — путь к папкам клипов (`/plugins/ImageFrame/data`)
- `maxClips`      — сколько всего слотов под клипы (папки 1001..1000+maxClips)
- `maxtimeClip`   — максимальная длительность клипа в минутах (mp4 длиннее — не добавляются)
- `clipsAudioPath` — путь для mp3 клипов (`/plugins/CustomDiscs/musicdata/clip`)
- `mcfunction_path` — куда отправляется .mcfunction
- Цвета (`color`): `fontCmd` — цвет текста (был `font`), `coverImgs` — обложка книги картинок (был `cover`), `coverClips` — обложка книги клипов, `fontSpark` — цвет «stop»/«Удалить» (заменил жёстко прописанный `red`)

## Конфиг книги картинок (config.json → "imgsBook")
- `imgsCmdPath`   — путь для команды `/image create` в give-книге (вынесен из `sftp`; читается в `imgsExport.js` как `fullConfig.imgsBook.imgsCmdPath`)

## Конфиг книги клипов (config.json → "clipsBook")
- `owner`      — UUID создателя клипа (в data.json поле `creator`)
- `has_access` — массив UUID, которым выдан доступ; каждый попадает в data.json как `hasAccess[id] = "ALL"` (читается в `vdsExport.js`)

## Последние изменения
- **Секция `clipsBook`**: добавлены ключи `owner` и `has_access` (`config.json`). В `vdsExport.js` `buildDataJson` принимает `owner`/`hasAccess` и подставляет их в `data.json` (`"creator": owner`, `"hasAccess": { "<id>": "ALL", ... }`); значения читаются в `prepareClips` из `fullConfig.clipsBook`. Обновлены `config_example.json` и локальный `config.json`.
- **Ключ `imgsCmdPath` вынесен из `sftp` в новую секцию `imgsBook`** (`config.json → "imgsBook": { "imgsCmdPath": ... }`). В `imgsExport.js` `generateMcFunction` читает `fullConfig.imgsBook.imgsCmdPath`; обновлены `config_example.json` и локальный `config.json`.
- **Фикс поля «Папка на сервере» (Windows 11)**: после создания книги ввод в `inputModal` переставал работать. Причина — фокус ставился через `setTimeout(..., 100)`, а Bootstrap в `shown.bs.modal` переводил фокус на сам диалог и перебивал его; плюс ручное переключение атрибута `inert` в накопительных `hidden.bs.modal`-обработчиках. Исправлено: `inert` удалён из модалок (скрытые `.modal` и так `display:none`), фокус/`select` выставляются по событию `shown.bs.modal` (`{ once: true }`), обработчик скрытия хранится в переменной и снимается при следующем вызове. Затронуты `showInputModal`, `showNumberModal`, `showFolderModal` в `src/renderer/js/app.js`.
- **Имена файлов (обе вкладки)**: при добавлении в книгу вычисляются `nameNoExt`, `formattedName` (полный транслит: кириллица→латиница в нижнем регистре, `ь`/`ъ`→`j`, латиница/цифры сохраняются, пробелы/незнакомые→`_`) и `formattedFile` (латиница + расширение). Длина имени, показываемого в книге, ограничена 19 символами (`nameLimitChars`) — при превышении файл блокируется с требованием переименовать (`useFormattedName`: картинки проверяют оригинал, клипы — латиницу). В книге картинок в `text` — оригинальное имя без расширения, а в команду `/image create` и при загрузке — `formattedFile` (латиница). Клипы mp4 длиннее `maxtimeClip` минут не добавляются в книгу (`clip-duration` через ffmpeg `-i`).
- **Подготовка клипов (вкладка Clips, вариант Б)**: кнопка «Конвертация / отправка» обрабатывает все клипы из книги по очереди. Слот: если папка выбрана в бейдже («Папка 1-го в списке») — первый клип идёт туда, остальные по свободным слотам 1001..1000+`maxClips` (`assignSlots` в vdsExport.js). Успешно загруженные клипы удаляются из списка (`onUploaded`→`removeFromBook`); если свободных слотов нет — предупреждение «Достигнут лимит слотов. Удалите клипы на сервере...». Пайплайн: проверка zip-кэша (`<appDir>/clips/<имя>_<size>-<mtime>.zip`) → ffmpeg (кадры 2.5fps 256×256 → 4 тайла 128×128, перемежёванный merge `0000.png...`) + mp3 (`clip-process` в clip.js) → сборка `data.json` (порт Java: `index`=слот, `mapId`=слот*10, `finalIndex`=тайлы−1, `repeatFrame`=8) → загрузка тайлов+`data.json` в `clipPath/<слот>` (`sftp-upload-dir` с прогрессом), mp3 в `clipsAudioPath/<имя>.mp3` → zip-кэш. Рабочая папка — `os.tmpdir()/clip-work-*`, после обработки удаляется (`clip-cleanup`).
- **Дать-книга клипов (`givebook_clips.mcfunction`)**: создаётся автоматически сразу после «Конвертация / отправка», даже если отправились не все клипы. Список клипов читается **с сервера** (`sftp-list-dirs` теперь возвращает и поле `name` из data.json); слоты без data.json пропускаются. Формат — книга «play clips»: строка с именем клипа (латиницей, цвет `fontCmd`, литеральные переносы `\\n` до и после имени), затем строка `play` (команда `playclip_ver2s {c: имя}`) и ` - stop` (цвет `fontSpark`, команда `stopclip_1s {c: имя}`). На странице до 3 клипов, дальше — новая страница. Обложка — `coverClips`. Сохраняется локально в `books/givebook_clips.mcfunction` и загружается в `mcfunction_path/givebook_clips.mcfunction` (`generateAndSendClipsBook` в vdsExport.js).
- **Кэш клипов**: если zip-кэш найден — клип **не перекодируется заново**, а распаковывается (`clip-unzip`, `adm-zip`) и отправляется на сервер из кэша (тайлы + заново собранный data.json + mp3). Это позволяет вернуть клип на сервер без повторного ffmpeg.
- В `clip.js` регистрируются: `clip-process`, `clip-fingerprint` (mtime+размер), `clip-cache-exists`, `clip-zip`, `clip-cleanup`, `clip-write-file`.
- **ffmpeg-static** встроен в exe (Windows работает): в `package.json` добавлен `asarUnpack: ["**/node_modules/ffmpeg-static/**"]`. Установлен `archiver` v6 (CommonJS — v7+/ESM не подходит под Electron 27).
- **Рефакторинг**: SFTP вынесен в `src/main/sftp.js` (state `sftpClient` внутри, `registerSftpHandlers()`).
- **Фикс вкладок**: `.d-flex` в Bootstrap имеет `display:flex !important` и перебивал скрытие неактивной вкладки. Исправлено в styles.css: `.tab-content > .tab-pane { display:none !important }`, `.tab-content > .tab-pane.active { display:flex !important }`.
- **Вкладка Clips — выбор папки на сервере**: по клику на бейдж «Папка на сервере» модалка `folderModal` со списком папок из `clipPath` (IPC `sftp-list-dirs`). В список попадают только папки вида «ровно 4 цифры» (`1001`, `1002`...). Рядом с именем папки выводится `"name"` из её `data.json` (читаются только первые 4КБ файла, регулярка `"name": "..."`). В модалке: выбор по клику, «➕ Добавить папку» (первый свободный слот в диапазоне 1001..1000+`maxClips`; если все заняты — блок «Лимит слотов достигнут»), удаление по ✕ с подтверждением (IPC `sftp-rmdir`, рекурсивное удаление; дополнительно удаляется mp3 клипа из `clipsAudioPath/<имя из data.json>.mp3` через `sftp-unlink`, если файла нет — не ошибка). Каждая операция — короткое SFTP-соединение (helpers `runWithSftp`, `fetchServerFolders`, `findFreeSlot`).
- Ключи конфига переименованы: `basePath`→`imgsPath`, `pluginPath`→`imgsCmdPath`, добавлен `clipPath`.
- Browse-диалог: попытки починить «диалог под окном» на Linux (hide/show, передача родителя) откачены — в main.js исходный код (без родителя).

## Важное
- `config.json` содержит пароль — не коммитить публично (в `.gitignore`)
- Имена папок на сервере — только латиница, цифры, `_`, `-`
- Коэффициент масштабирования 10-500
- На Linux диалог выбора папки (Browse) при повторном открытии может вставать под окно приложения — известная проблема Electron, обходной путь пока не найден
