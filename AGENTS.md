# IMgToBook-minecraft-sftp — Project Memory

## Описание
Electron-приложение для конвертации изображений в Minecraft-книги с загрузкой на сервер по SFTP.

## Stack
- Electron 27 (main process)
- Bootstrap 5 + Bootstrap Icons (renderer)
- `ssh2`, `image-size`, `ffmpeg-static`, `archiver`, `pngjs` (dependencies)
- `electron-builder` (сборка под Windows)

## Структура
```
src/
  main/main.js          — IPC handlers (локальные файлы), окно, конфиг
  main/sftp.js          — все SFTP-операции (registerSftpHandlers)
  main/clip.js          — обработка клипов ffmpeg, zip-кэш (registerClipHandlers)
  main/framesBuilder.js — PNG → frames.bin + frames.zip (палитра Minecraft)
  main/imageframe/      — mc_palette_1.21.1.json (палитра карт)
  preload/preload.js     — contextBridge API
  renderer/
    index.html           — UI (вкладки Images, Clips, Books)
    js/app.js            — файловый менеджер (фабрика createFileManager для трёх вкладок)
    js/imgsExport.js     — экспорт изображений: .mcfunction + SFTP (вкладка Images)
    js/vdsExport.js      — подготовка клипов: ffmpeg→тайлы+mp3, data.json, загрузка (вкладка Clips)
    js/booksExport.js    — разбор txt, расчёт масштаба, сборка кодекса и SFTP (вкладка Books)
    js/bookLayout.js     — измерение текста, разбиение на строки/страницы
    js/cmdTypes.js       — реестр типов команд (`cmd_img` и будущие)
    js/booksEditor.js    — WYSIWYG-редактор книги (две страницы, капсулы команд)
    js/mcFontWidths.js   — ширины глифов Minecraft (сгенерировано из pixel_widths.py)
    js/bookDispatch.js   — персональные папки дать-книг и общие диспетчеры по игрокам
    css/styles.css       — стили
    vendor/              — Bootstrap, иконки
config.json              — SFTP, цвета (cover, font) — НЕ КОММИТИТЬ
config_example.json      — пример конфига
команды_codex.txt        — описание тегов кодекса (<AxB,file>, <del>, <tp,...>, <clip,имя,текст>, <clip stop>)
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
- Цвета (`color`): `fontCmd` — цвет текста (был `font`), `coverImgs` — обложка книги картинок (был `cover`), `coverClips` — обложка книги клипов, `fontSpark` — цвет «stop»/«Удалить», `fontActivate` — цвет «play» (теперь фиолетовый `#AA00FF`), `fontPlay` — цвет клипа в кодексе (`dark_green`, бывший `fontActivate`), `fontCreateImg` — цвет имени картинки, `fontTP` — цвет телепорта (`#0066FF`), `coverTP`, `coverCdx` — обложка кодекса

## Общий владелец (config.json → "owner_path")
- `owner_path` — имя владельца без ведущего `/` (например `manny`). Используется как папка дать-книг, часть пути `/image create /<owner_path>/<папка>/<файл>` и в авторе `дать-книга <owner_path>`. Секция `imgsBook` удалена.

## Герои и диспетчеры (config.json → "heroes", "dispatch")
- `heroes` — массив имён игроков, для которых строятся строки диспетчеров. Используется всегда строго (папки вне списка игнорируются), порядок строк соответствует порядку массива; `owner_path` автоматически добавляется первым. Если массив пуст/отсутствует — строки строятся только для `owner_path`, авто-дискавери по папкам сервера удалено.
- `dispatch` — `true` включает пересборку корневых `givebook_*.mcfunction`; `false` или отсутствие поля — диспетчеры не трогаются, при этом персональная функция всё равно загружается в папку `owner_path`.

## Конфиг книги клипов (config.json → "clipsBook")
- `owner`      — UUID создателя клипа (в data.json поле `creator`)
- `has_access` — массив UUID, которым выдан доступ; каждый попадает в data.json как `hasAccess[id] = "ALL"` (читается в `vdsExport.js`)

## Последние изменения
- **Секция `clipsBook`**: добавлены ключи `owner` и `has_access` (`config.json`). В `vdsExport.js` `buildDataJson` принимает `owner`/`hasAccess` и подставляет их в `data.json` (`"creator": owner`, `"hasAccess": { "<id>": "ALL", ... }`); значения читаются в `prepareClips` из `fullConfig.clipsBook`. Обновлены `config_example.json` и локальный `config.json`.
- **`imgsCmdPath` заменён на `owner_path`**: ключ вынесен на верхний уровень конфига (`"owner_path": "manny"`, без ведущего `/`). Читается через `BookDispatch.ownerPath()` в `imgsExport.js`, `vdsExport.js` и `booksExport.js`, используется как папка дать-книг, в пути `/image create` и в авторе `дать-книга <owner_path>`. Секция `imgsBook` удалена; обновлены `config_example.json` и локальный `config.json`.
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

