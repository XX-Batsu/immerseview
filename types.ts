
export interface FileNode {
  id: string; // Virtual path string constructed during scan
  name: string;
  kind: 'file' | 'directory';
  handle: FileSystemHandle;
  children?: FileNode[];
  isImage?: boolean;
  parentId?: string; // ID of the parent folder
}

export interface TagMap {
  [fileName: string]: string[];
}

export interface AppConfig {
  autoPageSeconds: number;
  playMode: 'sequential' | 'random-folder';
  selectedFolderIds: Set<string>; // IDs of checked folders
  expandedFolderIds: Set<string>; // IDs of expanded folders in tree
}

export interface SlideShowState {
  isActive: boolean;
  isPaused: boolean;
  currentIndex: number;
  zoom: number;
  playlist: FileNode[]; // The actual sequence to play
}

export const SUPPORTED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'ico', 'svg']);
