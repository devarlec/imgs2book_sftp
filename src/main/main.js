const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const sizeOf = require('image-size');

function toPosixPath(p) {
  return p.replace(/\\/g, '/');
}

function getAppDir() {
  return process.env.PORTABLE_EXECUTABLE_DIR
    || (app.isPackaged && path.dirname(app.getPath('exe')))
    || path.join(__dirname, '../..');
}

const appDir = toPosixPath(getAppDir());
const configPath = path.join(appDir, 'config.json');
const { Client } = require('ssh2');

let sftpClient = null;
let mainWindow = null;

// ===================== ОБРАБОТКА ОШИБОК =====================

process.on('uncaughtException', (error) => {
  console.error('❌ Ошибка:', error);
  app.quit();
});

process.on('unhandledRejection', (error) => {
  console.error('❌ Ошибка Promise:', error);
  app.quit();
});

// ===================== СОЗДАНИЕ ОКНА =====================

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 600,
    height: 500,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  // Закрыть приложение при краше
  mainWindow.webContents.on('crashed', () => {
    app.quit();
  });
  mainWindow.webContents.on('render-process-gone', () => {
    app.quit();
  });

  Menu.setApplicationMenu(null); // убираем меню
}

function getConfig() {
  try {
    const data = fs.readFileSync(configPath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Ошибка чтения config.json:', error.message);
    return null;
  }
}

// 📁 Папка, где находится приложение
ipcMain.handle('get-app-dir', () => appDir);

// ===================== IPC ОБРАБОТЧИКИ =====================

// 🔧 Информация о файле
ipcMain.handle('read-file-info', (event, filePath) => {
  try {
    const stats = fs.statSync(filePath);
    return {
      name: path.basename(filePath),
      path: toPosixPath(filePath),
      size: stats.size,
      isDirectory: stats.isDirectory()
    };
  } catch (error) {
    throw new Error(`Не удалось прочитать файл: ${error.message}`);
  }
});

ipcMain.handle('read-directory', (event, dirPath) => {
  try {
    const items = fs.readdirSync(dirPath);
    const result = items.map(item => {
      const fullPath = path.join(dirPath, item);
      const stats = fs.statSync(fullPath);
      return {
        name: item,
        path: toPosixPath(fullPath),
        isDirectory: stats.isDirectory(),
        size: stats.size,
        modified: stats.mtime
      };
    });
    return result.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });
  } catch (error) {
    throw new Error(`Не удалось прочитать папку: ${error.message}`);
  }
});

ipcMain.handle('browse-folder', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory']
  });
  if (result.canceled) return null;
  return toPosixPath(result.filePaths[0]);
});

ipcMain.handle('rename-item', (event, oldPath, newName) => {
  const dir = path.dirname(oldPath);
  const newPath = path.join(dir, newName);
  fs.renameSync(oldPath, newPath);
  return toPosixPath(newPath);
});

ipcMain.handle('delete-item', (event, itemPath) => {
  const stats = fs.statSync(itemPath);
  if (stats.isDirectory()) {
    fs.rmdirSync(itemPath, { recursive: true });
  } else {
    fs.unlinkSync(itemPath);
  }
  return true;
});

ipcMain.handle('create-folder', (event, parentPath, folderName) => {
  const newPath = path.join(parentPath, folderName);
  fs.mkdirSync(newPath);
  return toPosixPath(newPath);
});

ipcMain.handle('get-image-dimensions', async (event, filePath) => {
  try {
    console.log('main.js: get-image-dimensions вызван для:', filePath);
    if (!fs.existsSync(filePath)) {
      console.error('Файл не существует:', filePath);
      return null;
    }
    const dimensions = sizeOf(filePath);
    console.log('main.js: размеры получены:', dimensions);
    return {
      width: dimensions.width,
      height: dimensions.height,
      a: Math.floor(dimensions.width / 128),
      b: Math.floor(dimensions.height / 128)
    };
  } catch (error) {
    console.error('main.js: ошибка получения размеров:', error.message);
    return null;
  }
});

// ===================== SFTP =====================
ipcMain.handle('get-config', () => {
  return getConfig();
});

ipcMain.handle('get-sftp-config', () => {
  const config = getConfig();
  return config?.sftp || null;
});

ipcMain.handle('sftp-connect', async (event, config) => {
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
});

ipcMain.handle('sftp-mkdir', async (event, remotePath) => {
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
});

ipcMain.handle('sftp-upload', async (event, localPath, remotePath) => {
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
});

// ===================== ДОБАВЛЕН sftp-disconnect =====================
ipcMain.handle('sftp-disconnect', async () => {
  if (sftpClient) {
    sftpClient.end();
    sftpClient = null;
  }
  return { success: true };
});

// ===================== СОХРАНИТЬ =====================

ipcMain.handle('save-mcfunction', (event, content) => {
  const booksDir = path.join(appDir, 'books');
  if (!fs.existsSync(booksDir)) {
    fs.mkdirSync(booksDir, { recursive: true });
  }
  const filePath = path.join(booksDir, 'givebook_pictures.mcfunction');
  fs.writeFileSync(filePath, content, 'utf8');
  console.log(`✅ mcfunction сохранён: ${filePath}`);
  return filePath;
});

// ===================== ЗАПУСК =====================

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});