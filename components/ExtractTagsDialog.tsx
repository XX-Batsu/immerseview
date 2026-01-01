import React, { useEffect, useState, useCallback } from "react";
import { X, Copy, FileText, ArrowRight, Check } from "lucide-react";
import { extractKeywordsFromText } from "../services/polyglotService";
import {
  KeywordData,
  ProcessStatus,
  Tag,
  GlobalTagsData,
  TagEquivalenceGroup,
} from "../types";
import { KeywordChip } from "./KeywordChip";
import { PendingTagCard } from "./PendingTagCard";
import { TagConflictDialog } from "./TagConflictDialog";
import {
  checkTagConflict,
  TagConflict,
  updateEquivalenceGroups,
  tagArrayIncludes,
  getRepresentativeTag,
  tagsEqual,
} from "../utils/tagEquivalence";
import { toHiragana, toKatakana, toRomaji } from "wanakana";

export interface ExtractTagsDialogProps {
  isOpen: boolean;
  folderName: string;
  nodeId: string;
  tagsData: GlobalTagsData | null;
  onClose: () => void;
  onAddTagToFolder: (nodeId: string, tag: Tag) => Promise<void>;
  onUpdateGlobalTags: (tag: Tag) => Promise<void>;
  onTagsDataUpdated?: () => Promise<void>; // callback after tag data is updated
}

/**
 * Tag-extraction popup.
 * Shows the result of keyword extraction on the directory name.
 */
