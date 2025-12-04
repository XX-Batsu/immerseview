import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  X,
  Search,
  Plus,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronRight,
  GripVertical,
} from "lucide-react";
import { GlobalTagsData, TagEquivalenceGroup, Tag } from "../types";
import {
  findMatchingRepresentatives,
  getRepresentativeTags,
  updateEquivalenceGroups,
  getAllEquivalents,
  tagToString,
  tagsEqual,
  tagArrayIncludes,
  stringToTag,
} from "../utils/tagEquivalence";

/**
 * Props for TagManagerView.
 */
interface TagManagerViewProps {
  /** Whether to show the window. */
  isOpen: boolean;
  /** Close the window. */
  onClose: () => void;
  /** Callback when a tag is deleted; returns whether to remove it from every folder. */
  onDeleteTag: (tag: string) => Promise<"all" | "local" | "cancel">;
  /** Callback when the tag list is updated. */
  onTagsUpdated?: (tags: string[]) => void;
  /** Sync a tag to every folder. */
  syncTagToAllFolders?: (
    oldIdendifyTag: string,
    newIdendifyTag: string,
    tagGroup: Tag[]
  ) => Promise<void>;
  /** Remove the tag from every folder. */
  removeTagFromAllFolders?: (tag: string) => Promise<void>;
}

/**
 * Tag-manager window.
 * Provides reading, adding, and deleting of tags, with equivalent-tag support.
 */
