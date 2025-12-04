
import { FileNode, FolderTags, SUPPORTED_EXTENSIONS, Tag } from '../types';
import { stringToTag } from '../utils/tagEquivalence';

const TAG_FILE_NAME = '.immerse_tags.json';

// Truncate helper
export const truncateName = (name: string, maxLength: number = 64): string => {
  if (name.length <= maxLength) return name;
  const extIndex = name.lastIndexOf('.');
  if (extIndex !== -1 && name.length - extIndex < 10) {
     // Keep extension if possible
     const ext = name.substring(extIndex);
     return name.substring(0, maxLength - 3 - ext.length) + '...' + ext;
  }
  return name.substring(0, maxLength - 3) + '...';
};

// smart filename truncation: show head and tail, replace middle with ... (works for two-line display)
export const smartTruncateName = (name: string, maxChars: number = 40): string => {
  if (name.length <= maxChars) return name;
  
  const extIndex = name.lastIndexOf('.');
  if (extIndex === -1) {
    // no file extension
    const head = name.substring(0, Math.floor(maxChars / 2) - 2);
    const tail = name.substring(name.length - Math.floor(maxChars / 2) + 2);
    return `${head}...${tail}`;
  }
  
  const ext = name.substring(extIndex);
  const baseName = name.substring(0, extIndex);
  const maxBaseChars = maxChars - ext.length - 3; // 3 for "..."
  
  if (baseName.length <= maxBaseChars) return name;
  
  const head = baseName.substring(0, Math.floor(maxBaseChars / 2) - 1);
  const tail = baseName.substring(baseName.length - Math.floor(maxBaseChars / 2) + 1);
  return `${head}...${tail}${ext}`;
};

// Check if file is hidden (starts with .)
const isHidden = (name: string) => name.startsWith('.');

// Check if image
const isImage = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase();
  return ext ? SUPPORTED_EXTENSIONS.has(ext) : false;
};

// Recursive directory scan
export async function scanDirectory(
  dirHandle: FileSystemDirectoryHandle,
  parentId: string = ''
): Promise<FileNode> {
  const children: FileNode[] = [];
  const dirId = parentId ? `${parentId}/${dirHandle.name}` : dirHandle.name;

  // FileSystemDirectoryHandle implements AsyncIterable<[string, FileSystemHandle]>
  // but TypeScript types may not include this, so we use type assertion
  for await (const [name, handle] of dirHandle as any as AsyncIterable<[string, FileSystemHandle]>) {
    if (isHidden(name)) continue;

    if (handle.kind === 'file') {
      if (isImage(name)) {
        children.push({
          id: `${dirId}/${name}`,
          name: name,
          kind: 'file',
          handle: handle,
          isImage: true,
          parentId: dirId
        });
      }
    } else if (handle.kind === 'directory') {
      const subDir = await scanDirectory(handle as FileSystemDirectoryHandle, dirId);
      // Only add directories that are not empty (or contain valid files/subfolders)
      // Actually, we want to show the structure even if empty, but for playlist logic we filter later.
      children.push(subDir);
    }
  }

  // Sort: Directories first, then files alphabetically
  children.sort((a, b) => {
    if (a.kind === b.kind) return a.name.localeCompare(b.name);
    return a.kind === 'directory' ? -1 : 1;
  });

  return {
    id: dirId,
    name: dirHandle.name,
    kind: 'directory',
    handle: dirHandle,
    children,
    parentId: parentId
  };
}

// Tagging System
/**
 * Load folder tags.
 * Supports both the new format (FolderTags with Tag[]) and the legacy format for backward compatibility.
 */
export async function loadFolderTags(dirHandle: FileSystemDirectoryHandle): Promise<FolderTags> {
  try {
    const fileHandle = await dirHandle.getFileHandle(TAG_FILE_NAME);
    const file = await fileHandle.getFile();
    const text = await file.text();
    const data = JSON.parse(text);
    
    // check whether this is the new format (FolderTags with Tag[])
    if (data && typeof data === 'object' && Array.isArray(data.tags)) {
      // check whether this is an array of Tag objects (new format)
      if (data.tags.length > 0 && typeof data.tags[0] === 'object' && 'label' in data.tags[0]) {
        return { tags: data.tags as Tag[] };
      }
      // legacy format: string[], convert to Tag[]
      return { 
        tags: (data.tags as string[]).map(label => stringToTag(label))
      };
    }
    
    // older legacy format: collect tags from every file, merge-dedup, and use as the path's tags
    if (data && typeof data === 'object') {
      const allTags = new Set<string>();
      for (const tags of Object.values(data)) {
        if (Array.isArray(tags)) {
          tags.forEach((tag: string) => allTags.add(tag));
        }
      }
      return { tags: Array.from(allTags).map(label => stringToTag(label)).sort((a, b) => a.label.localeCompare(b.label)) };
    }
    
    return { tags: [] };
  } catch (e) {
    // File doesn't exist or error reading
    return { tags: [] };
  }
}

/**
 * Save folder tags.
 * Uses the new format (FolderTags).
 */
export async function saveFolderTags(dirHandle: FileSystemDirectoryHandle, tags: FolderTags): Promise<void> {
  try {
    const fileHandle = await dirHandle.getFileHandle(TAG_FILE_NAME, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(tags, null, 2));
    await writable.close();
  } catch (e) {
    console.error('Failed to save tags:', e);
  }
}

// Helper to get image file blob
export async function getImageFile(node: FileNode): Promise<File | null> {
  if (node.kind !== 'file' || !node.handle) return null;
  try {
    const fileHandle = node.handle as FileSystemFileHandle;
    return await fileHandle.getFile();
  } catch (e) {
    console.error("Error reading file", e);
    return null;
  }
}

// Helper to find directory handle by traversing tree is hard, 
// so we assume we pass the directory handle when editing tags.
// Since we have the parentId in the FileNode, we can't easily jump to the handle without a lookup map.
// We will create a lookup map in the App state.
