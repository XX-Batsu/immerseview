import React, { useState, useEffect, useCallback } from "react";
import { FileNode, AppConfig } from "./types";
import {
  getFirstImage,
  getFirstImageFromSelectedIds,
} from "./utils/fileHelpers";
import { SlideshowView } from "./components/SlideshowView";
import { BrowsingView } from "./components/BrowsingView";
import { TagManagerView } from "./components/TagManagerView";
import { DeleteTagConfirmDialog } from "./components/DeleteTagConfirmDialog";
import { useFullscreen } from "./hooks/useFullscreen";
import { useFileNavigation } from "./hooks/useFileNavigation";
import { useTagManagement } from "./hooks/useTagManagement";
import { useFileNodeOperations } from "./hooks/useFileNodeOperations";
import { useSlideshow } from "./hooks/useSlideshow";
import { useAppState } from "./hooks/useAppState";
import { useUIState } from "./hooks/useUIState";
import { useKeyboardHandler } from "./hooks/useKeyboardHandler";
import { useMouseHandler } from "./hooks/useMouseHandler";

/**
 * Root application component.
 *
 * Top-level component; coordinates the app's feature modules.
 * Custom hooks split the different concerns so the code stays testable.
 *
 * Main features:
 * - File browsing: import folders, browse the file tree, preview images
 * - Slideshow mode: fullscreen playback, auto-advance, navigation
 * - Tag management: tag folders, equivalent-tag system, tag search
 * - State persistence: save and restore app state (selected folders, expanded state, etc.)
 *
 * Hooks architecture:
 * - useFileNodeOperations: file-node operations (import, delete, select, etc.)
 * - useTagManagement: tag management (add/remove, equivalent-tag handling)
 * - useSlideshow: slideshow mode (playlist, navigation, auto-advance)
 * - useAppState: restore and persist app state
 * - useUIState: UI state (sidebar width, highlight, scroll positioning)
 * - useFileNavigation: file navigation (load files, update preview)
 * - useFullscreen: fullscreen management
 */
