import React, { useState, useEffect, useCallback } from 'react';
import { X, Search, Plus, Trash2, Loader2 } from 'lucide-react';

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
 * Provides reading, adding, and deleting of tags.
 */
export const TagManagerView: React.FC<TagManagerViewProps> = ({
  isOpen,
  onClose,
  onDeleteTag,
  onTagsUpdated
}) => {
  const [tags, setTags] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Load the tag list.
   */
  const loadTags = useCallback(async () => {
    if (!window.electron?.loadGlobalTags) {
      setError('Electron 環境不可用');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const loadedTags = await window.electron.loadGlobalTags();
      setTags(loadedTags.sort());
    } catch (e) {
      console.error('Failed to load tags', e);
      setError('載入標籤失敗');
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Save the tag list.
   */
  const saveTags = useCallback(async (tagsToSave: string[]) => {
    if (!window.electron?.saveGlobalTags) {
      setError('Electron 環境不可用');
      return false;
    }

    try {
      const sortedTags = [...tagsToSave].sort();
      const success = await window.electron.saveGlobalTags(sortedTags);
      if (!success) {
        setError('保存標籤失敗');
        return false;
      }
      setTags(sortedTags);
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
    }
  }, [isOpen, loadTags]);

  /**
   * Handle ESC to close the dialog.
   */
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  /**
   * Handle adding a tag.
   */
  const handleAddTag = useCallback(async () => {
    const trimmedTag = newTagInput.trim();
    if (!trimmedTag) {
      setError('標籤不能為空');
      return;
    }

    // basic validation: tag-length limit
    if (trimmedTag.length > 50) {
      setError('標籤長度不能超過 50 個字元');
      return;
    }

    // check whether it already exists (case-insensitive)
    const tagLower = trimmedTag.toLowerCase();
    if (tags.some(t => t.toLowerCase() === tagLower)) {
      setError('標籤已存在');
      setNewTagInput('');
      return;
    }

    setIsLoading(true);
    setError(null);
    const newTags = [...tags, trimmedTag];
    const success = await saveTags(newTags);
    setIsLoading(false);
    
    if (success) {
      setNewTagInput('');
      setError(null);
      // notify the parent that the tag list has been updated
      if (onTagsUpdated) {
        onTagsUpdated(newTags);
      }
    }
  }, [tags, newTagInput, saveTags, onTagsUpdated]);

  /**
   * Handle deleting a tag.
   */
  const handleDeleteTag = useCallback(async (tag: string) => {
    setDeletingTag(tag);
    setError(null);
    
    try {
      const result = await onDeleteTag(tag);
      
      if (result === 'cancel') {
        setDeletingTag(null);
        return;
      }

      if (result === 'remove-from-list') {
        // remove from the list only
        const newTags = tags.filter(t => t !== tag);
        const success = await saveTags(newTags);
        if (success && onTagsUpdated) {
          onTagsUpdated(newTags);
        } else if (!success) {
          setError('刪除標籤失敗');
        }
      } else if (result === 'remove-from-all') {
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
    } catch (e) {
      console.error('Failed to delete tag', e);
      setError('刪除標籤時發生錯誤');
    } finally {
      setDeletingTag(null);
    }
  }, [tags, saveTags, onDeleteTag, loadTags, onTagsUpdated]);

  /**
   * Handle Enter to submit.
   */
  const handleKeyPress = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleAddTag();
    }
  }, [handleAddTag]);

  /**
   * Filter the tag list.
   */
  const filteredTags = tags.filter(tag =>
    tag.toLowerCase().includes(searchQuery.toLowerCase())
  );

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
        // if the click is on the backdrop, stop propagation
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
              placeholder="搜尋標籤..."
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
                // clear the error message when the user starts typing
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
              placeholder="輸入新標籤..."
              maxLength={50}
              className="flex-1 bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-200 placeholder-gray-500 focus:border-blue-500 focus:outline-none"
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
                {filteredTags.map((tag) => (
                  <div
                    key={tag}
                    className="flex items-center justify-between bg-gray-800 border border-gray-700 rounded px-3 py-2 hover:bg-gray-750 transition-colors group"
                  >
                    <span className="text-gray-200 flex-1 truncate">{tag}</span>
                    <button
                      onClick={() => handleDeleteTag(tag)}
                      disabled={isLoading || deletingTag !== null}
                      className="text-gray-400 hover:text-red-400 disabled:text-gray-600 disabled:cursor-not-allowed transition-colors p-1 rounded hover:bg-gray-700 opacity-0 group-hover:opacity-100"
                      title={deletingTag === tag ? '處理中...' : isLoading ? '載入中...' : '刪除標籤'}
                    >
                      {deletingTag === tag ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {}
          <div className="text-xs text-gray-500 text-center pt-2 border-t border-gray-800">
            共 {tags.length} 個標籤{searchQuery && `，顯示 ${filteredTags.length} 個`}
          </div>
        </div>
      </div>
    </div>
  );
};

