import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { promises as fsPromises } from 'fs';
import zlib from 'zlib';
import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import { scanDirectoryPath, loadFolderTagsByPath, saveFolderTagsByPath } from './nodeFileSystem.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://127.0.0.1:5173';
const isDevelopment = process.env.NODE_ENV === 'development';
const STATE_FILE_NAME = 'playback-state.bin';
const GLOBAL_TAGS_FILE_NAME = 'global-tags.bin';

const getStateFilePath = () => {
  const userDataDir = app.getPath('userData');
  return path.join(userDataDir, STATE_FILE_NAME);
};

const getGlobalTagsFilePath = () => {
  const userDataDir = app.getPath('userData');
  return path.join(userDataDir, GLOBAL_TAGS_FILE_NAME);
};

let mainWindow;

// single-instance locking mechanism
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  // if another instance is already running, exit this one
  app.quit();
} else {
  // when a second instance starts, focus the existing window
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      mainWindow.show();
    }
  });
}

const createMainWindow = async (bounds) => {
  const defaultBounds = { width: 1280, height: 720, x: undefined, y: undefined };
  const windowBounds = bounds || defaultBounds;
  
  mainWindow = new BrowserWindow({
    width: windowBounds.width || 1280,
    height: windowBounds.height || 720,
    x: windowBounds.x,
    y: windowBounds.y,
    show: false,
    fullscreenable: true,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    }
  });

  // set a timeout fallback to guarantee the window is shown
  let windowShown = false;
  let timeoutId = null;
  
  const showWindow = () => {
    if (!windowShown && mainWindow && !mainWindow.isDestroyed()) {
      windowShown = true;
      // clean up the timeout timer
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      mainWindow.show();
      // keep the window within the visible screen area
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      }
    }
  };

  // timeout fallback: if the window hasn't been shown 5 seconds later, force it
  timeoutId = setTimeout(() => {
    if (!windowShown) {
      console.warn('Window did not show within timeout, forcing show');
      showWindow();
    }
  }, 5000);

  // primary display mechanism: ready-to-show event
  mainWindow.once('ready-to-show', () => {
    showWindow();
  });

  // fallback show mechanism: when the page finishes loading
  mainWindow.webContents.once('did-finish-load', () => {
    // if ready-to-show doesn't fire, show the window after the page finishes loading
    setTimeout(() => {
      if (!windowShown) {
        console.warn('ready-to-show event did not fire, showing window after did-finish-load');
        showWindow();
      }
    }, 100);
  });

  try {
    if (isDevelopment) {
      await mainWindow.loadURL(devServerUrl);
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    } else {
      await mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }
  } catch (error) {
    console.error('Failed to load window content:', error);
    // show the window even if loading fails
    showWindow();
  }

  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.send('fullscreen-changed', true);
  });

  mainWindow.on('leave-full-screen', () => {
    mainWindow?.webContents.send('fullscreen-changed', false);
  });

  mainWindow.on('close', () => {
    mainWindow = null;
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
};

ipcMain.handle('toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const nextState = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(nextState);
  return nextState;
});

ipcMain.handle('set-fullscreen', (_event, value) => {
  if (!mainWindow) return false;
  const nextState = Boolean(value);
  mainWindow.setFullScreen(nextState);
  return nextState;
});

ipcMain.handle('is-fullscreen', () => {
  return mainWindow?.isFullScreen() ?? false;
});

ipcMain.handle('save-app-state', async (_event, state) => {
  try {
    const payload = JSON.stringify({ version: 1, state });
    const compressed = zlib.deflateSync(payload);
    await fsPromises.writeFile(getStateFilePath(), compressed);
    return true;
  } catch (e) {
    console.error('Failed to save app state', e);
    return false;
  }
});

ipcMain.handle('load-app-state', async () => {
  try {
    const filePath = getStateFilePath();
    await fsPromises.access(filePath, fs.constants.R_OK);
    const compressed = await fsPromises.readFile(filePath);
    const raw = zlib.inflateSync(compressed);
    const parsed = JSON.parse(raw.toString('utf-8'));
    return parsed?.state ?? null;
  } catch {
    return null;
  }
});

ipcMain.handle('pick-directory', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory', 'multiSelections']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths;
});

ipcMain.handle('scan-directory-path', async (_event, dirPath) => {
  try {
    return await scanDirectoryPath(dirPath);
  } catch (e) {
    console.error('Failed to scan directory path', e);
    return null;
  }
});

ipcMain.handle('load-folder-tags-path', async (_event, dirPath) => {
  try {
    return await loadFolderTagsByPath(dirPath);
  } catch (e) {
    console.error('Failed to load tags', e);
    return {};
  }
});

ipcMain.handle('save-folder-tags-path', async (_event, dirPath, tags) => {
  try {
    await saveFolderTagsByPath(dirPath, tags);
    return true;
  } catch (e) {
    console.error('Failed to save tags', e);
    return false;
  }
});

ipcMain.handle('get-window-bounds', () => {
  if (!mainWindow) return null;
  const bounds = mainWindow.getBounds();
  return {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height
  };
});

