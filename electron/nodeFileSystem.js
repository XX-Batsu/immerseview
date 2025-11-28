import path from 'path';
import { promises as fs } from 'fs';

const TAG_FILE_NAME = '.immerse_tags.json';
const SUPPORTED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'ico', 'svg']);

const isHidden = (name) => name.startsWith('.');

export async function scanDirectoryPath(dirPath, parentId = '') {
  const basename = path.basename(dirPath);
  const dirId = parentId ? `${parentId}/${basename}` : basename;

  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const children = [];

  for (const entry of entries) {
    if (isHidden(entry.name)) continue;

    if (entry.isDirectory()) {
      const subDir = await scanDirectoryPath(path.join(dirPath, entry.name), dirId);
      children.push(subDir);
    } else if (entry.isFile()) {
      const ext = entry.name.split('.').pop()?.toLowerCase();
      if (ext && SUPPORTED_EXTENSIONS.has(ext)) {
        children.push({
          id: `${dirId}/${entry.name}`,
          name: entry.name,
          kind: 'file',
          path: path.join(dirPath, entry.name),
          parentId: dirId
        });
      }
    }
  }

  children.sort((a, b) => {
    if (a.kind === b.kind) return a.name.localeCompare(b.name);
    return a.kind === 'directory' ? -1 : 1;
  });

  return {
    id: dirId,
    name: basename,
    kind: 'directory',
    path: dirPath,
    parentId: parentId || undefined,
    children
  };
}

export async function loadFolderTagsByPath(dirPath) {
  try {
    const file = await fs.readFile(path.join(dirPath, TAG_FILE_NAME), 'utf-8');
    return JSON.parse(file);
  } catch {
    return {};
  }
}

export async function saveFolderTagsByPath(dirPath, tags) {
  const filePath = path.join(dirPath, TAG_FILE_NAME);
  await fs.writeFile(filePath, JSON.stringify(tags, null, 2), 'utf-8');
}

