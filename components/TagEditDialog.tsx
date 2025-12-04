import React, { useState, useEffect, useRef, useMemo } from "react";
import { X } from "lucide-react";
import { GlobalTagsData, Tag } from "../types";
import { findMatchingRepresentatives, tagToString } from "../utils/tagEquivalence";

/**
 * Props for TagEditDialog.
 */
interface TagEditDialogProps {
  /** Whether to show the dialog. */
  isOpen: boolean;
  /** Close the dialog. */
  onClose: () => void;
  /** Confirm callback; receives the tag name. */
  onConfirm: (tag: string) => void;
  /** Mode: add or edit. */
  mode: "add" | "edit";
  /** Initial tag name (used in edit mode). */
  initialTag?: string;
  /** Globally known tags (for autocomplete; canonical tags only). */
  knownTags: string[];
  /** Complete tag data (including equivalence relations, for fuzzy search). */
  tagsData?: GlobalTagsData | null;
  /** Tags already present on the current path (used to show existing tags). */
  existingTags?: Tag[];
}

/**
 * Tag-edit dialog component.
 * Provides a tag input with autocomplete suggestions.
 */
export const TagEditDialog: React.FC<TagEditDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  mode,
  initialTag = "",
  knownTags,
  tagsData,
  existingTags = [],
}) => {
  const [tagInput, setTagInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // when the dialog opens, set the initial value and focus the input
  useEffect(() => {
    if (isOpen) {
      setTagInput(mode === "edit" ? initialTag : "");
      // delay the focus call to ensure the dialog has rendered, and include retry logic
      const focusInput = () => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
          // if the first focus attempt fails, try again
          if (document.activeElement !== inputRef.current) {
            setTimeout(() => {
              inputRef.current?.focus();
              inputRef.current?.select();
            }, 50);
          }
        }
      };
      setTimeout(focusInput, 100);
      // extra retry so the input can gain focus
      setTimeout(focusInput, 200);
    } else {
      // reset state on close
      setTagInput("");
    }
  }, [isOpen, mode, initialTag, onClose]);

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

  // handle confirm
  const handleConfirm = () => {
    const trimmedTag = tagInput.trim();
    if (!trimmedTag) return;

    onConfirm(trimmedTag);
    setTagInput("");
  };

  // handle keyboard events
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleConfirm();
    } else if (
      e.key === "ArrowLeft" ||
      e.key === "ArrowRight" ||
      e.key === "ArrowUp" ||
      e.key === "ArrowDown"
    ) {
      // stop arrow-key events from bubbling so the preview image doesn't page-turn
      e.stopPropagation();
    }
  };

  // filter autocomplete suggestions (supports fuzzy search)
  const suggestions = useMemo(() => {
    if (!tagInput.trim()) return [];

    const existingLabels = new Set((existingTags || []).map(t => t.label));

    // if full tag data is available, use fuzzy search
    if (tagsData && tagsData.equivalenceGroups.length > 0) {
      const matched = findMatchingRepresentatives(
        tagInput,
        tagsData.equivalenceGroups
      );
      return matched
        .map(t => t.label)
        .filter(
          (label) => label !== tagInput.trim() && !existingLabels.has(label)
        );
    }

    // otherwise use simple substring matching
    return knownTags.filter(
      (t) =>
        t.toLowerCase().includes(tagInput.toLowerCase()) &&
        t !== tagInput.trim() &&
        !existingLabels.has(t)
    );
  }, [tagInput, knownTags, tagsData, existingTags]);

  if (!isOpen) {
    return null;
  }

  // use event capture to prioritize handling inside the input
  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDownCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // if the click is inside the input or dialog content, prevent the background layer from handling it
      // but do not prevent default; let the browser handle focus
      if (
        target.closest("input, textarea, button, select") ||
        target.closest('[data-dialog-content="tag-edit"]')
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

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center"
      style={{ zIndex: 2000 }}
      data-dialog="tag-edit"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        // only close when the click is on the backdrop (not on dialog content)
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
        data-dialog-content="tag-edit"
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full max-w-md p-6"
        style={{ zIndex: 2001, position: "relative" }}
        onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
          e.stopPropagation();
        }}
        onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
          // stop propagation of all keyboard events to avoid triggering the parent's keyboard handler
          if (
            e.key === "ArrowLeft" ||
            e.key === "ArrowRight" ||
            e.key === "ArrowUp" ||
            e.key === "ArrowDown"
          ) {
            e.stopPropagation();
          }
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-200">
            {mode === "edit" ? "編輯標籤" : "新增標籤"}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-200 transition-colors p-1 rounded hover:bg-gray-800"
            title="關閉"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4">
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={tagInput}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setTagInput(e.target.value)
              }
              onKeyDown={handleKeyDown}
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
              placeholder="輸入標籤名稱..."
              className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-gray-200 placeholder-gray-500 focus:border-blue-500 focus:outline-none"
              style={{ zIndex: 2002, position: "relative" }}
              maxLength={50}
              autoFocus
            />

            {}
            {tagInput && suggestions.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-gray-800 border border-gray-700 rounded max-h-32 overflow-y-auto z-10">
                {suggestions.map((tag) => (
                  <div
                    key={tag}
                    className="px-3 py-2 hover:bg-blue-600 cursor-pointer text-sm text-gray-200"
                    onClick={() => {
                      // call onConfirm with the selected tag directly to ensure correct replacement in edit mode
                      const trimmedTag = tag.trim();
                      if (trimmedTag) {
                        onConfirm(trimmedTag);
                        setTagInput("");
                      }
                    }}
                  >
                    {tag}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2 justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleConfirm}
              disabled={!tagInput.trim()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded transition-colors"
            >
              確定
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
