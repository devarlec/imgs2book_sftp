const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Основные функции
  readDirectory: (path) => ipcRenderer.invoke('read-directory', path),
  browseFolder: (title) => ipcRenderer.invoke('browse-folder', title),
  renameItem: (oldPath, newName) => ipcRenderer.invoke('rename-item', oldPath, newName),
  deleteItem: (path) => ipcRenderer.invoke('delete-item', path),
  createFolder: (parentPath, folderName) => ipcRenderer.invoke('create-folder', parentPath, folderName),
  getImageDimensions: (filePath) => ipcRenderer.invoke('get-image-dimensions', filePath),
  getConfig: () => ipcRenderer.invoke('get-config'),
  getSftpConfig: () => ipcRenderer.invoke('get-sftp-config'),
  readFileInfo: (filePath) => ipcRenderer.invoke('read-file-info', filePath),
  readTextFile: (filePath) => ipcRenderer.invoke('read-text-file', filePath),
  writeTextFile: (filePath, content) => ipcRenderer.invoke('write-text-file', filePath, content),
  saveDialogFunction: (content, fileName) => ipcRenderer.invoke('save-dialog-function', content, fileName),
  saveScenarioFunction: (content, fileName) => ipcRenderer.invoke('save-scenario-function', content, fileName),
  saveGeneratedFunction: (subdir, fileName, content) => ipcRenderer.invoke('save-generated-function', subdir, fileName, content),
  getAppDir: () => ipcRenderer.invoke('get-app-dir'),
  focusWindow: () => ipcRenderer.invoke('focus-window'),

  sftpConnect: (config) => ipcRenderer.invoke('sftp-connect', config),
  sftpMkdir: (path) => ipcRenderer.invoke('sftp-mkdir', path),
  sftpUpload: (local, remote) => ipcRenderer.invoke('sftp-upload', local, remote),
  sftpUploadDir: (localDir, remoteDir) => ipcRenderer.invoke('sftp-upload-dir', localDir, remoteDir),
  sftpListDirs: (path) => ipcRenderer.invoke('sftp-list-dirs', path),
  sftpListBookFolders: (path) => ipcRenderer.invoke('sftp-list-book-folders', path),
  sftpSetActivate: (dir, activate) => ipcRenderer.invoke('sftp-set-activate', dir, activate),
  sftpRmdir: (path) => ipcRenderer.invoke('sftp-rmdir', path),
  sftpUnlink: (path) => ipcRenderer.invoke('sftp-unlink', path),
  sftpStat: (path) => ipcRenderer.invoke('sftp-stat', path),
  sftpDisconnect: () => ipcRenderer.invoke('sftp-disconnect'),
  saveMcFunction: (content, fileName) => ipcRenderer.invoke('save-mcfunction', content, fileName),

  // Обработка клипов
  clipProcess: (inputPath, fps) => ipcRenderer.invoke('clip-process', inputPath, fps),
  clipDuration: (inputPath) => ipcRenderer.invoke('clip-duration', inputPath),
  clipFingerprint: (filePath) => ipcRenderer.invoke('clip-fingerprint', filePath),
  clipCacheExists: (cachePath) => ipcRenderer.invoke('clip-cache-exists', cachePath),
  clipZip: (opts) => ipcRenderer.invoke('clip-zip', opts),
  clipUnzip: (zipPath) => ipcRenderer.invoke('clip-unzip', zipPath),
  clipBuildFrames: (opts) => ipcRenderer.invoke('clip-build-frames', opts),
  clipCleanup: (workDir) => ipcRenderer.invoke('clip-cleanup', workDir),
  clipWriteFile: (filePath, content) => ipcRenderer.invoke('clip-write-file', filePath, content),
  // Подписка на прогресс загрузки тайлов (возвращает функцию отписки)
  onClipUploadProgress: (cb) => {
    const listener = (e, data) => cb(data);
    ipcRenderer.on('clip-upload-progress', listener);
    return () => ipcRenderer.removeListener('clip-upload-progress', listener);
  }
});