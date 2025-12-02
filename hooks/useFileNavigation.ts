import { useCallback, type Dispatch, type SetStateAction, type MutableRefObject } from 'react';
import { FileNode, FolderTags } from '../types';
import { getImageFile } from '../services/fileSystem';

/**
 * File navigation hook.
 * Handles file loading and preview logic.
 * @param setPreviewSrc - set the preview image URL
 * @param setPreviewNode - set the currently previewed node
 * @param setCurrentTags - set the tags for the current folder
 * @param setClickedNodeId - set the clicked node ID
 * @param ensureFolderTags - ensure folder tags are loaded and return them (FolderTags format)
 * @param parentMap - parent-node map (id -> parent node)
 */
export const useFileNavigation = (
  setPreviewSrc: Dispatch<SetStateAction<string | null>>,
  setPreviewNode: Dispatch<SetStateAction<FileNode | null>>,
  setCurrentTags: Dispatch<SetStateAction<string[]>>,
  setClickedNodeId: Dispatch<SetStateAction<string | null>>,
  ensureFolderTags: (parent: FileNode) => Promise<FolderTags>,
  parentMap: MutableRefObject<Map<string, FileNode>>
) => {
  /**
   * Load a file and display its preview.
   * @param node - file node to load
   */
  const loadFileNode = useCallback(async (node: FileNode) => {
    let src: string | null = null;

    if (node.handle) {
      const file = await getImageFile(node);
      if (file) {
        src = URL.createObjectURL(file);
      }
    } else if (node.path) {
      src = `file://${node.path}`;
    }

    if (!src) return;

    setPreviewSrc(prev => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return src;
    });
    setPreviewNode(node);
    // set the click highlight
    setClickedNodeId(node.id);

    if (node.parentId) {
      const parent = parentMap.current.get(node.id);
      if (parent && parent.kind === 'directory') {
        const folderTags = await ensureFolderTags(parent);
        // set the current folder's tags
        setCurrentTags(folderTags.tags || []);
      } else {
        setCurrentTags([]);
      }
    } else {
      setCurrentTags([]);
    }
  }, [setPreviewSrc, setPreviewNode, setCurrentTags, setClickedNodeId, ensureFolderTags, parentMap]);

  return {
    loadFileNode
  };
};

