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
  getAppDir: () => ipcRenderer.invoke('get-app-dir'),
  focusWindow: () => ipcRenderer.invoke('focus-window'),

  sftpConnect: (config) => ipcRenderer.invoke('sftp-connect', config),
  sftpMkdir: (path) => ipcRenderer.invoke('sftp-mkdir', path),
  sftpUpload: (local, remote) => ipcRenderer.invoke('sftp-upload', local, remote),
  sftpUploadDir: (localDir, remoteDir) => ipcRenderer.invoke('sftp-upload-dir', localDir, remoteDir),
  sftpListDirs: (path) => ipcRenderer.invoke('sftp-list-dirs', path),
  sftpRmdir: (path) => ipcRenderer.invoke('sftp-rmdir', path),
  sftpUnlink: (path) => ipcRenderer.invoke('sftp-unlink', path),
  sftpDisconnect: () => ipcRenderer.invoke('sftp-disconnect'),
  saveMcFunction: (content, fileName) => ipcRenderer.invoke('save-mcfunction', content, fileName),

  // Обработка клипов
  clipProcess: (inputPath) => ipcRenderer.invoke('clip-process', inputPath),
  clipDuration: (inputPath) => ipcRenderer.invoke('clip-duration', inputPath),
  clipFingerprint: (filePath) => ipcRenderer.invoke('clip-fingerprint', filePath),
  clipCacheExists: (cachePath) => ipcRenderer.invoke('clip-cache-exists', cachePath),
  clipZip: (opts) => ipcRenderer.invoke('clip-zip', opts),
  clipUnzip: (zipPath) => ipcRenderer.invoke('clip-unzip', zipPath),
  clipCleanup: (workDir) => ipcRenderer.invoke('clip-cleanup', workDir),
  clipWriteFile: (filePath, content) => ipcRenderer.invoke('clip-write-file', filePath, content),
  // Подписка на прогресс загрузки тайлов (возвращает функцию отписки)
  onClipUploadProgress: (cb) => {
    const listener = (e, data) => cb(data);
    ipcRenderer.on('clip-upload-progress', listener);
    return () => ipcRenderer.removeListener('clip-upload-progress', listener);
  }
});