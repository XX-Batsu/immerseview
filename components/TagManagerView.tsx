import React, { useState, useEffect, useCallback } from 'react';
import { X, Search, Plus, Trash2, Loader2, Edit2, Save } from 'lucide-react';
import { GlobalTagsData, TagEquivalenceGroup } from '../types';
import {
  findMatchingRepresentatives,
  parseEquivalenceInput,
  getRepresentativeTags,
  updateEquivalenceGroups,
  getAllEquivalents,
  validateEquivalenceGroup,
} from '../utils/tagEquivalence';

/**
 * Props for TagManagerView.
 */
interface TagManagerViewProps {
  /** Whether to show the window. */
  isOpen: boolean;
  /** Close the window. */
  onClose: () => void;
  /** Callback when a tag is deleted; returns whether to remove it from every folder. */
  onDeleteTag: (tag: string) => Promise<'remove-from-all' | 'remove-from-list' | 'cancel'>;
  /** Callback when the tag list is updated. */
  onTagsUpdated?: (tags: string[]) => void;
}

/**
 * Tag-manager window.
 * Provides reading, adding, and deleting of tags, with equivalent-tag support.
 */
export const TagManagerView: React.FC<TagManagerViewProps> = ({
  isOpen,
  onClose,
  onDeleteTag,
  onTagsUpdated
}) => {
  const [tagsData, setTagsData] = useState<GlobalTagsData | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [editingInput, setEditingInput] = useState('');

  /**
   * Load tag data.
   */
  const loadTags = useCallback(async () => {
    if (!window.electron?.loadGlobalTagsData) {
      setError('Electron 環境不可用');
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
      console.error('Failed to load tags', e);
      setError('載入標籤失敗');
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Save tag data.
   */
  const saveTags = useCallback(async (dataToSave: GlobalTagsData) => {
    if (!window.electron?.saveGlobalTagsData) {
      setError('Electron 環境不可用');
      return false;
    }

    try {
      const success = await window.electron.saveGlobalTagsData(dataToSave);
      if (!success) {
        setError('保存標籤失敗');
        return false;
      }
      setTagsData(dataToSave);
      return true;
    } catch (e) {
      console.error('Failed to save tags', e);
      setError('保存標籤失敗');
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
      setSearchQuery('');
      setNewTagInput('');
      setError(null);
      setEditingTag(null);
      setEditingInput('');
    }
  }, [isOpen, loadTags]);

  /**
   * Handle ESC to close the dialog or cancel editing.
   */
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingTag) {
          setEditingTag(null);
          setEditingInput('');
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose, editingTag]);

  /**
   * Handle adding a tag.
   */
  const handleAddTag = useCallback(async () => {
    if (!tagsData) return;

    const trimmedInput = newTagInput.trim();
    if (!trimmedInput) {
      setError('標籤不能為空');
      return;
    }

    // try parsing as an equivalence group
    const parsed = parseEquivalenceInput(trimmedInput);
    if (!parsed) {
      setError('標籤格式無效');
      return;
    }

    // validate the tag length
    if (parsed.equivalents.some(tag => tag.length > 50)) {
      setError('標籤長度不能超過 50 個字元');
      return;
    }

    // check whether it already exists (across every equivalent tag)
    const existingTags = new Set(tagsData.tags.map(t => t.toLowerCase()));
    const hasConflict = parsed.equivalents.some(tag => 
      existingTags.has(tag.toLowerCase())
    );

    if (hasConflict) {
      setError('標籤已存在');
      setNewTagInput('');
      return;
    }

    setIsLoading(true);
    setError(null);

    // create a new equivalence group
    const newGroup: TagEquivalenceGroup = {
      representative: parsed.representative,
      equivalents: parsed.equivalents,
    };

    if (!validateEquivalenceGroup(newGroup)) {
      setError('等價組無效');
      setIsLoading(false);
      return;
    }

    // update the data
    const updatedGroups = [...tagsData.equivalenceGroups, newGroup];
    const updatedData = updateEquivalenceGroups(tagsData, updatedGroups);

    const success = await saveTags(updatedData);
    setIsLoading(false);
    
    if (success) {
      setNewTagInput('');
      setError(null);
      // notify the parent that the tag list has been updated
      if (onTagsUpdated) {
        const representativeTags = getRepresentativeTags(updatedData);
        onTagsUpdated(representativeTags);
      }
    }
  }, [tagsData, newTagInput, saveTags, onTagsUpdated]);

  /**
   * Start editing a tag.
   */
  const handleStartEdit = useCallback((representative: string) => {
    if (!tagsData) return;

    const group = tagsData.equivalenceGroups.find(
      g => g.representative === representative
    );

    if (group) {
      setEditingTag(representative);
      // build the edit input: join every equivalent tag with ==
      setEditingInput(group.equivalents.join('='));
    }
  }, [tagsData]);

  /**
   * Save the edit.
   */
  const handleSaveEdit = useCallback(async () => {
    if (!tagsData || !editingTag) return;

    const trimmedInput = editingInput.trim();
    if (!trimmedInput) {
      setError('標籤不能為空');
      return;
    }

    // parse the input
    const parsed = parseEquivalenceInput(trimmedInput);
    if (!parsed) {
      setError('標籤格式無效');
      return;
    }

    // validate the tag length
    if (parsed.equivalents.some(tag => tag.length > 50)) {
      setError('標籤長度不能超過 50 個字元');
      return;
    }

    setIsLoading(true);
    setError(null);

    // create the updated equivalence group
    const updatedGroup: TagEquivalenceGroup = {
      representative: parsed.representative,
      equivalents: parsed.equivalents,
    };

    if (!validateEquivalenceGroup(updatedGroup)) {
      setError('等價組無效');
      setIsLoading(false);
      return;
    }

    // check for conflicts (excluding the current group)
    const existingTags = new Set(
      tagsData.tags
        .filter(tag => {
          // exclude every tag in the current group
          const currentGroup = tagsData.equivalenceGroups.find(
            g => g.representative === editingTag
          );
          return !currentGroup?.equivalents.includes(tag);
        })
        .map(t => t.toLowerCase())
    );

    const hasConflict = parsed.equivalents.some(tag => 
      existingTags.has(tag.toLowerCase())
    );

    if (hasConflict) {
      setError('標籤已存在於其他組');
      setIsLoading(false);
      return;
    }

    // update the data: replace the old group
    const updatedGroups = tagsData.equivalenceGroups.map(group =>
      group.representative === editingTag ? updatedGroup : group
    );
    const updatedData = updateEquivalenceGroups(tagsData, updatedGroups);

    const success = await saveTags(updatedData);
    setIsLoading(false);
    
    if (success) {
      setEditingTag(null);
      setEditingInput('');
      setError(null);
      // notify the parent
      if (onTagsUpdated) {
        const representativeTags = getRepresentativeTags(updatedData);
        onTagsUpdated(representativeTags);
      }
    }
  }, [tagsData, editingTag, editingInput, saveTags, onTagsUpdated]);

  /**
   * Cancel editing.
   */
  const handleCancelEdit = useCallback(() => {
    setEditingTag(null);
    setEditingInput('');
    setError(null);
  }, []);

  /**
   * Handle deleting a tag (the canonical tag).
   */
  const handleDeleteTag = useCallback(async (representative: string) => {
    if (!tagsData) return;

    // fetch every equivalent tag
    const allEquivalents = getAllEquivalents(representative, tagsData.equivalenceGroups);
    
    setDeletingTag(representative);
    setError(null);
    
    try {
      const result = await onDeleteTag(representative);
      
      if (result === 'cancel') {
        setDeletingTag(null);
        return;
      }

      if (result === 'remove-from-list' || result === 'remove-from-all') {
        // remove from the equivalence group
        const updatedGroups = tagsData.equivalenceGroups.filter(
          g => g.representative !== representative
        );
        const updatedData = updateEquivalenceGroups(tagsData, updatedGroups);

        const success = await saveTags(updatedData);
        if (success) {
          if (onTagsUpdated) {
            const representativeTags = getRepresentativeTags(updatedData);
            onTagsUpdated(representativeTags);
          }
        } else {
          setError('刪除標籤失敗');
        }

        if (result === 'remove-from-all') {
          // removed from every folder; need to reload the tag list
          setIsLoading(true);
          await loadTags();
          setIsLoading(false);
          // notify the parent once loading is done
          if (onTagsUpdated && window.electron?.loadGlobalTags) {
            try {
              const updatedTags = await window.electron.loadGlobalTags();
              onTagsUpdated(updatedTags);
            } catch (e) {
              console.error('Failed to load updated tags', e);
            }
          }
        }
      }
    } catch (e) {
      console.error('Failed to delete tag', e);
      setError('刪除標籤時發生錯誤');
    } finally {
      setDeletingTag(null);
    }
  }, [tagsData, saveTags, onDeleteTag, loadTags, onTagsUpdated]);

  /**
   * Handle Enter to submit.
   */
  const handleKeyPress = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (editingTag) {
        handleSaveEdit();
      } else {
        handleAddTag();
      }
    }
  }, [handleAddTag, handleSaveEdit, editingTag]);

  /**
   * Get the list of canonical tags.
   */
  const representativeTags = tagsData
    ? getRepresentativeTags(tagsData)
    : [];

  /**
   * Filter the tag list (fuzzy search).
   */
  const filteredTags = React.useMemo(() => {
    if (!tagsData || !searchQuery.trim()) {
      return representativeTags.sort();
    }

    // fuzzy-search for matching canonical tags
    const matched = findMatchingRepresentatives(
      searchQuery,
      tagsData.equivalenceGroups
    );
    return matched.sort();
  }, [tagsData, searchQuery, representativeTags]);

  /**
   * Get the number of equivalent tags for a tag.
   */
  const getEquivalenceCount = useCallback((representative: string): number => {
    if (!tagsData) return 1;
    const group = tagsData.equivalenceGroups.find(
      g => g.representative === representative
    );
    return group ? group.equivalents.length : 1;
  }, [tagsData]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center"
      style={{ zIndex: 2000, pointerEvents: 'auto' }}
      data-dialog="tag-manager"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
    >
      <div
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col"
        style={{ pointerEvents: 'auto' }}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {}
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <h2 className="text-xl font-bold text-gray-200">標籤總管理</h2>
          <button
            onClick={onClose}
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
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
                (e.target as HTMLInputElement).focus();
              }}
              placeholder="搜尋標籤（支持模糊匹配）..."
              className="w-full bg-gray-800 border border-gray-700 rounded px-10 py-2 text-gray-200 placeholder-gray-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {}
          <div className="flex gap-2">
            <input
              type="text"
              value={newTagInput}
              onChange={(e) => {
                setNewTagInput(e.target.value);
                if (error) setError(null);
              }}
              onKeyPress={handleKeyPress}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
                (e.target as HTMLInputElement).focus();
              }}
              placeholder="輸入新標籤（支持等價標籤：pkmTAG=寶可夢TAG=pocketmonTAG）..."
              maxLength={200}
              className="flex-1 bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-200 placeholder-gray-500 focus:border-blue-500 focus:outline-none text-sm"
            />
            <button
              onClick={handleAddTag}
              disabled={!newTagInput.trim() || isLoading}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:cursor-not-allowed text-white px-4 py-2 rounded transition-colors"
              title={isLoading ? '處理中...' : '新增標籤'}
            >
              {isLoading ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
              新增
            </button>
          </div>

          {}
          {error && (
            <div className="bg-red-900/30 border border-red-700 text-red-300 px-3 py-2 rounded text-sm flex items-center justify-between">
              <span>{error}</span>
              <button
                onClick={() => setError(null)}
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
                {searchQuery ? '沒有找到匹配的標籤' : '還沒有標籤，開始新增吧！'}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2">
                {filteredTags.map((tag) => {
                  const isEditing = editingTag === tag;
                  const equivCount = getEquivalenceCount(tag);
                  const showCount = equivCount > 1;

                  return (
                    <div
                      key={tag}
                      className="flex items-center justify-between bg-gray-800 border border-gray-700 rounded px-3 py-2 hover:bg-gray-750 transition-colors group"
                    >
                      {isEditing ? (
                        <>
                          <input
                            type="text"
                            value={editingInput}
                            onChange={(e) => {
                              setEditingInput(e.target.value);
                              if (error) setError(null);
                            }}
                            onKeyPress={handleKeyPress}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="flex-1 bg-gray-700 border border-blue-500 rounded px-2 py-1 text-gray-200 focus:outline-none text-sm"
                            autoFocus
                          />
                          <div className="flex gap-1 ml-2">
                            <button
                              onClick={handleSaveEdit}
                              disabled={isLoading}
                              className="text-green-400 hover:text-green-300 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors p-1 rounded hover:bg-gray-700"
                              title="保存"
                            >
                              <Save size={16} />
                            </button>
                            <button
                              onClick={handleCancelEdit}
                              disabled={isLoading}
                              className="text-gray-400 hover:text-gray-300 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors p-1 rounded hover:bg-gray-700"
                              title="取消"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <span
                              className="text-gray-200 flex-1 truncate cursor-pointer hover:text-blue-400 transition-colors"
                              onClick={() => handleStartEdit(tag)}
                              title={showCount ? `點擊編輯（${equivCount} 個等價標籤）` : '點擊編輯'}
                            >
                              {tag}
                              {showCount && (
                                <span className="text-gray-500 text-xs ml-2">
                                  ({equivCount})
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="flex gap-1">
                            <button
                              onClick={() => handleStartEdit(tag)}
                              disabled={isLoading || deletingTag !== null}
                              className="text-gray-400 hover:text-blue-400 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors p-1 rounded hover:bg-gray-700 opacity-0 group-hover:opacity-100"
                              title="編輯等價標籤"
                            >
                              <Edit2 size={16} />
                            </button>
                            <button
                              onClick={() => handleDeleteTag(tag)}
                              disabled={isLoading || deletingTag !== null}
                              className="text-gray-400 hover:text-red-400 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors p-1 rounded hover:bg-gray-700 opacity-0 group-hover:opacity-100"
                              title={deletingTag === tag ? '處理中...' : isLoading ? '載入中...' : '刪除標籤'}
                            >
                              {deletingTag === tag ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {}
          <div className="text-xs text-gray-500 text-center pt-2 border-t border-gray-800">
            共 {representativeTags.length} 個標籤{searchQuery && `，顯示 ${filteredTags.length} 個`}
          </div>
        </div>
      </div>
    </div>
  );
};
