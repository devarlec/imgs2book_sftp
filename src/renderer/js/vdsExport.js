// ============================================================
// vdsExport.js — подготовка клипов (вкладка Clips)
// ============================================================
// Кнопка «Приготовить для сервера» обрабатывает все клипы из книги по очереди
// (вариант Б): каждому назначается свободный слот 1001..1000+maxClips.
// Для каждого клипа:
//   1. транслит имени -> name;
//   2. проверка zip-кэша (mtime+размер исходника) — если готов, пропускаем;
//   3. ffmpeg -> тайлы + mp3 (IPC clip-process);
//   4. сборка data.json (порт Java-класса);
//   5. frames.zip + frames.bin (IPC clip-build-frames, framesBuilder.js);
//   6. загрузка frames.bin + data.json в clipPath/<слот>, mp3 в clipsAudioPath;
//   7. создание zip-кэша в <appDir>/clips (frames.zip + frames.bin + mp3).

// UUID, который всегда должен попадать в hasAccess новых клипов.
const DEFAULT_ACCESS_UUIDS = ['08b82bf0-752c-4ad0-82da-50c5fa6bfaeb'];

window.VdsExport = {

  // ===================== ТРАНСЛИТЕРАЦИЯ =====================
  // Кириллица -> латиница в нижнем регистре, ь/ъ -> j,
  // латиница и цифры остаются, пробелы и незнакомые символы -> подчёркивание.
  // (Имя пойдёт в data.json, поэтому должно быть безопасным.)
  transliterate(text) {
    const map = {
      'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e',
      'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
      'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
      'ф': 'f', 'х': 'h', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sch',
      'ъ': 'j', 'ы': 'y', 'ь': 'j', 'э': 'e', 'ю': 'yu', 'я': 'ya',
      'А': 'a', 'Б': 'b', 'В': 'v', 'Г': 'g', 'Д': 'd', 'Е': 'e', 'Ё': 'e',
      'Ж': 'zh', 'З': 'z', 'И': 'i', 'Й': 'y', 'К': 'k', 'Л': 'l', 'М': 'm',
      'Н': 'n', 'О': 'o', 'П': 'p', 'Р': 'r', 'С': 's', 'Т': 't', 'У': 'u',
      'Ф': 'f', 'Х': 'h', 'Ц': 'ts', 'Ч': 'ch', 'Ш': 'sh', 'Щ': 'sch',
      'Ъ': 'j', 'Ы': 'y', 'Ь': 'j', 'Э': 'e', 'Ю': 'yu', 'Я': 'ya'
    };
    return String(text)
      .split('')
      .map(ch => {
        if (map[ch] !== undefined) return map[ch];
        if (/^[a-zA-Z0-9]$/.test(ch)) return ch; // латиницу и цифры оставляем
        return '_'; // пробелы и незнакомые символы
      })
      .join('')
      .toLowerCase()
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  },

  // Имя клипа: имя файла без расширения, транслитерированное
  clipNameFromPath(filePath) {
    const base = (filePath.split('/').pop() || 'clip').replace(/\.[^.]+$/, '');
    return this.transliterate(base);
  },

  // ===================== СБОРКА data.json =====================
  // Порт Java-класса: 4 карты (mapid, +1, +2, +3), каждая со своим набором
  // тайлов с шагом 4, каждый кадр повторяется repeatFrame раз.
  buildDataJson({ name, index, mapId, finalIndex, repeatFrame, owner, hasAccess, clipDuration = 0 }) {
    const accessIds = [...new Set([...(hasAccess || []), ...DEFAULT_ACCESS_UUIDS])];
    const accessEntries = accessIds
      .map(id => `    "${id}": "ALL"`)
      .join(',\n');
    const hasAccessJson = accessEntries ? `{\n${accessEntries}\n  }` : '{}';

    let out = `{\n` +
      `  "type": "com.loohp.imageframe.objectholders.URLAnimatedImageMap",\n` +
      `  "index": ${index},\n` +
      `  "name": "${name}",\n` +
      `  "activate": true,\n` +
      `  "url": "none",\n` +
      `  "width": 2,\n` +
      `  "height": 2,\n` +
      `  "ditheringType": "nearest-color",\n` +
      `  "creator": "${owner}",\n` +
      `  "pausedAt": -1,\n` +
      `  "tickOffset": 0,\n` +
      `  "hasAccess": ${hasAccessJson},\n` +
      `  "creationTime": 1741113178258,\n` +
      `  "clipDuration": ${clipDuration},\n` +
      `  "mapdata": [\n` +
      `    {\n` +
      `      "mapid": ${mapId},\n` +
      `      "images": [\n`;

    // 4 карты: тайлы i = q, q+4, q+8, ... с повтором repeatFrame
    for (let q = 0; q < 4; q++) {
      const lastI = finalIndex - (3 - q);
      for (let i = q; i <= lastI; i += 4) {
        for (let j = 1; j <= repeatFrame; j++) {
          const fileName = String(i).padStart(4, '0') + '.png';
          const isLast = (i === lastI) && (j === repeatFrame);
          out += `        "${fileName}"${isLast ? '' : ','}\n`;
        }
      }
      if (q < 3) {
        out += `      ],\n` +
               `      "markers": []\n` +
               `    },\n` +
               `    {\n` +
               `      "mapid": ${mapId + q + 1},\n` +
               `      "images": [\n`;
      }
    }

    out += `      ],\n` +
           `      "markers": []\n` +
           `    }\n` +
           `  ]\n` +
           `}\n`;
    return out;
  },

  // ===================== НАЗНАЧЕНИЕ СЛОТОВ =====================
  // Возвращает массив слотов (число или null) для каждого клипа.
  // Клип, у которого уже есть slot, сохраняет его.
  // Если пользователь выбрал папку на сервере (preferredSlot) — первый клип
  // без слота идёт именно туда, остальные — по первым свободным слотам.
  async assignSlots(clips, setStatus, preferredSlot) {
    const existing = await fetchServerFolders(setStatus) || [];
    const used = new Set(existing.map(item => item.value));

    const maxClips = Number((await window.electronAPI.getSftpConfig())?.maxClips || 0);
    const maxClip = 1000 + maxClips;

    const slots = [];
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      if (clip.slot) {
        used.add(clip.slot);
        slots.push(clip.slot);
        continue;
      }
      let free = null;
      if (i === 0 && preferredSlot) {
        // Выбранная пользователем папка (может уже существовать — обновляем её)
        free = String(preferredSlot);
      } else {
        for (let n = 1001; n <= maxClip; n++) {
          if (!used.has(String(n))) {
            free = String(n);
            break;
          }
        }
      }
      if (free) used.add(free);
      slots.push(free);
    }
    return slots;
  },

  // ===================== ПОДГОТОВКА КЛИПОВ =====================
  // clips — массив { path, slot? }; setStatus — вывод статуса в инфо-панель;
  // serverFolder — выбранная пользователем папка на сервере (может быть null);
  // onUploaded(path) — вызывается после успешной загрузки клипа (удаление из списка).
  async prepareClips(clips, { setStatus, serverFolder, onUploaded }) {
    if (!clips || clips.length === 0) {
      alert('📭 Книга пуста');
      return;
    }

    const sftpConfig = await window.electronAPI.getSftpConfig();
    if (!sftpConfig || !sftpConfig.clipPath) {
      setStatus('❌ SFTP настройки не загружены (config.json)', false);
      return;
    }
    const appDir = await window.electronAPI.getAppDir();
    const cacheDir = appDir + '/clips';

    const fullConfig = await window.electronAPI.getConfig();
    const clipsBook = fullConfig?.clipsBook || {};
    const owner = clipsBook.owner || '';
    const hasAccess = Array.isArray(clipsBook.has_access) ? clipsBook.has_access : [];

    const slots = await this.assignSlots(clips, setStatus, serverFolder);

    // Работаем по копии, а загруженные клипы удаляем из реального списка
    const toProcess = [...clips];
    let ok = 0;
    let fail = 0;
    let limitReached = false;

    for (let idx = 0; idx < toProcess.length; idx++) {
      const clip = toProcess[idx];
      const slot = slots[idx];
      const name = this.clipNameFromPath(clip.path);
      const fps = clip.fps === 5 ? 5 : 2.5;
      const repeatFrame = fps === 5 ? 4 : 8;

      if (!slot) {
        setStatus(`⚠️ ${name}: нет свободного слота`, false);
        limitReached = true;
        continue;
      }

      setStatus(`🎬 [${idx + 1}/${toProcess.length}] ${name} → слот ${slot} (${fps} к/с)`, true);

      try {
        // --- Кэш: если уже обработан для этого исходника — распаковываем и отправляем ---
        const fp = await window.electronAPI.clipFingerprint(clip.path);
        const zipPath = `${cacheDir}/${name}_${fp.size}-${fp.mtimeMs}_fps${fps}.zip`;
        const cached = await window.electronAPI.clipCacheExists(zipPath);
        if (cached) {
          setStatus(`♻️ ${name}: кэш найден, распаковка...`, true);
          const unzip = await window.electronAPI.clipUnzip(zipPath);

          const files = await window.electronAPI.readDirectory(unzip.workDir);
          const hasAudio = files.some(f => f.name.endsWith('.mp3'));
          const expectedFrames = unzip.tilesCount > 0 ? (unzip.tilesCount / 4) * repeatFrame : 0;
          const hasNewCache = unzip.framesInfo &&
            unzip.framesInfo.tiles === 4 &&
            unzip.framesInfo.frames === expectedFrames &&
            unzip.framesInfo.dither === 0 &&
            unzip.tilesCount > 0 &&
            unzip.tilesCount % 4 === 0;

          if (hasNewCache) {
            let audioSeconds = 0;
            if (hasAudio) {
              try {
                const info = await window.electronAPI.clipDuration(`${unzip.workDir}/audio.mp3`);
                audioSeconds = info?.seconds || 0;
              } catch (e) {
                console.warn('Не удалось определить длительность mp3 из кэша:', e.message);
              }
            }
            const durationTicks = audioSeconds > 0 ? Math.ceil((audioSeconds + 2) * 20) : 0;

            const dataJson = this.buildDataJson({
              name,
              index: Number(slot),
              mapId: Number(slot) * 10,
              finalIndex: unzip.tilesCount - 1,
              repeatFrame,
              owner,
              hasAccess,
              clipDuration: durationTicks
            });

            const proc = {
              workDir: unzip.workDir,
              framesZipPath: unzip.framesZipPath,
              framesBinPath: unzip.framesBinPath,
              mp3Path: unzip.workDir + '/audio.mp3',
              hasAudio
            };
            setStatus(`📤 ${name}: отправка из кэша...`, true);
            const uploadOk = await this.uploadToServer(clip, proc, dataJson, name, slot, sftpConfig, setStatus);
            await window.electronAPI.clipCleanup(unzip.workDir);
            if (!uploadOk) {
              fail++;
              continue;
            }

            clip.slot = slot;
            ok++;
            setStatus(`✅ ${name}: отправлено из кэша (слот ${slot})`, true);
            if (onUploaded) onUploaded(clip.path);
            continue;
          }

          await window.electronAPI.clipCleanup(unzip.workDir);
          setStatus(`♻️ ${name}: старый кэш, пересобираю...`, true);
        }

        // --- Обработка ffmpeg ---
        setStatus(`⚙️ ${name}: обработка ffmpeg...`, true);
        const proc = await window.electronAPI.clipProcess(clip.path, fps);

        let audioSeconds = 0;
        if (proc.hasAudio) {
          const info = await window.electronAPI.clipDuration(proc.mp3Path);
          audioSeconds = info?.seconds || 0;
        }
        const durationTicks = audioSeconds > 0 ? Math.ceil((audioSeconds + 2) * 20) : 0;

        // --- data.json ---
        const dataJson = this.buildDataJson({
          name,
          index: Number(slot),
          mapId: Number(slot) * 10,
          finalIndex: proc.tilesCount - 1,
          repeatFrame,
          owner,
          hasAccess,
          clipDuration: durationTicks
        });

        // --- frames.zip + frames.bin ---
        setStatus(`🧩 ${name}: сборка frames.zip/frames.bin...`, true);
        const built = await window.electronAPI.clipBuildFrames({
          framesDir: proc.framesDir,
          dataJson,
          outDir: proc.workDir
        });
        const binMb = (built.bin.size / 1048576).toFixed(1);
        const zipMb = (built.zip.size / 1048576).toFixed(1);
        setStatus(`🧩 ${name}: frames.bin ${binMb} МБ, frames.zip ${zipMb} МБ`, true);

        // --- Загрузка на сервер ---
        setStatus(`📤 ${name}: загрузка на сервер...`, true);
        const uploadProc = {
          workDir: proc.workDir,
          framesZipPath: built.framesZipPath,
          framesBinPath: built.framesBinPath,
          mp3Path: proc.hasAudio ? proc.mp3Path : null,
          hasAudio: proc.hasAudio
        };
        const uploadOk = await this.uploadToServer(clip, uploadProc, dataJson, name, slot, sftpConfig, setStatus);
        if (!uploadOk) {
          await window.electronAPI.clipCleanup(proc.workDir);
          fail++;
          continue;
        }

        // --- Zip-кэш ---
        setStatus(`💾 ${name}: создание кэша...`, true);
        await window.electronAPI.clipZip({
          files: [built.framesZipPath, built.framesBinPath, proc.hasAudio ? proc.mp3Path : null],
          zipPath
        });

        // --- Очистка временной рабочей папки ---
        await window.electronAPI.clipCleanup(proc.workDir);

        clip.slot = slot;
        ok++;
        setStatus(`✅ ${name}: готово (слот ${slot})`, true);
        // Загруженный клип убираем из списка
        if (onUploaded) onUploaded(clip.path);
      } catch (error) {
        console.error('Ошибка обработки клипа:', error);
        setStatus(`❌ ${name}: ${error.message}`, false);
        fail++;
      }
    }

    if (limitReached) {
      setStatus('❌ Достигнут лимит слотов. Удалите клипы на сервере, чтобы освободить слоты', false);
    } else {
      setStatus(`🏁 Готово: ${ok} ок, ${fail} ошибок`, true);
    }

    // Дать-книга клипов создаётся по факту отправки, даже если часть не ушла
    await this.generateAndSendClipsBook(setStatus);
  },

  // ===================== ДАТЬ-КНИГА КЛИПОВ =====================
  // Строится из клипов, которые есть на сервере (читаем "name" из data.json).
  // Слоты без data.json пропускаются.

  generateClipsMcFunction(clips, fullConfig) {
    const cover = fullConfig.color.coverClips;
    const font = fullConfig.color.fontCmd;
    const activate = fullConfig.color.fontActivate || 'dark_green';
    const spark = fullConfig.color.fontSpark;
    const author = `дать-книга ${window.BookDispatch.ownerPath(fullConfig)}`;
    const clipsPerPage = 3; // на странице до 3 клипов, дальше — новая страница

    const pages = [];
    for (let i = 0; i < clips.length; i += clipsPerPage) {
      const chunk = clips.slice(i, i + clipsPerPage);

      // Формат клипа: строка с именем (латиницей) + перенос,
      // затем строка с командами play / stop
      const extra = [];
      chunk.forEach((clip, index) => {
        const name = clip.name;
        const dur = Number(clip.duration) > 0 ? Number(clip.duration) : 72000;
        extra.push({
          // Перенос строки и до, и после имени — литеральные \\n (как в книге картинок),
          // иначе парсер команды ругается на \n, а клипы сливаются в одну строку
          text: `\\n\\n${name}\\n`,
          color: font
        });
        extra.push({
          text: 'play',
          color: activate,
          clickEvent: {
            action: "run_command",
            value: `/execute as @p at @e[type=armor_stand,limit=1,sort=nearest,tag=operator,distance=..10] run function fmanny:tvblock/playclip_ver2s {c: ${name}, dur: ${dur}}`
          }
        });
        extra.push({
          text: ' - stop',
          color: spark,
          clickEvent: {
            action: "run_command",
            value: `/execute as @p at @e[type=armor_stand,limit=1,sort=nearest,tag=operator,distance=..10] run function fmanny:tvblock/stopclip_1s {c: ${name}}`
          }
        });
      });

      pages.push(`'{"text":"","extra":${JSON.stringify(extra)}}'`);
    }

    return `give @p minecraft:written_book[dyed_color=${cover}, written_book_content={title:"play clips",author:"${author}",pages:[${pages.join(',')}]}] 1`;
  },

  // Читает список клипов с сервера, генерирует дать-книгу, сохраняет локально
  // и отправляет в mcfunction_path.
  async generateAndSendClipsBook(setStatus) {
    const fullConfig = await window.electronAPI.getConfig();
    if (!fullConfig || !fullConfig.color) {
      setStatus('❌ Нет настроек цветов (config.json)', false);
      return;
    }

    const serverClips = await fetchServerFolders(setStatus) || [];
    const withName = serverClips.filter(c => c.name);
    if (withName.length === 0) {
      setStatus('⚠️ На сервере нет клипов с data.json — книга не создана', false);
      return;
    }

    const content = this.generateClipsMcFunction(withName, fullConfig);
    const localPath = await window.electronAPI.saveMcFunction(content, 'givebook_clips.mcfunction');
    const bookFolder = window.BookDispatch.bookFolder(fullConfig);

    const ok = await runWithSftp(async (cfg) => {
      if (!cfg.mcfunction_path) throw new Error('Нет mcfunction_path в конфиге');
      const remoteDir = `${cfg.mcfunction_path}/${bookFolder}`;
      await window.electronAPI.sftpMkdir(remoteDir);
      await window.electronAPI.sftpUpload(localPath, `${remoteDir}/givebook_clips.mcfunction`);
      await window.BookDispatch.updateDispatchers(cfg, fullConfig, setStatus);
      return true;
    }, setStatus);

    if (ok) {
      setStatus(`✅ Дать-книга клипов отправлена (${withName.length} клипов)`, true);
    }
  },

  // Загрузка frames.bin + data.json в слот и mp3 в clipsAudioPath
  async uploadToServer(clip, proc, dataJson, name, slot, sftpConfig, setStatus) {
    const dataJsonPath = `${proc.workDir}/data.json`;
    await window.electronAPI.clipWriteFile(dataJsonPath, dataJson);

    return await runWithSftp(async (cfg) => {
      const remoteDir = `${cfg.clipPath}/${slot}`;
      await window.electronAPI.sftpMkdir(remoteDir);

      setStatus(`📤 ${name}: frames.bin...`, true);
      await window.electronAPI.sftpUpload(proc.framesBinPath, `${remoteDir}/frames.bin`);

      setStatus(`📤 ${name}: data.json...`, true);
      await window.electronAPI.sftpUpload(dataJsonPath, `${remoteDir}/data.json`);

      if (proc.hasAudio && cfg.clipsAudioPath) {
        setStatus(`📤 ${name}: mp3...`, true);
        await window.electronAPI.sftpUpload(proc.mp3Path, `${cfg.clipsAudioPath}/${name}.mp3`);
      }
      return true;
    }, setStatus);
  }
};
