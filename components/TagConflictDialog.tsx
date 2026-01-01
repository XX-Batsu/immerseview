import React, { useState, useEffect } from "react";
import { X, Check, XCircle, Edit2 } from "lucide-react";
import { Tag, GlobalTagsData } from "../types";
import { getAllEquivalents } from "../utils/tagEquivalence";

interface TagConflict {
  pendingTag: Tag;
  existingTag: Tag;
  conflictingFields: string[];
}

interface TagConflictDialogProps {
  isOpen: boolean;
  conflicts: TagConflict[];
  tagsData: GlobalTagsData | null;
  onResolve: (resolvedTags: Tag[]) => void;
  onCancel: () => void;
}

type ConflictResolution =
  | { type: "edit"; tag: Tag }
  | { type: "use-existing"; tag: Tag }
  | { type: "cancel" };

export const TagConflictDialog: React.FC<TagConflictDialogProps> = ({
  isOpen,
  conflicts,
  tagsData,
  onResolve,
  onCancel,
}) => {
  const [resolutions, setResolutions] = useState<
    Map<number, ConflictResolution>
  >(new Map());
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);

  // initialize resolutions
  useEffect(() => {
    if (isOpen) {
      const newResolutions = new Map<number, ConflictResolution>();
      conflicts.forEach((_, index) => {
        // default to unresolved
        newResolutions.set(index, { type: "cancel" });
      });
      setResolutions(newResolutions);
      setEditingIndex(null);
      setEditingTag(null);
    }
  }, [isOpen, conflicts]);

  // handle selecting "use an existing tag"
  const handleUseExisting = (index: number, existingTag: Tag) => {
    setResolutions(
      new Map(
        resolutions.set(index, { type: "use-existing", tag: existingTag })
      )
    );
    setEditingIndex(null);
    setEditingTag(null);
  };

  // handle editing a tag
  const handleStartEdit = (index: number, pendingTag: Tag) => {
    setEditingIndex(index);
    // if edited tags exist, use them; otherwise use the originals
    const resolution = resolutions.get(index);
    const tagToEdit = resolution?.type === "edit" ? resolution.tag : pendingTag;
    setEditingTag({ ...tagToEdit });
  };

  // check whether the tag was modified
  const hasTagChanged = (originalTag: Tag, editedTag: Tag | null): boolean => {
    if (!editedTag) return false;
    return (
      originalTag.label !== editedTag.label ||
      originalTag.hira !== editedTag.hira ||
      originalTag.kata !== editedTag.kata ||
      originalTag.romaji !== editedTag.romaji
    );
  };

  // handle edit confirmation
  const handleConfirmEdit = (index: number) => {
    if (!editingTag) return;

    const originalTag = conflicts[index].pendingTag;
    const hasChanged = hasTagChanged(originalTag, editingTag);

    if (hasChanged) {
      // change present: mark as edited and lock this conflicting tag
      setResolutions(
        new Map(resolutions.set(index, { type: "edit", tag: editingTag }))
      );
      setEditingIndex(null);
      setEditingTag(null);
    } else {
      // no change: do not set resolution; keep the conflict state so it can be edited again
      setEditingIndex(null);
      setEditingTag(null);
    }
  };

  // handle revert (restore to the content at the start of editing)
  const handleRevertEdit = (index: number) => {
    // restore to the tags at the start of editing (if edits have been made, restore to the edited state; otherwise, restore to the originals)
    const resolution = resolutions.get(index);
    const tagToRevert =
      resolution?.type === "edit"
        ? resolution.tag
        : conflicts[index].pendingTag;
    setEditingTag({ ...tagToRevert });
    // don't change resolution; keep the conflict state
  };

  // handle cancelling the tag application
  const handleCancelTag = (index: number) => {
    setResolutions(new Map(resolutions.set(index, { type: "cancel" })));
    setEditingIndex(null);
    setEditingTag(null);
  };

  // check whether every conflict has been resolved
  const allConflictsResolved = conflicts.every((_, index) => {
    const resolution = resolutions.get(index);
    return resolution && resolution.type !== "cancel";
  });

  // handle apply confirmation
  const handleConfirm = () => {
    if (!allConflictsResolved) return;

    const resolvedTags: Tag[] = [];
    conflicts.forEach((conflict, index) => {
      const resolution = resolutions.get(index);
      if (resolution) {
        if (resolution.type === "edit") {
          resolvedTags.push(resolution.tag);
        } else if (resolution.type === "use-existing") {
          resolvedTags.push(resolution.tag);
        }
        // 'cancel' items are not added to the list
      }
    });

    onResolve(resolvedTags);
  };

  // fetch every equivalent tag of the existing tag
  const getExistingTagEquivalents = (existingTag: Tag): Tag[] => {
    if (!tagsData) return [existingTag];
    return getAllEquivalents(existingTag, tagsData.equivalenceGroups);
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center"
      style={{ zIndex: 3000 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col"
        style={{ zIndex: 3001 }}
        onClick={(e) => e.stopPropagation()}
      >
        {}
        <div className="flex items-center justify-between p-4 border-b border-gray-800 shrink-0">
          <div className="flex items-center space-x-3">
            <h2 className="text-xl font-bold text-gray-200">標籤衝突檢測</h2>
            <span className="text-sm text-gray-400">
              ({conflicts.length} 個衝突)
            </span>
          </div>
          <button
            onClick={onCancel}
            className="text-gray-400 hover:text-gray-200 transition-colors p-1 rounded hover:bg-gray-800"
            title="取消"
          >
            <X size={20} />
          </button>
        </div>

        {}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mb-4 p-3 bg-yellow-500/10 border border-yellow-500/50 rounded-lg">
            <p className="text-sm text-yellow-200">
              檢測到以下標籤與既存標籤衝突。請為每個衝突選擇處理方式。
            </p>
          </div>

          <div className="space-y-4">
            {conflicts.map((conflict, index) => {
              const resolution = resolutions.get(index);
              const existingEquivalents = getExistingTagEquivalents(
                conflict.existingTag
              );
              const isEditing = editingIndex === index;
              // if already edited, show the edited tag; if currently editing, show the in-progress tag; otherwise show the original
              const currentTag =
                resolution?.type === "edit"
                  ? resolution.tag
                  : isEditing && editingTag
                  ? editingTag
                  : conflict.pendingTag;

              return (
                <div
                  key={index}
                  className="bg-gray-800/50 border border-gray-700 rounded-lg p-4"
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2">
                      <span className="text-sm font-semibold text-gray-300">
                        衝突 #{index + 1}
                      </span>
                      <span className="text-xs text-gray-500">
                        (衝突欄位: {conflict.conflictingFields.join(", ")})
                      </span>
                    </div>
                    {resolution?.type === "cancel" && (
                      <span className="text-xs text-red-400">已取消</span>
                    )}
                    {resolution?.type === "use-existing" && (
                      <span className="text-xs text-green-400">
                        已選擇既存標籤
                      </span>
                    )}
                    {resolution?.type === "edit" && (
                      <span className="text-xs text-blue-400">已編輯</span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    {}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-gray-400 mb-2">
                        既存標籤
                      </div>
                      <div className="bg-gray-900/50 border border-gray-700 rounded p-3 space-y-2">
                        <div>
                          <div className="text-xs text-gray-500 mb-1">
                            Label
                          </div>
                          <div className="text-sm text-white">
                            {conflict.existingTag.label}
                          </div>
                        </div>
                        {conflict.existingTag.hira && (
                          <div>
                            <div className="text-xs text-gray-500 mb-1">
                              Hiragana
                            </div>
                            <div className="text-sm text-white">
                              {conflict.existingTag.hira}
                            </div>
                          </div>
                        )}
                        {conflict.existingTag.kata && (
                          <div>
                            <div className="text-xs text-gray-500 mb-1">
                              Katakana
                            </div>
                            <div className="text-sm text-white">
                              {conflict.existingTag.kata}
                            </div>
                          </div>
                        )}
                        {conflict.existingTag.romaji && (
                          <div>
                            <div className="text-xs text-gray-500 mb-1">
                              Romaji
                            </div>
                            <div className="text-sm text-white">
                              {conflict.existingTag.romaji}
                            </div>
                          </div>
                        )}
                        {existingEquivalents.length > 1 && (
                          <div>
                            <div className="text-xs text-gray-500 mb-1">
                              等價標籤
                            </div>
                            <div className="text-xs text-gray-400">
                              {existingEquivalents
                                .map((t) => t.label)
                                .filter((l) => l !== conflict.existingTag.label)
                                .join(", ")}
                            </div>
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() =>
                          handleUseExisting(index, conflict.existingTag)
                        }
                        className="w-full px-3 py-2 bg-green-600 hover:bg-green-700 text-white text-sm rounded transition-colors flex items-center justify-center space-x-2"
                        disabled={resolution?.type === "use-existing"}
                      >
                        <Check className="w-4 h-4" />
                        <span>改用此標籤</span>
                      </button>
                    </div>

                    {}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-gray-400 mb-2">
                        即將套用標籤
                      </div>
                      {isEditing ? (
                        <div className="bg-gray-900/50 border border-blue-500 rounded p-3 space-y-2">
                          <div>
                            <div className="text-xs text-gray-500 mb-1">
                              Label
                            </div>
                            <input
                              type="text"
                              value={editingTag?.label || ""}
                              onChange={(e) =>
                                setEditingTag((prev) =>
                                  prev
                                    ? { ...prev, label: e.target.value }
                                    : null
                                )
                              }
                              className="w-full px-2 py-1 bg-gray-800 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 mb-1">
                              Hiragana
                            </div>
                            <input
                              type="text"
                              value={editingTag?.hira || ""}
                              onChange={(e) =>
                                setEditingTag((prev) =>
                                  prev
                                    ? { ...prev, hira: e.target.value }
                                    : null
                                )
                              }
                              className="w-full px-2 py-1 bg-gray-800 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 mb-1">
                              Katakana
                            </div>
                            <input
                              type="text"
                              value={editingTag?.kata || ""}
                              onChange={(e) =>
                                setEditingTag((prev) =>
                                  prev
                                    ? { ...prev, kata: e.target.value }
                                    : null
                                )
                              }
                              className="w-full px-2 py-1 bg-gray-800 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 mb-1">
                              Romaji
                            </div>
                            <input
                              type="text"
                              value={editingTag?.romaji || ""}
                              onChange={(e) =>
                                setEditingTag((prev) =>
                                  prev
                                    ? { ...prev, romaji: e.target.value }
                                    : null
                                )
                              }
                              className="w-full px-2 py-1 bg-gray-800 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div className="flex space-x-2 mt-2">
                            <button
                              onClick={() => handleConfirmEdit(index)}
                              className="flex-1 px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded transition-colors"
                            >
                              確認編輯
                            </button>
                            <button
                              onClick={() => handleRevertEdit(index)}
                              className="flex-1 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-sm rounded transition-colors"
                            >
                              復原
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="bg-gray-900/50 border border-gray-700 rounded p-3 space-y-2">
                            <div>
                              <div className="text-xs text-gray-500 mb-1">
                                Label
                              </div>
                              <div className="text-sm text-white">
                                {currentTag.label}
                              </div>
                            </div>
                            {currentTag.hira && (
                              <div>
                                <div className="text-xs text-gray-500 mb-1">
                                  Hiragana
                                </div>
                                <div className="text-sm text-white">
                                  {currentTag.hira}
                                </div>
                              </div>
                            )}
                            {currentTag.kata && (
                              <div>
                                <div className="text-xs text-gray-500 mb-1">
                                  Katakana
                                </div>
                                <div className="text-sm text-white">
                                  {currentTag.kata}
                                </div>
                              </div>
                            )}
                            {currentTag.romaji && (
                              <div>
                                <div className="text-xs text-gray-500 mb-1">
                                  Romaji
                                </div>
                                <div className="text-sm text-white">
                                  {currentTag.romaji}
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="flex space-x-2">
                            <button
                              onClick={() =>
                                handleStartEdit(index, conflict.pendingTag)
                              }
                              className="flex-1 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded transition-colors flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
                              disabled={resolution?.type === "edit"}
                            >
                              <Edit2 className="w-4 h-4" />
                              <span>編輯標籤</span>
                            </button>
                            <button
                              onClick={() => handleCancelTag(index)}
                              className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white text-sm rounded transition-colors flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
                              disabled={resolution?.type === "cancel"}
                            >
                              <XCircle className="w-4 h-4" />
                              <span>取消套用</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {}
        <div className="flex items-center justify-between p-4 border-t border-gray-800 shrink-0">
          <button
            onClick={onCancel}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleConfirm}
            disabled={!allConflictsResolved}
            className={`px-4 py-2 rounded transition-colors flex items-center space-x-2 ${
              allConflictsResolved
                ? "bg-blue-600 hover:bg-blue-700 text-white"
                : "bg-gray-700 text-gray-500 cursor-not-allowed"
            }`}
          >
            <Check className="w-4 h-4" />
            <span>確認套用</span>
          </button>
        </div>
      </div>
    </div>
  );
};
