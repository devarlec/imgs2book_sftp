// ============================================================
// bookExport.js — экспорт книги: SFTP + mcfunction
// ============================================================

window.BookExport = {
  generateMcFunction(folderName, items, sftpConfig, fullConfig) {
    const itemsPerPage = 7;
    const pages = [];
    const basePath = sftpConfig.basePath;
    const pluginPath = sftpConfig.pluginPath;
    const coverColor = fullConfig.color.cover;
    const fontColor = fullConfig.color.font;

    for (let i = 0; i < items.length; i += itemsPerPage) {
      const chunk = items.slice(i, i + itemsPerPage);
      pages.push(chunk);
    }

    const pagesJson = pages.map((chunk, pageIndex) => {
      const extra = chunk.map((item, index) => {
        const fileName = item.path.split(/[/\\]/).pop();
        const isLast = (index === chunk.length - 1);
        const text = isLast ? fileName : fileName + '\\n';

        // 🔥 ФОРМИРУЕМ ПОЛНЫЙ ПУТЬ
        const fullPath = `${pluginPath}/${folderName}/${fileName}`;
        let command = `/image create ${fullPath}`;

        if (item.coefficient) {
          command += ` ${item.coefficient}`;
        }

        return {
          text: text,
          color: fontColor,
          clickEvent: {
            action: "run_command",
            value: command
          }
        };
      });

      // ✅ ЕСЛИ ЭТО ПОСЛЕДНЯЯ СТРАНИЦА — ДОБАВЛЯЕМ КНОПКУ "УДАЛИТЬ"
      if (pageIndex === pages.length - 1) {
        extra.push({
          text: "\\nУдалить",
          color: "red",
          clickEvent: {
            action: "run_command",
            value: "/image delete"
          }
        });
      }

      return `'{"text":"","extra":${JSON.stringify(extra)}}'`;
    });

    return `give @p minecraft:written_book[dyed_color=${coverColor}, written_book_content={title:"${folderName}",author:"Jedi Marry",pages:[${pagesJson.join(',')}]}] 1`;
  },

  async uploadImages(folderName, items, sftpConfig, onStatus) {
    const basePath = sftpConfig.basePath;
    const remoteFolder = `${basePath}/${folderName}`;

    await window.electronAPI.sftpMkdir(remoteFolder);

    let successCount = 0;
    let errorCount = 0;

    for (const item of items) {
      const fileName = item.path.split(/[/\\]/).pop();
      const remotePath = `${remoteFolder}/${fileName}`;

      try {
        await window.electronAPI.sftpUpload(item.path, remotePath);
        successCount++;
        if (onStatus) {
          onStatus(`✅ Загружен: ${fileName} (${successCount}/${items.length})`);
        }
      } catch (error) {
        console.error(`❌ Ошибка загрузки ${fileName}:`, error.message);
        errorCount++;
        if (onStatus) {
          onStatus(`❌ Ошибка: ${fileName}`, false);
        }
      }
    }

    console.log(`📊 Загружено: ${successCount}, ошибок: ${errorCount}`);
  },

  async uploadMcFunction(content, sftpConfig) {
    const remotePath = `${sftpConfig.mcfunction_path}/givebook_pictures.mcfunction`;

    const localPath = await window.electronAPI.saveMcFunction(content);
    console.log(`✅ mcfunction сохранён локально: ${localPath}`);

    try {
      await window.electronAPI.sftpUpload(localPath, remotePath);
      console.log(`✅ mcfunction отправлен: ${remotePath}`);
    } catch (error) {
      console.error(`❌ Ошибка отправки mcfunction:`, error);
    }
  },

  async exportBook(folderName, items, sftpConfig, fullConfig, onStatus) {
    if (!items || items.length === 0) {
      throw new Error('Книга пуста');
    }
    if (!folderName) {
      throw new Error('Папка на сервере не указана');
    }
    if (!sftpConfig || !sftpConfig.host) {
      throw new Error('SFTP настройки не загружены');
    }

    if (onStatus) onStatus('📝 Генерация mcfunction...');
    const content = this.generateMcFunction(folderName, items, sftpConfig, fullConfig);

    const localPath = await window.electronAPI.saveMcFunction(content);
    console.log(`✅ mcfunction сохранён локально: ${localPath}`);

    if (onStatus) onStatus('🔄 Подключение к SFTP...');
    const connectResult = await window.electronAPI.sftpConnect(sftpConfig);
    if (!connectResult.success) {
      if (onStatus) onStatus('❌ SFTP не подключен', false);
      return {
        success: false,
        localPath: localPath,
        error: `SFTP ошибка: ${connectResult.message}`
      };
    }

    try {
      if (onStatus) onStatus('📤 Загрузка изображений...');
      await this.uploadImages(folderName, items, sftpConfig, onStatus);

      if (onStatus) onStatus('📤 Отправка mcfunction...');
      await this.uploadMcFunction(content, sftpConfig);

      if (onStatus) onStatus('🎉 Готово!', true);
      return { success: true, localPath: localPath };
    } catch (error) {
      console.error('❌ Ошибка при отправке на SFTP:', error.message);
      if (onStatus) onStatus(`❌ Ошибка: ${error.message}`, false);
      return {
        success: false,
        localPath: localPath,
        error: error.message
      };
    } finally {
      await window.electronAPI.sftpDisconnect();
      console.log('🔌 Отключено');
    }
  }
};