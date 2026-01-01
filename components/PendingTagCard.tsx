import React, { useState, useMemo, useRef, useEffect } from "react";
import { X, Lock } from "lucide-react";
import { Tag, GlobalTagsData, TagEquivalenceGroup } from "../types";
import {
  findMatchingRepresentatives,
  tagArrayIncludes,
  tagsEqual,
  stringToTag,
} from "../utils/tagEquivalence";

interface PendingTagCardProps {
  tag: Tag;
  tagsData: GlobalTagsData | null;
  onUpdate: (tag: Tag, equivalenceGroup?: TagEquivalenceGroup) => void;
  onDelete: () => void;
  sourceKeywordData?: {
    original: string;
    language: string;
  };
  initialEquivalenceGroup?: TagEquivalenceGroup; // initial equivalence group (if the tag already exists in global)
  disableEquivalenceEdit?: boolean; // whether to disable equivalent-tag editing (used for existing tags)
}

export const PendingTagCard: React.FC<PendingTagCardProps> = ({
  tag: initialTag,
  tagsData,
  onUpdate,
  onDelete,
  sourceKeywordData,
  initialEquivalenceGroup,
  disableEquivalenceEdit = false,
}) => {
  const [tag, setTag] = useState<Tag>(initialTag);
  const [equivalenceGroup, setEquivalenceGroup] =
    useState<TagEquivalenceGroup | null>(initialEquivalenceGroup || null);
  const [isLocked, setIsLocked] = useState(false);
  const [editingField, setEditingField] = useState<
    "label" | "hira" | "kata" | "romaji" | "equivalence" | null
  >(null);
  const [equivalenceInput, setEquivalenceInput] = useState("");
  const [showEquivalenceInput, setShowEquivalenceInput] = useState(false);
  const [equivalenceTags, setEquivalenceTags] = useState<Tag[]>([]);
  const [suggestions, setSuggestions] = useState<Tag[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  // update state when the initial tag changes
  useEffect(() => {
    setTag(initialTag);
    // use the provided initial equivalence group, or reset if none was provided
    if (initialEquivalenceGroup) {
      setEquivalenceGroup(initialEquivalenceGroup);
      // put every tag in the group except the primary into equivalenceTags
      // so the user can see and edit them
      const otherTags = initialEquivalenceGroup.tagGroup.filter(
        (t) => t.label !== initialEquivalenceGroup.idendifyTag.label
      );
      setEquivalenceTags(otherTags);
    } else {
      setEquivalenceGroup(null);
      setEquivalenceTags([]);
    }
  }, [initialTag, initialEquivalenceGroup]);

  // when the edited field changes, update the autocomplete suggestions
  useEffect(() => {
    if (editingField && !isLocked && tagsData) {
      const currentValue = tag[editingField] || "";
      if (currentValue.trim()) {
        const matched = findMatchingRepresentatives(
          currentValue,
          tagsData.equivalenceGroups
        );
        setSuggestions(matched);
        setShowSuggestions(matched.length > 0);
      } else {
        setSuggestions([]);
        setShowSuggestions(false);
      }
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  }, [editingField, tag, isLocked, tagsData]);

  // handle field changes
  const handleFieldChange = (
    field: "label" | "hira" | "kata" | "romaji",
    value: string
  ) => {
    if (isLocked) return;

    const updatedTag = { ...tag, [field]: value };
    setTag(updatedTag);
    // if the equivalence group exists, update the primary tag within it
    if (equivalenceGroup) {
      const updatedGroup: TagEquivalenceGroup = {
        idendifyTag: updatedTag,
        tagGroup: equivalenceGroup.tagGroup.map((t) =>
          t.label === tag.label ? updatedTag : t
        ),
      };
      setEquivalenceGroup(updatedGroup);
      onUpdate(updatedTag, updatedGroup);
    } else {
      onUpdate(updatedTag);
    }
  };

  // handle selecting an autocomplete suggestion
  const handleSelectSuggestion = (suggestedTag: Tag) => {
    if (isLocked) return;

    // replace the current tags entirely with the suggested ones
    setTag(suggestedTag);
    // clear the equivalence group (since a suggested tag was used)
    setEquivalenceGroup(null);
    onUpdate(suggestedTag);
    setIsLocked(true); // lock the tag
    setEditingField(null);
    setShowSuggestions(false);
  };

  // handle adding a single equivalent tag
  const handleAddEquivalenceTag = () => {
    const trimmedInput = equivalenceInput.trim();
    if (!trimmedInput) {
      return;
    }

    if (trimmedInput.length > 50) {
      // tags cannot exceed 50 characters
      setEquivalenceInput("");
      return;
    }

    const newEquivalenceTag = stringToTag(trimmedInput);

    // check whether it matches the primary tag
    if (tagsEqual(tag, newEquivalenceTag)) {
      setEquivalenceInput("");
      return;
    }

    // build the current equivalence group (for checking)
    const currentGroup: TagEquivalenceGroup | null =
      equivalenceGroup ||
      (equivalenceTags.length > 0
        ? {
            idendifyTag: tag,
            tagGroup: [tag, ...equivalenceTags],
          }
        : null);

    // check whether it already exists in the current equivalence group
    if (currentGroup) {
      if (tagArrayIncludes(currentGroup.tagGroup, newEquivalenceTag)) {
        setEquivalenceInput("");
        return;
      }
    }

    // check whether it's in another equivalence group (by label)
    // same rule as TagManagerView: if the tag is already in tagsData.tags, treat it as already existing in another group
    if (tagsData) {
      const existingLabels = new Set(tagsData.tags.map((t) => t.label));
      if (existingLabels.has(trimmedInput)) {
        setEquivalenceInput("");
        return;
      }
    }

    // add to the equivalent-tag list
    const updatedEquivalenceTags = [...equivalenceTags, newEquivalenceTag];
    setEquivalenceTags(updatedEquivalenceTags);
    setEquivalenceInput("");

    // create or update the equivalence group
    const currentMainTag = tag;
    const allTagsInGroup = [currentMainTag, ...updatedEquivalenceTags];

    const newEquivalenceGroup: TagEquivalenceGroup = {
      idendifyTag: currentMainTag, // use the current tag (with all attributes) as the primary
      tagGroup: allTagsInGroup,
    };

    setEquivalenceGroup(newEquivalenceGroup);
    // update the tag (preserve existing attributes) and pass the equivalence group
    onUpdate(currentMainTag, newEquivalenceGroup);
  };

  // handle deleting an equivalent tag
  const handleRemoveEquivalenceTag = (tagToRemove: Tag) => {
    // use tagsEqual for comparison instead of comparing labels directly
    const updatedEquivalenceTags = equivalenceTags.filter(
      (t) => !tagsEqual(t, tagToRemove)
    );
    setEquivalenceTags(updatedEquivalenceTags);

    if (updatedEquivalenceTags.length === 0) {
      // if no equivalent tags remain, clear the equivalence group
      setEquivalenceGroup(null);
      onUpdate(tag);
    } else {
      // update the equivalence group
      const currentMainTag = tag;
      const allTagsInGroup = [currentMainTag, ...updatedEquivalenceTags];

      const newEquivalenceGroup: TagEquivalenceGroup = {
        idendifyTag: currentMainTag,
        tagGroup: allTagsInGroup,
      };

      setEquivalenceGroup(newEquivalenceGroup);
      onUpdate(currentMainTag, newEquivalenceGroup);
    }
  };

  // handle confirming the equivalent-tag setup
  const handleConfirmEquivalence = () => {
    if (equivalenceTags.length === 0) {
      setShowEquivalenceInput(false);
      setEquivalenceInput("");
      return;
    }

    // ensure the equivalence group is up to date (based on the current equivalenceTags)
    const currentMainTag = tag;
    const allTagsInGroup = [currentMainTag, ...equivalenceTags];

    const confirmedEquivalenceGroup: TagEquivalenceGroup = {
      idendifyTag: currentMainTag,
      tagGroup: allTagsInGroup,
    };

    setEquivalenceGroup(confirmedEquivalenceGroup);
    // update the tag (preserve existing attributes) and pass the equivalence group
    onUpdate(currentMainTag, confirmedEquivalenceGroup);

    setIsLocked(true); // lock the tag
    setShowEquivalenceInput(false);
    setEquivalenceInput("");
  };

  // handle cancelling the equivalent-tag setup
  const handleCancelEquivalence = () => {
    setShowEquivalenceInput(false);
    setEquivalenceInput("");
    setEquivalenceTags([]);
    setEquivalenceGroup(null);
    // if there was a previous equivalence group, clear and update it
    if (equivalenceGroup) {
      onUpdate(tag);
    }
  };

  // handle keyboard events
  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    field: "label" | "hira" | "kata" | "romaji"
  ) => {
    if (isLocked) {
      e.preventDefault();
      return;
    }

    if (showSuggestions && suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedSuggestionIndex((prev) =>
          prev < suggestions.length - 1 ? prev + 1 : prev
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedSuggestionIndex((prev) => (prev > 0 ? prev - 1 : -1));
      } else if (e.key === "Enter" && selectedSuggestionIndex >= 0) {
        e.preventDefault();
        handleSelectSuggestion(suggestions[selectedSuggestionIndex]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        setShowSuggestions(false);
        setSelectedSuggestionIndex(-1);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      setEditingField(null);
    }
  };

  // close the suggestion list on outside clicks
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        suggestionsRef.current &&
        !suggestionsRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
        setSelectedSuggestionIndex(-1);
      }
    };

    if (showSuggestions) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [showSuggestions]);

  return (
    <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-3 relative">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">暫置標籤</span>
          {isLocked && (
            <div className="flex items-center space-x-1 text-xs text-yellow-400">
              <Lock className="w-3 h-3" />
              <span>已鎖定</span>
            </div>
          )}
        </div>
        <button
          onClick={onDelete}
          className="p-1 rounded hover:bg-red-500/20 text-gray-400 hover:text-red-400 transition-colors flex-shrink-0"
          title="刪除"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2.5">
        {/* Label */}
        <div className="relative">
          <label className="text-xs text-gray-400 mb-1.5 block">Label</label>
          {editingField === "label" && !isLocked ? (
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                value={tag.label || ""}
                onChange={(e) => handleFieldChange("label", e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, "label")}
                onFocus={() => {
                  setEditingField("label");
                  setSelectedSuggestionIndex(-1);
                }}
                onBlur={() => {
                  // delay closing so the user can click a suggestion
                  setTimeout(() => {
                    if (editingField === "label") {
                      setEditingField(null);
                    }
                  }, 200);
                }}
                className="w-full px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                placeholder="標籤名稱"
              />
              {showSuggestions && suggestions.length > 0 && (
                <div
                  ref={suggestionsRef}
                  className="absolute z-50 w-full mt-1 bg-gray-800 border border-gray-600 rounded max-h-40 overflow-y-auto"
                >
                  {suggestions.map((suggestedTag, index) => (
                    <div
                      key={suggestedTag.label}
                      className={`px-2 py-1 cursor-pointer text-sm ${
                        index === selectedSuggestionIndex
                          ? "bg-blue-600 text-white"
                          : "hover:bg-gray-700 text-gray-200"
                      }`}
                      onClick={() => handleSelectSuggestion(suggestedTag)}
                      onMouseEnter={() => setSelectedSuggestionIndex(index)}
                    >
                      <div className="font-semibold">{suggestedTag.label}</div>
                      {(suggestedTag.hira ||
                        suggestedTag.kata ||
                        suggestedTag.romaji) && (
                        <div className="text-xs text-gray-400 mt-0.5">
                          {[
                            suggestedTag.hira,
                            suggestedTag.kata,
                            suggestedTag.romaji,
                          ]
                            .filter(Boolean)
                            .join(" / ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              className={`px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white ${
                isLocked ? "cursor-not-allowed opacity-60" : "cursor-text"
              }`}
              onClick={() => !isLocked && setEditingField("label")}
            >
              {tag.label || <span className="text-gray-500">點擊編輯</span>}
            </div>
          )}
        </div>

        {/* Hira */}
        <div className="relative">
          <label className="text-xs text-gray-400 mb-1.5 block">Hiragana</label>
          {editingField === "hira" && !isLocked ? (
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                value={tag.hira || ""}
                onChange={(e) => handleFieldChange("hira", e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, "hira")}
                onFocus={() => {
                  setEditingField("hira");
                  setSelectedSuggestionIndex(-1);
                }}
                onBlur={() => {
                  setTimeout(() => {
                    if (editingField === "hira") {
                      setEditingField(null);
                    }
                  }, 200);
                }}
                className="w-full px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                placeholder="平假名"
              />
              {showSuggestions && suggestions.length > 0 && (
                <div
                  ref={suggestionsRef}
                  className="absolute z-50 w-full mt-1 bg-gray-800 border border-gray-600 rounded max-h-40 overflow-y-auto"
                >
                  {suggestions.map((suggestedTag, index) => (
                    <div
                      key={suggestedTag.label}
                      className={`px-2 py-1 cursor-pointer text-sm ${
                        index === selectedSuggestionIndex
                          ? "bg-blue-600 text-white"
                          : "hover:bg-gray-700 text-gray-200"
                      }`}
                      onClick={() => handleSelectSuggestion(suggestedTag)}
                      onMouseEnter={() => setSelectedSuggestionIndex(index)}
                    >
                      <div className="font-semibold">{suggestedTag.label}</div>
                      {(suggestedTag.hira ||
                        suggestedTag.kata ||
                        suggestedTag.romaji) && (
                        <div className="text-xs text-gray-400 mt-0.5">
                          {[
                            suggestedTag.hira,
                            suggestedTag.kata,
                            suggestedTag.romaji,
                          ]
                            .filter(Boolean)
                            .join(" / ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              className={`px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white ${
                isLocked ? "cursor-not-allowed opacity-60" : "cursor-text"
              }`}
              onClick={() => !isLocked && setEditingField("hira")}
            >
              {tag.hira || <span className="text-gray-500">點擊編輯</span>}
            </div>
          )}
        </div>

        {/* Kata */}
        <div className="relative">
          <label className="text-xs text-gray-400 mb-1.5 block">Katakana</label>
          {editingField === "kata" && !isLocked ? (
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                value={tag.kata || ""}
                onChange={(e) => handleFieldChange("kata", e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, "kata")}
                onFocus={() => {
                  setEditingField("kata");
                  setSelectedSuggestionIndex(-1);
                }}
                onBlur={() => {
                  setTimeout(() => {
                    if (editingField === "kata") {
                      setEditingField(null);
                    }
                  }, 200);
                }}
                className="w-full px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                placeholder="片假名"
              />
              {showSuggestions && suggestions.length > 0 && (
                <div
                  ref={suggestionsRef}
                  className="absolute z-50 w-full mt-1 bg-gray-800 border border-gray-600 rounded max-h-40 overflow-y-auto"
                >
                  {suggestions.map((suggestedTag, index) => (
                    <div
                      key={suggestedTag.label}
                      className={`px-2 py-1 cursor-pointer text-sm ${
                        index === selectedSuggestionIndex
                          ? "bg-blue-600 text-white"
                          : "hover:bg-gray-700 text-gray-200"
                      }`}
                      onClick={() => handleSelectSuggestion(suggestedTag)}
                      onMouseEnter={() => setSelectedSuggestionIndex(index)}
                    >
                      <div className="font-semibold">{suggestedTag.label}</div>
                      {(suggestedTag.hira ||
                        suggestedTag.kata ||
                        suggestedTag.romaji) && (
                        <div className="text-xs text-gray-400 mt-0.5">
                          {[
                            suggestedTag.hira,
                            suggestedTag.kata,
                            suggestedTag.romaji,
                          ]
                            .filter(Boolean)
                            .join(" / ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              className={`px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white ${
                isLocked ? "cursor-not-allowed opacity-60" : "cursor-text"
              }`}
              onClick={() => !isLocked && setEditingField("kata")}
            >
              {tag.kata || <span className="text-gray-500">點擊編輯</span>}
            </div>
          )}
        </div>

        {/* Romaji */}
        <div className="relative">
          <label className="text-xs text-gray-400 mb-1.5 block">Romaji</label>
          {editingField === "romaji" && !isLocked ? (
            <div className="relative">
              <input
                ref={inputRef}
                type="text"
                value={tag.romaji || ""}
                onChange={(e) => handleFieldChange("romaji", e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, "romaji")}
                onFocus={() => {
                  setEditingField("romaji");
                  setSelectedSuggestionIndex(-1);
                }}
                onBlur={() => {
                  setTimeout(() => {
                    if (editingField === "romaji") {
                      setEditingField(null);
                    }
                  }, 200);
                }}
                className="w-full px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                placeholder="羅馬字"
              />
              {showSuggestions && suggestions.length > 0 && (
                <div
                  ref={suggestionsRef}
                  className="absolute z-50 w-full mt-1 bg-gray-800 border border-gray-600 rounded max-h-40 overflow-y-auto"
                >
                  {suggestions.map((suggestedTag, index) => (
                    <div
                      key={suggestedTag.label}
                      className={`px-2 py-1 cursor-pointer text-sm ${
                        index === selectedSuggestionIndex
                          ? "bg-blue-600 text-white"
                          : "hover:bg-gray-700 text-gray-200"
                      }`}
                      onClick={() => handleSelectSuggestion(suggestedTag)}
                      onMouseEnter={() => setSelectedSuggestionIndex(index)}
                    >
                      <div className="font-semibold">{suggestedTag.label}</div>
                      {(suggestedTag.hira ||
                        suggestedTag.kata ||
                        suggestedTag.romaji) && (
                        <div className="text-xs text-gray-400 mt-0.5">
                          {[
                            suggestedTag.hira,
                            suggestedTag.kata,
                            suggestedTag.romaji,
                          ]
                            .filter(Boolean)
                            .join(" / ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              className={`px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white ${
                isLocked ? "cursor-not-allowed opacity-60" : "cursor-text"
              }`}
              onClick={() => !isLocked && setEditingField("romaji")}
            >
              {tag.romaji || <span className="text-gray-500">點擊編輯</span>}
            </div>
          )}
        </div>

        {}
        {!disableEquivalenceEdit && (
          <div>
            {!isLocked && showEquivalenceInput ? (
              <div className="space-y-2">
                <div className="flex space-x-2">
                  <input
                    type="text"
                    value={equivalenceInput}
                    onChange={(e) => setEquivalenceInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddEquivalenceTag();
                      } else if (e.key === "Escape") {
                        handleCancelEquivalence();
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-blue-500"
                    placeholder="輸入等價標籤名稱"
                    autoFocus
                  />
                  <button
                    onClick={handleAddEquivalenceTag}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs rounded transition-colors"
                  >
                    新增
                  </button>
                </div>

                {}
                {equivalenceTags.length > 0 && (
                  <div className="space-y-1">
                    {equivalenceTags.map((eqTag, index) => (
                      <div
                        key={index}
                        className="flex items-center justify-between px-2.5 py-1.5 bg-gray-900/50 border border-gray-600 rounded text-xs"
                      >
                        <span className="text-gray-300">{eqTag.label}</span>
                        <button
                          onClick={() => handleRemoveEquivalenceTag(eqTag)}
                          className="text-red-400 hover:text-red-300 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex space-x-2">
                  <button
                    onClick={handleConfirmEquivalence}
                    disabled={equivalenceTags.length === 0}
                    className={`flex-1 px-3 py-1.5 text-white text-xs rounded transition-colors ${
                      equivalenceTags.length === 0
                        ? "bg-gray-700 cursor-not-allowed"
                        : "bg-green-600 hover:bg-green-700"
                    }`}
                  >
                    確認
                  </button>
                  <button
                    onClick={handleCancelEquivalence}
                    className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white text-xs rounded transition-colors"
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : (
              !isLocked && (
                <button
                  onClick={() => setShowEquivalenceInput(true)}
                  className="w-full px-2.5 py-1.5 bg-gray-700 hover:bg-gray-600 text-white text-xs rounded transition-colors"
                >
                  設定等價標籤
                </button>
              )
            )}
            {}
            {equivalenceGroup &&
              !showEquivalenceInput &&
              equivalenceGroup.tagGroup.length > 0 && (
                <div className="mt-2.5 space-y-2">
                  <div className="text-xs text-gray-400 font-semibold">
                    等價標籤組 ({equivalenceGroup.tagGroup.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {equivalenceGroup.tagGroup.map((eqTag, index) => {
                      const isMainTag =
                        eqTag.label === equivalenceGroup.idendifyTag.label;
                      return (
                        <div
                          key={index}
                          className={`px-2 py-1 rounded text-xs border ${
                            isMainTag
                              ? "bg-blue-600/20 border-blue-500/50 text-blue-300"
                              : "bg-gray-800/50 border-gray-600 text-gray-300"
                          }`}
                        >
                          <div className="font-medium">{eqTag.label}</div>
                          {(eqTag.hira || eqTag.kata || eqTag.romaji) && (
                            <div className="text-[10px] text-gray-500 mt-0.5">
                              {[eqTag.hira, eqTag.kata, eqTag.romaji]
                                .filter(Boolean)
                                .join(" / ")}
                            </div>
                          )}
                          {isMainTag && (
                            <div className="text-[10px] text-blue-400 mt-0.5">
                              主標籤
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
          </div>
        )}
        {}
        {!isLocked && disableEquivalenceEdit && equivalenceGroup && (
          <div className="mt-2.5 space-y-2">
            <div className="text-xs text-gray-400 font-semibold">
              等價標籤組（既存標籤，不可編輯）(
              {equivalenceGroup.tagGroup.length}):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {equivalenceGroup.tagGroup.map((eqTag, index) => {
                const isMainTag =
                  eqTag.label === equivalenceGroup.idendifyTag.label;
                return (
                  <div
                    key={index}
                    className={`px-2 py-1 rounded text-xs border ${
                      isMainTag
                        ? "bg-blue-600/20 border-blue-500/50 text-blue-300"
                        : "bg-gray-800/50 border-gray-600 text-gray-300"
                    }`}
                  >
                    <div className="font-medium">{eqTag.label}</div>
                    {(eqTag.hira || eqTag.kata || eqTag.romaji) && (
                      <div className="text-[10px] text-gray-500 mt-0.5">
                        {[eqTag.hira, eqTag.kata, eqTag.romaji]
                          .filter(Boolean)
                          .join(" / ")}
                      </div>
                    )}
                    {isMainTag && (
                      <div className="text-[10px] text-blue-400 mt-0.5">
                        主標籤
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
