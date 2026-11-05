window.BookDispatch = {
  ownerPath(fullConfig) {
    const raw = String(fullConfig?.owner_path || '');
    return raw.replace(/^\/+|\/+$/g, '');
  },

  bookFolder(fullConfig) {
    const raw = String(fullConfig?.owner_path || '');
    const folder = raw.replace(/^\/+|\/+$/g, '').toLowerCase();
    if (!folder || !/^[a-z0-9_\-]+$/.test(folder)) {
      throw new Error(`Некорректный owner_path: "${raw}"`);
    }
    return folder;
  },

  functionPrefix(mcfunctionPath) {
    const normalized = String(mcfunctionPath || '').replace(/\\/g, '/');
    const match = normalized.match(/\/data\/([^/]+)\/function\/(.+)$/);
    return match ? `${match[1]}:${match[2].replace(/^\/+|\/+$/g, '')}` : 'fmanny:givebook';
  },

  buildContent(kind, folders, mcfunctionPath) {
    const prefix = this.functionPrefix(mcfunctionPath);
    const flags = {
      pictures: 'hasPictures',
      clips: 'hasClips',
      tp: 'hasTp',
      codex: 'hasCodex'
    };
    const flag = flags[kind];
    if (!flag) {
      throw new Error(`Неизвестный тип книги: ${kind}`);
    }

    const lines = [];
    for (const folder of folders) {
      if (folder[flag]) {
        lines.push(`execute as @s if entity @s[name="${folder.name}"] run function ${prefix}/${folder.name}/givebook_${kind}`);
      }
    }

    return lines.length ? `${lines.join('\n')}\n` : '# no books\n';
  },

  heroFolders(allFolders, fullConfig) {
    const rawHeroes = Array.isArray(fullConfig?.heroes)
      ? fullConfig.heroes
          .map(name => String(name || '').replace(/^\/+|\/+$/g, '').trim())
          .filter(Boolean)
      : [];

    const names = [];
    const seen = new Set();
    const add = (name) => {
      const key = String(name).toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        names.push(key);
      }
    };

    const owner = this.bookFolder(fullConfig);
    if (owner) add(owner);
    for (const hero of rawHeroes) add(hero);

    const byName = new Map(allFolders.map(folder => [folder.name.toLowerCase(), folder]));
    return names.map(name => byName.get(name)).filter(Boolean);
  },

  async updateDispatchers(sftpConfig, fullConfig, setStatus) {
    if (!sftpConfig?.mcfunction_path) {
      throw new Error('Нет mcfunction_path в конфиге');
    }
    if (fullConfig?.dispatch !== true) {
      if (setStatus) setStatus('ℹ️ Диспетчеры не обновляются (dispatch выключен)', true);
      return;
    }
    if (setStatus) setStatus('🔄 Обновление общих дать-книг...', true);

    const allFolders = await window.electronAPI.sftpListBookFolders(sftpConfig.mcfunction_path);
    const folders = this.heroFolders(allFolders, fullConfig);

    for (const kind of ['pictures', 'clips', 'tp', 'codex']) {
      const content = this.buildContent(kind, folders, sftpConfig.mcfunction_path);
      const localPath = await window.electronAPI.saveMcFunction(content, `dispatch_${kind}.mcfunction`);
      await window.electronAPI.sftpUpload(localPath, `${sftpConfig.mcfunction_path}/givebook_${kind}.mcfunction`);
    }

    if (setStatus) setStatus('✅ Общие дать-книги обновлены', true);
  }
};
