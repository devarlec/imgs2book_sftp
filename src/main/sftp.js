// ============================================================
// sftp.js — все SFTP-операции приложения
// ============================================================
// Содержит состояние соединения (sftpClient) и IPC-хендлеры,
// связанные с сервером. Регистрируются вызовом registerSftpHandlers().

const { ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const { Client } = require('ssh2');

let sftpClient = null;

// ===================== ПОДКЛЮЧЕНИЕ =====================

function handleSftpConnect(event, config) {
  return new Promise((resolve, reject) => {
    const conn = new Client();

    conn.on('ready', () => {
      console.log('✅ SFTP подключен');
      sftpClient = conn;
      resolve({ success: true });
    });

    conn.on('error', (err) => {
      console.error('❌ SFTP ошибка:', err);
      try {
        conn.destroy();
      } catch (e) {
        console.error('Ошибка очистки соединения:', e.message);
      }

      let message = err.message;
      if (err.level === 'client-timeout') {
        message = 'Таймаут SSH-рукопожатия: сервер не отвечает. Проверьте host/port и доступность порта 22';
      } else if (err.level === 'client-socket') {
        message = 'Не удалось установить TCP-соединение. Проверьте host/port';
      }

      reject({ success: false, message: message });
    });

    conn.connect({
      host: config.host,
      port: config.port || 22,
      username: config.username,
      password: config.password,
      timeout: 15000,
      readyTimeout: 30000
    });
  });
}

// ===================== ОТКЛЮЧЕНИЕ =====================

function handleSftpDisconnect() {
  if (sftpClient) {
    sftpClient.end();
    sftpClient = null;
  }
  return { success: true };
}

// ===================== СОЗДАНИЕ ПАПКИ =====================

function handleSftpMkdir(event, remotePath) {
  return new Promise((resolve, reject) => {
    if (!sftpClient) {
      reject(new Error('Нет подключения к SFTP'));
      return;
    }

    sftpClient.sftp((err, sftp) => {
      if (err) {
        reject(err);
        return;
      }

      sftp.mkdir(remotePath, { recursive: true }, (err) => {
        sftp.end();
        if (err) {
          reject(err);
        } else {
          console.log(`✅ Папка создана: ${remotePath}`);
          resolve({ success: true });
        }
      });
    });
  });
}

// ===================== ЗАГРУЗКА ФАЙЛА =====================

function handleSftpUpload(event, localPath, remotePath) {
  if (!sftpClient) {
    throw new Error('Нет подключения к SFTP');
  }

  return new Promise((resolve, reject) => {
    sftpClient.sftp((err, sftp) => {
      if (err) return reject(err);

      const readStream = fs.createReadStream(localPath);
      const writeStream = sftp.createWriteStream(remotePath);
      let settled = false;

      const finish = (error) => {
        if (settled) return;
        settled = true;
        sftp.end();
        if (error) {
          reject(error);
        } else {
          console.log(`✅ Загружено: ${remotePath}`);
          resolve({ success: true });
        }
      };

      readStream.on('error', finish);
      writeStream.on('error', finish);
      writeStream.on('close', () => finish());
      readStream.pipe(writeStream);
    });
  });
}

// ===================== МАССОВАЯ ЗАГРУЗКА ПАПКИ =====================
// Загружает все PNG из локальной папки в удалённую (используется для тайлов
// клипа). Шлёт прогресс через событие 'clip-upload-progress'.
function handleSftpUploadDir(event, localDir, remoteDir) {
  return new Promise((resolve, reject) => {
    if (!sftpClient) {
      reject(new Error('Нет подключения к SFTP'));
      return;
    }

    sftpClient.sftp((err, sftp) => {
      if (err) {
        reject(err);
        return;
      }

      sftp.mkdir(remoteDir, { recursive: true }, (mkdirErr) => {
        if (mkdirErr) {
          sftp.end();
          reject(mkdirErr);
          return;
        }

        const files = fs.readdirSync(localDir)
          .filter(f => f.endsWith('.png'))
          .sort();
        let index = 0;
        let errors = 0;

        const next = () => {
          if (index >= files.length) {
            sftp.end();
            console.log(`📤 Папка загружена: ${remoteDir} (${files.length - errors}/${files.length})`);
            resolve({ uploaded: files.length - errors, errors, total: files.length });
            return;
          }

          const file = files[index++];
          const localFile = path.join(localDir, file);
          const remoteFile = `${remoteDir}/${file}`;

          sftp.writeFile(remoteFile, fs.readFileSync(localFile), (writeErr) => {
            if (writeErr) {
              errors++;
              console.error(`❌ Ошибка загрузки ${remoteFile}:`, writeErr.message);
            }
            // Прогресс для рендерера
            if (event.sender && !event.sender.isDestroyed()) {
              event.sender.send('clip-upload-progress', { index, total: files.length });
            }
            next();
          });
        };

        next();
      });
    });
  });
}

// ===================== СПИСОК ПАПОК =====================
// Возвращает список подпапок по заданному пути (используется на вкладке Clips
// для выбора папки на сервере из выпадающего списка).
// Каждая запись — объект { value, label }, где value — имя папки,
// а label — имя папки + значение "name" из её data.json (если есть).

// Читает только первые байты файла и вытаскивает "name" и "activate"
// (data.json может весить сотни КБ, но нужные ключи всегда в начале файла).
function readMetaFromDataJson(sftp, remotePath) {
  return new Promise((resolve) => {
    const chunkSize = 8192;

    sftp.open(remotePath, 'r', (err, handle) => {
      if (err) {
        resolve({ name: null, activate: true, duration: 0 });
        return;
      }

      const buffer = Buffer.alloc(chunkSize);
      sftp.read(handle, buffer, 0, chunkSize, 0, (readErr, bytesRead) => {
        sftp.close(handle, () => {});
        if (readErr) {
          resolve({ name: null, activate: true, duration: 0 });
          return;
        }

        const chunk = buffer.slice(0, bytesRead).toString('utf8');
        const nameMatch = chunk.match(/"name"\s*:\s*"([^"]*)"/);
        const activateMatch = chunk.match(/"activate"\s*:\s*(true|false)/);
        const durationMatch = chunk.match(/"clipDuration"\s*:\s*(\d+)/);
        resolve({
          name: nameMatch ? nameMatch[1] : null,
          activate: activateMatch ? activateMatch[1] === 'true' : true,
          duration: durationMatch ? Number(durationMatch[1]) : 0
        });
      });
    });
  });
}

