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

/**
 * Load folder tags.
 * Supports both the new format (FolderTags with Tag[]) and the legacy format for backward compatibility.
 */
export async function loadFolderTagsByPath(dirPath) {
  try {
    const file = await fs.readFile(path.join(dirPath, TAG_FILE_NAME), 'utf-8');
    const data = JSON.parse(file);
    
    // check whether this is the new format (FolderTags with Tag[])
    if (data && typeof data === 'object' && Array.isArray(data.tags)) {
      // check whether this is an array of Tag objects (new format)
      if (data.tags.length > 0 && typeof data.tags[0] === 'object' && 'label' in data.tags[0]) {
        return { tags: data.tags };
      }
      // legacy format: string[], convert to Tag[]
      return { 
        tags: data.tags.map(label => ({ label: label }))
      };
    }
    
    // older legacy format: collect tags from every file, merge-dedup, and use as the path's tags
    if (data && typeof data === 'object') {
      const allTags = new Set();
      for (const tags of Object.values(data)) {
        if (Array.isArray(tags)) {
          tags.forEach((tag) => allTags.add(tag));
        }
      }
      return { 
        tags: Array.from(allTags)
          .map(label => ({ label: label }))
          .sort((a, b) => a.label.localeCompare(b.label))
      };
    }
    
    return { tags: [] };
  } catch {
    return { tags: [] };
  }
}

/**
 * Save folder tags.
 * Uses the new format (FolderTags).
 */
export async function saveFolderTagsByPath(dirPath, tags) {
  const filePath = path.join(dirPath, TAG_FILE_NAME);
  await fs.writeFile(filePath, JSON.stringify(tags, null, 2), 'utf-8');
}

