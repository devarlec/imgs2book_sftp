# IMgToBook-minecraft-sftp — Project Memory

## Описание
Electron-приложение для конвертации изображений в Minecraft-книги с загрузкой на сервер по SFTP.

## Stack
- Electron 27 (main process)
- Bootstrap 5 + Bootstrap Icons (renderer)
- `ssh2`, `image-size` (dependencies)
- `electron-builder` (сборка под Windows)

## Структура
```
src/
  main/main.js          — IPC handlers, SFTP, работа с файлами
  preload/preload.js     — contextBridge API
  renderer/
    index.html           — UI (вкладки Images, Clips)
    js/app.js            — файловый менеджер (фабрика createFileManager для обеих вкладок)
    js/imgsExport.js     — экспорт изображений: .mcfunction + SFTP (вкладка Images)
    js/vdsExport.js      — экспорт клипов (вкладка Clips, заглушка exportClips)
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
- `imgsCmdPath`   — путь для команды `/image create` в give-книге
- `clipPath`      — путь к папкам клипов (`/plugins/ImageFrame/data`)
- `mcfunction_path` — куда отправляется .mcfunction

## Последние изменения
- **Рефакторинг**: логика файлового менеджера вынесена в фабрику `createFileManager(options)` в app.js; создаются два экземпляра — `imagesManager` (jpg/jpeg/png, с коэффициентом) и `clipsManager` (mp4). Общие: контекстное меню, модалки; работают с «активным» экземпляром (`activeManager`), который меняется при переключении вкладок.
- **Фикс вкладок**: `.d-flex` в Bootstrap имеет `display:flex !important` и перебивал скрытие неактивной вкладки. Исправлено в styles.css: `.tab-content > .tab-pane { display:none !important }`, `.tab-content > .tab-pane.active { display:flex !important }`.
- **Вкладка Clips — выбор папки на сервере**: по клику на бейдж «Папка на сервере» модалка `folderModal` со списком папок из `clipPath` (IPC `sftp-list-dirs`). Рядом с именем папки выводится `"name"` из её `data.json` (читаются только первые 4КБ файла, регулярка `"name": "..."`). В модалке: выбор по клику, «➕ Добавить папку» (номер = max+1, минимум 1001), удаление по ✕ с подтверждением (IPC `sftp-rmdir`, рекурсивное удаление). Каждая операция — короткое SFTP-соединение (helpers `runWithSftp`, `fetchServerFolders`, `nextFolderName`).
- Ключи конфига переименованы: `basePath`→`imgsPath`, `pluginPath`→`imgsCmdPath`, добавлен `clipPath`.
- Browse-диалог: попытки починить «диалог под окном» на Linux (hide/show, передача родителя) откачены — в main.js исходный код (без родителя).

## Важное
- `config.json` содержит пароль — не коммитить публично (в `.gitignore`)
- Имена папок на сервере — только латиница, цифры, `_`, `-`
- Коэффициент масштабирования 10-500
- На Linux диалог выбора папки (Browse) при повторном открытии может вставать под окно приложения — известная проблема Electron, обходной путь пока не найден
