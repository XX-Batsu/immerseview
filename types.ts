
export interface FileNode {
  id: string; // Virtual path string constructed during scan
  name: string;
  kind: 'file' | 'directory';
  handle?: FileSystemHandle;
  path?: string;
  children?: FileNode[];
  isImage?: boolean;
  parentId?: string; // ID of the parent folder
}

/**
 * Tag type.
 * Supports multiple Japanese representations.
 */
export interface Tag {
  /** The tag's primary display text (was originally a plain string). */
  label: string;
  /** Optional: Japanese hiragana. */
  hira?: string;
  /** Optional: Japanese katakana. */
  kata?: string;
  /** Optional: Japanese romaji. */
  romaji?: string;
}

export interface FolderTags {
  tags: Tag[];
}

/**
 * Tag equivalence group.
 * A set of equivalent tags treated as one unit.
 */
export interface TagEquivalenceGroup {
  /** Primary display tag (for display; usually the first element of tagGroup). */
  idendifyTag: Tag;
  /** All equivalent tags (including the primary display tag). */
  tagGroup: Tag[];
}

/**
 * Global tag-data structure.
 * Supports equivalent-tag relations.
 */
export interface GlobalTagsData {
  /** Version number. */
  version: number;
  /** Full tag list (flattened, for backward compatibility). */
  tags: Tag[];
  /** Equivalent-tag group. */
  equivalenceGroups: TagEquivalenceGroup[];
  /** Tag -> canonical-tag map (for quick lookup, keyed by label). */
  tagToGroupMap: Record<string, Tag>;
}

export interface AppConfig {
  autoPageSeconds: number;
  playMode: 'sequential' | 'random-folder';
  selectedFolderIds: Set<string>; // IDs of checked folders
  expandedFolderIds: Set<string>; // IDs of expanded folders in tree
  autoDeselectReadFolders: boolean; // whether to auto-uncheck after a folder is fully consumed
}

export interface SlideShowState {
  isActive: boolean;
  isPaused: boolean;
  currentIndex: number;
  zoom: number;
  playlist: FileNode[]; // The actual sequence to play
  /** Index of the highlighted file in its original folder (1-based), used for progress-bar calculation. */
  highlightedFileOriginalIndex?: number;
  /** Total file count in the original folder of the highlighted file, used for progress-bar calculation. */
  highlightedFileOriginalFolderTotal?: number;
}

export interface ElectronBridge {
  toggleFullscreen: () => Promise<boolean>;
  setFullscreen: (value: boolean) => Promise<boolean>;
  isFullscreen: () => Promise<boolean>;
  onFullscreenChanged: (callback: (isFull: boolean) => void) => () => void;
  pickDirectory: () => Promise<string[] | null>;
  scanDirectoryPath: (dirPath: string) => Promise<PathFileNode | null>;
  loadFolderTagsByPath: (dirPath: string) => Promise<FolderTags>;
  saveFolderTagsByPath: (dirPath: string, tags: FolderTags) => Promise<boolean>;
  saveAppState: (state: AppStateSnapshot) => Promise<boolean>;
  loadAppState: () => Promise<AppStateSnapshot | null>;
  getWindowBounds: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
  setWindowBounds: (bounds: { x: number; y: number; width: number; height: number }) => Promise<boolean>;
  moveFileToTrash: (filePath: string) => Promise<boolean>;
  moveFolderToTrash: (folderPath: string) => Promise<boolean>;
  deleteFolderPermanently: (folderPath: string) => Promise<boolean>;
  loadGlobalTags: () => Promise<string[]>; // backward compatibility: return an array of labels
  saveGlobalTags: (tags: string[]) => Promise<boolean>; // backward compatibility: accept an array of labels
  loadGlobalTagsData: () => Promise<GlobalTagsData | null>;
  saveGlobalTagsData: (data: GlobalTagsData) => Promise<boolean>;
}

export interface AppStateSnapshot {
  rootPaths: string[];
  selectedFolderIds: string[];
  expandedFolderIds: string[];
  previewNodeId?: string;
  slideshowIndex?: number;
  autoDeselectReadFolders?: boolean;
  autoPageSeconds?: number;
  sidebarWidth?: number; // left-side sidebar width (pixels)
  windowBounds?: { x: number; y: number; width: number; height: number }; // window position and size
}

export interface PathFileNode {
  id: string;
  name: string;
  kind: 'file' | 'directory';
  path: string;
  parentId?: string;
  children?: PathFileNode[];
}

export const SUPPORTED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif', 'ico', 'svg']);

// Polyglot Keyword Extractor types
export interface KeywordData {
  original: string;
  romanized?: string; // For JP/KR
  language: 'JA' | 'KO' | 'ZH' | 'EN' | 'OTHER' | 'MIXED';
  confidence: number;
}

export interface ExtractionResult {
  keywords: KeywordData[];
  summary?: string;
}

export enum ProcessStatus {
  IDLE = 'idle',
  PROCESSING = 'processing',
  SUCCESS = 'success',
  ERROR = 'error',
}

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}