ipcMain.handle('set-window-bounds', (_event, bounds) => {
  if (!mainWindow) return false;
  try {
    mainWindow.setBounds(bounds);
    return true;
  } catch (e) {
    console.error('Failed to set window bounds', e);
    return false;
  }
});

ipcMain.handle('move-file-to-trash', async (_event, filePath) => {
  try {
    // use Electron's shell.trashItem to move the file to the trash
    await shell.trashItem(filePath);
    return true;
  } catch (e) {
    console.error('Failed to move file to trash', e);
    return false;
  }
});

ipcMain.handle('move-folder-to-trash', async (_event, folderPath) => {
  try {
    // use Electron's shell.trashItem to move the folder to the trash
    await shell.trashItem(folderPath);
    return true;
  } catch (e) {
    console.error('Failed to move folder to trash', e);
    return false;
  }
});

ipcMain.handle('delete-folder-permanently', async (_event, folderPath) => {
  try {
    // permanently delete the folder (recursively)
    await fsPromises.rm(folderPath, { recursive: true, force: true });
    return true;
  } catch (e) {
    console.error('Failed to delete folder permanently', e);
    return false;
  }
});

ipcMain.handle('load-global-tags', async () => {
  try {
    const filePath = getGlobalTagsFilePath();
    await fsPromises.access(filePath, fs.constants.R_OK);
    const compressed = await fsPromises.readFile(filePath);
    const raw = zlib.inflateSync(compressed);
    const parsed = JSON.parse(raw.toString('utf-8'));
    
    // backward compatibility: if it's the legacy format (just a tags array), return it
    if (parsed?.tags && Array.isArray(parsed.tags) && !parsed.equivalenceGroups) {
      return parsed.tags;
    }
    
    // new format: return the list of primary display tags
    if (parsed?.equivalenceGroups && Array.isArray(parsed.equivalenceGroups)) {
      return parsed.equivalenceGroups.map(group => group.idendifyTag);
    }
    
    return [];
  } catch {
    return [];
  }
});

ipcMain.handle('load-global-tags-data', async () => {
  try {
    const filePath = getGlobalTagsFilePath();
    await fsPromises.access(filePath, fs.constants.R_OK);
    const compressed = await fsPromises.readFile(filePath);
    const raw = zlib.inflateSync(compressed);
    const parsed = JSON.parse(raw.toString('utf-8'));
    
    // if it's the legacy format, migrate to the new format
    if (parsed?.tags && Array.isArray(parsed.tags) && !parsed.equivalenceGroups) {
      // each tag forms its own group
      const equivalenceGroups = parsed.tags.map(tag => ({
        idendifyTag: tag,
        tagGroup: [tag]
      }));
      const tagToGroupMap = {};
      parsed.tags.forEach(tag => {
        tagToGroupMap[tag] = tag;
      });
      return {
        version: 2,
        tags: [...parsed.tags],
        equivalenceGroups,
        tagToGroupMap
      };
    }
    
    // new format
    if (parsed?.version === 2 && parsed?.equivalenceGroups) {
      return parsed;
    }
    
    return null;
  } catch {
    return null;
  }
});

ipcMain.handle('save-global-tags', async (_event, tags) => {
  try {
    // backward compatibility: if a string[] is passed in, convert it to the new format
    if (Array.isArray(tags)) {
      // each tag forms its own group
      const equivalenceGroups = tags.map(tag => ({
        idendifyTag: tag,
        tagGroup: [tag]
      }));
      const tagToGroupMap = {};
      tags.forEach(tag => {
        tagToGroupMap[tag] = tag;
      });
      const data = {
        version: 2,
        tags: [...tags],
        equivalenceGroups,
        tagToGroupMap
      };
      const payload = JSON.stringify(data);
      const compressed = zlib.deflateSync(payload);
      await fsPromises.writeFile(getGlobalTagsFilePath(), compressed);
      return true;
    }
    return false;
  } catch (e) {
    console.error('Failed to save global tags', e);
    return false;
  }
});

ipcMain.handle('save-global-tags-data', async (_event, data) => {
  try {
    if (data && data.version === 2 && data.equivalenceGroups) {
      const payload = JSON.stringify(data);
      const compressed = zlib.deflateSync(payload);
      await fsPromises.writeFile(getGlobalTagsFilePath(), compressed);
      return true;
    }
    return false;
  } catch (e) {
    console.error('Failed to save global tags data', e);
    return false;
  }
});

app.whenReady().then(async () => {
  // load the saved window position and size
  let savedBounds = null;
  try {
    const filePath = getStateFilePath();
    await fsPromises.access(filePath, fs.constants.R_OK);
    const compressed = await fsPromises.readFile(filePath);
    const raw = zlib.inflateSync(compressed);
    const parsed = JSON.parse(raw.toString('utf-8'));
    if (parsed?.state?.windowBounds) {
      savedBounds = parsed.state.windowBounds;
    }
  } catch {
    // ignore the error and fall back to defaults
  }
  
  await createMainWindow(savedBounds);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