export default function App() {
  // ========== Base state ==========

  /** Root-node array (imported folders). */
  const [rootNodes, setRootNodes] = useState<FileNode[]>([]);
  /** App config (playback settings, selection state, etc.). */
  const [config, setConfig] = useState<AppConfig>({
    autoPageSeconds: 5,
    playMode: "sequential",
    selectedFolderIds: new Set(),
    expandedFolderIds: new Set(),
    autoDeselectReadFolders: false,
  });

  /** Currently previewed node. */
  const [previewNode, setPreviewNode] = useState<FileNode | null>(null);
  /** Current preview image URL. */
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  /** Tag-filter input (for search). */
  const [tagFilter, setTagFilter] = useState("");
  /** Whether the previous session's state is being restored (used to show a loading state). */
  const [isRestoringState, setIsRestoringState] = useState(false);
  /** Whether a directory import is in progress (used to show a loading state). */
  const [isImporting, setIsImporting] = useState(false);

  // ========== Hooks initialization ==========
  // note: hook initialization order matters — later hooks may depend on earlier ones

  /** Fullscreen management hook — handles entering and exiting fullscreen. */
  const {
    isFullscreen,
    setNativeFullscreen,
    toggleFullscreen,
    isInitializingFullscreen,
  } = useFullscreen();

  /**
   * File-node operations hook.
   * Handles file-tree operations: import, delete, select, expand, etc.
   * Note: this hook must be initialized first because other hooks depend on its nodeMap and parentMap.
   */
  const nodeOperations = useFileNodeOperations(
    rootNodes,
    setRootNodes,
    config,
    setConfig,
    previewNode,
    setPreviewNode,
    setPreviewSrc,
    null, // setCurrentTags will be updated after tagManagement is initialized
    setIsImporting
  );

  /**
   * UI-state management hook.
   * Handles UI state such as sidebar width, node highlight, and scroll positioning.
   */
  const uiState = useUIState(nodeOperations.nodeMap, setConfig, undefined);

  // destructure setSidebarWidth first so it can be used in useAppState
  const setSidebarWidth = uiState.setSidebarWidth;

  /**
   * Tag-management hook.
   * Handles adding/removing/editing tags, and the equivalent-tag system.
   */
  const tagManagement = useTagManagement(
    rootNodes,
    nodeOperations.nodeMap,
    previewNode
  );

  /**
   * File-navigation hook.
   * Handles file loading and preview display.
   */
  const { loadFileNode } = useFileNavigation(
    setPreviewSrc,
    setPreviewNode,
    tagManagement.setCurrentTags,
    uiState.setClickedNodeId,
    tagManagement.ensureFolderTags,
    nodeOperations.parentMap
  );

  /**
   * Load a file and display its preview.
   * Wrapper around loadFileNode, kept for backward compatibility.
   * @param node - file node to load
   */
  const loadFile = useCallback(
    async (node: FileNode) => {
      await loadFileNode(node);
    },
    [loadFileNode]
  );

  /**
   * Slideshow-mode hook.
   * Handles playlist generation, navigation, auto-advance, and related playback logic.
   */
  const slideshowState = useSlideshow(
    rootNodes,
    config,
    setConfig,
    nodeOperations.nodeMap,
    nodeOperations.parentMap,
    previewNode,
    uiState.clickedNodeId,
    uiState.setClickedNodeId,
    uiState.setHighlightedNodeId,
    loadFile,
    setNativeFullscreen,
    isInitializingFullscreen,
    uiState.scrollToNode
  );

  /**
   * App-state management hook.
   * Handles saving and restoring app state (selected folders, expanded state, window position, etc.).
   * Note: this hook is mainly side-effects; its return value is not used.
   */
  useAppState(
    rootNodes,
    setRootNodes,
    config,
    setConfig,
    previewNode,
    slideshowState.slideshow,
    uiState.sidebarWidth,
    nodeOperations.nodeMap,
    nodeOperations.addRootNode,
    loadFile,
    setIsRestoringState,
    setSidebarWidth
  );

  // ========== Destructure functions and state from hooks ==========
  // destructure functions and state returned by the hooks for easier use in the component

  /** File-node operation helpers. */
  const {
    toggleSelectAll, // select/deselect all folders
    clearAllPaths, // clear every imported folder
    collapseAllFolders, // collapse every folder
    removeRootNode, // remove a root node
    removeNodeFromParent, // remove the child from its parent
    deleteFile, // delete the file
    deleteFolder, // delete the folder
    handleImport: handleImportBase, // import folders (base version without tag collection)
  } = nodeOperations as typeof nodeOperations & {
    deleteFolder: (nodeId: string, permanent?: boolean) => Promise<boolean>;
  };

  /** Tag-management functions and state. */
  const {
    updateGlobalTags, // update the global tag list
    collectAllTagsFromNode, // collect every tag from the node
    currentTags, // the tags of the currently previewed file's folder
    knownTags, // list of every known tag
    tagsData, // full tag data (including equivalence groups)
    folderTagsCache, // folder-tag cache
    tagInput, // value of the tag input
    setTagInput, // set the tag input value
    isTagManagerOpen, // whether the tag manager is open
    openTagManager, // open the tag manager
    closeTagManager, // close the tag manager
    handleTagsUpdated, // handle tag updates
    reloadTagsData, // reload tag data
    addTagToFolder, // add a tag to the folder
    removeTagFromFolder, // remove the tag from the folder
    removeTagFromFolderDirect, // remove the tag directly from the folder (no confirmation dialog)
    editTagInFolder, // edit a tag in a folder
    batchAddTag, // bulk-add tags
    handleDeleteTag, // handle tag deletion
    deleteTagConfirm, // delete-tag confirmation-dialog state
    handleDeleteTagConfirmResult, // handle the delete-tag confirmation result
    syncTagToAllFolders, // sync the tag to every folder
    ensureFolderTags, // ensure folder tags are loaded
    setCurrentTags, // set the current tags
  } = tagManagement;

  /** Slideshow-mode functions and state. */
  const {
    slideshow, // playback state
    setSlideshow, // set the playback state
    startSlideshow, // start playback
    stopSlideshow, // stop playback
    navigate, // navigation during slideshow mode
    navigatePreview, // navigation outside slideshow mode
    currentFolderIndex, // current folder index
    folderStartIndex, // start index of the current folder
    folderBoundariesRef, // folder-boundary ref
    resetTimer, // reset the auto-advance timer
  } = slideshowState;

  /** UI-state functions and state. */
  const {
    sidebarWidth, // sidebar width
    sidebarRef, // sidebar ref
    treeContainerRef, // tree-container ref
    highlightedNodeId, // currently highlighted node ID
    setHighlightedNodeId, // set the highlighted node ID
    clickedNodeId, // currently clicked node ID
    setClickedNodeId, // set the clicked node ID
    nodeElementMap, // node-element map
    previewAreaRef, // preview-area ref
    handleDragStart, // drag-start handler
    scrollToNode, // scroll to a specific node
  } = uiState;

  // ========== Event handlers ==========

  /**
   * Handle importing folders.
   * Wrapper around handleImportBase; after import, collects tags and updates the global tag list.
   */
  const handleImport = useCallback(async () => {
    await handleImportBase(collectAllTagsFromNode, updateGlobalTags);
  }, [handleImportBase, collectAllTagsFromNode, updateGlobalTags]);

  /**
   * Handle clicking a folder.
   *
   * When a folder is clicked:
   * 1. Set the click highlight (visual feedback)
   * 2. Auto-load the folder's first image into the preview
   *
   * @param node - clicked folder node
   */
  const handleFolderClick = useCallback(
    async (node: FileNode) => {
      if (node.kind !== "directory") return;

      // set the click highlight for visual feedback
      setClickedNodeId(node.id);

      // fetch the folder's first image and load it into the preview
      const firstImage = getFirstImage(node);
      if (firstImage) {
        await loadFile(firstImage);
      }
    },
    [loadFile, setClickedNodeId]
  );

  // ========== Helpers ==========

  /**
   * Add a tag (to the folder of the currently previewed file).
   *
   * Adds the tag to the current preview file's folder and:
   * 1. Updates the local cache
   * 2. Saves to the filesystem
   * 3. Refreshes the current tag display
   * 4. Clears the tag input
   *
   * @param tag - tag to add
   */
  const handleAddTag = useCallback(
    async (tag: string) => {
      if (!previewNode || !previewNode.parentId) return;

      // add the tag to the folder
      await addTagToFolder(previewNode.parentId, tag);

      // clear the input
      setTagInput("");

      // reload tags and refresh the display
      const folderTags = await ensureFolderTags(
        nodeOperations.nodeMap.current.get(previewNode.parentId)!
      );
      setCurrentTags(folderTags.tags);
    },
    [
      previewNode,
      addTagToFolder,
      setTagInput,
      ensureFolderTags,
      setCurrentTags,
      nodeOperations.nodeMap,
    ]
  );

  /**
   * Handle removing a tag (from the folder of the currently previewed file).
   *
   * Removes the tag from the current preview file's folder and:
   * 1. Updates the local cache
   * 2. Saves to the filesystem
   * 3. Refreshes the current tag display
   *
   * @param tagToRemove - tag to remove
   */
  const handleRemoveTag = useCallback(
    async (tagToRemove: string) => {
      if (!previewNode || !previewNode.parentId) return;

      // remove the tag from the folder
      await removeTagFromFolder(previewNode.parentId, tagToRemove);

      // reload tags and refresh the display
      const folderTags = await ensureFolderTags(
        nodeOperations.nodeMap.current.get(previewNode.parentId)!
      );
      setCurrentTags(folderTags.tags);
    },
    [
      previewNode,
      removeTagFromFolder,
      ensureFolderTags,
      setCurrentTags,
      nodeOperations.nodeMap,
    ]
  );

  /**
   * Remove a tag from the current path (alias).
   *
   * Alias for handleRemoveTag, used by the tag-remove button in the slideshow-mode pause UI.
   * Behaviour is identical to handleRemoveTag.
   *
   * @param tagToRemove - tag to remove
   */
  const handleRemoveTagFromFolder = useCallback(
    async (tagToRemove: string) => {
      await handleRemoveTag(tagToRemove);
    },
    [handleRemoveTag]
  );

  /**
   * Toggle a node's selection state.
   *
   * Handles check/uncheck on folders, including:
   * 1. Recursively updating subfolder selection (checking a parent selects all children)
   * 2. Preview switching (when unchecking the currently previewed folder, switch to the first image of another selected folder)
   *
   * @param nodeId - node ID to toggle
   * @param isSelected - whether to select (true = check, false = uncheck)
   */
  const toggleSelection = useCallback(
    async (nodeId: string, isSelected: boolean) => {
      await nodeOperations.toggleSelection(
        nodeId,
        isSelected,
        slideshow.isActive,
        loadFile,
        getFirstImage,
        getFirstImageFromSelectedIds
      );
    },
    [nodeOperations, slideshow.isActive, loadFile]
  );

  // ========== Keyboard and mouse event handling ==========

  /** Use the keyboard-event hook. */
  useKeyboardHandler(
    slideshow,
    setSlideshow,
    navigate,
    navigatePreview,
    () => stopSlideshow(isFullscreen),
    resetTimer
  );

  /** Use the mouse-event hook. */
  const { handleSlideshowMouse } = useMouseHandler(
    slideshow,
    setSlideshow,
    navigate,
    navigatePreview,
    previewAreaRef,
    resetTimer
  );

  /**
   * Handle mouse events on the preview area while not in slideshow mode.
   *
   * In browse mode the user can click the preview to cycle images:
   * - Left click: next image
   * - Right click: previous image
   *
   * Note: this is a no-op while slideshow mode is active.
   *
   * @param event - mouse event
   */
  const handlePreviewMouse = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      // when playing, skip mouse events on the preview area
      if (slideshow.isActive) return;

      if (event.button === 0) {
        // left click: next
        event.preventDefault();
        navigatePreview("next");
      } else if (event.button === 2) {
        // right click: previous
        event.preventDefault();
        navigatePreview("prev");
      }
    },
    [slideshow.isActive, navigatePreview]
  );

  // ========== Fullscreen-state sync ==========

  /**
   * Automatically exit fullscreen when playback becomes inactive.
   * Ensures we don't linger in fullscreen when the slideshow ends.
   */
  useEffect(() => {
    if (!slideshow.isActive) {
      setNativeFullscreen(false);
    }
  }, [slideshow.isActive, setNativeFullscreen]);

  /**
   * Listen for fullscreen-state changes.
   * If the user manually exits fullscreen during playback (e.g. pressing F11), stop the slideshow.
   *
   * Note: we exclude the initialization window (isInitializingFullscreen) to avoid
   * accidentally stopping playback while entering fullscreen.
   */
  useEffect(() => {
    if (
      slideshow.isActive &&
      !isFullscreen &&
      !isInitializingFullscreen.current
    ) {
      stopSlideshow(false);
    }
  }, [isFullscreen, slideshow.isActive, stopSlideshow]);

  // ========== Handle folder deletion ==========

  /**
   * Handle deleting a directory (from the directory-panel context menu).
   * Supports three modes: directory, folder, and drive.
   */
  const handleDeleteFolder = useCallback(
    async (nodeId: string, mode: "directory" | "folder" | "permanent") => {
      const node = nodeOperations.nodeMap.current.get(nodeId);
      if (!node || node.kind !== "directory") {
        return;
      }

      // collect every tag under this directory and its descendants
      const folderTagsSet = await collectAllTagsFromNode(node);
      const tagsToCheck: string[] = Array.from(folderTagsSet);

      // check whether these tags are used in any other folders
      // if the tag is only used in this folder, remove it from the global record file
      const tagsOnlyInThisFolder = new Set<string>();

      for (const tag of tagsToCheck) {
        let foundInOtherFolders = false;

        // check every root node except the current directory
        for (const rootNode of rootNodes) {
          // skip the current directory and its descendants
          if (rootNode.id === nodeId || rootNode.id.startsWith(nodeId + "/")) {
            continue;
          }

          // recursively check whether the tag is used in other folders
          const checkNode = (n: FileNode): boolean => {
            if (n.kind === "directory") {
              const tags = folderTagsCache[n.id]?.tags || [];
              // check whether any tag's label matches
              if (tags.some(t => t.label === tag)) {
                return true;
              }
              if (n.children) {
                return n.children.some(checkNode);
              }
            }
            return false;
          };

          if (checkNode(rootNode)) {
            foundInOtherFolders = true;
            break;
          }
        }

        if (!foundInOtherFolders) {
          tagsOnlyInThisFolder.add(tag);
        }
      }

      // remove tags from the global record file that are only used in this folder
      if (
        tagsOnlyInThisFolder.size > 0 &&
        window.electron?.loadGlobalTagsData &&
        window.electron?.saveGlobalTagsData
      ) {
        try {
          const currentTagsData = await window.electron.loadGlobalTagsData();
          if (currentTagsData) {
            // remove the equivalence group for tags that are only used in this folder
            const updatedGroups = currentTagsData.equivalenceGroups.filter(
              (group) => {
                // check whether any tag in the equivalence group is in tagsOnlyInThisFolder
                return !group.tagGroup.some((t) => tagsOnlyInThisFolder.has(t));
              }
            );

            // update tag data
            const updatedTags = new Set<string>();
            updatedGroups.forEach((group) => {
              group.tagGroup.forEach((t) => updatedTags.add(t));
            });

            const updatedData = {
              version: 2,
              tags: Array.from(updatedTags).sort(),
              equivalenceGroups: updatedGroups,
              tagToGroupMap: {} as Record<string, string>,
            };

            // rebuild tagToGroupMap
            updatedGroups.forEach((group) => {
              group.tagGroup.forEach((tag) => {
                updatedData.tagToGroupMap[tag] = group.idendifyTag;
              });
            });

            await window.electron.saveGlobalTagsData(updatedData);

            // update local state
            const representativeTags = updatedGroups
              .map((g) => g.idendifyTag)
              .sort();
            handleTagsUpdated(representativeTags);
          }
        } catch (error) {
          console.error("從 global 記錄檔移除標籤時發生錯誤:", error);
        }
      }

      // perform the matching delete operation for the mode
      if (mode === "directory") {
        // only remove from the directory panel
        const isRootNode = rootNodes.some((n) => n.id === nodeId);
        if (isRootNode) {
          removeRootNode(nodeId);
        } else {
          removeNodeFromParent(nodeId);
        }
      } else {
        // folder/drive mode: need to delete the directory on disk
        if (!node.path) {
          alert("無法刪除：該目錄沒有路徑信息");
          return;
        }

        const permanent = mode === "permanent";
        const success = await deleteFolder(nodeId, permanent);

        if (!success) {
          return;
        }

        // deleteFolder already handles removal from the directory panel
      }
    },
    [
      nodeOperations.nodeMap,
      collectAllTagsFromNode,
      rootNodes,
      folderTagsCache,
      removeRootNode,
      removeNodeFromParent,
      deleteFolder,
      handleTagsUpdated,
    ]
  );

  /**
   * Handle deleting the currently playing folder.
   * While paused in slideshow mode, deletes the current file's folder and switches to the first file of the next folder.
   */
  const handleDeleteCurrentFolder = useCallback(
    async (permanent: boolean) => {
      if (!previewNode || !previewNode.parentId) return;

      const folderId = previewNode.parentId;
      const folderNode = nodeOperations.nodeMap.current.get(folderId);
      if (!folderNode || folderNode.kind !== "directory" || !folderNode.path) {
        return;
      }

      // perform the delete
      const success = await deleteFolder(folderId, permanent);
      if (!success) {
        return;
      }

      // remove every file belonging to this folder from the playlist
      setSlideshow((prev) => {
        if (!prev.isActive || !prev.playlist.length) return prev;

        // filter out files belonging to this folder
        const newPlaylist = prev.playlist.filter(
          (file) => file.parentId !== folderId
        );

        // if the playlist is empty, stop playback
        if (newPlaylist.length === 0) {
          return { ...prev, isActive: false };
        }

        // recompute folder boundaries
        const newBoundaries: number[] = [0];
        let currentFolderId: string | undefined = undefined;

        for (let i = 0; i < newPlaylist.length; i++) {
          const file = newPlaylist[i];
          if (file.parentId !== currentFolderId) {
            if (currentFolderId !== undefined) {
              newBoundaries.push(i);
            }
            currentFolderId = file.parentId;
          }
        }

        // update folder boundaries
        folderBoundariesRef.current = newBoundaries;

        // find the first file of the next folder
        let nextIndex = 0;

        // if the current file belongs to the deleted folder, find the first file of the next folder
        const currentFile = prev.playlist[prev.currentIndex];
        if (currentFile?.parentId === folderId) {
          // find the current folder's index in the original playlist
          const oldBoundaries = folderBoundariesRef.current;
          let currentFolderIdx = 0;
          for (let i = oldBoundaries.length - 1; i >= 0; i--) {
            if (prev.currentIndex >= oldBoundaries[i]) {
              currentFolderIdx = i;
              break;
            }
          }

          // find the index of the next folder
          let nextFolderIdx = currentFolderIdx;

          // if the next folder index is out of range, wrap to the first folder
          if (nextFolderIdx >= newBoundaries.length) {
            nextFolderIdx = 0;
          }

          // get the index of the first file in the next folder
          if (nextFolderIdx < newBoundaries.length) {
            nextIndex = newBoundaries[nextFolderIdx];
          } else if (newBoundaries.length > 0) {
            // if none is found, use the first file of the first folder
            nextIndex = newBoundaries[0];
          } else {
            // if there are no folders left, use the first file
            nextIndex = 0;
          }
        } else {
          // if the current file does not belong to the deleted folder, adjust the index
          // count how many files in the deleted folder precede the current index
          const deletedBefore = prev.playlist
            .slice(0, prev.currentIndex)
            .filter((file) => file.parentId === folderId).length;
          nextIndex = prev.currentIndex - deletedBefore;

          // clamp the index to the valid range
          if (nextIndex < 0) nextIndex = 0;
          if (nextIndex >= newPlaylist.length) {
            // if the adjusted index is out of range, use the last file
            nextIndex = newPlaylist.length - 1;
          }
        }

        // update the current folder index
        let newFolderIdx = 0;
        for (let i = newBoundaries.length - 1; i >= 0; i--) {
          if (nextIndex >= newBoundaries[i]) {
            newFolderIdx = i;
            break;
          }
        }

        // update folder-index state (must stay in sync with useSlideshow)
        // we update via setSlideshow here, but the folder-index update needs to be handled inside useSlideshow
        // update the playlist and current index for now; folder index will auto-update on the next navigation

        // load the next file
        if (newPlaylist[nextIndex]) {
          loadFile(newPlaylist[nextIndex]);
        }

        return {
          ...prev,
          playlist: newPlaylist,
          currentIndex: nextIndex,
        };
      });
    },
    [previewNode, deleteFolder, setSlideshow, loadFile, folderBoundariesRef]
  );

  // ========== Render helpers ==========

  /**
   * Compute playback progress info.
   *
   * Returns the current folder's playback progress (percentage) and countdown number.
   * The countdown is only shown on the final folder when 6 or fewer images remain.
   *
   * @returns object with progress percentage and countdown number
   * - progress: current folder's playback progress (0-1)
   * - countdown: countdown number if applicable, otherwise null
   */
  const getProgressInfo = () => {
    if (!slideshow.isActive || slideshow.playlist.length === 0) {
      return { progress: 0, countdown: null };
    }

    // if the currently playing file is the highlighted file (index 0) and original-position info exists, use the original position for progress
    if (
      slideshow.currentIndex === 0 &&
      slideshow.highlightedFileOriginalIndex !== undefined &&
      slideshow.highlightedFileOriginalFolderTotal !== undefined
    ) {
      const progress =
        slideshow.highlightedFileOriginalFolderTotal > 0
          ? slideshow.highlightedFileOriginalIndex / slideshow.highlightedFileOriginalFolderTotal
          : 0;

      // check whether this is the final folder; if so, compute the countdown
      const folderBoundaries = folderBoundariesRef.current;
      const isLastFolder = currentFolderIndex === folderBoundaries.length - 1;
      let countdown: number | null = null;
      if (isLastFolder) {
        const remaining =
          slideshow.highlightedFileOriginalFolderTotal - slideshow.highlightedFileOriginalIndex;
        // only show countdown when 6 or fewer images remain
        if (remaining <= 6 && remaining > 0) {
          countdown = remaining;
        }
      }

      return { progress, countdown };
    }

    // otherwise use the existing logic
    const folderBoundaries = folderBoundariesRef.current;
    const currentFolderStart = folderStartIndex;
    const currentFolderEnd =
      folderBoundaries[currentFolderIndex + 1] || slideshow.playlist.length;
    const currentFolderTotal = currentFolderEnd - currentFolderStart;
    const currentFolderProgress =
      slideshow.currentIndex - currentFolderStart + 1;
    const progress =
      currentFolderTotal > 0 ? currentFolderProgress / currentFolderTotal : 0;

    // check whether this is the final folder; if so, compute the countdown
    const isLastFolder = currentFolderIndex === folderBoundaries.length - 1;
    let countdown: number | null = null;
    if (isLastFolder) {
      const remaining = currentFolderTotal - currentFolderProgress;
      // only show countdown when 6 or fewer images remain
      if (remaining <= 6 && remaining > 0) {
        countdown = remaining;
      }
    }

    return { progress, countdown };
  };

  // ========== Rendering ==========

  /**
   * Render the appropriate view based on playback state.
   * - If playing: SlideshowView (fullscreen playback view)
   * - Otherwise: BrowsingView
   */

  // slideshow view
  if (slideshow.isActive) {
    const { progress, countdown } = getProgressInfo();

    /**
     * Get all tags on the folder of the currently previewed file.
     * Used by the pause UI in slideshow mode.
     * @returns tag array (Tag[])
     */
    const getFolderAllTags = (): Tag[] => {
      if (!previewNode || !previewNode.parentId) return [];
      const parentId = previewNode.parentId;
      const folderTags = folderTagsCache[parentId] || { tags: [] };
      return folderTags.tags || [];
    };

    const folderAllTags = getFolderAllTags();

    return (
      <SlideshowView
        slideshow={slideshow}
        setSlideshow={setSlideshow}
        previewNode={previewNode}
        previewSrc={previewSrc}
        currentTags={currentTags}
        folderAllTags={folderAllTags}
        tagInput={tagInput}
        setTagInput={setTagInput}
        knownTags={knownTags}
        tagsData={tagsData}
        isFullscreen={isFullscreen}
        progress={progress}
        countdown={countdown}
        onMouseDown={handleSlideshowMouse}
        onStop={() => stopSlideshow(isFullscreen)}
        onNavigate={navigate}
        onToggleFullscreen={toggleFullscreen}
        onAddTag={handleAddTag}
        onRemoveTag={handleRemoveTag}
        onRemoveTagFromFolder={handleRemoveTagFromFolder}
        onRemoveTagFromFolderWithConfirm={removeTagFromFolderDirect}
        onDeleteFolder={handleDeleteCurrentFolder}
        onResume={() => {
          setSlideshow((prev) => ({ ...prev, isPaused: false }));
          resetTimer();
        }}
      />
    );
  }

  // browse-mode view (default)
  // renders the file tree, preview area, and various control buttons
  return (
    <>
      <BrowsingView
        rootNodes={rootNodes}
        config={config}
        setConfig={setConfig}
        sidebarWidth={sidebarWidth}
        sidebarRef={sidebarRef}
        treeContainerRef={treeContainerRef}
        previewNode={previewNode}
        previewSrc={previewSrc}
        currentTags={currentTags}
        tagFilter={tagFilter}
        setTagFilter={setTagFilter}
        slideshow={slideshow}
        previewAreaRef={previewAreaRef}
        highlightedNodeId={highlightedNodeId}
        clickedNodeId={clickedNodeId}
        nodeElementMap={nodeElementMap}
        nodeMap={nodeOperations.nodeMap}
        onImport={handleImport}
        onToggleSelectAll={toggleSelectAll}
        onToggleExpand={(id) =>
          setConfig((prev) => {
            const newSet = new Set(prev.expandedFolderIds);
            if (newSet.has(id)) newSet.delete(id);
            else newSet.add(id);
            return { ...prev, expandedFolderIds: newSet };
          })
        }
        onToggleSelect={toggleSelection}
        onSelectNode={loadFile}
        onFolderClick={handleFolderClick}
        onPreviewMouse={handlePreviewMouse}
        onDragStart={handleDragStart}
        onStartSlideshow={startSlideshow}
        onClearAllPaths={clearAllPaths}
        onCollapseAllFolders={collapseAllFolders}
        onRemoveRootNode={removeRootNode}
        onRemoveNode={removeNodeFromParent}
        onDeleteFile={deleteFile}
        onDeleteFolder={handleDeleteFolder}
        onOpenTagManager={openTagManager}
        knownTags={knownTags}
        tagsData={tagsData}
        folderTagsCache={folderTagsCache}
        ensureFolderTags={ensureFolderTags}
        onAddTagToFolder={addTagToFolder}
        onRemoveTagFromFolder={removeTagFromFolder}
        onEditTagInFolder={editTagInFolder}
        onBatchAddTag={batchAddTag}
        onUpdateGlobalTags={updateGlobalTags}
        onReloadTagsData={reloadTagsData}
        isRestoringState={isRestoringState}
        isImporting={isImporting}
      />
      <TagManagerView
        isOpen={isTagManagerOpen}
        onClose={closeTagManager}
        onDeleteTag={handleDeleteTag}
        onTagsUpdated={handleTagsUpdated}
        syncTagToAllFolders={syncTagToAllFolders}
        removeTagFromAllFolders={tagManagement.removeTagFromAllFolders}
      />
      {deleteTagConfirm && (
        <DeleteTagConfirmDialog
          isOpen={deleteTagConfirm.isOpen}
          tag={deleteTagConfirm.tag}
          onResult={handleDeleteTagConfirmResult}
          isSimpleMode={!deleteTagConfirm.nodeId}
        />
      )}
    </>
  );
}
