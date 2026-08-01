const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Основные функции
  readDirectory: (path) => ipcRenderer.invoke('read-directory', path),
  browseFolder: () => ipcRenderer.invoke('browse-folder'),
  renameItem: (oldPath, newName) => ipcRenderer.invoke('rename-item', oldPath, newName),
  deleteItem: (path) => ipcRenderer.invoke('delete-item', path),
  createFolder: (parentPath, folderName) => ipcRenderer.invoke('create-folder', parentPath, folderName),
  getImageDimensions: (filePath) => ipcRenderer.invoke('get-image-dimensions', filePath),
  getConfig: () => ipcRenderer.invoke('get-config'),
  getSftpConfig: () => ipcRenderer.invoke('get-sftp-config'),
  readFileInfo: (filePath) => ipcRenderer.invoke('read-file-info', filePath),
  getAppDir: () => ipcRenderer.invoke('get-app-dir'),

  sftpConnect: (config) => ipcRenderer.invoke('sftp-connect', config),
  sftpMkdir: (path) => ipcRenderer.invoke('sftp-mkdir', path),
  sftpUpload: (local, remote) => ipcRenderer.invoke('sftp-upload', local, remote),
  sftpListDirs: (path) => ipcRenderer.invoke('sftp-list-dirs', path),
  sftpRmdir: (path) => ipcRenderer.invoke('sftp-rmdir', path),
  sftpDisconnect: () => ipcRenderer.invoke('sftp-disconnect'),
  saveMcFunction: (content) => ipcRenderer.invoke('save-mcfunction', content),
  getSftpConfig: () => ipcRenderer.invoke('get-sftp-config')
});