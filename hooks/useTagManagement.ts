import { useState, useEffect, useCallback, type MutableRefObject } from 'react';
import { FileNode, FolderTags, GlobalTagsData, Tag } from '../types';
import { loadFolderTags, saveFolderTags } from '../services/fileSystem';
import {
  getRepresentativeTag,
  getAllEquivalents,
  getRepresentativeTags,
  updateEquivalenceGroups,
  stringToTag,
  tagToString,
  tagArrayIncludes,
  tagsEqual,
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
  const [currentTags, setCurrentTags] = useState<Tag[]>([]);
  /** Globally known tags (for autocomplete; labels of canonical tags only). */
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
   * @param newTag - new tag to add (single tag or array; string or Tag)
   */
  const updateGlobalTags = useCallback(
    async (newTag: string | string[] | Tag | Tag[]) => {
      // convert the input into a Tag array
      const normalizeToTags = (input: string | string[] | Tag | Tag[]): Tag[] => {
        if (Array.isArray(input)) {
          return input.map(t => typeof t === 'string' ? stringToTag(t) : t);
        }
        return [typeof input === 'string' ? stringToTag(input) : input];
      };
      
      const tagsToAdd = normalizeToTags(newTag);
      const trimmedTags = tagsToAdd
        .map(t => ({ ...t, label: t.label.trim() }))
        .filter(t => t.label);
      
      if (trimmedTags.length === 0) return;

      // if Electron is available, use the full tag-data structure
      if (window.electron?.loadGlobalTagsData && window.electron?.saveGlobalTagsData) {
        try {
          // always reload the latest tag data from the filesystem to avoid using stale component state
          // this ensures rapid consecutive calls always see the latest data
          let currentData = await window.electron.loadGlobalTagsData();
          
          // if no data exists, create an empty data structure
          if (!currentData) {
            currentData = {
              version: 2,
              tags: [],
              equivalenceGroups: [],
              tagToGroupMap: {},
            };
          }

          // figure out which tags need to be added (by label)
          const existingLabelsSet = new Set(currentData.tags.map(t => t.label));
          const newTagsToAdd: Tag[] = [];
          
          for (const tag of trimmedTags) {
            if (!existingLabelsSet.has(tag.label)) {
              newTagsToAdd.push(tag);
            }
          }

          if (newTagsToAdd.length > 0) {
            // create an equivalence group for each new tag (if it isn't in one already)
            const updatedGroups = [...currentData.equivalenceGroups];
            const allTagsMap = new Map<string, Tag>();
            currentData.tags.forEach(t => allTagsMap.set(t.label, t));
            
            for (const tag of newTagsToAdd) {
              // check whether the tag is already in some equivalence group (by label)
              const existingGroup = updatedGroups.find(g => 
                tagArrayIncludes(g.tagGroup, tag)
              );
              
              if (!existingGroup) {
                // create a new equivalence group (containing only this tag)
                updatedGroups.push({
                  idendifyTag: tag,
                  tagGroup: [tag],
                });
                allTagsMap.set(tag.label, tag);
              }
            }

            // update tag data
            const updatedData = updateEquivalenceGroups(
              {
                ...currentData,
                tags: Array.from(allTagsMap.values()).sort((a, b) => a.label.localeCompare(b.label)),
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
        // Web environment: only update knownTags (using labels)
        const newTagsSet = new Set<string>(knownTags);
        for (const tag of trimmedTags) {
          if (tag.label && !newTagsSet.has(tag.label)) {
            newTagsSet.add(tag.label);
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
   * @returns set of all tags (by label)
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

        // collect this folder's tags (by label)
        folderTags.tags.forEach((tag) => allTags.add(tag.label));

        // recursively process subdirectories
        if (node.children) {
          for (const child of node.children) {
            const childTags = await collectAllTagsFromNode(child);
            childTags.forEach((label) => allTags.add(label));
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
   * @param tag - tag to remove (string or Tag)
   */
  const removeTagFromAllFolders = useCallback(
    async (tag: string | Tag) => {
      // if the input is any tag from an equivalence group, fetch all equivalents
      const searchTag = typeof tag === 'string' ? stringToTag(tag) : tag;
      let tagsToRemove = [searchTag];
      if (tagsData) {
        tagsToRemove = getAllEquivalents(searchTag, tagsData.equivalenceGroups);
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
          const tagsToRemoveLabels = new Set(tagsToRemove.map(t => t.label));
          const hasAnyTag = folderTags.tags.some((t) =>
            tagsToRemoveLabels.has(t.label)
          );
          if (hasAnyTag) {
            const newFolderTags: FolderTags = {
              tags: folderTags.tags.filter((t) => !tagsToRemoveLabels.has(t.label)),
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
            const representative = getRepresentativeTag(searchTag, currentTagsData.equivalenceGroups);
            const group = currentTagsData.equivalenceGroups.find(
              (g) => tagsEqual(g.idendifyTag, representative)
            );

            if (group) {
              // when the user chooses "all", remove the entire equivalence group (including idendifyTag and tagGroup)
              const updatedGroups = currentTagsData.equivalenceGroups.filter(
                (g) => !tagsEqual(g.idendifyTag, representative)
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
              const tagLabel = typeof tag === 'string' ? tag : tag.label;
              const newKnownTags = knownTags.filter((t) => t !== tagLabel);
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
            ? tagToString(getRepresentativeTag(searchTag, tagsData.equivalenceGroups))
            : (typeof tag === 'string' ? tag : tag.label);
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
          ? tagToString(getRepresentativeTag(searchTag, tagsData.equivalenceGroups))
          : (typeof tag === 'string' ? tag : tag.label);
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
   * @param tag - tag to delete (string or Tag)
   * @returns the user's choice
   */
  const handleDeleteTag = useCallback(
    async (
      tag: string | Tag
    ): Promise<'all' | 'local' | 'cancel'> => {
      const tagLabel = typeof tag === 'string' ? tag : tag.label;
      return new Promise((resolve) => {
        setDeleteTagConfirm({
          isOpen: true,
          tag: tagLabel,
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
   * @param tag - tag to add (string or Tag; may be any tag in the equivalence group)
   */
  const addTagToFolder = useCallback(
    async (nodeId: string, tag: string | Tag) => {
      const node = nodeMap.current.get(nodeId);
      if (!node || node.kind !== 'directory') return;

      const searchTag = typeof tag === 'string' ? stringToTag(tag.trim()) : tag;
      if (!searchTag.label) return;

      // update the global tag list (will auto-create an equivalence group if needed)
      await updateGlobalTags(searchTag);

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
      let tagToAdd = searchTag;
      if (currentTagsData) {
        tagToAdd = getRepresentativeTag(searchTag, currentTagsData.equivalenceGroups);
      }

      // use a functional cache update so we add tags on top of the latest state
      // this avoids a race condition: even if multiple tags are added at once, they accumulate correctly
      let newFolderTags: FolderTags;
      
      // use a functional update so we build on the latest cache state
      setFolderTagsCache((prev) => {
        // prefer the latest data from the cache
        let currentTags: Tag[] = [];
        if (prev[nodeId]) {
          currentTags = prev[nodeId].tags;
        } else {
          // cache doesn't exist; return the current state and load from the filesystem later
          return prev;
        }

        // check whether the tag already exists
        if (tagArrayIncludes(currentTags, tagToAdd)) {
          // tag already exists; skip the update
          return prev;
        }

        // add a new tag
        const updatedTags = [...currentTags, tagToAdd].sort((a, b) => a.label.localeCompare(b.label));
        newFolderTags = { tags: updatedTags };
        return { ...prev, [nodeId]: newFolderTags };
      });

      // cache has no data; load from the filesystem
      if (!newFolderTags) {
        // reload from the filesystem (skip the cache) to get the latest data
        let folderTags: FolderTags = { tags: [] };
        if (node.handle) {
          const { loadFolderTags } = await import('../services/fileSystem');
          folderTags = await loadFolderTags(node.handle as FileSystemDirectoryHandle);
        } else if (node.path && window.electron?.loadFolderTagsByPath) {
          folderTags = await window.electron.loadFolderTagsByPath(node.path);
        }
        
        // recheck the cache (it may have been updated during loading)
        let shouldUseCache = false;
        setFolderTagsCache((prev) => {
          if (prev[nodeId]) {
            // cache exists; use the latest data from the cache
            const cachedTags = prev[nodeId].tags;
            if (tagArrayIncludes(cachedTags, tagToAdd)) {
              newFolderTags = prev[nodeId];
              shouldUseCache = true;
              return prev;
            }
            const updatedTags = [...cachedTags, tagToAdd].sort((a, b) => a.label.localeCompare(b.label));
            newFolderTags = { tags: updatedTags };
            return { ...prev, [nodeId]: newFolderTags };
          }
          // cache still empty; use the data loaded from the filesystem
          if (tagArrayIncludes(folderTags.tags, tagToAdd)) {
            newFolderTags = folderTags;
            return { ...prev, [nodeId]: folderTags };
          }
          const updatedTags = [...folderTags.tags, tagToAdd].sort((a, b) => a.label.localeCompare(b.label));
          newFolderTags = { tags: updatedTags };
          return { ...prev, [nodeId]: newFolderTags };
        });
        
        // if the cache was used, newFolderTags is already set; no need to set it again
        if (shouldUseCache && newFolderTags) {
          // tag already exists; return directly
          return;
        }
      }

      if (node.handle) {
        await saveFolderTags(
          node.handle as FileSystemDirectoryHandle,
          newFolderTags
        );
      } else if (node.path && window.electron?.saveFolderTagsByPath) {
        await window.electron.saveFolderTagsByPath(node.path, newFolderTags);
      }
    },
    [ensureFolderTags, updateGlobalTags, tagsData, nodeMap, folderTagsCache]
  );

  /**
   * Remove a tag from a given path directly, without showing a confirmation dialog.
   * Used in contexts like slideshow mode that already have their own confirmation.
   * @param nodeId - path node ID
   * @param tag - tag to remove (string or Tag, the canonical tag)
   * @param mode - removal mode: 'all' removes from every folder and global, 'local' removes only from the current folder
   * @returns whether the tag was also removed from the global tag list
   */
  const removeTagFromFolderDirect = useCallback(
    async (nodeId: string, tag: string | Tag, mode: 'all' | 'local'): Promise<boolean> => {
      try {
        const node = nodeMap.current.get(nodeId);
        if (!node || node.kind !== 'directory') {
          return false;
        }

        // ensure tags are loaded
        const folderTags = await ensureFolderTags(node);

        // if the input is any tag from an equivalence group, convert to the canonical tag
        const searchTag = typeof tag === 'string' ? stringToTag(tag) : tag;
        let tagToRemove = searchTag;
        if (tagsData && tagsData.equivalenceGroups) {
          tagToRemove = getRepresentativeTag(searchTag, tagsData.equivalenceGroups);
        }

        if (!tagArrayIncludes(folderTags.tags, tagToRemove)) {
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
          const equivalentsLabels = new Set(allEquivalents.map(t => t.label));
          const newFolderTags: FolderTags = {
            tags: folderTags.tags.filter((t) => !equivalentsLabels.has(t.label)),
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
   * @param tag - tag to remove (string or Tag, the canonical tag)
   * @returns whether the tag was also removed from the global tag list
   */
  const removeTagFromFolder = useCallback(
    async (nodeId: string, tag: string | Tag): Promise<boolean> => {
      try {
        const node = nodeMap.current.get(nodeId);
        if (!node || node.kind !== 'directory') {
          return false;
        }

        // ensure tags are loaded
        const folderTags = await ensureFolderTags(node);

        // if the input is any tag from an equivalence group, convert to the canonical tag
        const searchTag = typeof tag === 'string' ? stringToTag(tag) : tag;
        let tagToRemove = searchTag;
        if (tagsData && tagsData.equivalenceGroups) {
          tagToRemove = getRepresentativeTag(searchTag, tagsData.equivalenceGroups);
        }

        if (!tagArrayIncludes(folderTags.tags, tagToRemove)) {
          return false;
        }

        // use a dialog to ask the user
        return new Promise((resolve) => {
          setDeleteTagConfirm({
            isOpen: true,
            tag: tagToRemove.label,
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
                const equivalentsLabels = new Set(allEquivalents.map(t => t.label));
                const newFolderTags: FolderTags = {
                  tags: folderTags.tags.filter((t) => !equivalentsLabels.has(t.label)),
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
   * @param oldTag - old tag name (string or Tag; may be any tag in the equivalence group)
   * @param newTag - new tag name (string or Tag; may be any tag in the equivalence group)
   */
  const editTagInFolder = useCallback(
    async (nodeId: string, oldTag: string | Tag, newTag: string | Tag) => {
      const node = nodeMap.current.get(nodeId);
      if (!node || node.kind !== 'directory') return;

      const oldSearchTag = typeof oldTag === 'string' ? stringToTag(oldTag) : oldTag;
      const newSearchTag = typeof newTag === 'string' ? stringToTag(newTag.trim()) : newTag;
      
      if (!newSearchTag.label) return;

      // ensure tags are loaded
      const folderTags = await ensureFolderTags(node);

      // if oldTag is any tag in an equivalence group, fetch all equivalents
      let oldTagsToReplace: Tag[] = [oldSearchTag];
      let oldGroup: TagEquivalenceGroup | null = null;
      if (tagsData) {
        const oldRepresentative = getRepresentativeTag(
          oldSearchTag,
          tagsData.equivalenceGroups
        );
        oldTagsToReplace = getAllEquivalents(
          oldRepresentative,
          tagsData.equivalenceGroups
        );
        // find the equivalence group containing oldTag
        oldGroup = tagsData.equivalenceGroups.find(
          (g) => tagsEqual(g.idendifyTag, oldRepresentative)
        ) || null;
      }

      // check whether any old tag still exists
      const oldTagsLabels = new Set(oldTagsToReplace.map(t => t.label));
      const hasAnyOldTag = folderTags.tags.some((t) =>
        oldTagsLabels.has(t.label)
      );
      if (!hasAnyOldTag) return;

      // check whether newTag is in the equivalence group (including equivalents)
      let tagToAdd = newSearchTag;
      let newTagExistsInGlobal = false;
      let newTagGroup: TagEquivalenceGroup | null = null;
      
      if (tagsData) {
        // check whether newTag already exists in the equivalence group
        const newTagRepresentative = getRepresentativeTag(
          newSearchTag,
          tagsData.equivalenceGroups
        );
        
        // if the canonical tag differs from newTag, newTag already exists in the equivalence group
        if (!tagsEqual(newTagRepresentative, newSearchTag)) {
          // newTag is already in the equivalence group; use the canonical tag
          tagToAdd = newTagRepresentative;
          newTagExistsInGlobal = true;
          // find the equivalence group containing newTag
          newTagGroup = tagsData.equivalenceGroups.find(
            (g) => tagsEqual(g.idendifyTag, newTagRepresentative)
          ) || null;
        } else {
          // newTag is not in any equivalence group; check whether it's in knownTags
          if (knownTags.includes(newSearchTag.label)) {
            newTagExistsInGlobal = true;
          }
        }
      } else {
        // no equivalence-group data; check only knownTags
        if (knownTags.includes(newSearchTag.label)) {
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
              oldSearchTag,
              currentTagsData.equivalenceGroups
            );
            const currentOldGroup = currentTagsData.equivalenceGroups.find(
              (g) => tagsEqual(g.idendifyTag, currentOldRepresentative)
            );

            if (currentOldGroup) {
              // if newTag is already in the same equivalence group, no group update is needed
              if (tagArrayIncludes(currentOldGroup.tagGroup, newSearchTag)) {
                // newTag is already in the equivalence group; use the canonical tag
                tagToAdd = currentOldGroup.idendifyTag;
              } else {
                // if newTag is in another equivalence group, merge the two groups
                const currentNewRepresentative = getRepresentativeTag(
                  newSearchTag,
                  currentTagsData.equivalenceGroups
                );
                const currentNewGroup = currentTagsData.equivalenceGroups.find(
                  (g) => tagsEqual(g.idendifyTag, currentNewRepresentative)
                );

                if (currentNewGroup && !tagsEqual(currentNewGroup.idendifyTag, currentOldGroup.idendifyTag)) {
                  // merge two equivalence groups: add every tag from newTag's group into oldTag's group
                  const mergedTagGroupMap = new Map<string, Tag>();
                  // remove oldTag
                  currentOldGroup.tagGroup
                    .filter((t) => !tagsEqual(t, oldSearchTag))
                    .forEach(t => mergedTagGroupMap.set(t.label, t));
                  // add every tag from newTag's group
                  currentNewGroup.tagGroup.forEach(t => mergedTagGroupMap.set(t.label, t));
                  // ensure newTag is in the list
                  mergedTagGroupMap.set(newSearchTag.label, newSearchTag);
                  
                  const mergedTagGroup = Array.from(mergedTagGroupMap.values());
                  
                  // update the equivalence group: remove oldTag, add every tag from newTag's group
                  const updatedGroups = currentTagsData.equivalenceGroups
                    .filter((g) => !tagsEqual(g.idendifyTag, currentOldGroup.idendifyTag) && !tagsEqual(g.idendifyTag, currentNewGroup.idendifyTag))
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
                  const updatedTagGroupMap = new Map<string, Tag>();
                  // remove oldTag
                  currentOldGroup.tagGroup
                    .filter((t) => !tagsEqual(t, oldSearchTag))
                    .forEach(t => updatedTagGroupMap.set(t.label, t));
                  // add newTag
                  updatedTagGroupMap.set(newSearchTag.label, newSearchTag);
                  
                  const updatedTagGroup = Array.from(updatedTagGroupMap.values());
                  
                  const updatedGroups = currentTagsData.equivalenceGroups.map((g) =>
                    tagsEqual(g.idendifyTag, currentOldGroup.idendifyTag)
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
        await updateGlobalTags(newSearchTag);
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
          newSearchTag,
          updatedTagsData.equivalenceGroups
        );
        tagToAdd = finalTagToAddRepresentative;
      }

      // oldTagsToReplace must reflect every equivalent tag before the group update
      // so that tags in the folder are replaced correctly
      // ensure oldTag itself is in oldTagsToReplace (even if it's no longer in the equivalence group)
      if (!oldTagsToReplace.some(t => tagsEqual(t, oldSearchTag))) {
        oldTagsToReplace = [oldSearchTag, ...oldTagsToReplace];
      }

      // replace every equivalent tag with the new one (use the canonical tag if it's an equivalent)
      // remove every old equivalent tag from the folder and add the new canonical tag
      const oldTagsLabelsSet = new Set(oldTagsToReplace.map(t => t.label));
      const tagsAfterRemove = folderTags.tags.filter((t) => !oldTagsLabelsSet.has(t.label));
      
      // if tagToAdd is not in the post-removal list, add it
      const tagToAddExists = tagArrayIncludes(tagsAfterRemove, tagToAdd);
      const finalTags = tagToAddExists 
        ? tagsAfterRemove 
        : [...tagsAfterRemove, tagToAdd];
      
      // dedupe and sort
      const finalTagsMap = new Map<string, Tag>();
      finalTags.forEach(t => finalTagsMap.set(t.label, t));
      
      const newFolderTags: FolderTags = {
        tags: Array.from(finalTagsMap.values()).sort((a, b) => a.label.localeCompare(b.label)),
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
   * @param tag - tag to add (string or Tag)
   */
  const batchAddTag = useCallback(
    async (nodeIds: string[], tag: string | Tag) => {
      const searchTag = typeof tag === 'string' ? stringToTag(tag.trim()) : tag;
      if (!searchTag.label) return;

      // update the global tag list
      await updateGlobalTags(searchTag);

      // add a tag to each path
      for (const nodeId of nodeIds) {
        await addTagToFolder(nodeId, searchTag);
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
   * Reload tag data.
   */
  const reloadTagsData = useCallback(async () => {
    if (window.electron?.loadGlobalTagsData) {
      try {
        const data = await window.electron.loadGlobalTagsData();
        if (data) {
          setTagsData(data);
          const representativeTags = getRepresentativeTags(data);
          setKnownTags(representativeTags);
        }
      } catch (e) {
        console.error('Failed to reload tags data', e);
      }
    }
  }, []);

  /**
   * Sync-update a tag across all folders (when idendifyTag changes).
   * @param oldIdendifyTag - previous primary display tag (string or Tag)
   * @param newIdendifyTag - new primary display tag (string or Tag)
   * @param tagGroup - all tags in the group (Tag array)
   */
  const syncTagToAllFolders = useCallback(
    async (
      oldIdendifyTag: string | Tag,
      newIdendifyTag: string | Tag,
      tagGroup: Tag[]
    ) => {
      const oldTag = typeof oldIdendifyTag === 'string' ? stringToTag(oldIdendifyTag) : oldIdendifyTag;
      const newTag = typeof newIdendifyTag === 'string' ? stringToTag(newIdendifyTag) : newIdendifyTag;
      const tagGroupLabels = new Set(tagGroup.map(t => t.label));
      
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
          const hasAnyTag = folderTags.tags.some((tag) =>
            tagGroupLabels.has(tag.label)
          );

          if (hasAnyTag) {
            // replace every equivalent tag with the new idendifyTag
            const updatedTagsMap = new Map<string, Tag>();
            folderTags.tags.forEach((tag) => {
              if (tagGroupLabels.has(tag.label)) {
                updatedTagsMap.set(newTag.label, newTag);
              } else {
                updatedTagsMap.set(tag.label, tag);
              }
            });

            const updatedTags = Array.from(updatedTagsMap.values())
              .sort((a, b) => a.label.localeCompare(b.label));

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
    reloadTagsData,
  };
};

