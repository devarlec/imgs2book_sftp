window.BooksExport = {
  _cmdCounter: 0,

  transliterate(text) {
    if (window.VdsExport && typeof window.VdsExport.transliterate === 'function') {
      return window.VdsExport.transliterate(text);
    }
    return String(text).toLowerCase();
  },

  nextCmdId() {
    this._cmdCounter += 1;
    return `cmd_${this._cmdCounter}`;
  },

  formatFile(fileName) {
    const clean = String(fileName).trim();
    const extMatch = clean.match(/\.([^.]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    const base = clean.replace(/\.[^.]+$/, '').replace(/[\r\n\t]+/g, ' ') || 'image';
    const label = base;
    const latin = this.transliterate(base) || 'image';
    return {
      label,
      file: ext ? `${latin}.${ext}` : latin
    };
  },

  computeScale(width, height, a, b) {
    const targetW = a * 128 + 1;
    const targetH = b * 128 + 1;
    const rw = targetW / width;
    const rh = targetH / height;
    const ratio = (rw >= 1 && rh >= 1) ? Math.max(rw, rh) : Math.min(rw, rh);
    return Math.round(ratio * 100);
  },

  async prepareBook(txtPath, nameNoExt) {
    const rawText = String(await window.electronAPI.readTextFile(txtPath)).replace(/\r\n?/g, '\n');
    const dir = txtPath.replace(/[^/]*$/, '');
    const tagRe = /<[^>]*>/g;
    const tokens = [];
    const images = [];
    const errors = [];
    let lastIndex = 0;
    let lastClipName = null;
    let lastClipv = null;
    let match;

    while ((match = tagRe.exec(rawText)) !== null) {
      const before = rawText.slice(lastIndex, match.index);
      if (before) tokens.push({ type: 'text', text: before });
      lastIndex = tagRe.lastIndex;

      const tag = match[0];
      const inner = tag.slice(1, -1).trim();
      const lower = inner.toLowerCase();

      if (lower === 'del') {
        tokens.push({
          type: 'cmd_del',
          id: this.nextCmdId(),
          label: 'удалить'
        });
        continue;
      }

      if (/^clip\s+stop$/.test(lower)) {
        if (!lastClipName) {
          errors.push('<clip stop> без предыдущего <clip,...>');
          continue;
        }
        tokens.push({
          type: 'cmd_clip_stop',
          id: this.nextCmdId(),
          label: 'stop',
          name: lastClipName
        });
        continue;
      }

      if (/^clipv\s+stop$/i.test(inner)) {
        if (!lastClipv) {
          errors.push('<clipv stop> без предыдущего <clipv,...>');
          continue;
        }
        tokens.push({
          type: 'cmd_clipv_stop',
          id: this.nextCmdId(),
          label: 'stop',
          name: lastClipv.name,
          coords: lastClipv.coords
        });
        continue;
      }

      if (/^clipv\s*,/i.test(inner)) {
        const clipv = inner.match(/^clipv\s*,\s*([^,]+?)\s*,\s*([^,]+?)\s*,\s*([\s\S]+)$/i);
        if (!clipv) {
          errors.push(`некорректный тег ${tag}`);
          continue;
        }
        const coords = clipv[1].trim();
        const clipName = clipv[2].trim();
        let clipText = clipv[3].trim();
        if (clipText.startsWith('"') && clipText.endsWith('"')) {
          clipText = clipText.slice(1, -1).trim();
        }
        if (!/^-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?$/.test(coords)) {
          errors.push(`<clipv>: некорректные координаты «${coords}»`);
          continue;
        }
        if (!clipName) {
          errors.push('<clipv>: пустое имя клипа');
          continue;
        }
        if (!clipText) {
          errors.push('<clipv>: пустой текст');
          continue;
        }
        if (window.BookLayout.textWidth(clipText) > window.BookLayout.PAGE_WIDTH) {
          errors.push(`<clipv>: текст «${clipText}» шире строки книги`);
          continue;
        }
        tokens.push({
          type: 'cmd_clipv',
          id: this.nextCmdId(),
          name: clipName,
          coords,
          label: clipText
        });
        lastClipv = { name: clipName, coords };
        continue;
      }

      if (/^clip\s*,/i.test(inner)) {
        let clipName = '';
        let clipText = '';
        const two = inner.match(/^clip\s*,\s*([^,]+?)\s*,\s*([\s\S]+)$/i);
        if (two) {
          clipName = two[1].trim();
          clipText = two[2].trim();
        } else {
          const one = inner.match(/^clip\s*,\s*([\s\S]+)$/i);
          if (one) {
            clipName = one[1].trim();
            clipText = clipName;
          }
        }
        if (!clipName) {
          errors.push('пустое имя клипа');
          continue;
        }
        if (!clipText) {
          errors.push('<clip>: пустой текст');
          continue;
        }
        if (window.BookLayout.textWidth(clipText) > window.BookLayout.PAGE_WIDTH) {
          errors.push(`<clip>: текст «${clipText}» шире строки книги`);
          continue;
        }
        tokens.push({
          type: 'cmd_clip',
          id: this.nextCmdId(),
          name: clipName,
          label: clipText
        });
        lastClipName = clipName;
        continue;
      }

      if (/^tp\s*,/i.test(inner)) {
        const newTp = inner.match(/^tp\s*,\s*(@[pares]\d*)\s*,\s*([^,]+?)\s*,\s*([\s\S]+)$/i);
        let coords = '';
        let label = '';
        let target = null;

        if (newTp) {
          const selectorRaw = newTp[1];
          const selector = selectorRaw.match(/^@([pares])(\d+)?$/i);
          if (!selector) {
            errors.push(`<tp>: некорректный селектор «${selectorRaw}»`);
            continue;
          }
          target = `@${selector[1].toLowerCase()}${selector[2] ? `[distance=${selector[2]}]` : ''}`;
          coords = newTp[2].trim();
          label = newTp[3].trim();
        } else {
          const oldTp = inner.match(/^tp\s*,\s*([^,]+?)\s*,\s*([\s\S]+)$/i);
          if (!oldTp) {
            errors.push(`некорректный тег ${tag}`);
            continue;
          }
          coords = oldTp[1].trim();
          label = oldTp[2].trim();
        }

        if (label.startsWith('"') && label.endsWith('"')) {
          label = label.slice(1, -1).trim();
        }

        if (!/^-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?$/.test(coords)) {
          errors.push(`<tp>: некорректные координаты «${coords}»`);
          continue;
        }
        if (!label) {
          errors.push('<tp>: пустой текст');
          continue;
        }
        if (window.BookLayout.textWidth(label) > window.BookLayout.PAGE_WIDTH) {
          errors.push(`<tp>: текст «${label}» шире строки книги`);
          continue;
        }
        const token = {
          type: 'cmd_tp',
          id: this.nextCmdId(),
          label,
          coords
        };
        if (target) token.target = target;
        tokens.push(token);
        continue;
      }

      const imageMatch = inner.match(/^(\d+)\s*x\s*(\d+)\s*,\s*([\s\S]+)$/);
      if (imageMatch) {
        const a = parseInt(imageMatch[1], 10);
        const b = parseInt(imageMatch[2], 10);
        const fileName = imageMatch[3].trim();

        if (!fileName) {
          errors.push(`пустое имя файла в теге <${a}x${b},>`);
          continue;
        }

        const srcPath = dir + fileName;
        let dims = null;
        try {
          dims = await window.electronAPI.getImageDimensions(srcPath);
        } catch (e) {
          dims = null;
        }

        if (!dims || !dims.width || !dims.height) {
          errors.push(`${fileName}: файл не найден или не изображение`);
          continue;
        }

        const scale = this.computeScale(dims.width, dims.height, a, b);
        if (scale < 10 || scale > 500) {
          errors.push(`${fileName}: коэффициент ${scale} вне диапазона 10–500`);
          continue;
        }

        const formatted = this.formatFile(fileName);
        if (window.BookLayout.textWidth(formatted.label) > window.BookLayout.PAGE_WIDTH) {
          errors.push(`${fileName}: имя шире строки книги`);
          continue;
        }
        const image = {
          type: 'cmd_img',
          id: this.nextCmdId(),
          original: fileName,
          label: formatted.label,
          file: formatted.file,
          srcPath,
          scale,
          a,
          b,
          width: dims.width,
          height: dims.height
        };
        images.push(image);
        tokens.push(image);
        continue;
      }

      tokens.push({ type: 'text', text: tag });
    }

    const rest = rawText.slice(lastIndex);
    if (rest) tokens.push({ type: 'text', text: rest });

    if (errors.length > 0) {
      throw new Error(errors.join('; '));
    }
    if (tokens.every(token => token.type === 'text')) {
      throw new Error('нет тегов команд');
    }

    const byFile = new Map();
    for (const image of images) {
      if (byFile.has(image.file) && byFile.get(image.file) !== image.srcPath) {
        throw new Error(`разные файлы дают одинаковое имя после транслита: ${image.file}`);
      }
      byFile.set(image.file, image.srcPath);
    }

    return {
      book: {
        title: nameNoExt,
        rawText,
        tokens,
        images
      }
    };
  },

  lineToExtra(line, options) {
    const extra = [];
    let text = '';

    const flushText = () => {
      if (text) {
        extra.push({ text, color: options.colors.fontCmd });
        text = '';
      }
    };

    for (const atom of line) {
      if (atom.type === 'text' || atom.type === 'space') {
        text += atom.ch;
        continue;
      }
      if (atom.type === 'cmd') {
        flushText();
        const definition = window.CmdTypes[atom.token.type];
        if (!definition) {
          throw new Error(`Неизвестный тип команды: ${atom.token.type}`);
        }
        extra.push({
          text: atom.token.label,
          color: options.colors[definition.colorKey] || 'dark_green',
          clickEvent: {
            action: 'run_command',
            value: definition.buildCommand(atom.token, {
              owner: options.owner,
              serverFolder: options.serverFolder,
              clipDurations: options.clipDurations
            })
          }
        });
      }
    }

    flushText();
    return extra;
  },

  pagesToJson(pages, options) {
    return pages.map(page => {
      const extra = [];
      page.forEach((line, index) => {
        extra.push(...this.lineToExtra(window.BookLayout.trimTrailingSpaces(line), options));
        if (index < page.length - 1) {
          extra.push({ text: '\\n', color: options.colors.fontCmd });
        }
      });
      return `'{"text":"","extra":${JSON.stringify(extra)}}'`;
    });
  },

  isOnlyTp(bookItems) {
    const commands = [];
    for (const item of bookItems) {
      for (const token of item.book.tokens) {
        if (token.type !== 'text') commands.push(token);
      }
    }
    return commands.length > 0 && commands.every(token => token.type === 'cmd_tp');
  },

  buildCodexContent(bookItems, serverFolder, fullConfig, clipDurations = new Map()) {
    const ownerPath = window.BookDispatch.ownerPath(fullConfig);
    const ownerFolder = window.BookDispatch.bookFolder(fullConfig);

    const options = {
      owner: ownerFolder,
      serverFolder,
      colors: fullConfig.color,
      clipDurations
    };

    const pages = window.BookLayout.buildPages(bookItems);
    const pagesJson = this.pagesToJson(pages, options);
    const title = `Кодекс ${serverFolder}`;
    const author = `дать-книга ${ownerPath}`;

    const cover = this.isOnlyTp(bookItems)
      ? (fullConfig.color.coverTP || fullConfig.color.coverCdx)
      : fullConfig.color.coverCdx;

    return `give @p minecraft:written_book[dyed_color=${cover}, written_book_content={title:"${title}",author:"${author}",pages:[${pagesJson.join(',')}]}] 1`;
  },

  async exportCodex(bookItems, { serverFolder, setStatus }) {
    if (!bookItems || bookItems.length === 0) {
      alert('📭 Список пуст');
      return;
    }
    if (!serverFolder) {
      alert('❌ Укажите папку на сервере');
      return;
    }

    const fullConfig = await window.electronAPI.getConfig();
    const sftpConfig = fullConfig?.sftp;
    if (!sftpConfig?.host) {
      setStatus('❌ SFTP настройки не загружены (config.json)', false);
      return;
    }
    if (!fullConfig?.color) {
      setStatus('❌ Нет настроек цветов (config.json)', false);
      return;
    }

    let ownerFolder;
    try {
      ownerFolder = window.BookDispatch.bookFolder(fullConfig);
    } catch (error) {
      setStatus(`❌ ${error.message}`, false);
      return;
    }

    const images = new Map();
    for (const item of bookItems) {
      for (const image of item.book.images) {
        images.set(image.file, image);
      }
    }

    const clipNames = new Set();
    for (const item of bookItems) {
      for (const token of item.book.tokens) {
        if (token.type === 'cmd_clip' || token.type === 'cmd_clipv') clipNames.add(token.name);
      }
    }

    const onlyTp = this.isOnlyTp(bookItems);
    const fileName = onlyTp ? 'givebook_tp.mcfunction' : 'givebook_codex.mcfunction';

    const result = await runWithSftp(async (cfg) => {
      const clipDurations = new Map();

      if (clipNames.size > 0) {
        if (!cfg.clipPath) {
          throw new Error('Нет clipPath в конфиге');
        }
        setStatus('📂 Проверка клипов на сервере...', true);
        const clips = await window.electronAPI.sftpListDirs(cfg.clipPath);
        const byName = new Map((clips || []).filter(clip => clip.name).map(clip => [clip.name, clip]));
        const missing = [];
        for (const name of clipNames) {
          const clip = byName.get(name);
          if (!clip) {
            missing.push(name);
            continue;
          }
          clipDurations.set(name, Number(clip.duration) > 0 ? Number(clip.duration) : 72000);
        }
        if (missing.length > 0) {
          throw new Error(`клипы не найдены на сервере: ${missing.join(', ')}`);
        }
      }

      setStatus(onlyTp ? '📝 Генерация tp-книги...' : '📝 Генерация кодекса...', true);
      const content = this.buildCodexContent(bookItems, serverFolder, fullConfig, clipDurations);
      const localPath = await window.electronAPI.saveMcFunction(content, fileName);

      if (images.size > 0) {
        const remoteImgDir = `${cfg.imgsPath}/${serverFolder}`;
        await window.electronAPI.sftpMkdir(remoteImgDir);

        let index = 0;
        for (const image of images.values()) {
          index++;
          setStatus(`📤 ${image.file} (${index}/${images.size})`, true);
          await window.electronAPI.sftpUpload(image.srcPath, `${remoteImgDir}/${image.file}`);
        }
      } else {
        setStatus('ℹ️ В кодексе нет картинок — папка изображений не создаётся', true);
      }

      const remoteDir = `${cfg.mcfunction_path}/${ownerFolder}`;
      await window.electronAPI.sftpMkdir(remoteDir);
      await window.electronAPI.sftpUpload(localPath, `${remoteDir}/${fileName}`);

      await window.BookDispatch.updateDispatchers(cfg, fullConfig, setStatus);
      return true;
    }, setStatus);

    if (result) {
      setStatus(onlyTp
        ? `✅ tp-книга "${serverFolder}" отправлена`
        : `✅ Кодекс "${serverFolder}" отправлен`, true);
    }
  }
};
