import { useCallback, useRef, type Dispatch, type SetStateAction } from 'react';
import { FileNode, AppConfig } from '../types';
import { scanDirectory } from '../services/fileSystem';
import { mapPathNodeToFileNode } from '../utils/fileHelpers';

/**
 * File-node operations hook.
 * Handles node CRUD, index management, and selection operations.
 */
export const useFileNodeOperations = (
  rootNodes: FileNode[],
  setRootNodes: Dispatch<SetStateAction<FileNode[]>>,
  config: AppConfig,
  setConfig: Dispatch<SetStateAction<AppConfig>>,
  previewNode: FileNode | null,
  setPreviewNode: Dispatch<SetStateAction<FileNode | null>>,
  setPreviewSrc: Dispatch<SetStateAction<string | null>>,
  setCurrentTags: Dispatch<SetStateAction<string[]>> | null,
  setIsImporting: Dispatch<SetStateAction<boolean>>
) => {
  // ========== Refs ==========

  /** Node map (for quick lookup). */
  const nodeMap = useRef<Map<string, FileNode>>(new Map());
  /** Parent-node map (id -> parent node). */
  const parentMap = useRef<Map<string, FileNode>>(new Map());

  // ========== Utility functions ==========

  /**
   * Index the tree structure.
   * Adds a node to the map for quick lookup.
   * @param n - node to index
   */
  const indexTree = useCallback(function index(n: FileNode) {
    nodeMap.current.set(n.id, n);
    if (n.kind === 'directory' && n.children) {
      n.children.forEach((child) => {
        parentMap.current.set(child.id, n);
        index(child);
      });
    }
  }, []);

  /**
   * Recursively remove a node and its children from the map.
   * @param nodeId - ID of the node to remove
   */
  const removeNodeFromMaps = useCallback((nodeId: string) => {
    const node = nodeMap.current.get(nodeId);
    if (!node) return;

    // remove the node itself
    nodeMap.current.delete(nodeId);
    parentMap.current.delete(nodeId);

    // recursively remove children
    if (node.kind === 'directory' && node.children) {
      node.children.forEach((child) => {
        removeNodeFromMaps(child.id);
      });
    }
  }, []);

  // ========== Node operations ==========

  /**
   * Add a root node.
   * Adds a new folder to the root list and auto-expands and selects it.
   * @param node - root node to add
   */
  const addRootNode = useCallback(
    (node: FileNode) => {
      indexTree(node);
      setRootNodes((prev) => [...prev, node]);
      setConfig((prev) => {
        const newExpanded = new Set(prev.expandedFolderIds);
        newExpanded.add(node.id);
        const newSelected = new Set(prev.selectedFolderIds);
        newSelected.add(node.id);
        return {
          ...prev,
          expandedFolderIds: newExpanded,
          selectedFolderIds: newSelected,
        };
      });
    },
    [indexTree, setRootNodes, setConfig]
  );

  /**
   * Remove a directory from the root nodes.
   * @param nodeId - ID of the root node to remove
   */
  const removeRootNode = useCallback(
    (nodeId: string) => {
      const node = nodeMap.current.get(nodeId);
      if (!node) return;

      // if the currently previewed item is this directory or a descendant, clear the preview
      if (previewNode) {
        const isInRemovedTree =
          previewNode.id === nodeId || previewNode.id.startsWith(nodeId + '/');
        if (isInRemovedTree) {
          setPreviewSrc((prev) => {
            if (prev && prev.startsWith('blob:')) {
              URL.revokeObjectURL(prev);
            }
            return null;
          });
          setPreviewNode(null);
          setCurrentTags?.([]);
        }
      }

      // remove from the root-node list
      setRootNodes((prev) => prev.filter((n) => n.id !== nodeId));

      // remove the node and all its descendants from the map
      removeNodeFromMaps(nodeId);

      // remove the related state from the config
      setConfig((prev) => {
        const newSelected = new Set(prev.selectedFolderIds);
        const newExpanded = new Set(prev.expandedFolderIds);
        newSelected.delete(nodeId);
        newExpanded.delete(nodeId);
        return {
          ...prev,
          selectedFolderIds: newSelected,
          expandedFolderIds: newExpanded,
        };
      });
    },
    [previewNode, removeNodeFromMaps, setRootNodes, setConfig, setPreviewSrc, setPreviewNode, setCurrentTags]
  );

  /**
   * Remove a file or directory from its parent's children.
   * @param nodeId - ID of the node to remove
   */
  const removeNodeFromParent = useCallback(
    (nodeId: string) => {
      const node = nodeMap.current.get(nodeId);
      if (!node || !node.parentId) return;

      const parent = nodeMap.current.get(node.parentId);
      if (!parent || parent.kind !== 'directory' || !parent.children) return;

      // if the currently previewed item is this node or a descendant, clear the preview
      if (previewNode) {
        const isInRemovedTree =
          previewNode.id === nodeId || previewNode.id.startsWith(nodeId + '/');
        if (isInRemovedTree) {
          setPreviewSrc((prev) => {
            if (prev && prev.startsWith('blob:')) {
              URL.revokeObjectURL(prev);
            }
            return null;
          });
          setPreviewNode(null);
          setCurrentTags?.([]);
        }
      }

      // remove from the parent's children
      const removeFromNode = (targetNode: FileNode): FileNode => {
        if (targetNode.id === node.parentId) {
          return {
            ...targetNode,
            children: targetNode.children?.filter((c) => c.id !== nodeId),
          };
        }
        if (targetNode.children) {
          return {
            ...targetNode,
            children: targetNode.children.map(removeFromNode),
          };
        }
        return targetNode;
      };

      setRootNodes((prev) => prev.map(removeFromNode));

      // remove the node and all its descendants from the map
      removeNodeFromMaps(nodeId);

      // remove the related state from the config
      setConfig((prev) => {
        const newSelected = new Set(prev.selectedFolderIds);
        const newExpanded = new Set(prev.expandedFolderIds);
        newSelected.delete(nodeId);
        newExpanded.delete(nodeId);
        return {
          ...prev,
          selectedFolderIds: newSelected,
          expandedFolderIds: newExpanded,
        };
      });
    },
    [previewNode, removeNodeFromMaps, setRootNodes, setConfig, setPreviewSrc, setPreviewNode, setCurrentTags]
  );

  /**
   * Delete a file and move it to trash (Electron only).
   * @param nodeId - ID of the file node to delete
   */
  const deleteFile = useCallback(
    async (nodeId: string) => {
      const node = nodeMap.current.get(nodeId);
      if (!node || node.kind !== 'file' || !node.path) return;

      if (!window.electron?.moveFileToTrash) {
        alert('刪除檔案功能僅在 Electron 環境中可用');
        return;
      }

      if (!confirm(`確定要刪除檔案 "${node.name}" 並移至資源回收桶嗎？`)) {
        return;
      }

      try {
        const success = await window.electron.moveFileToTrash(node.path);
        if (success) {
          // remove the file from its parent node
          removeNodeFromParent(nodeId);
        } else {
          alert('刪除檔案失敗');
        }
      } catch (error) {
        console.error('刪除檔案時發生錯誤:', error);
        alert('刪除檔案時發生錯誤');
      }
    },
    [removeNodeFromParent]
  );

  /**
   * Delete a folder (to trash, or permanently).
   * @param nodeId - ID of the folder node to delete
   * @param permanent - whether to delete permanently (true = permanent, false = move to trash)
   * @returns whether the deletion succeeded
   */
  const deleteFolder = useCallback(
    async (nodeId: string, permanent: boolean = false): Promise<boolean> => {
      const node = nodeMap.current.get(nodeId);
      if (!node || node.kind !== 'directory' || !node.path) {
        return false;
      }

      if (!window.electron?.moveFolderToTrash || !window.electron?.deleteFolderPermanently) {
        alert('刪除資料夾功能僅在 Electron 環境中可用');
        return false;
      }

      try {
        let success = false;
        if (permanent) {
          success = await window.electron.deleteFolderPermanently(node.path);
        } else {
          success = await window.electron.moveFolderToTrash(node.path);
        }

        if (success) {
          // check whether it's a root node
          const isRootNode = rootNodes.some((n) => n.id === nodeId);
          if (isRootNode) {
            // remove from the root nodes
            removeRootNode(nodeId);
          } else {
            // remove from the parent node
            removeNodeFromParent(nodeId);
          }
          return true;
        } else {
          alert('刪除資料夾失敗');
          return false;
        }
      } catch (error) {
        console.error('刪除資料夾時發生錯誤:', error);
        alert('刪除資料夾時發生錯誤');
        return false;
      }
    },
    [rootNodes, removeRootNode, removeNodeFromParent]
  );

  /**
   * Handle importing folders.
   * Opens the file picker, scans the chosen folders, and adds them as root nodes.
   * Supports importing multiple folders at once.
   * @param collectAllTagsFromNode - function that collects tags
   * @param updateGlobalTags - function that updates global tags
   */
  const handleImport = useCallback(
    async (
      collectAllTagsFromNode: (node: FileNode) => Promise<Set<string>>,
      updateGlobalTags: (tags: string | string[]) => Promise<void>
    ) => {
      try {
        setIsImporting(true);
        if (
          window.electron?.pickDirectory &&
          window.electron?.scanDirectoryPath
        ) {
          // Electron environment: multi-select is supported
          const dirPaths = await window.electron.pickDirectory();
          if (!dirPaths || dirPaths.length === 0) {
            setIsImporting(false);
            return;
          }

          // iterate and import every selected path
          for (const dirPath of dirPaths) {
            const persisted = await window.electron.scanDirectoryPath(dirPath);
            if (persisted) {
              const node = mapPathNodeToFileNode(persisted);
              addRootNode(node);

              // collect every tag under this directory tree and update known tags
              const allTags = await collectAllTagsFromNode(node);
              if (allTags.size > 0) {
                await updateGlobalTags(Array.from(allTags));
              }
            }
          }
        } else {
          // Web environment: showDirectoryPicker doesn't support multi-select, but we can loop and let the user pick several times
          // keep single-select behaviour here; users can click the import button multiple times to add several folders
          const handle = await (window as any).showDirectoryPicker();
          const node = await scanDirectory(handle);
          if (node) {
            addRootNode(node);

            // collect every tag under this directory tree and update known tags
            const allTags = await collectAllTagsFromNode(node);
            if (allTags.size > 0) {
              await updateGlobalTags(Array.from(allTags));
            }
          }
        }
      } catch (e) {
        console.log('User cancelled or error', e);
      } finally {
        setIsImporting(false);
      }
    },
    [addRootNode, setIsImporting]
  );

  /**
   * Select/deselect all folders.
   * Toggles the selection state of every folder.
   */
  const toggleSelectAll = useCallback(() => {
    const allFolderIds = new Set<string>();
    const collectFolders = (nodes: FileNode[]) => {
      for (const node of nodes) {
        if (node.kind === 'directory') {
          allFolderIds.add(node.id);
          if (node.children) collectFolders(node.children);
        }
      }
    };
    collectFolders(rootNodes);

    setConfig((prev) => {
      const newSelected = new Set(prev.selectedFolderIds);
      // if everything is selected, deselect all; otherwise select all
      const allSelected =
        allFolderIds.size > 0 &&
        Array.from(allFolderIds).every((id) => newSelected.has(id));
      if (allSelected) {
        allFolderIds.forEach((id) => newSelected.delete(id));
      } else {
        allFolderIds.forEach((id) => newSelected.add(id));
      }
      return { ...prev, selectedFolderIds: newSelected };
    });
  }, [rootNodes, setConfig]);

  /**
   * Clear all imported paths.
   * Removes all root nodes and resets related state.
   */
  const clearAllPaths = useCallback(() => {
    if (rootNodes.length === 0) return;
    if (!confirm('確定要清除所有已匯入的路徑嗎？')) return;

    // clear the preview
    setPreviewSrc((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    setPreviewNode(null);
    setCurrentTags([]);

    // clear all root nodes
    setRootNodes([]);
    nodeMap.current.clear();
    parentMap.current.clear();

    // reset the config
    setConfig((prev) => ({
      ...prev,
      selectedFolderIds: new Set(),
      expandedFolderIds: new Set(),
    }));
  }, [rootNodes, setRootNodes, setConfig, setPreviewSrc, setPreviewNode, setCurrentTags]);

  /**
   * Collapse every expanded folder.
   * Sets the expand state of all folders to collapsed.
   */
  const collapseAllFolders = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      expandedFolderIds: new Set(),
    }));
  }, [setConfig]);

  /**
   * Toggle a node's selection state.
   * Recursively updates the folder and its subfolders and handles preview switching.
   * @param nodeId - node ID to toggle
   * @param isSelected - whether the node is selected
   * @param slideshowIsActive - whether slideshow mode is active
   * @param loadFile - function to load a file
   * @param getFirstImage - function to get the first image
   * @param getFirstImageFromSelectedIds - function to get the first image from a set of selected IDs
   */
  const toggleSelection = useCallback(
    async (
      nodeId: string,
      isSelected: boolean,
      slideshowIsActive: boolean,
      loadFile: (node: FileNode) => Promise<void>,
      getFirstImage: (node: FileNode) => FileNode | null,
      getFirstImageFromSelectedIds: (
        selectedIds: Set<string>,
        rootNodes: FileNode[]
      ) => FileNode | null
    ) => {
      const node = nodeMap.current.get(nodeId);
      if (!node) return;

      const toUpdate = new Set(config.selectedFolderIds);

      // Select node
      if (isSelected) toUpdate.add(nodeId);
      else toUpdate.delete(nodeId);

      // If directory, propagate to children folders
      if (node.kind === 'directory' && node.children) {
        const propagate = (n: FileNode) => {
          if (n.kind === 'directory') {
            if (isSelected) toUpdate.add(n.id);
            else toUpdate.delete(n.id);
            n.children?.forEach(propagate);
          }
        };
        node.children.forEach(propagate);
      }

      setConfig((prev) => ({ ...prev, selectedFolderIds: toUpdate }));

      // handle preview switching
      if (!slideshowIsActive) {
        // if the currently displayed file/folder is being deselected
        if (!isSelected && previewNode) {
          const isCurrentNodeOrParent =
            previewNode.id === nodeId ||
            (node.kind === 'directory' && previewNode.parentId === nodeId) ||
            (previewNode.parentId &&
              nodeMap.current.get(previewNode.parentId)?.id === nodeId);

          if (isCurrentNodeOrParent) {
            // find the first image of any other selected file/folder
            const firstImage = getFirstImageFromSelectedIds(toUpdate, rootNodes);
            if (firstImage) {
              await loadFile(firstImage);
            } else {
              // nothing selected; clear the preview
              setPreviewSrc((prev) => {
                if (prev && prev.startsWith('blob:')) {
                  URL.revokeObjectURL(prev);
                }
                return null;
              });
              setPreviewNode(null);
              setCurrentTags([]);
            }
          }
        } else if (isSelected && !previewNode) {
          // if the right-side preview is empty and the user checks any folder/file, show that file or the folder's first file on the right
          const firstImage = getFirstImage(node);
          if (firstImage) {
            await loadFile(firstImage);
          }
        }
      }
    },
    [
      config.selectedFolderIds,
      previewNode,
      rootNodes,
      setConfig,
      setPreviewSrc,
      setPreviewNode,
      setCurrentTags,
    ]
  );

  return {
    // ref
    nodeMap,
    parentMap,
    // function
    indexTree,
    addRootNode,
    removeRootNode,
    removeNodeFromParent,
    deleteFile,
    deleteFolder,
    handleImport,
    toggleSelectAll,
    clearAllPaths,
    collapseAllFolders,
    toggleSelection,
  };
};

