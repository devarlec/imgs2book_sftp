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

  const fileBuffer = fs.readFileSync(localPath);

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('Таймаут загрузки (30 сек)'));
    }, 30000);

    sftpClient.sftp((err, sftp) => {
      if (err) {
        clearTimeout(timeout);
        return reject(err);
      }

      sftp.writeFile(remotePath, fileBuffer, (err) => {
        clearTimeout(timeout);
        sftp.end();
        if (err) {
          reject(err);
        } else {
          console.log(`✅ Загружено: ${remotePath}`);
          resolve({ success: true });
        }
      });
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

// Читает только первые байты файла и вытаскивает значение ключа "name"
// (data.json может весить сотни КБ, но нужный ключ всегда в начале файла,
// поэтому качать весь файл не нужно). При ошибке возвращает null.
function readNameFromDataJson(sftp, remotePath) {
  return new Promise((resolve) => {
    const chunkSize = 4096;

    sftp.open(remotePath, 'r', (err, handle) => {
      if (err) {
        // Файла нет / нет доступа — возвращаем null (папка без подписи)
        resolve(null);
        return;
      }

      const buffer = Buffer.alloc(chunkSize);
      sftp.read(handle, buffer, 0, chunkSize, 0, (readErr, bytesRead) => {
        sftp.close(handle, () => {});
        if (readErr) {
          resolve(null);
          return;
        }

        const chunk = buffer.slice(0, bytesRead).toString('utf8');
        // JSON обрезан, поэтому ищем подстроку, а не парсим целиком
        const match = chunk.match(/"name"\s*:\s*"([^"]*)"/);
        resolve(match ? match[1] : null);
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

          // Для каждой папки читаем начало data.json и достаём "name" (параллельно)
          const results = await Promise.all(dirs.map(async (dir) => {
            const name = await readNameFromDataJson(sftp, `${remotePath}/${dir}/data.json`);
            return {
              value: dir,
              label: name ? `${dir} — ${name}` : dir,
              name: name || null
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

function registerSftpHandlers() {
  ipcMain.handle('sftp-connect', handleSftpConnect);
  ipcMain.handle('sftp-disconnect', handleSftpDisconnect);
  ipcMain.handle('sftp-mkdir', handleSftpMkdir);
  ipcMain.handle('sftp-upload', handleSftpUpload);
  ipcMain.handle('sftp-upload-dir', handleSftpUploadDir);
  ipcMain.handle('sftp-list-dirs', handleSftpListDirs);
  ipcMain.handle('sftp-rmdir', handleSftpRmdir);
  ipcMain.handle('sftp-unlink', handleSftpUnlink);
}

module.exports = { registerSftpHandlers };
