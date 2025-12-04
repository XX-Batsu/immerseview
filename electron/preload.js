const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  setFullscreen: (value) => ipcRenderer.invoke('set-fullscreen', value),
  isFullscreen: () => ipcRenderer.invoke('is-fullscreen'),
  onFullscreenChanged: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('fullscreen-changed', handler);
    return () => ipcRenderer.removeListener('fullscreen-changed', handler);
  }
  ,
  saveAppState: (state) => ipcRenderer.invoke('save-app-state', state),
  loadAppState: () => ipcRenderer.invoke('load-app-state')
  ,
  pickDirectory: () => ipcRenderer.invoke('pick-directory'),
  scanDirectoryPath: (dirPath) => ipcRenderer.invoke('scan-directory-path', dirPath),
  loadFolderTagsByPath: (dirPath) => ipcRenderer.invoke('load-folder-tags-path', dirPath),
  saveFolderTagsByPath: (dirPath, tags) => ipcRenderer.invoke('save-folder-tags-path', dirPath, tags),
  getWindowBounds: () => ipcRenderer.invoke('get-window-bounds'),
  setWindowBounds: (bounds) => ipcRenderer.invoke('set-window-bounds', bounds),
  moveFileToTrash: (filePath) => ipcRenderer.invoke('move-file-to-trash', filePath),
  moveFolderToTrash: (folderPath) => ipcRenderer.invoke('move-folder-to-trash', folderPath),
  deleteFolderPermanently: (folderPath) => ipcRenderer.invoke('delete-folder-permanently', folderPath),
  loadGlobalTags: () => ipcRenderer.invoke('load-global-tags'),
  saveGlobalTags: (tags) => ipcRenderer.invoke('save-global-tags', tags),
  loadGlobalTagsData: () => ipcRenderer.invoke('load-global-tags-data'),
  saveGlobalTagsData: (data) => ipcRenderer.invoke('save-global-tags-data', data)
});