function handleSftpListDirs(event, remotePath) {
  return new Promise((resolve, reject) => {
    if (!sftpClient) {
      reject(new Error('Нет подключения к SFTP'));
      return;
    }

    sftpClient.sftp((err, sftp) => {
      if (err) {
        reject(err);
        return;
      }

      sftp.readdir(remotePath, async (err, list) => {
        if (err) {
          sftp.end();
          reject(err);
          return;
        }

        try {
          // Оставляем только папки вида "1001", "1002" — ровно 4 цифры
          // (слоты клипов). Остальное ("0", "1", "110", текст) не показываем.
          const dirs = list
            .filter(entry => entry.attrs.isDirectory())
            .map(entry => entry.filename)
            .filter(name => /^\d{4}$/.test(name))
            .sort((a, b) => Number(a) - Number(b));

          // Для каждой папки читаем начало data.json: "name" и "activate"
          const results = await Promise.all(dirs.map(async (dir) => {
            const meta = await readMetaFromDataJson(sftp, `${remotePath}/${dir}/data.json`);
            return {
              value: dir,
              label: meta.name ? `${dir} — ${meta.name}` : dir,
              name: meta.name || null,
              activate: meta.activate,
              duration: meta.duration || 0
            };
          }));

          sftp.end();
          console.log(`📂 Папок в "${remotePath}": ${dirs.length}`);
          resolve(results);
        } catch (error) {
          sftp.end();
          reject(error);
        }
      });
    });
  });
}

// ===================== ПАПКИ ДАТЬ-КНИГ =====================

function handleSftpListBookFolders(event, remotePath) {
  return new Promise((resolve, reject) => {
    if (!sftpClient) {
      reject(new Error('Нет подключения к SFTP'));
      return;
    }

    sftpClient.sftp((err, sftp) => {
      if (err) {
        reject(err);
        return;
      }

      sftp.readdir(remotePath, (readErr, list) => {
        if (readErr) {
          sftp.end();
          reject(readErr);
          return;
        }

        const dirs = list
          .filter(entry => entry.attrs.isDirectory())
          .map(entry => entry.filename)
          .filter(name => /^[a-z0-9_\-]+$/.test(name))
          .sort();

        Promise.all(dirs.map(dir => new Promise((resolveDir) => {
          sftp.readdir(`${remotePath}/${dir}`, (dirErr, files) => {
            if (dirErr) {
              resolveDir({ name: dir, hasPictures: false, hasClips: false, hasTp: false, hasCodex: false });
              return;
            }
            const names = new Set(files.map(file => file.filename));
            resolveDir({
              name: dir,
              hasPictures: names.has('givebook_pictures.mcfunction'),
              hasClips: names.has('givebook_clips.mcfunction'),
              hasTp: names.has('givebook_tp.mcfunction'),
              hasCodex: names.has('givebook_codex.mcfunction')
            });
          });
        }))).then(results => {
          sftp.end();
          resolve(results);
        }).catch(error => {
          sftp.end();
          reject(error);
        });
      });
    });
  });
}

