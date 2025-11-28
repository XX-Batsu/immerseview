import { FileNode, AppConfig } from '../types';

/**
 * Result of playlist generation.
 */
export interface PlaylistResult {
  /** Image list. */
  images: FileNode[];
  /** Folder-boundary index array (starting index of each folder). */
  folderBoundaries: number[];
}

/**
 * Generate the playlist.
 * Builds the image play sequence from the selected folders and play mode.
 * 
 * @param rootNodes - root-node array
 * @param selectedFolderIds - set of selected folder IDs
 * @param playMode - play mode (sequential or random)
 * @param nodeMap - node map (for quick lookup)
 * @returns playlist result
 */
export const generatePlaylist = (
  rootNodes: FileNode[],
  selectedFolderIds: Set<string>,
  playMode: 'sequential' | 'random-folder',
  nodeMap: Map<string, FileNode>
): PlaylistResult => {
  if (rootNodes.length === 0) return { images: [], folderBoundaries: [] };

  const folderBoundaries: number[] = [0]; // start index of each folder
  
  const selectedDirs = Array.from(selectedFolderIds);
  let foldersToPlay: FileNode[] = [];
  
  selectedDirs.forEach(dirId => {
    const dir = nodeMap.get(dirId);
    if (dir && dir.kind === 'directory') {
      foldersToPlay.push(dir);
    }
  });

  if (playMode === 'sequential') {
    // sequential mode: use the tree's natural order
    const orderedImages: FileNode[] = [];
    const traverseSeq = (nodes: FileNode[]) => {
      for (const node of nodes) {
         if (node.kind === 'directory') {
           if (selectedFolderIds.has(node.id) && node.children) {
             const files = node.children.filter(c => c.kind === 'file');
             if (files.length > 0) {
               folderBoundaries.push(orderedImages.length);
               files.forEach(c => orderedImages.push(c));
             }
           }
           if (node.children) traverseSeq(node.children);
         }
      }
    };
    traverseSeq(rootNodes);
    
    return { images: orderedImages, folderBoundaries };

  } else {
    // random-folder mode: shuffle the folder order
    const shuffledFolders = [...foldersToPlay];
    for (let i = shuffledFolders.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledFolders[i], shuffledFolders[j]] = [shuffledFolders[j], shuffledFolders[i]];
    }

    const randomImages: FileNode[] = [];
    shuffledFolders.forEach(folder => {
      if (folder.children) {
        const files = folder.children.filter(c => c.kind === 'file');
        if (files.length > 0) {
          folderBoundaries.push(randomImages.length);
          files.forEach(c => randomImages.push(c));
        }
      }
    });
    return { images: randomImages, folderBoundaries };
  }
};

