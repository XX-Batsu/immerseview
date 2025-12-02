import { useState, useEffect, useCallback, type MutableRefObject } from 'react';
import { FileNode, FolderTags, GlobalTagsData } from '../types';
import { loadFolderTags, saveFolderTags } from '../services/fileSystem';
import {
  getRepresentativeTag,
  getAllEquivalents,
  getRepresentativeTags,
  updateEquivalenceGroups,
} from '../utils/tagEquivalence';

/**
 * Tag-management hook.
 * Handles tag CRUD, equivalent-tag handling, and global-tag management.
 */
export const useTagManagement = (
  rootNodes: FileNode[],
  nodeMap: MutableRefObject<Map<string, FileNode>>,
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
  /** Delete-tag confirmation-dialog state. */
  const [deleteTagConfirm, setDeleteTagConfirm] = useState<{
    isOpen: boolean;
    tag: string;
    nodeId?: string; // optional: if provided, delete from this specific folder
    resolve: (result: 'all' | 'local' | 'cancel') => void;
  } | null>(null);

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
   * Existing equivalence-group relations are preserved.
   * @param newTag - new tag to add (single tag or array)
   */
  const updateGlobalTags = useCallback(
    async (newTag: string | string[]) => {
      const tagsToAdd = Array.isArray(newTag) ? newTag : [newTag];
      const trimmedTags = tagsToAdd.map(t => t?.trim()).filter(t => t);
      
      if (trimmedTags.length === 0) return;

      // if Electron is available, use the full tag-data structure
      if (window.electron?.loadGlobalTagsData && window.electron?.saveGlobalTagsData) {
        try {
          // load the existing tag data
          let currentData = tagsData;
          if (!currentData) {
            currentData = await window.electron.loadGlobalTagsData();
          }
          
          // if no data exists, create an empty data structure
          if (!currentData) {
            currentData = {
              version: 2,
              tags: [],
              equivalenceGroups: [],
              tagToGroupMap: {},
            };
          }

          // figure out which tags need to be added (case-sensitive)
          const existingTagsSet = new Set(currentData.tags);
          const newTagsToAdd: string[] = [];
          
          for (const tag of trimmedTags) {
            if (!existingTagsSet.has(tag)) {
              newTagsToAdd.push(tag);
            }
          }

          if (newTagsToAdd.length > 0) {
            // create an equivalence group for each new tag (if it isn't in one already)
            const updatedGroups = [...currentData.equivalenceGroups];
            const allTagsSet = new Set(currentData.tags);
            
            for (const tag of newTagsToAdd) {
              // check whether the tag is already in some equivalence group (case-sensitive)
              const existingGroup = updatedGroups.find(g => 
                g.tagGroup.some(eq => eq === tag)
              );
              
              if (!existingGroup) {
                // create a new equivalence group (containing only this tag)
                updatedGroups.push({
                  idendifyTag: tag,
                  tagGroup: [tag],
                });
                allTagsSet.add(tag);
              }
            }

            // update tag data
            const updatedData = updateEquivalenceGroups(
              {
                ...currentData,
                tags: Array.from(allTagsSet).sort(),
              },
              updatedGroups
            );

            // save to file
            await window.electron.saveGlobalTagsData(updatedData);
            setTagsData(updatedData);
            
            // update knownTags (the primary-display-tag list)
            const representativeTags = updatedData.equivalenceGroups.map(g => g.idendifyTag).sort();
            setKnownTags(representativeTags);
            
            // also save to localStorage (for backward compatibility)
            localStorage.setItem(
              'immerseview_global_tags',
              JSON.stringify(representativeTags)
            );
          }
        } catch (e) {
          console.error('Failed to update global tags with equivalence groups', e);
          // fall back to the older method
          const newTagsSet = new Set<string>(knownTags);
          for (const tag of trimmedTags) {
            if (tag && !newTagsSet.has(tag)) {
              newTagsSet.add(tag);
            }
          }
          const updated = Array.from(newTagsSet).sort();
          setKnownTags(updated);
          localStorage.setItem(
            'immerseview_global_tags',
            JSON.stringify(updated)
          );
        }
      } else {
        // Web environment: only update knownTags
        const newTagsSet = new Set<string>(knownTags);
        for (const tag of trimmedTags) {
          if (tag && !newTagsSet.has(tag)) {
            newTagsSet.add(tag);
          }
        }
        const updated = Array.from(newTagsSet).sort();
        setKnownTags(updated);
        localStorage.setItem(
          'immerseview_global_tags',
          JSON.stringify(updated)
        );
      }
    },
    [knownTags, tagsData]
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
      // update the global tag data (remove the entire equivalence group, including idendifyTag and tagGroup)
      if (tagsData && window.electron?.loadGlobalTagsData && window.electron?.saveGlobalTagsData) {
        try {
          // reload the latest tag data
          const currentTagsData = await window.electron.loadGlobalTagsData();
          if (currentTagsData) {
            // find the equivalence group containing the tag
            const representative = getRepresentativeTag(tag, currentTagsData.equivalenceGroups);
            const group = currentTagsData.equivalenceGroups.find(
              (g) => g.idendifyTag === representative
            );

            if (group) {
              // when the user chooses "all", remove the entire equivalence group (including idendifyTag and tagGroup)
              const updatedGroups = currentTagsData.equivalenceGroups.filter(
                (g) => g.idendifyTag !== representative
              );

              const updatedData = updateEquivalenceGroups(currentTagsData, updatedGroups);
              await window.electron.saveGlobalTagsData(updatedData);
              setTagsData(updatedData);
              
              // update knownTags
              const representativeTags = updatedData.equivalenceGroups.map(g => g.idendifyTag).sort();
              setKnownTags(representativeTags);
              localStorage.setItem(
                'immerseview_global_tags',
                JSON.stringify(representativeTags)
              );
            } else {
              // tag is not in any equivalence group; only remove it from knownTags
              const newKnownTags = knownTags.filter((t) => t !== tag);
              setKnownTags(newKnownTags);
              localStorage.setItem(
                'immerseview_global_tags',
                JSON.stringify(newKnownTags)
              );
              if (window.electron?.saveGlobalTags) {
                await window.electron.saveGlobalTags(newKnownTags);
              }
            }
          }
        } catch (e) {
          console.error('Failed to update equivalence groups when removing tag', e);
          // fall back to the older method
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
        }
      } else {
        // no equivalence-group data; only remove from knownTags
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
    ): Promise<'all' | 'local' | 'cancel'> => {
      return new Promise((resolve) => {
        setDeleteTagConfirm({
          isOpen: true,
          tag,
          resolve,
        });
      });
    },
    []
  );

  /**
   * Handle the result of the delete-tag confirmation dialog.
   * @param result - the user's choice
   */
  const handleDeleteTagConfirmResult = useCallback(
    async (result: 'all' | 'local' | 'cancel') => {
      if (!deleteTagConfirm) return;

      const { tag, nodeId, resolve } = deleteTagConfirm;
      setDeleteTagConfirm(null);

      // if nodeId is provided, this came from removeTagFromFolder (context menu)
      // the resolve function already includes the handling logic; just call it
      if (nodeId) {
        await resolve(result);
        return;
      }

      // otherwise this came from handleDeleteTag (tag-manager window)
      if (result === 'all') {
        // user chose "all": delete from global, this folder, and every imported folder
        await removeTagFromAllFolders(tag);
        resolve('all');
      } else if (result === 'local') {
        // user chose "local": only remove from this folder, leaving global untouched
        // but for the tag-manager window this option should not appear (no nodeId is provided)
        resolve('local');
      } else {
        // user chose "cancel"
        resolve('cancel');
      }
    },
    [deleteTagConfirm, removeTagFromAllFolders]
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

      // update the global tag list (will auto-create an equivalence group if needed)
      await updateGlobalTags(cleanTag);

      // reload the latest tag data to pick up the correct equivalence-group info
      let currentTagsData = tagsData;
      if (window.electron?.loadGlobalTagsData) {
        const latestData = await window.electron.loadGlobalTagsData();
        if (latestData) {
          currentTagsData = latestData;
          setTagsData(latestData);
        }
      }

      // if the input is any tag from an equivalence group, convert to the canonical tag
      let tagToAdd = cleanTag;
      if (currentTagsData) {
        tagToAdd = getRepresentativeTag(cleanTag, currentTagsData.equivalenceGroups);
      }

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
   * Remove a tag from a given path directly, without showing a confirmation dialog.
   * Used in contexts like slideshow mode that already have their own confirmation.
   * @param nodeId - path node ID
   * @param tag - tag to remove (the canonical tag)
   * @param mode - removal mode: 'all' removes from every folder and global, 'local' removes only from the current folder
   * @returns whether the tag was also removed from the global tag list
   */
  const removeTagFromFolderDirect = useCallback(
    async (nodeId: string, tag: string, mode: 'all' | 'local'): Promise<boolean> => {
      try {
        const node = nodeMap.current.get(nodeId);
        if (!node || node.kind !== 'directory') {
          return false;
        }

        // ensure tags are loaded
        const folderTags = await ensureFolderTags(node);

        // if the input is any tag from an equivalence group, convert to the canonical tag
        let tagToRemove = tag;
        if (tagsData && tagsData.equivalenceGroups) {
          tagToRemove = getRepresentativeTag(tag, tagsData.equivalenceGroups);
        }

        if (!folderTags.tags.includes(tagToRemove)) {
          return false;
        }

        // fetch every equivalent tag
        const allEquivalents = tagsData && tagsData.equivalenceGroups
          ? getAllEquivalents(tagToRemove, tagsData.equivalenceGroups)
          : [tagToRemove];

        if (mode === 'all') {
          // user chose "all": remove from every folder and global
          await removeTagFromAllFolders(tagToRemove);
          return true;
        } else {
          // user chose "local": only remove from the current folder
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

          // if the currently previewed file is in this folder, refresh the current tags
          if (previewNode && previewNode.parentId === nodeId) {
            setCurrentTags(newFolderTags.tags);
          }

          return false;
        }
      } catch (error) {
        console.error("[useTagManagement] removeTagFromFolderDirect 發生錯誤", { error, nodeId, tag, mode });
        throw error;
      }
    },
    [ensureFolderTags, removeTagFromAllFolders, tagsData, nodeMap, previewNode, setCurrentTags]
  );

  /**
   * Remove a tag from the given path.
   * @param nodeId - path node ID
   * @param tag - tag to remove (the canonical tag)
   * @returns whether the tag was also removed from the global tag list
   */
  const removeTagFromFolder = useCallback(
    async (nodeId: string, tag: string): Promise<boolean> => {
      try {
        const node = nodeMap.current.get(nodeId);
        if (!node || node.kind !== 'directory') {
          return false;
        }

        // ensure tags are loaded
        const folderTags = await ensureFolderTags(node);

        // if the input is any tag from an equivalence group, convert to the canonical tag
        let tagToRemove = tag;
        if (tagsData && tagsData.equivalenceGroups) {
          tagToRemove = getRepresentativeTag(tag, tagsData.equivalenceGroups);
        }

        if (!folderTags.tags.includes(tagToRemove)) {
          return false;
        }

        // use a dialog to ask the user
        return new Promise((resolve) => {
          setDeleteTagConfirm({
            isOpen: true,
            tag: tagToRemove,
            nodeId,
            resolve: async (result: 'all' | 'local' | 'cancel') => {
              if (result === 'cancel') {
                resolve(false);
                return;
              }

              // fetch every equivalent tag
              const allEquivalents = tagsData && tagsData.equivalenceGroups
                ? getAllEquivalents(tagToRemove, tagsData.equivalenceGroups)
                : [tagToRemove];

              if (result === 'all') {
                // user chose "all": remove from every folder and global
                await removeTagFromAllFolders(tagToRemove);
                resolve(true);
              } else {
                // user chose "local": only remove from the current folder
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
                resolve(false);
              }
            },
          });
        });
      } catch (error) {
        console.error("[useTagManagement] removeTagFromFolder 發生錯誤", { error, nodeId, tag });
        throw error;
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
      let oldGroup: { idendifyTag: string; tagGroup: string[] } | null = null;
      if (tagsData) {
        const oldRepresentative = getRepresentativeTag(
          oldTag,
          tagsData.equivalenceGroups
        );
        oldTagsToReplace = getAllEquivalents(
          oldRepresentative,
          tagsData.equivalenceGroups
        );
        // find the equivalence group containing oldTag
        oldGroup = tagsData.equivalenceGroups.find(
          (g) => g.idendifyTag === oldRepresentative
        ) || null;
      }

      // check whether any old tag still exists
      const hasAnyOldTag = oldTagsToReplace.some((t) =>
        folderTags.tags.includes(t)
      );
      if (!hasAnyOldTag) return;

      // check whether newTag is in the equivalence group (including equivalents)
      let tagToAdd = cleanNewTag;
      let newTagExistsInGlobal = false;
      let newTagGroup: { idendifyTag: string; tagGroup: string[] } | null = null;
      
      if (tagsData) {
        // check whether newTag already exists in the equivalence group
        const newTagRepresentative = getRepresentativeTag(
          cleanNewTag,
          tagsData.equivalenceGroups
        );
        
        // if the canonical tag differs from newTag, newTag already exists in the equivalence group
        if (newTagRepresentative !== cleanNewTag) {
          // newTag is already in the equivalence group; use the canonical tag
          tagToAdd = newTagRepresentative;
          newTagExistsInGlobal = true;
          // find the equivalence group containing newTag
          newTagGroup = tagsData.equivalenceGroups.find(
            (g) => g.idendifyTag === newTagRepresentative
          ) || null;
        } else {
          // newTag is not in any equivalence group; check whether it's in knownTags
          if (knownTags.includes(cleanNewTag)) {
            newTagExistsInGlobal = true;
          }
        }
      } else {
        // no equivalence-group data; check only knownTags
        if (knownTags.includes(cleanNewTag)) {
          newTagExistsInGlobal = true;
        }
      }

      // if oldTag is in the equivalence group, update the group
      let updatedTagsData = tagsData;
      if (oldGroup && tagsData && window.electron?.loadGlobalTagsData && window.electron?.saveGlobalTagsData) {
        try {
          // reload the latest tag data
          const currentTagsData = await window.electron.loadGlobalTagsData();
          if (currentTagsData) {
            // find the equivalence group containing oldTag (using the latest data)
            const currentOldRepresentative = getRepresentativeTag(
              oldTag,
              currentTagsData.equivalenceGroups
            );
            const currentOldGroup = currentTagsData.equivalenceGroups.find(
              (g) => g.idendifyTag === currentOldRepresentative
            );

            if (currentOldGroup) {
              // if newTag is already in the same equivalence group, no group update is needed
              if (currentOldGroup.tagGroup.includes(cleanNewTag)) {
                // newTag is already in the equivalence group; use the canonical tag
                tagToAdd = currentOldGroup.idendifyTag;
              } else {
                // if newTag is in another equivalence group, merge the two groups
                const currentNewRepresentative = getRepresentativeTag(
                  cleanNewTag,
                  currentTagsData.equivalenceGroups
                );
                const currentNewGroup = currentTagsData.equivalenceGroups.find(
                  (g) => g.idendifyTag === currentNewRepresentative
                );

                if (currentNewGroup && currentNewGroup.idendifyTag !== currentOldGroup.idendifyTag) {
                  // merge two equivalence groups: add every tag from newTag's group into oldTag's group
                  const mergedTagGroup = [
                    ...new Set([
                      ...currentOldGroup.tagGroup.filter((t) => t !== oldTag), // remove oldTag
                      ...currentNewGroup.tagGroup, // add every tag from newTag's group
                      cleanNewTag, // ensure newTag is in the list
                    ]),
                  ];
                  
                  // update the equivalence group: remove oldTag, add every tag from newTag's group
                  const updatedGroups = currentTagsData.equivalenceGroups
                    .filter((g) => g.idendifyTag !== currentOldGroup.idendifyTag && g.idendifyTag !== currentNewGroup.idendifyTag)
                    .concat({
                      idendifyTag: currentOldGroup.idendifyTag, // keep the previous primary display tag
                      tagGroup: mergedTagGroup,
                    });

                  const updatedData = updateEquivalenceGroups(currentTagsData, updatedGroups);
                  await window.electron.saveGlobalTagsData(updatedData);
                  setTagsData(updatedData);
                  updatedTagsData = updatedData;
                  
                  // use the canonical tag
                  tagToAdd = currentOldGroup.idendifyTag;
                } else {
                  // newTag is not in any equivalence group; add newTag to oldTag's group
                  const updatedTagGroup = [
                    ...currentOldGroup.tagGroup.filter((t) => t !== oldTag), // remove oldTag
                    cleanNewTag, // add newTag
                  ];
                  
                  const updatedGroups = currentTagsData.equivalenceGroups.map((g) =>
                    g.idendifyTag === currentOldGroup.idendifyTag
                      ? { ...g, tagGroup: updatedTagGroup }
                      : g
                  );

                  const updatedData = updateEquivalenceGroups(currentTagsData, updatedGroups);
                  await window.electron.saveGlobalTagsData(updatedData);
                  setTagsData(updatedData);
                  updatedTagsData = updatedData;
                  
                  // use the canonical tag
                  tagToAdd = currentOldGroup.idendifyTag;
                }
              }
              newTagExistsInGlobal = true;
            }
          }
        } catch (e) {
          console.error('Failed to update equivalence groups', e);
        }
      }

      // if newTag does not exist in global tags, add it
      if (!newTagExistsInGlobal) {
        await updateGlobalTags(cleanNewTag);
        // reload tag data
        if (window.electron?.loadGlobalTagsData) {
          const latestTagsData = await window.electron.loadGlobalTagsData();
          if (latestTagsData) {
            updatedTagsData = latestTagsData;
            setTagsData(latestTagsData);
          }
        }
      }

      // recompute tagToAdd using the updated tag data
      if (updatedTagsData) {
        const finalTagToAddRepresentative = getRepresentativeTag(
          cleanNewTag,
          updatedTagsData.equivalenceGroups
        );
        tagToAdd = finalTagToAddRepresentative;
      }

      // oldTagsToReplace must reflect every equivalent tag before the group update
      // so that tags in the folder are replaced correctly
      // ensure oldTag itself is in oldTagsToReplace (even if it's no longer in the equivalence group)
      if (!oldTagsToReplace.includes(oldTag)) {
        oldTagsToReplace = [oldTag, ...oldTagsToReplace];
      }

      // replace every equivalent tag with the new one (use the canonical tag if it's an equivalent)
      // remove every old equivalent tag from the folder and add the new canonical tag
      const tagsAfterRemove = folderTags.tags.filter((t) => !oldTagsToReplace.includes(t));
      
      // if tagToAdd is not in the post-removal list, add it
      const finalTags = tagsAfterRemove.includes(tagToAdd) 
        ? tagsAfterRemove 
        : [...tagsAfterRemove, tagToAdd];
      
      const newFolderTags: FolderTags = {
        tags: finalTags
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

  /**
   * Sync-update a tag across all folders (when idendifyTag changes).
   * @param oldIdendifyTag - previous primary display tag
   * @param newIdendifyTag - new primary display tag
   * @param tagGroup - all tags in the group
   */
  const syncTagToAllFolders = useCallback(
    async (
      oldIdendifyTag: string,
      newIdendifyTag: string,
      tagGroup: string[]
    ) => {
      // recursively process every directory node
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

          // check whether it contains any tag in this tag group
          const hasAnyTag = tagGroup.some((tag) =>
            folderTags.tags.includes(tag)
          );

          if (hasAnyTag) {
            // replace every equivalent tag with the new idendifyTag
            const updatedTags = folderTags.tags
              .map((tag) => (tagGroup.includes(tag) ? newIdendifyTag : tag))
              .filter((tag, index, arr) => arr.indexOf(tag) === index) // dedupe
              .sort();

            const newFolderTags: FolderTags = { tags: updatedTags };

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
    },
    [rootNodes, previewNode, setCurrentTags]
  );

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
    deleteTagConfirm,
    // function
    updateGlobalTags,
    collectAllTagsFromNode,
    ensureFolderTags,
    removeTagFromAllFolders,
    handleDeleteTag,
    handleDeleteTagConfirmResult,
    addTagToFolder,
    removeTagFromFolder,
    removeTagFromFolderDirect,
    editTagInFolder,
    batchAddTag,
    syncTagToAllFolders,
    openTagManager,
    closeTagManager,
    handleTagsUpdated,
  };
};

