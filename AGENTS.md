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
    js/app.js            — файловый менеджер + книга (вкладка Images)
    js/imgsExport.js     — экспорт изображений: .mcfunction + SFTP (вкладка Images)
    js/vdsExport.js      — экспорт клипов: .mcfunction + SFTP (вкладка Clips, заглушка)
    css/styles.css       — стили
    vendor/              — Bootstrap, иконки
config.json              — SFTP, цвета (cover, font)
books/                   — сгенерированные .mcfunction
.github/workflows/       — CI сборка под Windows
```

## Команды
- `npm start` — запуск Electron
- `npm run build-win` — сборка portable (.exe)

## Последние изменения
- Добавлена обработка ошибок и завершение при краше (`uncaughtException`, `render-process-gone`)
- CI разделён на сборки: win7 (node 18, electron 22) и win10-11 (node 22)
- build.yml сейчас настроен на сборку для Windows 7
- SFTP подключение с таймаутом 30сек на загрузку
- В книге: генерация give-команды с clickEvent на `/image create`, кнопка "Удалить" на последней странице

## Важное
- `config.json` содержит пароль — не коммитить публично
- Имена папок на сервере — только латиница, цифры, `_`, `-`
- Коэффициент масштабирования 10-500
