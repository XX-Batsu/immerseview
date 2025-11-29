import { useState, useEffect, useCallback } from 'react';
import { FileNode, FolderTags, GlobalTagsData } from '../types';
import { loadFolderTags, saveFolderTags } from '../services/fileSystem';
import {
  getRepresentativeTag,
  getAllEquivalents,
  getRepresentativeTags,
} from '../utils/tagEquivalence';

/**
 * Tag-management hook.
 * Handles tag CRUD, equivalent-tag handling, and global-tag management.
 */
export const useTagManagement = (
  rootNodes: FileNode[],
  nodeMap: React.MutableRefObject<Map<string, FileNode>>,
  previewNode: FileNode | null
) => {
  // ========== Tag state ==========

  /** Tags on the current folder. */
  const [currentTags, setCurrentTags] = useState<string[]>([]);
  /** Globally known tags (for autocomplete; canonical tags only). */
  const [knownTags, setKnownTags] = useState<string[]>([]);
  /** Complete tag data (including equivalence relations). */
  const [tagsData, setTagsData] = useState<GlobalTagsData | null>(null);
  /** Folder-tag cache (parentId -> FolderTags). */
  const [folderTagsCache, setFolderTagsCache] = useState<
    Record<string, FolderTags>
  >({});
  /** Content of the tag input. */
  const [tagInput, setTagInput] = useState('');
  /** Whether the tag-manager window is open. */
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);

  // ========== Initialize tag data ==========

  /**
   * Load and migrate tag data.
   * Prefer loading from file; fall back to migrating from localStorage.
   */
  useEffect(() => {
    const loadAndMigrateTags = async () => {
      if (!window.electron?.loadGlobalTagsData) {
        // Web environment: use localStorage
        const saved = localStorage.getItem('immerseview_global_tags');
        if (saved) {
          try {
            const tags = JSON.parse(saved);
            setKnownTags(Array.isArray(tags) ? tags : []);
          } catch (e) {
            // ignore parse errors
          }
        }
        return;
      }

      // Electron environment: prefer the file; fall back to migrating from localStorage if it doesn't exist
      try {
        const data = await window.electron.loadGlobalTagsData();
        if (data) {
          setTagsData(data);
          const representativeTags = getRepresentativeTags(data);
          setKnownTags(representativeTags);
        } else {
          // file doesn't exist; try migrating from localStorage
          const saved = localStorage.getItem('immerseview_global_tags');
          if (saved) {
            try {
              const localStorageTags = JSON.parse(saved);
              if (
                Array.isArray(localStorageTags) &&
                localStorageTags.length > 0
              ) {
                // migrate into the file (using the legacy format, which will auto-convert to the new format)
                const success = await window.electron.saveGlobalTags(
                  localStorageTags
                );
                if (success) {
                  // reload using the new format
                  const newData = await window.electron.loadGlobalTagsData();
                  if (newData) {
                    setTagsData(newData);
                    const representativeTags = getRepresentativeTags(newData);
                    setKnownTags(representativeTags);
                  } else {
                    setKnownTags(localStorageTags);
                  }
                } else {
                  // migration failed; continue using localStorage
                  setKnownTags(localStorageTags);
                }
              }
            } catch (e) {
              console.error('Failed to migrate tags from localStorage', e);
            }
          }
        }
      } catch (e) {
        console.error('Failed to load global tags', e);
        // fall back to localStorage
        const saved = localStorage.getItem('immerseview_global_tags');
        if (saved) {
          try {
            const tags = JSON.parse(saved);
            setKnownTags(Array.isArray(tags) ? tags : []);
          } catch (e) {
            // ignore parse errors
          }
        }
      }
    };

    loadAndMigrateTags();
  }, []);

  // ========== Tag operations ==========

  /**
   * Update the global tag list.
   * Adds a new tag to the known-tag list and saves to local storage and file.
   * @param newTag - new tag to add (single tag or array)
   */
  const updateGlobalTags = useCallback(
    async (newTag: string | string[]) => {
      const tagsToAdd = Array.isArray(newTag) ? newTag : [newTag];
      const newTagsSet = new Set<string>(knownTags);
      let hasNewTags = false;

      for (const tag of tagsToAdd) {
        const trimmedTag = tag?.trim();
        if (trimmedTag && !newTagsSet.has(trimmedTag)) {
          newTagsSet.add(trimmedTag);
          hasNewTags = true;
        }
      }

      if (hasNewTags) {
        const updated = Array.from(newTagsSet).sort();
        setKnownTags(updated);

        // also save to localStorage (for backward compatibility)
        localStorage.setItem(
          'immerseview_global_tags',
          JSON.stringify(updated)
        );

        // save to file (if the Electron environment is available)
        if (window.electron?.saveGlobalTags) {
          try {
            await window.electron.saveGlobalTags(updated);
            // reload the full tag data to stay in sync
            if (window.electron?.loadGlobalTagsData) {
              const data = await window.electron.loadGlobalTagsData();
              if (data) {
                setTagsData(data);
              }
            }
          } catch (e) {
            console.error('Failed to save global tags to file', e);
          }
        }
      }
    },
    [knownTags]
  );

  /**
   * Recursively collect every tag in a directory tree.
   * @param node - node to collect from
   * @returns set of all tags
   */
  const collectAllTagsFromNode = useCallback(
    async (node: FileNode): Promise<Set<string>> => {
      const allTags = new Set<string>();

      // if it's a directory, read that directory's tags
      if (node.kind === 'directory') {
        let folderTags: FolderTags = { tags: [] };
        if (node.handle) {
          folderTags = await loadFolderTags(
            node.handle as FileSystemDirectoryHandle
          );
        } else if (node.path && window.electron?.loadFolderTagsByPath) {
          folderTags = await window.electron.loadFolderTagsByPath(node.path);
        }

        // collect this folder's tags
        folderTags.tags.forEach((tag) => allTags.add(tag));

        // recursively process subdirectories
        if (node.children) {
          for (const child of node.children) {
            const childTags = await collectAllTagsFromNode(child);
            childTags.forEach((tag) => allTags.add(tag));
          }
        }
      }

      return allTags;
    },
    []
  );

  /**
   * Ensure the folder's tags are loaded.
   * @param parent - parent folder node
   * @returns tags (FolderTags format)
   */
  const ensureFolderTags = useCallback(
    async (parent: FileNode): Promise<FolderTags> => {
      if (folderTagsCache[parent.id]) return folderTagsCache[parent.id];
      let tags: FolderTags = { tags: [] };
      if (parent.handle) {
        tags = await loadFolderTags(parent.handle as FileSystemDirectoryHandle);
      } else if (parent.path && window.electron?.loadFolderTagsByPath) {
        tags = await window.electron.loadFolderTagsByPath(parent.path);
      }
      setFolderTagsCache((prev) => ({ ...prev, [parent.id]: tags }));
      return tags;
    },
    [folderTagsCache]
  );

  /**
   * Remove a tag from every folder.
   * @param tag - tag to remove
   */
  const removeTagFromAllFolders = useCallback(
    async (tag: string) => {
      // if the input is any tag from an equivalence group, fetch all equivalents
      let tagsToRemove = [tag];
      if (tagsData) {
        tagsToRemove = getAllEquivalents(tag, tagsData.equivalenceGroups);
      }

      const processNode = async (node: FileNode): Promise<void> => {
        if (node.kind === 'directory') {
          let folderTags: FolderTags = { tags: [] };

          // read the folder's tags
          if (node.handle) {
            folderTags = await loadFolderTags(
              node.handle as FileSystemDirectoryHandle
            );
          } else if (node.path && window.electron?.loadFolderTagsByPath) {
            folderTags = await window.electron.loadFolderTagsByPath(node.path);
          }

          // remove every equivalent tag from the folder's tags
          const hasAnyTag = tagsToRemove.some((t) =>
            folderTags.tags.includes(t)
          );
          if (hasAnyTag) {
            const newFolderTags: FolderTags = {
              tags: folderTags.tags.filter((t) => !tagsToRemove.includes(t)),
            };

            // save the tag file
            if (node.handle) {
              await saveFolderTags(
                node.handle as FileSystemDirectoryHandle,
                newFolderTags
              );
            } else if (node.path && window.electron?.saveFolderTagsByPath) {
              await window.electron.saveFolderTagsByPath(
                node.path,
                newFolderTags
              );
            }

            // update the cache
            setFolderTagsCache((prev) => ({
              ...prev,
              [node.id]: newFolderTags,
            }));

            // if the currently previewed file is in this folder, refresh the current tags
            if (previewNode && previewNode.parentId === node.id) {
              setCurrentTags(newFolderTags.tags);
            }
          }

          // recursively process children
          if (node.children) {
            for (const child of node.children) {
              await processNode(child);
            }
          }
        }
      };

      // process every root node
      for (const rootNode of rootNodes) {
        await processNode(rootNode);
      }

      // remove from the global tag list
      // update the global tag list (remove the canonical tag)
      const tagToRemove = tagsData
        ? getRepresentativeTag(tag, tagsData.equivalenceGroups)
        : tag;
      const newKnownTags = knownTags.filter((t) => t !== tagToRemove);
      setKnownTags(newKnownTags);
      localStorage.setItem(
        'immerseview_global_tags',
        JSON.stringify(newKnownTags)
      );
      if (window.electron?.saveGlobalTags) {
        await window.electron.saveGlobalTags(newKnownTags);
      }
    },
    [rootNodes, knownTags, previewNode, tagsData]
  );

  /**
   * Handle tag-deletion confirmation.
   * @param tag - tag to delete
   * @returns the user's choice
   */
  const handleDeleteTag = useCallback(
    async (
      tag: string
    ): Promise<'remove-from-all' | 'remove-from-list' | 'cancel'> => {
      // step 1: ask whether to remove from every folder
      const removeFromAll = confirm(
        `確定要刪除標籤 "${tag}" 嗎？\n\n點擊「確定」將從所有資料夾的標籤檔案中移除此標籤。\n點擊「取消」將只從標籤清單中移除。`
      );

      if (removeFromAll) {
        // user chose to remove from every folder
        await removeTagFromAllFolders(tag);
        return 'remove-from-all';
      } else {
        // step 2: ask whether to remove only from the list
        const removeFromList = confirm(
          `只從標籤清單中移除 "${tag}"，保留在資料夾檔案中？\n\n點擊「確定」將只從清單移除。\n點擊「取消」將取消操作。`
        );

        if (removeFromList) {
          return 'remove-from-list';
        } else {
          return 'cancel';
        }
      }
    },
    [removeTagFromAllFolders]
  );

  /**
   * Add a tag to the given path.
   * @param nodeId - path node ID
   * @param tag - tag to add (may be any tag in the equivalence group)
   */
  const addTagToFolder = useCallback(
    async (nodeId: string, tag: string) => {
      const node = nodeMap.current.get(nodeId);
      if (!node || node.kind !== 'directory') return;

      const cleanTag = tag.trim();
      if (!cleanTag) return;

      // if the input is any tag from an equivalence group, convert to the canonical tag
      let tagToAdd = cleanTag;
      if (tagsData) {
        tagToAdd = getRepresentativeTag(cleanTag, tagsData.equivalenceGroups);
      }

      // update the global tag list
      await updateGlobalTags(tagToAdd);

      // ensure tags are loaded
      const folderTags = await ensureFolderTags(node);

      // if the tag already exists, don't add a duplicate
      if (folderTags.tags.includes(tagToAdd)) return;

      const newFolderTags: FolderTags = {
        tags: [...folderTags.tags, tagToAdd].sort(),
      };

      setFolderTagsCache((prev) => ({ ...prev, [nodeId]: newFolderTags }));

      if (node.handle) {
        await saveFolderTags(
          node.handle as FileSystemDirectoryHandle,
          newFolderTags
        );
      } else if (node.path && window.electron?.saveFolderTagsByPath) {
        await window.electron.saveFolderTagsByPath(node.path, newFolderTags);
      }
    },
    [ensureFolderTags, updateGlobalTags, tagsData, nodeMap]
  );

  /**
   * Remove a tag from the given path.
   * @param nodeId - path node ID
   * @param tag - tag to remove (the canonical tag)
   * @returns whether the tag was also removed from the global tag list
   */
  const removeTagFromFolder = useCallback(
    async (nodeId: string, tag: string): Promise<boolean> => {
      const node = nodeMap.current.get(nodeId);
      if (!node || node.kind !== 'directory') return false;

      // ensure tags are loaded
      const folderTags = await ensureFolderTags(node);

      // if the input is any tag from an equivalence group, convert to the canonical tag
      let tagToRemove = tag;
      if (tagsData) {
        tagToRemove = getRepresentativeTag(tag, tagsData.equivalenceGroups);
      }

      if (!folderTags.tags.includes(tagToRemove)) return false;

      // fetch every equivalent tag
      const allEquivalents = tagsData
        ? getAllEquivalents(tagToRemove, tagsData.equivalenceGroups)
        : [tagToRemove];

      // ask the user whether to also delete from the global tag list
      const equivText =
        allEquivalents.length > 1
          ? `（包含等價標籤：${allEquivalents.join(', ')}）`
          : '';
      const removeFromGlobal = confirm(
        `是否要從全局標籤清單中移除標籤 "${tagToRemove}"${equivText}？\n\n點擊「確定」將從所有目錄和全局清單移除。\n點擊「取消」將只從當前目錄移除。`
      );

      if (removeFromGlobal) {
        // the user chose to remove from global; call removeTagFromAllFolders
        // it also removes the tag from every folder and updates the global list
        await removeTagFromAllFolders(tagToRemove);
        return true;
      } else {
        // remove every equivalent tag from the current folder only
        const newFolderTags: FolderTags = {
          tags: folderTags.tags.filter((t) => !allEquivalents.includes(t)),
        };

        setFolderTagsCache((prev) => ({ ...prev, [nodeId]: newFolderTags }));

        if (node.handle) {
          await saveFolderTags(
            node.handle as FileSystemDirectoryHandle,
            newFolderTags
          );
        } else if (node.path && window.electron?.saveFolderTagsByPath) {
          await window.electron.saveFolderTagsByPath(node.path, newFolderTags);
        }
        return false;
      }
    },
    [ensureFolderTags, removeTagFromAllFolders, tagsData, nodeMap]
  );

  /**
   * Edit a tag on the given path.
   * @param nodeId - path node ID
   * @param oldTag - old tag name (may be any tag in the equivalence group)
   * @param newTag - new tag name (may be any tag in the equivalence group)
   */
  const editTagInFolder = useCallback(
    async (nodeId: string, oldTag: string, newTag: string) => {
      const node = nodeMap.current.get(nodeId);
      if (!node || node.kind !== 'directory') return;

      const cleanNewTag = newTag.trim();
      if (!cleanNewTag) return;

      // ensure tags are loaded
      const folderTags = await ensureFolderTags(node);

      // if oldTag is any tag in an equivalence group, fetch all equivalents
      let oldTagsToReplace = [oldTag];
      if (tagsData) {
        const oldRepresentative = getRepresentativeTag(
          oldTag,
          tagsData.equivalenceGroups
        );
        oldTagsToReplace = getAllEquivalents(
          oldRepresentative,
          tagsData.equivalenceGroups
        );
      }

      // check whether any old tag still exists
      const hasAnyOldTag = oldTagsToReplace.some((t) =>
        folderTags.tags.includes(t)
      );
      if (!hasAnyOldTag) return;

      // if newTag is any tag in an equivalence group, convert to the canonical tag
      let tagToAdd = cleanNewTag;
      if (tagsData) {
        tagToAdd = getRepresentativeTag(cleanNewTag, tagsData.equivalenceGroups);
      }

      // replace every equivalent tag with the new canonical tag
      const newFolderTags: FolderTags = {
        tags: folderTags.tags
          .filter((t) => !oldTagsToReplace.includes(t)) // remove every old equivalent tag
          .concat(tagToAdd) // add the new canonical tag
          .filter((t, index, arr) => arr.indexOf(t) === index) // dedupe
          .sort(),
      };

      setFolderTagsCache((prev) => ({ ...prev, [nodeId]: newFolderTags }));

      if (node.handle) {
        await saveFolderTags(
          node.handle as FileSystemDirectoryHandle,
          newFolderTags
        );
      } else if (node.path && window.electron?.saveFolderTagsByPath) {
        await window.electron.saveFolderTagsByPath(node.path, newFolderTags);
      }

      // if the new tag name differs from the old one and is not already in the global tag list, add it
      if (tagToAdd !== oldTag && !knownTags.includes(tagToAdd)) {
        await updateGlobalTags(tagToAdd);
      }
    },
    [ensureFolderTags, knownTags, updateGlobalTags, tagsData, nodeMap]
  );

  /**
   * Add a tag to multiple paths in bulk.
   * @param nodeIds - array of path node IDs
   * @param tag - tag to add
   */
  const batchAddTag = useCallback(
    async (nodeIds: string[], tag: string) => {
      const cleanTag = tag.trim();
      if (!cleanTag) return;

      // update the global tag list
      await updateGlobalTags(cleanTag);

      // add a tag to each path
      for (const nodeId of nodeIds) {
        await addTagToFolder(nodeId, cleanTag);
      }
    },
    [addTagToFolder, updateGlobalTags]
  );

  /**
   * Open the tag-manager window.
   */
  const openTagManager = useCallback(() => {
    setIsTagManagerOpen(true);
  }, []);

  /**
   * Close the tag-manager window.
   */
  const closeTagManager = useCallback(() => {
    setIsTagManagerOpen(false);
  }, []);

  /**
   * Handle a tag-list update.
   * @param tags - updated tag list
   */
  const handleTagsUpdated = useCallback(async (tags: string[]) => {
    setKnownTags(tags);
    // also update localStorage (backward compatibility)
    localStorage.setItem('immerseview_global_tags', JSON.stringify(tags));
    // reload the full tag data
    if (window.electron?.loadGlobalTagsData) {
      try {
        const data = await window.electron.loadGlobalTagsData();
        if (data) {
          setTagsData(data);
        }
      } catch (e) {
        console.error('Failed to reload tags data', e);
      }
    }
  }, []);

  return {
    // state
    currentTags,
    setCurrentTags,
    knownTags,
    tagsData,
    folderTagsCache,
    tagInput,
    setTagInput,
    isTagManagerOpen,
    // function
    updateGlobalTags,
    collectAllTagsFromNode,
    ensureFolderTags,
    removeTagFromAllFolders,
    handleDeleteTag,
    addTagToFolder,
    removeTagFromFolder,
    editTagInFolder,
    batchAddTag,
    openTagManager,
    closeTagManager,
    handleTagsUpdated,
  };
};