export const TagManagerView: React.FC<TagManagerViewProps> = ({
  isOpen,
  onClose,
  onDeleteTag,
  onTagsUpdated,
  syncTagToAllFolders,
  removeTagFromAllFolders,
}) => {
  const [tagsData, setTagsData] = useState<GlobalTagsData | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [newTagInput, setNewTagInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Expanded tag groups (idendifyTag -> true). */
  const [expandedTags, setExpandedTags] = useState<Set<string>>(new Set());
  /** Tag group currently adding an equivalent tag. */
  const [addingEquivalenceTag, setAddingEquivalenceTag] = useState<
    string | null
  >(null);
  /** Input value for adding an equivalent tag. */
  const [newEquivalenceInput, setNewEquivalenceInput] = useState("");
  /** Drag-related state. */
  const [draggedTag, setDraggedTag] = useState<{
    groupId: string;
    tag: string;
  } | null>(null);
  const dragOverRef = useRef<string | null>(null);

  /**
   * Load tag data.
   */
  const loadTags = useCallback(async () => {
    if (!window.electron?.loadGlobalTagsData) {
      setError("Electron 環境不可用");
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const data = await window.electron.loadGlobalTagsData();
      if (data) {
        setTagsData(data);
      } else {
        // if no data exists, create an empty data structure
        setTagsData({
          version: 2,
          tags: [],
          equivalenceGroups: [],
          tagToGroupMap: {},
        });
      }
    } catch (e) {
      console.error("Failed to load tags", e);
      setError("載入標籤失敗");
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Save tag data.
   */
  const saveTags = useCallback(async (dataToSave: GlobalTagsData) => {
    if (!window.electron?.saveGlobalTagsData) {
      setError("Electron 環境不可用");
      return false;
    }

    try {
      const success = await window.electron.saveGlobalTagsData(dataToSave);
      if (!success) {
        setError("保存標籤失敗");
        return false;
      }
      setTagsData(dataToSave);
      return true;
    } catch (e) {
      console.error("Failed to save tags", e);
      setError("保存標籤失敗");
      return false;
    }
  }, []);

  /**
   * Load tags when the component mounts or the window opens.
   */
  useEffect(() => {
    if (isOpen) {
      loadTags();
      // reset search and input
      setSearchQuery("");
      setNewTagInput("");
      setError(null);
      setExpandedTags(new Set());
      setAddingEquivalenceTag(null);
      setNewEquivalenceInput("");
      setDraggedTag(null);
    }
  }, [isOpen, loadTags]);

  /**
   * Handle ESC to close the dialog or cancel adding an equivalent tag.
   */
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (addingEquivalenceTag) {
          setAddingEquivalenceTag(null);
          setNewEquivalenceInput("");
        } else {
          onClose();
        }
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose, addingEquivalenceTag]);

  /**
   * Handle adding a tag (single tag).
   */
  const handleAddTag = useCallback(async () => {
    if (!tagsData) return;

    const trimmedInput = newTagInput.trim();
    if (!trimmedInput) {
      setError("標籤不能為空");
      return;
    }

    // validate the tag length
    if (trimmedInput.length > 50) {
      setError("標籤長度不能超過 50 個字元");
      return;
    }

    // check whether it already exists (by label)
    const existingLabels = new Set(tagsData.tags.map(t => t.label));
    if (existingLabels.has(trimmedInput)) {
      setError("標籤已存在");
      setNewTagInput("");
      return;
    }

    setIsLoading(true);
    setError(null);

    // create a new equivalence group (single tag)
    const newTag = stringToTag(trimmedInput);
    const newGroup: TagEquivalenceGroup = {
      idendifyTag: newTag,
      tagGroup: [newTag],
    };

    // update the data
    const updatedGroups = [...tagsData.equivalenceGroups, newGroup];
    const updatedData = updateEquivalenceGroups(tagsData, updatedGroups);

    const success = await saveTags(updatedData);
    setIsLoading(false);

    if (success) {
      setNewTagInput("");
      setError(null);
      // notify the parent that the tag list has been updated
      if (onTagsUpdated) {
        const representativeTags = getRepresentativeTags(updatedData);
        onTagsUpdated(representativeTags);
      }
    }
  }, [tagsData, newTagInput, saveTags, onTagsUpdated]);

  /**
   * Toggle expand/collapse.
   */
  const toggleExpand = useCallback((idendifyTag: string) => {
    setExpandedTags((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(idendifyTag)) {
        newSet.delete(idendifyTag);
      } else {
        newSet.add(idendifyTag);
      }
      return newSet;
    });
  }, []);

  /**
   * Delete a single equivalent tag.
   */
  const handleDeleteEquivalenceTag = useCallback(
    async (idendifyTag: string, tagToDelete: string) => {
      if (!tagsData) return;

      const idendifyTagObj = stringToTag(idendifyTag);
      const tagToDeleteObj = stringToTag(tagToDelete);
      
      const group = tagsData.equivalenceGroups.find(
        (g) => tagsEqual(g.idendifyTag, idendifyTagObj)
      );
      if (!group) return;

      // if there is only one tag, delete the whole group (call onDeleteTag)
      if (group.tagGroup.length === 1) {
        setDeletingTag(idendifyTag);
        setError(null);
        try {
          const result = await onDeleteTag(idendifyTag);
          if (result === "cancel") {
            setDeletingTag(null);
            return;
          }
          if (result === "all" || result === "local") {
            const updatedGroups = tagsData.equivalenceGroups.filter(
              (g) => !tagsEqual(g.idendifyTag, idendifyTagObj)
            );
            const updatedData = updateEquivalenceGroups(
              tagsData,
              updatedGroups
            );
            const success = await saveTags(updatedData);
            if (success && onTagsUpdated) {
              const representativeTags = getRepresentativeTags(updatedData);
              onTagsUpdated(representativeTags);
            }
          }
        } catch (e) {
          console.error("Failed to delete tag", e);
          setError("刪除標籤時發生錯誤");
        } finally {
          setDeletingTag(null);
        }
        return;
      }

      setIsLoading(true);
      setError(null);

      // remove the tag from tagGroup
      const updatedTagGroup = group.tagGroup.filter((t) => !tagsEqual(t, tagToDeleteObj));

      // if the deleted tag is the idendifyTag, use the first tag as the new idendifyTag
      const newIdendifyTag =
        tagsEqual(tagToDeleteObj, idendifyTagObj) ? updatedTagGroup[0] : idendifyTagObj;

      const updatedGroup: TagEquivalenceGroup = {
        idendifyTag: newIdendifyTag,
        tagGroup: updatedTagGroup,
      };

      // update the data
      const updatedGroups = tagsData.equivalenceGroups.map((g) =>
        tagsEqual(g.idendifyTag, idendifyTagObj) ? updatedGroup : g
      );
      const updatedData = updateEquivalenceGroups(tagsData, updatedGroups);

      const success = await saveTags(updatedData);
      setIsLoading(false);

      if (success) {
        setError(null);
        // notify the parent
        if (onTagsUpdated) {
          const representativeTags = getRepresentativeTags(updatedData);
          onTagsUpdated(representativeTags);
        }
      } else {
        setError("刪除標籤失敗");
      }
    },
    [tagsData, saveTags, onTagsUpdated, onDeleteTag]
  );

  /**
   * Add an equivalent tag.
   */
  const handleAddEquivalenceTag = useCallback(
    async (idendifyTag: string) => {
      if (!tagsData) return;

      const trimmedInput = newEquivalenceInput.trim();
      if (!trimmedInput) {
        setError("標籤不能為空");
        return;
      }

      if (trimmedInput.length > 50) {
        setError("標籤長度不能超過 50 個字元");
        return;
      }

      const idendifyTagObj = stringToTag(idendifyTag);
      const newTag = stringToTag(trimmedInput);
      
      const group = tagsData.equivalenceGroups.find(
        (g) => tagsEqual(g.idendifyTag, idendifyTagObj)
      );
      if (!group) return;

      // check whether it already exists
      if (tagArrayIncludes(group.tagGroup, newTag)) {
        setError("標籤已存在於此組");
        setNewEquivalenceInput("");
        return;
      }

      // check whether it's in another group (by label)
      const existingLabels = new Set(tagsData.tags.map(t => t.label));
      if (existingLabels.has(trimmedInput)) {
        setError("標籤已存在於其他組");
        setNewEquivalenceInput("");
        return;
      }

      setIsLoading(true);
      setError(null);

      // add to tagGroup
      const updatedTagGroup = [...group.tagGroup, newTag];
      const updatedGroup: TagEquivalenceGroup = {
        idendifyTag: group.idendifyTag,
        tagGroup: updatedTagGroup,
      };

      // update the data
      const updatedGroups = tagsData.equivalenceGroups.map((g) =>
        tagsEqual(g.idendifyTag, idendifyTagObj) ? updatedGroup : g
      );
      const updatedData = updateEquivalenceGroups(tagsData, updatedGroups);

      const success = await saveTags(updatedData);
      setIsLoading(false);

      if (success) {
        setNewEquivalenceInput("");
        setAddingEquivalenceTag(null);
        setError(null);
        // notify the parent
        if (onTagsUpdated) {
          const representativeTags = getRepresentativeTags(updatedData);
          onTagsUpdated(representativeTags);
        }
      } else {
        setError("新增標籤失敗");
      }
    },
    [tagsData, newEquivalenceInput, saveTags, onTagsUpdated]
  );

  /**
   * Handle drag-and-drop reordering.
   */
  const handleDragStart = useCallback((idendifyTag: string, tag: string) => {
    setDraggedTag({ groupId: idendifyTag, tag });
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, tag: string) => {
    e.preventDefault();
    dragOverRef.current = tag;
  }, []);

  const handleDrop = useCallback(
    async (idendifyTag: string, targetTag: string) => {
      if (!tagsData || !draggedTag || draggedTag.groupId !== idendifyTag)
        return;

      const idendifyTagObj = stringToTag(idendifyTag);
      const draggedTagObj = stringToTag(draggedTag.tag);
      const targetTagObj = stringToTag(targetTag);
      
      const group = tagsData.equivalenceGroups.find(
        (g) => tagsEqual(g.idendifyTag, idendifyTagObj)
      );
      if (!group) return;

      // save the previous idendifyTag
      const oldIdendifyTag = idendifyTag;

      const sourceIndex = group.tagGroup.findIndex(t => tagsEqual(t, draggedTagObj));
      const targetIndex = group.tagGroup.findIndex(t => tagsEqual(t, targetTagObj));

      if (
        sourceIndex === -1 ||
        targetIndex === -1 ||
        sourceIndex === targetIndex
      ) {
        setDraggedTag(null);
        dragOverRef.current = null;
        return;
      }

      // reorder
      const newTagGroup = [...group.tagGroup];
      const [removed] = newTagGroup.splice(sourceIndex, 1);
      newTagGroup.splice(targetIndex, 0, removed);

      // the first is the idendifyTag
      const newIdendifyTag = newTagGroup[0];

      const updatedGroup: TagEquivalenceGroup = {
        idendifyTag: newIdendifyTag,
        tagGroup: newTagGroup,
      };

      setIsLoading(true);
      setError(null);

      // update the data
      const updatedGroups = tagsData.equivalenceGroups.map((g) =>
        tagsEqual(g.idendifyTag, idendifyTagObj) ? updatedGroup : g
      );
      const updatedData = updateEquivalenceGroups(tagsData, updatedGroups);

      const success = await saveTags(updatedData);

      if (success) {
        // if idendifyTag changed, sync-update every folder
        if (!tagsEqual(stringToTag(oldIdendifyTag), newIdendifyTag) && syncTagToAllFolders) {
          try {
            await syncTagToAllFolders(
              oldIdendifyTag,
              newIdendifyTag.label,
              newTagGroup
            );
          } catch (e) {
            console.error("Failed to sync tag to all folders", e);
            setError("更新標籤順序成功，但同步到目錄時發生錯誤");
          }
        }

        setError(null);
        // notify the parent
        if (onTagsUpdated) {
          const representativeTags = getRepresentativeTags(updatedData);
          onTagsUpdated(representativeTags);
        }
      } else {
        setError("更新標籤順序失敗");
      }

      setIsLoading(false);
      setDraggedTag(null);
      dragOverRef.current = null;
    },
    [tagsData, draggedTag, saveTags, onTagsUpdated, syncTagToAllFolders]
  );

  /**
   * Handle deleting a tag (the canonical tag).
   */
  const handleDeleteTag = useCallback(
    async (representative: string) => {
      if (!tagsData) return;

      // fetch every equivalent tag
      const allEquivalents = getAllEquivalents(
        representative,
        tagsData.equivalenceGroups
      );

      setDeletingTag(representative);
      setError(null);

      try {
        const result = await onDeleteTag(representative);

        if (result === "cancel") {
          setDeletingTag(null);
          return;
        }

        if (result === "all" || result === "local") {
          if (result === "all") {
            // remove the tag from every folder
            if (removeTagFromAllFolders) {
              setIsLoading(true);
              try {
                await removeTagFromAllFolders(representative);
              } catch (e) {
                console.error("Failed to remove tag from all folders", e);
                setError("從資料夾中移除標籤時發生錯誤");
              } finally {
                setIsLoading(false);
              }
            }
          }

          // remove from the equivalence group
          const updatedGroups = tagsData.equivalenceGroups.filter(
            (g) => !tagsEqual(g.idendifyTag, stringToTag(representative))
          );
          const updatedData = updateEquivalenceGroups(tagsData, updatedGroups);

          const success = await saveTags(updatedData);
          if (success) {
            // reload the tag list to keep the data in sync
            setIsLoading(true);
            await loadTags();
            setIsLoading(false);
            
            if (onTagsUpdated) {
              const representativeTags = getRepresentativeTags(updatedData);
              onTagsUpdated(representativeTags);
            }
          } else {
            setError("刪除標籤失敗");
          }
        }
      } catch (e) {
        console.error("Failed to delete tag", e);
        setError("刪除標籤時發生錯誤");
      } finally {
        setDeletingTag(null);
      }
    },
    [tagsData, saveTags, onDeleteTag, loadTags, onTagsUpdated, removeTagFromAllFolders]
  );

  /**
   * Handle Enter to submit.
   */
  const handleKeyPress = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        if (addingEquivalenceTag) {
          handleAddEquivalenceTag(addingEquivalenceTag);
        } else {
          handleAddTag();
        }
      }
    },
    [handleAddTag, handleAddEquivalenceTag, addingEquivalenceTag]
  );

  /**
   * Get the list of canonical tags (array of labels, for display).
   */
  const representativeTags = tagsData ? getRepresentativeTags(tagsData) : [];

  /**
   * Filter the tag list (fuzzy search).
   * Returns an array of Tag objects.
   */
  const filteredTags = React.useMemo(() => {
    if (!tagsData || !searchQuery.trim()) {
      // return the Tag object of every canonical tag
      return tagsData?.equivalenceGroups.map(g => g.idendifyTag) || [];
    }

    // fuzzy-search to find matching canonical tags (returns Tag[])
    const matched = findMatchingRepresentatives(
      searchQuery,
      tagsData.equivalenceGroups
    );
    return matched.sort((a, b) => a.label.localeCompare(b.label));
  }, [tagsData, searchQuery]);

  /**
   * Get the number of equivalent tags for a tag.
   */
  const getEquivalenceCount = useCallback(
    (representative: string | Tag): number => {
      if (!tagsData) return 1;
      const searchTag = typeof representative === 'string' ? stringToTag(representative) : representative;
      const group = tagsData.equivalenceGroups.find(
        (g) => tagsEqual(g.idendifyTag, searchTag)
      );
      return group ? group.tagGroup.length : 1;
    },
    [tagsData]
  );

  // use event capture to prioritize handling inside the input
  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDownCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // if the click is inside the input or dialog content, prevent the background layer from handling it
      // but do not prevent default; let the browser handle focus
      if (
        target.closest("input, textarea, button, select") ||
        target.closest('[data-dialog-content="tag-manager"]')
      ) {
        e.stopPropagation();
        // don't call preventDefault(); let the browser handle focus normally
      }
    };

    // attach the listener in the capture phase to ensure priority
    document.addEventListener("mousedown", handleMouseDownCapture, true);

    return () => {
      document.removeEventListener("mousedown", handleMouseDownCapture, true);
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center"
      style={{ zIndex: 2000 }}
      data-dialog="tag-manager"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        // if the click is on the backdrop, stop propagation
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
    >
      <div
        data-dialog-content="tag-manager"
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col"
        style={{ zIndex: 2001, position: "relative" }}
        onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
          e.stopPropagation();
        }}
      >
        {}
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <h2 className="text-xl font-bold text-gray-200">標籤總管理</h2>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
            className="text-gray-400 hover:text-gray-200 transition-colors p-1 rounded hover:bg-gray-800"
            title="關閉"
          >
            <X size={20} />
          </button>
        </div>

        {}
        <div className="flex-1 overflow-hidden flex flex-col p-4 gap-4">
          {}
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              size={18}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setSearchQuery(e.target.value)
              }
              onMouseDown={(e: React.MouseEvent<HTMLInputElement>) => {
                // only stop propagation; do not prevent default (allow the browser to handle focus)
                e.stopPropagation();
              }}
              onClick={(e: React.MouseEvent<HTMLInputElement>) => {
                // only stop propagation; do not prevent default
                e.stopPropagation();
              }}
              onFocus={(e) => {
                // stop focus events from bubbling
                e.stopPropagation();
              }}
              placeholder="搜尋標籤（支持模糊匹配）..."
              className="w-full bg-gray-800 border border-gray-700 rounded px-10 py-2 text-gray-200 placeholder-gray-500 focus:border-blue-500 focus:outline-none"
              style={{ zIndex: 2002, position: "relative" }}
            />
          </div>

          {}
          <div className="flex gap-2">
            <input
              type="text"
              value={newTagInput}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                setNewTagInput(e.target.value);
                if (error) setError(null);
              }}
              onKeyPress={handleKeyPress}
              onMouseDown={(e: React.MouseEvent<HTMLInputElement>) => {
                // only stop propagation; do not prevent default (allow the browser to handle focus)
                e.stopPropagation();
              }}
              onClick={(e: React.MouseEvent<HTMLInputElement>) => {
                // only stop propagation; do not prevent default
                e.stopPropagation();
              }}
              onFocus={(e: React.FocusEvent<HTMLInputElement>) => {
                // stop focus events from bubbling
                e.stopPropagation();
              }}
              placeholder="輸入新標籤..."
              maxLength={200}
              className="flex-1 bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-200 placeholder-gray-500 focus:border-blue-500 focus:outline-none text-sm"
              style={{ zIndex: 2002, position: "relative" }}
            />
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleAddTag();
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
              disabled={!newTagInput.trim() || isLoading}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:cursor-not-allowed text-white px-4 py-2 rounded transition-colors"
              title={isLoading ? "處理中..." : "新增標籤"}
            >
              {isLoading ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Plus size={18} />
              )}
              新增
            </button>
          </div>

          {}
          {error && (
            <div className="bg-red-900/30 border border-red-700 text-red-300 px-3 py-2 rounded text-sm flex items-center justify-between">
              <span>{error}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setError(null);
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                }}
                className="text-red-300 hover:text-red-100 ml-2"
                title="關閉"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {}
          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="animate-spin text-gray-400" size={24} />
              </div>
            ) : filteredTags.length === 0 ? (
              <div className="text-center text-gray-500 py-8">
                {searchQuery
                  ? "沒有找到匹配的標籤"
                  : "還沒有標籤，開始新增吧！"}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2">
                {filteredTags.map((idendifyTagObj) => {
                  const idendifyTag = idendifyTagObj.label;
                  const group = tagsData?.equivalenceGroups.find(
                    (g) => tagsEqual(g.idendifyTag, idendifyTagObj)
                  );
                  if (!group) return null;

                  const isExpanded = expandedTags.has(idendifyTag);
                  const isAdding = addingEquivalenceTag === idendifyTag;

                  return (
                    <div
                      key={idendifyTag}
                      className="bg-gray-800 border border-gray-700 rounded overflow-hidden"
                    >
                      {}
                      <div className="flex items-center justify-between px-3 py-2 hover:bg-gray-750 transition-colors group">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpand(idendifyTag);
                            }}
                            className="text-gray-400 hover:text-gray-200 transition-colors p-1"
                            title={isExpanded ? "收起" : "展開"}
                          >
                            {isExpanded ? (
                              <ChevronDown size={16} />
                            ) : (
                              <ChevronRight size={16} />
                            )}
                          </button>
                          <span
                            className="text-gray-200 font-semibold flex-1 truncate"
                            title={idendifyTag}
                          >
                            {idendifyTag}
                          </span>
                          {group.tagGroup.length > 1 && (
                            <span className="text-gray-500 text-xs">
                              ({group.tagGroup.length})
                            </span>
                          )}
                        </div>
                        <div className="flex gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteTag(idendifyTag);
                            }}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                            }}
                            disabled={isLoading || deletingTag !== null}
                            className="text-gray-400 hover:text-red-400 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors p-1 rounded hover:bg-gray-700 opacity-0 group-hover:opacity-100"
                            title={
                              deletingTag === idendifyTag
                                ? "處理中..."
                                : "刪除標籤"
                            }
                          >
                            {deletingTag === idendifyTag ? (
                              <Loader2 size={16} className="animate-spin" />
                            ) : (
                              <Trash2 size={16} />
                            )}
                          </button>
                        </div>
                      </div>

                      {}
                      {isExpanded && (
                        <div className="border-t border-gray-700 bg-gray-850 p-2 space-y-1">
                          {group.tagGroup.map((tag, index) => {
                            const isIdendifyTag = tagsEqual(tag, idendifyTagObj);
                            const tagLabel = tag.label;
                            return (
                              <div
                                key={tagLabel}
                                draggable={group.tagGroup.length > 1}
                                onDragStart={() =>
                                  handleDragStart(idendifyTag, tagLabel)
                                }
                                onDragOver={(e) => handleDragOver(e, tagLabel)}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  handleDrop(idendifyTag, tagLabel);
                                }}
                                className={`flex items-center gap-2 px-2 py-1.5 rounded ${
                                  isIdendifyTag
                                    ? "bg-blue-900/30 border border-blue-700"
                                    : "bg-gray-700/50 hover:bg-gray-700"
                                } ${
                                  draggedTag?.tag === tagLabel ? "opacity-50" : ""
                                } transition-colors`}
                              >
                                {group.tagGroup.length > 1 && (
                                  <GripVertical
                                    size={14}
                                    className="text-gray-500 cursor-move"
                                  />
                                )}
                                <span
                                  className={`flex-1 text-sm ${
                                    isIdendifyTag
                                      ? "text-blue-300 font-semibold"
                                      : "text-gray-300"
                                  }`}
                                >
                                  {tagLabel}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteEquivalenceTag(
                                      idendifyTag,
                                      tagLabel
                                    );
                                  }}
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                  }}
                                  disabled={isLoading}
                                  className="text-gray-400 hover:text-red-400 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors p-1 rounded hover:bg-gray-600"
                                  title="刪除此等價標籤"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            );
                          })}

                          {}
                          {isAdding ? (
                            <div className="flex items-center gap-2 px-2 py-1.5">
                              <input
                                type="text"
                                value={newEquivalenceInput}
                                onChange={(e) => {
                                  setNewEquivalenceInput(e.target.value);
                                  if (error) setError(null);
                                }}
                                onKeyPress={handleKeyPress}
                                onBlur={() => {
                                  if (!newEquivalenceInput.trim()) {
                                    setAddingEquivalenceTag(null);
                                    setNewEquivalenceInput("");
                                  }
                                }}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                }}
                                onFocus={(e) => {
                                  e.stopPropagation();
                                }}
                                placeholder="輸入新的等價標籤..."
                                maxLength={50}
                                className="flex-1 bg-gray-700 border border-blue-500 rounded px-2 py-1 text-gray-200 placeholder-gray-500 focus:outline-none text-sm"
                                autoFocus
                              />
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAddEquivalenceTag(idendifyTag);
                                }}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                }}
                                disabled={
                                  !newEquivalenceInput.trim() || isLoading
                                }
                                className="text-green-400 hover:text-green-300 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors p-1"
                                title="確認"
                              >
                                <Plus size={16} />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAddingEquivalenceTag(null);
                                  setNewEquivalenceInput("");
                                }}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                }}
                                className="text-gray-400 hover:text-gray-300 transition-colors p-1"
                                title="取消"
                              >
                                <X size={16} />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setAddingEquivalenceTag(idendifyTag);
                                setNewEquivalenceInput("");
                              }}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                              }}
                              className="w-full flex items-center justify-center gap-2 px-2 py-1.5 text-sm text-gray-400 hover:text-gray-200 hover:bg-gray-700 rounded transition-colors"
                              title="新增等價標籤"
                            >
                              <Plus size={14} />
                              新增等價標籤
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {}
          <div className="text-xs text-gray-500 text-center pt-2 border-t border-gray-800">
            共 {representativeTags.length} 個標籤
            {searchQuery && `，顯示 ${filteredTags.length} 個`}
          </div>
        </div>
      </div>
    </div>
  );
};