- **frames.zip + frames.bin (Clips)**: добавлен `src/main/framesBuilder.js` (JS-порт конвертера, палитра `src/main/imageframe/mc_palette_1.21.1.json`, зависимость `pngjs`). Пайплайн теперь: ffmpeg → PNG-тайлы → `data.json` → `frames.zip` (ZIP_STORED) + `frames.bin` (сырой, без сжатия). На сервер уходят только `frames.bin`, `data.json` (+ mp3); `frames.zip` остаётся локально в zip-кэше. Zip-кэш в `clips/` содержит `frames.zip`, `frames.bin` и `audio.mp3` (PNG внутри `frames.zip`). При кэш-хите `frames.zip`/`frames.bin` переиспользуются, `data.json` собирается заново под слот; старый формат кэша (PNG в корне) пересобирается через ffmpeg. Удаление папки клипа: имя для mp3 заново читается из серверного `data.json`, папка удаляется рекурсивно, mp3 удаляется независимо от результата удаления папки.

- **Выбор частоты кадров клипа (2.5 / 5 к/с)**: в правом списке вкладки Clips у каждого клипа появился `<select>` `2.5 к/с / 5 к/с` (по умолчанию 2.5). `item.fps` хранится в книге. `clip-process(inputPath, fps)` подставляет fps в ffmpeg-фильтр. В `buildDataJson` `repeatFrame = 20 / fps` (2.5 → 8, 5 → 4), структура `data.json` не меняется. Имя zip-кэша включает fps (`..._fps2.5.zip` / `..._fps5.zip`), поэтому разные fps не смешиваются; при кэш-хите проверяется `framesInfo.frames === (tilesCount / 4) * repeatFrame`. `frames.bin`/`frames.zip` и серверный плагин не меняются. Память/размер `frames.bin` растут примерно линейно от fps.

- **Загрузка больших файлов**: `sftp-upload` в `sftp.js` переведён на потоковую передачу (`fs.createReadStream` → `sftp.createWriteStream`); убран жёсткий таймаут 30 секунд, из-за которого большие `frames.bin`/`frames.zip` не успевали загрузиться и `data.json` не отправлялся.

- **activate в списке папок (вкладка Clips)**: у каждой папки рядом с ✕ появился переключатель `ON/OFF`. `sftp-list-dirs` теперь читает из начала `data.json` не только `name`, но и `activate` (по умолчанию true). Переключение вызывает IPC `sftp-set-activate`, который читает полный `data.json` на сервере, ставит `activate` (ключ пишется первым) и сохраняет файл. В `buildDataJson` новые клипы сразу создаются с `"activate": true`. Изменение применяется после рестарта сервера (плагин читает флаг при загрузке карт).

- **Персональные дать-книги и диспетчеры**: экспорт картинок/клипов/кодекса кладёт книгу в `mcfunction_path/<owner_path>` (например `givebook/manny`), создавая папку через SFTP. Общие `fmanny:givebook/givebook_pictures`, `givebook_clips`, `givebook_tp`, `givebook_codex` стали диспетчерами: `execute as @s if entity @s[name="<папка>"] run function fmanny:givebook/<папка>/givebook_*`. При каждом экспорте с `dispatch: true` `bookDispatch.js` пересобирает диспетчеры по фактическим файлам (`sftp-list-book-folders`, теперь и `hasCodex`): строго по списку `heroes` (порядок, `owner_path` добавляется первым); авто-дискавери по всем подпапкам удалено. Новый игрок добавляется в `heroes` и подхватывается при следующем экспорте. При `dispatch: false`/отсутствии поля корневые диспетчеры не трогаются, но персональная функция всё равно кладётся в папку `owner_path`. Fallback-выдачи нет ни для `tp`, ни для `codex`: каждый получает только свою книгу. Алиасы в `commands.yml` не менялись. В `color` добавлены `fontActivate` (фиолетовый `#AA00FF`), `fontPlay` (`dark_green`), `fontCreateImg`, `fontTP` (`#0066FF`), `coverTP` (чёрный `1908001`) и `coverCdx` (`14279843`, светло-зелёный с золотистым). Старые manny-книги перенесены в `givebook/manny/`.

- **Авто-стоп клипов по длительности mp3**: при обработке клипа длительность mp3 читается через `clip-duration` и переводится в тики: `ceil((seconds + 2) * 20)`. Значение пишется в `data.json` как `clipDuration` (тики) и читается `sftp-list-dirs` из начала файла. Книга клипов теперь формирует `function fmanny:tvblock/playclip_ver2s {c: <name>, dur: <ticks>}`. При кэш-хите длительность считается по `audio.mp3` из кэша. Для старых `data.json` без поля используется fallback `dur: 72000` (фактически без авто-стопа). Датапак хранит состояние на `operator`-стойке (`clip_active`, `clip_tvblock`/`clip_tvblockmid`, `clip_end`, `clip_x/y/z`), guard раз в секунду вызывает `stopclip_auto_ver2s` через SudoForce; ручной `stopclip_1s` очищает теги/скоры. `load` создаёт objectives и снимает старые состояния.