// ===================== УДАЛЕНИЕ ПАПКИ (рекурсивно) =====================
// ssh2 умеет удалять только пустые папки, поэтому обходим дерево:
// сначала удаляем файлы и подпапки (снизу вверх), затем саму папку.
function rmRemoteDirRecursive(sftp, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.readdir(remotePath, (err, list) => {
      if (err) {
        // Папки уже нет — считаем удалением успешным
        if (err.code === 2) return resolve();
        return reject(err);
      }

      if (!list || list.length === 0) {
        sftp.rmdir(remotePath, (e) => e ? reject(e) : resolve());
        return;
      }

      let pending = list.length;
      let failed = false;

      const onDone = () => {
        if (--pending === 0 && !failed) {
          sftp.rmdir(remotePath, (e) => e ? reject(e) : resolve());
        }
      };
      const onErr = () => {
        failed = true;
        onDone();
      };

      list.forEach(entry => {
        const fullPath = `${remotePath}/${entry.filename}`;
        if (entry.attrs.isDirectory()) {
          rmRemoteDirRecursive(sftp, fullPath).then(onDone, onErr);
        } else {
          sftp.unlink(fullPath, () => onDone());
        }
      });
    });
  });
}

function handleSftpRmdir(event, remotePath) {
  return new Promise((resolve, reject) => {
    if (!sftpClient) {
      reject(new Error('Нет подключения к SFTP'));
      return;
    }

    sftpClient.sftp((err, sftp) => {
      if (err) {
        reject(err);
        return;
      }

      rmRemoteDirRecursive(sftp, remotePath)
        .then(() => {
          sftp.end();
          console.log(`🗑️ Папка удалена: ${remotePath}`);
          resolve({ success: true });
        })
        .catch((e) => {
          sftp.end();
          reject(e);
        });
    });
  });
}

// ===================== ПРОВЕРКА ФАЙЛА =====================

function handleSftpStat(event, remotePath) {
  return new Promise((resolve, reject) => {
    if (!sftpClient) {
      reject(new Error('Нет подключения к SFTP'));
      return;
    }

    sftpClient.sftp((err, sftp) => {
      if (err) {
        reject(err);
        return;
      }

      sftp.stat(remotePath, (statErr, stats) => {
        sftp.end();
        if (statErr) {
          if (statErr.code === 2 || /no such file/i.test(statErr.message || '')) {
            resolve({ exists: false });
          } else {
            reject(statErr);
          }
          return;
        }
        resolve({
          exists: true,
          isDirectory: stats.isDirectory(),
          size: stats.size
        });
      });
    });
  });
}

// ===================== УДАЛЕНИЕ ФАЙЛА =====================

function handleSftpUnlink(event, remotePath) {
  return new Promise((resolve, reject) => {
    if (!sftpClient) {
      reject(new Error('Нет подключения к SFTP'));
      return;
    }

    sftpClient.sftp((err, sftp) => {
      if (err) {
        reject(err);
        return;
      }

      sftp.unlink(remotePath, (err) => {
        sftp.end();
        if (err) {
          reject(err);
        } else {
          console.log(`🗑️ Файл удалён: ${remotePath}`);
          resolve({ success: true });
        }
      });
    });
  });
}

// ===================== РЕГИСТРАЦИЯ =====================

// ===================== ACTIVATE В data.json =====================

function handleSftpSetActivate(event, remoteDir, activate) {
  return new Promise((resolve, reject) => {
    if (!sftpClient) {
      reject(new Error('Нет подключения к SFTP'));
      return;
    }

    const value = activate === true;
    const dataPath = `${remoteDir}/data.json`;

    sftpClient.sftp((err, sftp) => {
      if (err) {
        reject(err);
        return;
      }

      sftp.readFile(dataPath, (readErr, buffer) => {
        if (readErr) {
          sftp.end();
          reject(readErr);
          return;
        }

        let data;
        try {
          data = JSON.parse(buffer.toString('utf8'));
        } catch (e) {
          sftp.end();
          reject(new Error(`Некорректный data.json: ${e.message}`));
          return;
        }

        const out = { activate: value };
        for (const [key, valueItem] of Object.entries(data)) {
          if (key !== 'activate') out[key] = valueItem;
        }

        const content = Buffer.from(`${JSON.stringify(out, null, 2)}\n`, 'utf8');
        sftp.writeFile(dataPath, content, (writeErr) => {
          sftp.end();
          if (writeErr) {
            reject(writeErr);
          } else {
            console.log(`🔄 activate=${value}: ${dataPath}`);
            resolve({ success: true, activate: value });
          }
        });
      });
    });
  });
}

function registerSftpHandlers() {
  ipcMain.handle('sftp-connect', handleSftpConnect);
  ipcMain.handle('sftp-disconnect', handleSftpDisconnect);
  ipcMain.handle('sftp-mkdir', handleSftpMkdir);
  ipcMain.handle('sftp-upload', handleSftpUpload);
  ipcMain.handle('sftp-upload-dir', handleSftpUploadDir);
  ipcMain.handle('sftp-list-dirs', handleSftpListDirs);
  ipcMain.handle('sftp-list-book-folders', handleSftpListBookFolders);
  ipcMain.handle('sftp-set-activate', handleSftpSetActivate);
  ipcMain.handle('sftp-rmdir', handleSftpRmdir);
  ipcMain.handle('sftp-unlink', handleSftpUnlink);
  ipcMain.handle('sftp-stat', handleSftpStat);
}

module.exports = { registerSftpHandlers };
