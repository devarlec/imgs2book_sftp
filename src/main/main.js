const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const sizeOf = require('image-size');

const { registerSftpHandlers } = require('./sftp');
const { registerClipHandlers } = require('./clip');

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

// ===================== ФОКУС ОКНА =====================
// Windows: после нативных alert/confirm и диалога выбора папки Chromium
// теряет фокус ввода в DOM (electron#20821): DOM-фокус есть, а клавиатура
// не доходит до полей, пока окно не свернуть/развернуть. Обычный focus()
// не помогает — окно уже считается активным, поэтому сначала blur(),
// и только потом focus().
function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.blur();
  mainWindow.focus();
  if (!mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.focus();
  }
}

// ===================== СОЗДАНИЕ ОКНА =====================

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 700,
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

// ===================== КОНФИГ =====================

ipcMain.handle('get-config', () => {
  return getConfig();
});

ipcMain.handle('get-sftp-config', () => {
  const config = getConfig();
  return config?.sftp || null;
});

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

ipcMain.handle('browse-folder', async (event, title) => {
  const options = {
    title: title || 'ВЫБОР ПАПКИ!',
    properties: ['openDirectory']
  };
  // На Windows диалог должен быть дочерним к окну, иначе после закрытия
  // окно теряет фокус ввода. На Linux с родителем диалог уезжает под окно,
  // поэтому там вызов без родителя (как было).
  const result = (process.platform === 'win32' && mainWindow && !mainWindow.isDestroyed())
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  focusMainWindow();
  if (result.canceled) return null;
  return toPosixPath(result.filePaths[0]);
});

// Возврат фокуса окну после нативных alert/confirm (см. focusMainWindow)
ipcMain.handle('focus-window', () => {
  focusMainWindow();
  return true;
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

// ===================== СОХРАНИТЬ =====================

ipcMain.handle('read-text-file', (event, filePath) => {
  return fs.readFileSync(filePath, 'utf8');
});

ipcMain.handle('write-text-file', (event, filePath, content) => {
  fs.writeFileSync(filePath, content, 'utf8');
  return true;
});

ipcMain.handle('save-dialog-function', (event, content, fileName) => {
  const dialogsDir = path.join(appDir, 'dialogs');
  if (!fs.existsSync(dialogsDir)) {
    fs.mkdirSync(dialogsDir, { recursive: true });
  }
  const filePath = path.join(dialogsDir, path.basename(fileName));
  fs.writeFileSync(filePath, content, 'utf8');
  return filePath;
});

ipcMain.handle('save-scenario-function', (event, content, fileName) => {
  const scenariosDir = path.join(appDir, 'dialogs', 'mcfunction');
  if (!fs.existsSync(scenariosDir)) {
    fs.mkdirSync(scenariosDir, { recursive: true });
  }
  const filePath = path.join(scenariosDir, path.basename(fileName));
  fs.writeFileSync(filePath, content, 'utf8');
  return filePath;
});

ipcMain.handle('save-generated-function', (event, subdir, fileName, content) => {
  const base = path.resolve(appDir, 'dialogs', 'generated');
  const dir = path.resolve(base, subdir || '');
  if (!dir.startsWith(base + path.sep) && dir !== base) {
    throw new Error('Некорректная папка для сгенерированного файла');
  }
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, path.basename(fileName));
  fs.writeFileSync(filePath, content, 'utf8');
  return filePath;
});

ipcMain.handle('save-mcfunction', (event, content, fileName) => {
  const booksDir = path.join(appDir, 'books');
  if (!fs.existsSync(booksDir)) {
    fs.mkdirSync(booksDir, { recursive: true });
  }
  // По умолчанию книга картинок; для клипов передаём имя файла
  const filePath = path.join(booksDir, fileName || 'givebook_pictures.mcfunction');
  fs.writeFileSync(filePath, content, 'utf8');
  console.log(`✅ mcfunction сохранён: ${filePath}`);
  return filePath;
});

// ===================== ЗАПУСК =====================

registerSftpHandlers();
registerClipHandlers();

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});