export function ExtractTagsDialog({
  isOpen,
  folderName,
  nodeId,
  tagsData,
  onClose,
  onAddTagToFolder,
  onUpdateGlobalTags,
  onTagsDataUpdated,
}: ExtractTagsDialogProps) {
  const [status, setStatus] = useState<ProcessStatus>(ProcessStatus.IDLE);
  const [keywords, setKeywords] = useState<KeywordData[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pendingTags, setPendingTags] = useState<
    Array<{
      tag: Tag;
      equivalenceGroup?: TagEquivalenceGroup;
      sourceKeywordData?: { original: string; language: string };
      isExistingTag?: boolean; // whether it's an existing tag
    }>
  >([]);
  const [conflictDialog, setConflictDialog] = useState<{
    isOpen: boolean;
    conflicts: TagConflict[];
  } | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  // track keywords already added to PendingTagCard (using `original` as the unique identifier)
  const [addedKeywords, setAddedKeywords] = useState<Set<string>>(new Set());

  // handle ESC to close
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  // run keyword extraction automatically when the window opens
  useEffect(() => {
    if (isOpen && folderName) {
      const performExtraction = async () => {
        setStatus(ProcessStatus.PROCESSING);
        setError(null);
        setKeywords([]);

        try {
          const results = await extractKeywordsFromText(folderName);
          setKeywords(results);
          setStatus(ProcessStatus.SUCCESS);
        } catch (err: any) {
          setError(err.message || "Failed to extract keywords");
          setStatus(ProcessStatus.ERROR);
        }
      };

      performExtraction();
    } else if (!isOpen) {
      // reset state on close
      setStatus(ProcessStatus.IDLE);
      setKeywords([]);
      setError(null);
      setPendingTags([]);
      setConflictDialog(null);
      setIsApplying(false);
      setAddedKeywords(new Set());
    }
  }, [isOpen, folderName]);

  // handle a single KeywordChip click
  const handleKeywordClick = useCallback(
    (keywordData: KeywordData) => {
      // check whether it has already been added to PendingTagCard
      if (addedKeywords.has(keywordData.original)) {
        return; // already exists; don't add a duplicate
      }

      const newTag: Tag = {
        label: keywordData.original,
      };

      // if Japanese, prepare the conversion
      if (keywordData.language === "JA") {
        try {
          newTag.hira = toHiragana(keywordData.original);
          newTag.kata = toKatakana(keywordData.original);
          newTag.romaji = toRomaji(keywordData.original);
        } catch (e) {
          // keep the original on conversion failure
        }
      }

      // check whether the tag already exists in global tags; if so, fetch its equivalence group
      let existingEquivalenceGroup: TagEquivalenceGroup | undefined = undefined;
      let isExistingTag = false;
      if (tagsData && tagsData.equivalenceGroups) {
        // find the equivalence group containing this tag
        const foundGroup = tagsData.equivalenceGroups.find((group) =>
          tagArrayIncludes(group.tagGroup, newTag)
        );
        if (foundGroup) {
          existingEquivalenceGroup = foundGroup;
          isExistingTag = true; // flag as an existing tag
          // if we find an equivalence group, merge the canonical tag (idendifyTag)'s attributes into newTag
          // keep the new tag's label (the keyword the user clicked) but fill in the other fields (hira, kata, romaji)
          const representativeTag = foundGroup.idendifyTag;
          // merge attributes: prefer the canonical tag's values, but keep attributes already set on the new tag
          // note: keep newTag.label (the keyword the user clicked); don't replace it with the canonical tag's label
          if (!newTag.hira && representativeTag.hira) {
            newTag.hira = representativeTag.hira;
          }
          if (!newTag.kata && representativeTag.kata) {
            newTag.kata = representativeTag.kata;
          }
          if (!newTag.romaji && representativeTag.romaji) {
            newTag.romaji = representativeTag.romaji;
          }
        }
      }

      setPendingTags((prev) => [
        ...prev,
        {
          tag: newTag,
          equivalenceGroup: existingEquivalenceGroup,
          sourceKeywordData: {
            original: keywordData.original,
            language: keywordData.language,
          },
          isExistingTag, // flag as an existing tag
        },
      ]);

      // flag as added
      setAddedKeywords((prev) => new Set(prev).add(keywordData.original));
    },
    [addedKeywords, tagsData]
  );

  // handle updating a pending tag
  const handlePendingTagUpdate = useCallback(
    (
      index: number,
      updatedTag: Tag,
      equivalenceGroup?: TagEquivalenceGroup
    ) => {
      setPendingTags((prev) =>
        prev.map((item, i) =>
          i === index ? { ...item, tag: updatedTag, equivalenceGroup } : item
        )
      );
    },
    []
  );

  // handle deleting a pending tag
  const handlePendingTagDelete = useCallback((index: number) => {
    setPendingTags((prev) => {
      const itemToDelete = prev[index];
      // remove from the added list (if sourceKeywordData is present)
      if (itemToDelete?.sourceKeywordData?.original) {
        setAddedKeywords((prevKeywords) => {
          const newSet = new Set(prevKeywords);
          newSet.delete(itemToDelete.sourceKeywordData!.original);
          return newSet;
        });
      }
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  // apply tags for real
  const applyTags = useCallback(
    async (
      tagsToApply: Tag[],
      pendingTagsData: Array<{
        tag: Tag;
        equivalenceGroup?: TagEquivalenceGroup;
        sourceKeywordData?: { original: string; language: string };
      }>
    ) => {
      try {
        // load the latest tag data
        let currentTagsData = tagsData;
        if (window.electron?.loadGlobalTagsData) {
          const latestData = await window.electron.loadGlobalTagsData();
          if (latestData) {
            currentTagsData = latestData;
          }
        }

        if (!currentTagsData) {
          throw new Error("無法載入標籤數據");
        }

        // track the processing result
        const processedTags: string[] = [];
        const failedTags: Array<{ tag: Tag; error: string }> = [];
        // collect every tag to add to the folder (canonical tags)
        const tagsToAddToFolder: Tag[] = [];

        for (let i = 0; i < tagsToApply.length; i++) {
          const tag = tagsToApply[i];
          try {
            // handle the special Japanese-character-card conversion
            let finalTag = tag;
            // use index-based matching so every tag maps to the right pendingTagItem
            const pendingTagItem = pendingTagsData[i];

            // if no matching pendingTagItem is found, skip this tag
            if (!pendingTagItem) {
              console.warn(
                `找不到索引 ${i} 對應的 pendingTagItem，跳過標籤:`,
                tag
              );
              failedTags.push({ tag, error: "找不到對應的 pendingTagItem" });
              continue;
            }

            if (pendingTagItem.sourceKeywordData?.language === "JA") {
              // if the source is a Japanese KeywordChip, use the original displayed text as the label
              // and convert to hira, kata, romaji
              const originalText = pendingTagItem.sourceKeywordData.original;
              try {
                finalTag = {
                  label: originalText,
                  hira: toHiragana(originalText),
                  kata: toKatakana(originalText),
                  romaji: toRomaji(originalText),
                };
              } catch (e) {
                // conversion failed; use the original tag
                finalTag = tag;
              }
            }

            // if there's an equivalence group, create or update it
            if (pendingTagItem.equivalenceGroup) {
              const equivalenceGroup = pendingTagItem.equivalenceGroup;

              // keep only the real equivalent tags (exclude the primary)
              // tagGroup may contain the primary tag; exclude it so we only keep the equivalents
              // use tagsEqual for comparison to ensure accuracy
              // note: we filter on pendingTagItem.tag because equivalenceGroup.idendifyTag may differ from finalTag
              const originalMainTag = pendingTagItem.tag;
              const equivalenceTagsOnly = equivalenceGroup.tagGroup.filter(
                (t) => !tagsEqual(t, originalMainTag)
              );

              // build the updated equivalence group: primary tag + equivalents
              // ensure tagGroup contains the primary tag and all equivalents
              const updatedEquivalenceGroup: TagEquivalenceGroup = {
                idendifyTag: finalTag,
                tagGroup: [finalTag, ...equivalenceTagsOnly],
              };

              // check whether an equivalence group containing finalTag already exists
              // note: we only check finalTag (the primary tag), not the equivalent tags, because the user may have added new equivalents
              let existingGroupIndex = -1;
              for (
                let j = 0;
                j < currentTagsData.equivalenceGroups.length;
                j++
              ) {
                const group = currentTagsData.equivalenceGroups[j];
                // only check whether finalTag already exists in this group
                if (tagArrayIncludes(group.tagGroup, finalTag)) {
                  existingGroupIndex = j;
                  break;
                }
              }

              let updatedGroups: TagEquivalenceGroup[];
              if (existingGroupIndex >= 0) {
                // merge equivalence groups: add the user's edited equivalents to the existing group
                const existingGroup =
                  currentTagsData.equivalenceGroups[existingGroupIndex];
                const mergedTagGroup = [...existingGroup.tagGroup];

                // add only the equivalent tags (excluding the primary tag finalTag)
                // because the primary tag is already in mergedTagGroup
                for (const newTag of equivalenceTagsOnly) {
                  const exists = tagArrayIncludes(mergedTagGroup, newTag);
                  if (!exists) {
                    // tag doesn't exist; add it directly
                    mergedTagGroup.push(newTag);
                  } else {
                    // if it already exists, merge attributes (keep existing, add new)
                    const existingIndex = mergedTagGroup.findIndex(
                      (t) => t.label === newTag.label
                    );
                    if (existingIndex >= 0) {
                      const existingTag = mergedTagGroup[existingIndex];
                      // merge attributes: prefer the new tag's (user-edited) values, but keep attributes already set on the existing tag
                      mergedTagGroup[existingIndex] = {
                        ...existingTag,
                        ...newTag,
                        label: existingTag.label, // label must stay consistent
                      };
                    }
                  }
                }

                // ensure finalTag is in mergedTagGroup (add it if missing)
                if (!tagArrayIncludes(mergedTagGroup, finalTag)) {
                  mergedTagGroup.unshift(finalTag); // add to the front
                } else {
                  // if it already exists, update it to finalTag (which includes all attributes)
                  const finalTagIndex = mergedTagGroup.findIndex(
                    (t) => t.label === finalTag.label
                  );
                  if (finalTagIndex >= 0) {
                    mergedTagGroup[finalTagIndex] = finalTag;
                  }
                }

                // update the existing group, using finalTag as the primary tag
                // keep every other existing group
                updatedGroups = currentTagsData.equivalenceGroups.map((g, i) =>
                  i === existingGroupIndex
                    ? {
                        idendifyTag: finalTag,
                        tagGroup: mergedTagGroup,
                      }
                    : g
                );
              } else {
                // no existing group; insert the user's edited equivalence group directly
                // keep every existing group and add the new equivalence group
                // this ensures every equivalent tag the user edited in PendingTagCard gets saved
                updatedGroups = [
                  ...currentTagsData.equivalenceGroups,
                  updatedEquivalenceGroup,
                ];
              }

              // use updateEquivalenceGroups to update the data structure correctly
              // updateEquivalenceGroups collects tags from every equivalence group and updates both tags and tagToGroupMap
              currentTagsData = updateEquivalenceGroups(
                currentTagsData,
                updatedGroups
              );

              // save the updated tag data
              if (window.electron?.saveGlobalTagsData) {
                await window.electron.saveGlobalTagsData(currentTagsData);
                // reload the latest tag data to pick up the correct canonical tag
                if (window.electron?.loadGlobalTagsData) {
                  const latestData = await window.electron.loadGlobalTagsData();
                  if (latestData) {
                    currentTagsData = latestData;
                  }
                }
                // notify the parent that tag data has been updated
                if (onTagsDataUpdated) {
                  await onTagsDataUpdated();
                }
              }

              // get the canonical tag (idendifyTag) for adding to the folder
              const representativeTag = getRepresentativeTag(
                finalTag,
                currentTagsData.equivalenceGroups
              );
              // collect tags and add them in a batch later
              tagsToAddToFolder.push(representativeTag);
            } else {
              // no equivalence group; check whether the tag already exists in global
              const existingLabels = new Set(
                currentTagsData.tags.map((t) => t.label.toLowerCase())
              );

              // check for conflicts with existing tags (using the conflict-detection function)
              const conflict = checkTagConflict(finalTag, currentTagsData);
              const existsInGlobal =
                existingLabels.has(finalTag.label.toLowerCase()) ||
                conflict !== null;

              if (!existsInGlobal) {
                // doesn't exist; add to global
                await onUpdateGlobalTags(finalTag);
                // reload the latest tag data to pick up the correct canonical tag
                if (window.electron?.loadGlobalTagsData) {
                  const latestData = await window.electron.loadGlobalTagsData();
                  if (latestData) {
                    currentTagsData = latestData;
                  }
                }
              }

              // get the canonical tag (it may already exist in the equivalence group)
              const representativeTag = getRepresentativeTag(
                finalTag,
                currentTagsData.equivalenceGroups
              );
              // collect tags and add them in a batch later
              tagsToAddToFolder.push(representativeTag);
            }

            // record successfully processed tags
            processedTags.push(finalTag.label);
            console.log(
              `成功套用標籤 ${i + 1}/${tagsToApply.length}: ${finalTag.label}`
            );
          } catch (err: any) {
            // if processing a single tag fails, log the error and continue with the rest
            const errorMsg = err.message || "未知錯誤";
            console.error(
              `套用標籤 ${i + 1}/${tagsToApply.length} 失敗:`,
              tag.label,
              errorMsg
            );
            failedTags.push({ tag, error: errorMsg });
          }
        }

        // batch-add all tags to the folder (avoids race conditions)
        // first, load the latest folder tags
        if (tagsToAddToFolder.length > 0) {
          // add tags one at a time, always based on the latest state
          // since we fixed addTagToFolder to use functional updates, this should now work correctly
          for (const tagToAdd of tagsToAddToFolder) {
            await onAddTagToFolder(nodeId, tagToAdd);
          }
        }

        // show the result
        if (failedTags.length > 0) {
          console.warn(`有 ${failedTags.length} 個標籤套用失敗:`, failedTags);
          setError(
            `成功套用 ${processedTags.length} 個標籤，${failedTags.length} 個標籤失敗。詳情請查看控制台。`
          );
        } else {
          console.log(`成功套用所有 ${processedTags.length} 個標籤`);
        }

        // applied successfully; clear pending tags and close the dialog
        setPendingTags([]);
        setAddedKeywords(new Set()); // clear the list of already-added keywords
        setIsApplying(false);

        // notify the parent that tag data may have been updated
        if (onTagsDataUpdated) {
          await onTagsDataUpdated();
        }

        onClose();
      } catch (err: any) {
        setError(err.message || "套用標籤時發生錯誤");
        setIsApplying(false);
      }
    },
    [
      nodeId,
      tagsData,
      onAddTagToFolder,
      onUpdateGlobalTags,
      onClose,
      onTagsDataUpdated,
    ]
  );

  // handle the apply button
  const handleApply = useCallback(async () => {
    if (pendingTags.length === 0) return;

    setIsApplying(true);
    setError(null);

    try {
      // check for conflicts
      const conflicts: TagConflict[] = [];
      for (const { tag } of pendingTags) {
        const conflict = checkTagConflict(tag, tagsData);
        if (conflict) {
          conflicts.push(conflict);
        }
      }

      // if there's a conflict, show the conflict dialog
      if (conflicts.length > 0) {
        setConflictDialog({
          isOpen: true,
          conflicts,
        });
        setIsApplying(false);
        return;
      }

      // no conflict; apply directly
      await applyTags(
        pendingTags.map((item) => item.tag),
        pendingTags
      );
    } catch (err: any) {
      setError(err.message || "套用標籤時發生錯誤");
      setIsApplying(false);
    }
  }, [pendingTags, tagsData, applyTags]);

  // handle conflict resolution
  const handleConflictResolve = useCallback(
    async (resolvedTags: Tag[]) => {
      setConflictDialog(null);
      // rebuild pendingTagsData from resolvedTags
      const resolvedPendingTagsData = resolvedTags.map((resolvedTag) => {
        const originalPendingTag = pendingTags.find(
          (item) =>
            item.tag.label === resolvedTag.label ||
            (item.tag.hira && item.tag.hira === resolvedTag.hira) ||
            (item.tag.kata && item.tag.kata === resolvedTag.kata)
        );
        return originalPendingTag
          ? {
              tag: resolvedTag,
              equivalenceGroup: originalPendingTag.equivalenceGroup,
              sourceKeywordData: originalPendingTag.sourceKeywordData,
            }
          : { tag: resolvedTag };
      });
      await applyTags(resolvedTags, resolvedPendingTagsData);
    },
    [applyTags, pendingTags]
  );

  // handle the conflict-dialog cancel
  const handleConflictCancel = useCallback(() => {
    setConflictDialog(null);
    setIsApplying(false);
  }, []);

  const handleCopyJson = () => {
    const jsonStr = JSON.stringify(keywords, null, 2);
    navigator.clipboard.writeText(jsonStr);
  };

  const handleCopyList = () => {
    const listStr = keywords.map((k) => k.original).join(", ");
    navigator.clipboard.writeText(listStr);
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center"
      style={{ zIndex: 2000 }}
      data-dialog="extract-tags"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
    >
      <div
        data-dialog-content="extract-tags"
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col"
        style={{ zIndex: 2001, position: "relative" }}
        onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
          e.stopPropagation();
        }}
        onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
          if (
            e.key === "ArrowLeft" ||
            e.key === "ArrowRight" ||
            e.key === "ArrowUp" ||
            e.key === "ArrowDown" ||
            e.key === " " ||
            e.key === "Escape"
          ) {
            e.stopPropagation();
          }
        }}
      >
        {}
        <div className="flex items-center justify-between p-4 border-b border-gray-800 shrink-0">
          <div className="flex items-center space-x-3">
            <h2 className="text-xl font-bold text-gray-200">抽取標籤</h2>
            <span className="text-sm text-gray-400">({folderName})</span>
          </div>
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
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="h-16 border-b border-gray-800 flex items-center justify-between px-8 bg-gray-950/50 backdrop-blur-sm shrink-0">
            <div className="flex items-center space-x-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  status === ProcessStatus.SUCCESS
                    ? "bg-emerald-500 animate-pulse"
                    : status === ProcessStatus.PROCESSING
                    ? "bg-blue-500 animate-pulse"
                    : "bg-gray-700"
                }`}
              ></span>
              <span className="text-sm font-medium text-gray-300">
                {status === ProcessStatus.PROCESSING
                  ? "正在抽取關鍵字..."
                  : status === ProcessStatus.SUCCESS
                  ? "抽取完成"
                  : "準備中"}
              </span>
            </div>

            {keywords.length > 0 && (
              <div className="flex space-x-2">
                <button
                  onClick={handleCopyList}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-medium transition-colors border border-gray-700"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Copy List</span>
                </button>
                <button
                  onClick={handleCopyJson}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-medium transition-colors border border-gray-700"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy JSON</span>
                </button>
              </div>
            )}
          </div>

          {}
          <div className="flex-1 flex overflow-hidden">
            {}
            <div className="flex-1 overflow-y-auto p-6 border-r border-gray-800">
              {status === ProcessStatus.ERROR && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/50 text-red-200 text-center">
                  {error}
                </div>
              )}

              {status === ProcessStatus.IDLE && keywords.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-gray-600 opacity-50">
                  <ArrowRight className="w-16 h-16 mb-4 animate-pulse" />
                  <p className="text-lg">準備抽取關鍵字</p>
                </div>
              )}

              {status === ProcessStatus.PROCESSING && keywords.length === 0 && (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 animate-pulse">
                  {[...Array(8)].map((_, i) => (
                    <div
                      key={i}
                      className="h-24 bg-gray-800/50 rounded-lg border border-gray-800"
                    ></div>
                  ))}
                </div>
              )}

              {keywords.length > 0 && (
                <div className="space-y-6">
                  {/* Stats */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                      <div className="text-gray-400 text-xs uppercase font-bold mb-1">
                        關鍵字總數
                      </div>
                      <div className="text-xl font-bold text-white">
                        {keywords.length}
                      </div>
                    </div>
                    <div className="bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                      <div className="text-gray-400 text-xs uppercase font-bold mb-1">
                        語言數
                      </div>
                      <div className="text-xl font-bold text-white">
                        {new Set(keywords.map((k) => k.language)).size}
                      </div>
                    </div>
                    <div className="bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                      <div className="text-gray-400 text-xs uppercase font-bold mb-1">
                        已羅馬化
                      </div>
                      <div className="text-xl font-bold text-blue-400">
                        {keywords.filter((k) => k.romanized).length}
                      </div>
                    </div>
                  </div>

                  {/* Grid */}
                  <div>
                    <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3">
                      抽取的關鍵字
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {keywords.map((keyword, index) => (
                        <KeywordChip
                          key={`${keyword.original}-${index}`}
                          data={keyword}
                          onClick={handleKeywordClick}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {}
            <div className="w-96 flex flex-col border-l border-gray-800 bg-gray-950/30">
              <div className="p-4 border-b border-gray-800 shrink-0">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-gray-300 uppercase tracking-wider">
                    暫置標籤區
                  </h2>
                  <span className="text-xs text-gray-500 bg-gray-800 px-2 py-1 rounded">
                    {pendingTags.length}
                  </span>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {pendingTags.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-gray-600 opacity-50">
                    <p className="text-sm text-center">
                      點擊左側關鍵字
                      <br />
                      新增到暫置標籤區
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pendingTags.map((item, index) => (
                      <PendingTagCard
                        key={index}
                        tag={item.tag}
                        tagsData={tagsData}
                        onUpdate={(updatedTag, equivalenceGroup) =>
                          handlePendingTagUpdate(
                            index,
                            updatedTag,
                            equivalenceGroup
                          )
                        }
                        onDelete={() => handlePendingTagDelete(index)}
                        sourceKeywordData={item.sourceKeywordData}
                        initialEquivalenceGroup={item.equivalenceGroup}
                        disableEquivalenceEdit={item.isExistingTag}
                      />
                    ))}
                  </div>
                )}
              </div>
              {pendingTags.length > 0 && (
                <div className="p-4 border-t border-gray-800 shrink-0">
                  <button
                    onClick={handleApply}
                    disabled={isApplying}
                    className={`w-full px-4 py-2.5 rounded-lg transition-colors flex items-center justify-center space-x-2 ${
                      isApplying
                        ? "bg-gray-700 text-gray-500 cursor-not-allowed"
                        : "bg-blue-600 hover:bg-blue-700 text-white"
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>套用所有標籤</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {}
      {conflictDialog && (
        <TagConflictDialog
          isOpen={conflictDialog.isOpen}
          conflicts={conflictDialog.conflicts}
          tagsData={tagsData}
          onResolve={handleConflictResolve}
          onCancel={handleConflictCancel}
        />
      )}
    </div>
  );
}