- **Панель информации**: у всех трёх вкладок задана `min-height: 5rem` (примерно заголовок + две строки), `max-height` остаётся 150px.
- **Вкладка Books (кодекс)**: третья вкладка `#books` повторяет раскладку Images/Clips. Левый список — `.txt` книги (`bookFileList`, «📚 На полку»), правый — «📚 Талмуды» с кнопками «🗑️ Очистить», бейджем «имя папки на сервере» (общая папка для всех книг; в строках правого списка папка больше не дублируется) и «Сшить / отправить Кодекс» (сборка и отправка). При добавлении txt (`BooksExport.prepareBook`) читаются теги `<AxB,file.jpg>`, `<del>`, `<tp,X Y Z,текст>`, `<clip,имя,текст>` и `<clip stop>`; для картинки считается `S = round(target/original*100)`, где `targetW/H = A/B*128+1`; если `S` вне 10–500, картинка не найдена или имена после транслита совпадают — книга блокируется. `<del>` создаёт токен `cmd_del` с текстом `удалить`, цветом `fontSpark` и командой `/images delete` (в редакторе капсула не редактируется). `<tp,X Y Z,текст>` (кавычки необязательны) и `<tp,@a30,X Y Z,текст>` создают `cmd_tp`: подпись из тега, цвет `fontTP`, команда `/tp @p X Y Z` или `/tp @a[distance=30] X Y Z` (без числа после `@a` — без `[distance=..]`; подпись редактируется). `<clip,имя,текст>` создаёт `cmd_clip`: `name` идёт в `c:`, `label` отображается в книге (редактируется отдельно), цвет `fontPlay`, команда `playclip_ver2s` с `dur` из серверного `data.json` (если клипа нет на сервере — экспорт блокируется, при `duration=0` — 72000). Старый `<clip,имя>` работает как `label=name`. `<clip stop>` создаёт `cmd_clip_stop`: текст `stop`, цвет `fontSpark`, капсула не редактируется; останавливает последний `cmd_clip` этой книги; если предыдущего клипа нет — книга блокируется. Разбор тегов идёт по общему `<...>`; неизвестные теги остаются текстом. В отображении картинки остаётся оригинальное имя (кириллица разрешена), а `file` для команды/загрузки — транслит + расширение. `AxB` из текста удаляется, имя картинки становится кликабельным (`fontCreateImg`, `/image create /<owner_path>/<папка>/<файл> <S>`). Токены — `{type:'cmd_img', id, label, file, scale, srcPath}`; цвет и команда строятся через `CmdTypes` в постобработке. Кодекс собирается из всех книг списка (`buildCodexContent`), каждая книга начинается с новой страницы; пустые строки — обычные пустые строки. Вёрстка по ширинам глифов (`mcFontWidths.js`): 114 px ширина, 14 строк по 9 px, лимит 100 страниц (по символам не режем — только пиксели и строки). Заголовок `Кодекс <папка>`, автор `дать-книга <owner_path>`, обложка `coverCdx`/`coverTP`. Экспорт (`exportCodex`): при наличии картинок — в `imgsPath/<папка>` (если картинок нет, папка изображений не создаётся). Если все команды кодекса — `<tp...>`, используется `coverTP` и функция `givebook_tp.mcfunction`, иначе `coverCdx` и `givebook_codex.mcfunction`; файл сохраняется локально в `books/`, на сервер в `<mcfunction_path>/<owner_path>/`, затем обновление диспетчеров. Заголовок всегда `Кодекс <папка на сервере>`. `createFileManager` получил `prepareItem` (валидация/подготовка элемента), `hasEdit`/`onEdit` и не навешивает экспорт при отсутствии `onCreate`.

- **Редактор кодекса (`booksEditor.js`)**: кнопка `edit` в правом списке открывает модалку с двумя страницами рядом и листанием по 2. Правка идёт прямо по страницам (`contenteditable` построчно). Команда — капсула `cmd-chip` с замочком; редактируется только `label`, команда и цвет берутся из `CmdTypes` и не меняются. `Delete/Backspace/Cut/Copy` блокируются, если выделение задевает команду; пустой `label` (меньше 1 символа) и команда шире 114 px блокируют сохранение. После правки токены проходят через `bookLayout` (перенос, страницы), каретка восстанавливается по логическому смещению; хвостовые служебные `<br>` удаляются перед расчётом. Перенос сохраняет пробел в конце строки (чтобы не сбивать смещение каретки), а при экспорте хвостовые пробелы строк обрезаются. `↑`/`↓` переходят между строками с сохранением колонки (в т.ч. через границы страниц). `Backspace` в начале строки склеивает её с предыдущей и ставит каретку на стык. Исходный `.txt` не меняется; изменения сохраняются в `item.book.tokens`.

## Важное
- `config.json` содержит пароль — не коммитить публично (в `.gitignore`)
- Имена папок на сервере — только латиница, цифры, `_`, `-`
- Коэффициент масштабирования 10-500
- На Linux диалог выбора папки (Browse) при повторном открытии может вставать под окно приложения — известная проблема Electron, обходной путь пока не найден
