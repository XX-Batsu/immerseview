import React, { useMemo, useState } from "react";
import { FileNode, SlideShowState, GlobalTagsData, Tag } from "../types";
import {
  Play,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Minimize2,
  X,
  Tag as TagIcon,
  Trash2,
} from "lucide-react";
import { findMatchingRepresentatives } from "../utils/tagEquivalence";
import { SlideshowDeleteTagDialog } from "./SlideshowDeleteTagDialog";
import { SlideshowDeleteFolderDialog } from "./SlideshowDeleteFolderDialog";

/**
 * Props for SlideshowView.
 */
export interface SlideshowViewProps {
  /** Playback state. */
  slideshow: SlideShowState;
  /** Set playback state. */
  setSlideshow: React.Dispatch<React.SetStateAction<SlideShowState>>;
  /** Currently previewed node. */
  previewNode: FileNode | null;
  /** Current preview image URL. */
  previewSrc: string | null;
  /** Tags on the current folder. */
  currentTags: Tag[];
  /** All tags on the current path (for the pause UI — same as currentTags). */
  folderAllTags: Tag[];
  /** Content of the tag input. */
  tagInput: string;
  /** Set the content of the tag input. */
  setTagInput: React.Dispatch<React.SetStateAction<string>>;
  /** Globally known tags (for autocomplete; canonical tags only). */
  knownTags: string[];
  /** Complete tag data (including equivalence relations, for fuzzy search). */
  tagsData?: GlobalTagsData | null;
  /** Whether fullscreen. */
  isFullscreen: boolean;
  /** Progress percentage. */
  progress: number;
  /** Countdown number (shown for the last few images). */
  countdown: number | null;
  /** Handle mouse-click events. */
  onMouseDown: (event: React.MouseEvent<HTMLDivElement>) => void;
  /** Stop playback. */
  onStop: () => void;
  /** Navigate to the previous/next image. */
  onNavigate: (direction: "next" | "prev") => void;
  /** Toggle fullscreen. */
  onToggleFullscreen: () => void;
  /** Add a tag to the current folder. */
  onAddTag: (tag: string) => void;
  /** Remove a tag from the current folder. */
  onRemoveTag: (tag: string) => void;
  /** Remove a tag from the current folder (alias; same as onRemoveTag). */
  onRemoveTagFromFolder: (tag: string) => void;
  /** Remove a tag from the given folder directly (used inside slideshow-mode delete confirmations; no extra confirm dialog). */
  onRemoveTagFromFolderWithConfirm?: (
    nodeId: string,
    tag: string,
    mode: "all" | "local"
  ) => Promise<boolean>;
  /** Delete the current folder. */
  onDeleteFolder?: (permanent: boolean) => Promise<void>;
  /** Resume playback (click the image area). */
  onResume: () => void;
}

/**
 * Slideshow-mode view component.
 * Renders the playback UI in fullscreen mode.
 */
export const SlideshowView: React.FC<SlideshowViewProps> = ({
  slideshow,
  setSlideshow,
  previewNode,
  previewSrc,
  currentTags,
  folderAllTags,
  tagInput,
  setTagInput,
  knownTags,
  tagsData,
  isFullscreen,
  progress,
  countdown,
  onMouseDown,
  onStop,
  onNavigate,
  onToggleFullscreen,
  onAddTag,
  onRemoveTag,
  onRemoveTagFromFolder,
  onRemoveTagFromFolderWithConfirm,
  onDeleteFolder,
  onResume,
}) => {
  // delete-tag confirmation-dialog state
  const [deleteTagConfirm, setDeleteTagConfirm] = useState<{
    isOpen: boolean;
    tag: string;
  } | null>(null);

  // delete-folder confirmation-dialog state
  const [deleteFolderConfirm, setDeleteFolderConfirm] = useState<{
    isOpen: boolean;
    folderName: string;
  } | null>(null);

  // filter autocomplete suggestions (supports fuzzy search)
  const suggestions = useMemo(() => {
    if (!tagInput.trim()) return [];

    const folderAllTagsLabels = new Set(folderAllTags.map(t => t.label));

    // if full tag data is available, use fuzzy search
    if (tagsData && tagsData.equivalenceGroups.length > 0) {
      const matched = findMatchingRepresentatives(
        tagInput,
        tagsData.equivalenceGroups
      );
      return matched
        .map(t => t.label)
        .filter((label) => !folderAllTagsLabels.has(label));
    }

    // otherwise use simple substring matching
    return knownTags.filter(
      (t) =>
        t.toLowerCase().includes(tagInput.toLowerCase()) &&
        !folderAllTagsLabels.has(t)
    );
  }, [tagInput, knownTags, tagsData, folderAllTags]);

  // handle tag deletion (in slideshow mode, use the dedicated confirmation dialog)
  const handleRemoveTag = async (tag: string) => {
    if (onRemoveTagFromFolderWithConfirm && previewNode?.parentId) {
      // use the dedicated confirmation dialog
      setDeleteTagConfirm({ isOpen: true, tag });
    } else {
      // fall back to the original handling
      onRemoveTagFromFolder(tag);
    }
  };

  // handle the delete-tag confirmation result
  const handleDeleteTagConfirmResult = async (
    result: "all" | "local" | "cancel"
  ) => {
    if (!deleteTagConfirm || !previewNode?.parentId) return;

    const { tag } = deleteTagConfirm;
    setDeleteTagConfirm(null);

    if (result === "cancel") {
      return;
    }

    // call the direct-delete function (no confirmation dialog)
    // this function handles tag removal and cache updates; the UI updates automatically
    if (onRemoveTagFromFolderWithConfirm) {
      await onRemoveTagFromFolderWithConfirm(previewNode.parentId, tag, result);
    }
  };

  // handle folder deletion
  const handleDeleteFolder = () => {
    if (!previewNode || !previewNode.parentId) return;
    
    // fetch the folder name
    const folderName = previewNode.parentId.split('/').pop() || previewNode.parentId;
    setDeleteFolderConfirm({ isOpen: true, folderName });
  };

  // handle the delete-folder confirmation result
  const handleDeleteFolderConfirmResult = async (
    result: "trash" | "permanent" | "cancel"
  ) => {
    if (!deleteFolderConfirm) return;

    setDeleteFolderConfirm(null);

    if (result === "cancel") {
      return;
    }

    // call the delete-folder function
    if (onDeleteFolder) {
      await onDeleteFolder(result === "permanent");
    }
  };

  // clear confirm-dialog state on unmount
  React.useEffect(() => {
    return () => {
      setDeleteTagConfirm(null);
    };
  }, []);
  return (
    <div
      className="fixed inset-0 bg-black flex items-center justify-center z-50 overflow-hidden"
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        // if the click landed on an interactive element (input, button, etc.), skip the main container's mouse handler
        const target = e.target as HTMLElement;
        if (target.closest("input, textarea, button, select, [data-dialog]")) {
          return;
        }
        onMouseDown(e);
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {}
      {previewSrc && (
        <img
          src={previewSrc}
          alt="Slideshow"
          className="transition-transform duration-300 ease-out cursor-pointer"
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
            transform: `scale(${slideshow.zoom})`,
          }}
          onClick={slideshow.isPaused ? onResume : undefined}
        />
      )}

      {}
      <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-800">
        <div
          className="h-full bg-white transition-all duration-300"
          style={{ width: `${progress * 100}%` }}
        />
      </div>

      {}
      {countdown !== null && (
        <div className="absolute bottom-4 right-4 text-white text-6xl font-bold opacity-50 pointer-events-none">
          {countdown}
        </div>
      )}

      {}
      {slideshow.isPaused && (
        <div
          className="absolute inset-x-0 bottom-0 bg-gray-900/90 text-white p-3 backdrop-blur-sm border-t border-gray-700"
          style={{ pointerEvents: "auto" }}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="max-w-4xl mx-auto flex flex-col gap-2">
            {}
            <div className="flex justify-between items-start">
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-bold truncate">
                  {previewNode?.name}
                </h2>
                <p className="text-gray-400 text-sm font-mono truncate">
                  {previewNode?.parentId}
                </p>
              </div>
            </div>

            {}
            <div className="flex flex-wrap gap-1.5 items-center">
              <TagIcon size={16} className="text-yellow-500 shrink-0" />
              {folderAllTags.length > 0 ? (
                folderAllTags.map((tag) => (
                  <span
                    key={tag.label}
                    className="bg-gray-700 px-2 py-1 rounded text-sm flex items-center gap-1"
                  >
                    {tag.label}
                    <button
                      onClick={() => handleRemoveTag(tag.label)}
                      className="hover:text-red-400 transition-colors"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))
              ) : (
                <span className="text-sm text-gray-500">無標籤</span>
              )}

              <div className="relative group">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setTagInput(e.target.value)
                  }
                  onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                    if (e.key === "Enter" && tagInput.trim()) {
                      onAddTag(tagInput.trim());
                    } else if (
                      e.key === "ArrowLeft" ||
                      e.key === "ArrowRight" ||
                      e.key === "ArrowUp" ||
                      e.key === "ArrowDown"
                    ) {
                      // stop arrow-key events from bubbling
                      e.stopPropagation();
                    }
                  }}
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
                  placeholder="+ 新增標籤"
                  className="bg-gray-800 border border-gray-600 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500 w-28 focus:w-36 transition-all"
                  style={{ pointerEvents: "auto" }}
                />
                {}
                {tagInput && suggestions.length > 0 && (
                  <div className="absolute bottom-full left-0 w-full bg-gray-800 border border-gray-600 rounded mb-1 max-h-32 overflow-y-auto z-10">
                    {suggestions.map((t) => (
                      <div
                        key={t}
                        className="px-2 py-1 hover:bg-blue-600 cursor-pointer text-sm"
                        onClick={() => onAddTag(t)}
                        title="點擊添加標籤"
                      >
                        {t}
                      </div>
                    ))}
                  </div>
                )}
                {tagInput && suggestions.length === 0 && (
                  <div className="absolute bottom-full left-0 w-full bg-gray-800 border border-gray-600 rounded mb-1 px-2 py-1 text-sm text-gray-500 z-10">
                    無匹配的標籤
                  </div>
                )}
              </div>
            </div>

            {}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 text-sm text-gray-400">
                <span>Zoom: {Math.round(slideshow.zoom * 100)}%</span>
                <span>
                  {slideshow.currentIndex + 1} / {slideshow.playlist.length}
                </span>
              </div>

              <div className="flex items-center gap-3">
                {onDeleteFolder && previewNode?.parentId && (
                  <button
                    onClick={handleDeleteFolder}
                    className="p-2 bg-red-600 rounded-full hover:bg-red-500 shadow-lg shadow-red-900/50"
                    title="刪除資料夾"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
                <button
                  onClick={() =>
                    setSlideshow((prev) => ({ ...prev, isPaused: false }))
                  }
                  className="p-2 bg-blue-600 rounded-full hover:bg-blue-500 shadow-lg shadow-blue-900/50"
                >
                  <Play size={14} fill="white" />
                </button>
                <button
                  onClick={onToggleFullscreen}
                  className="p-1.5 bg-gray-800 rounded-full hover:bg-gray-700"
                  title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
                >
                  {isFullscreen ? (
                    <Minimize2 size={16} />
                  ) : (
                    <Maximize2 size={16} />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {}
      {deleteTagConfirm && (
        <SlideshowDeleteTagDialog
          isOpen={deleteTagConfirm.isOpen}
          tag={deleteTagConfirm.tag}
          onResult={handleDeleteTagConfirmResult}
        />
      )}

      {}
      {deleteFolderConfirm && (
        <SlideshowDeleteFolderDialog
          isOpen={deleteFolderConfirm.isOpen}
          folderName={deleteFolderConfirm.folderName}
          onResult={handleDeleteFolderConfirmResult}
        />
      )}
    </div>
  );
};
