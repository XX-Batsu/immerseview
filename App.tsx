import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  FileNode,
  AppConfig,
  SlideShowState,
  TagMap,
  AppStateSnapshot,
} from "./types";
import {
  scanDirectory,
  loadFolderTags,
  saveFolderTags,
} from "./services/fileSystem";
import {
  getFirstImage,
  getFirstImageFromSelectedIds,
  mapPathNodeToFileNode,
} from "./utils/fileHelpers";
import { generatePlaylist, PlaylistResult } from "./utils/playlistGenerator";
import { SlideshowView } from "./components/SlideshowView";
import { BrowsingView } from "./components/BrowsingView";
import { useFullscreen } from "./hooks/useFullscreen";
import { useFileNavigation } from "./hooks/useFileNavigation";

/**
 * Root application component.
 * Manages the whole app's state and logic, including file browsing, slideshow mode, and tag management.
 */
export default function App() {
  // ========== State management ==========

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

  /** Playback state. */
  const [slideshow, setSlideshow] = useState<SlideShowState>({
    isActive: false,
    isPaused: true,
    currentIndex: -1,
    zoom: 1,
    playlist: [],
  });

  /** Currently previewed node. */
  const [previewNode, setPreviewNode] = useState<FileNode | null>(null);
  /** Current preview image URL. */
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  // ========== Hooks ==========

  /** Fullscreen management hook. */
  const {
    isFullscreen,
    setNativeFullscreen,
    toggleFullscreen,
    isInitializingFullscreen,
  } = useFullscreen();

  // ========== Refs and cache ==========

  /** Node map (for quick lookup). */
  const nodeMap = useRef<Map<string, FileNode>>(new Map());
  /** Parent-node map (id -> parent node). */
  const parentMap = useRef<Map<string, FileNode>>(new Map());
  /** Saved state (used for restoration). */
  const [savedState, setSavedState] = useState<AppStateSnapshot | null>(null);
  /** Whether saved state has been applied. */
  const appliedSavedStateRef = useRef(false);

  // ========== Tag management ==========

  /** Tags on the current file. */
  const [currentTags, setCurrentTags] = useState<string[]>([]);
  /** Globally known tags (for autocomplete). */
  const [knownTags, setKnownTags] = useState<string[]>([]);
  /** Folder-tag cache (parentId -> TagMap). */
  const [folderTagsCache, setFolderTagsCache] = useState<
    Record<string, TagMap>
  >({});
  /** Tag-filter input. */
  const [tagFilter, setTagFilter] = useState("");
  /** Content of the tag input. */
  const [tagInput, setTagInput] = useState("");

  // ========== Playback state ==========

  /** Currently playing folder index. */
  const [currentFolderIndex, setCurrentFolderIndex] = useState<number>(-1);
  /** Start index of the current folder. */
  const [folderStartIndex, setFolderStartIndex] = useState<number>(0);
  /** Folder-boundary index array. */
  const folderBoundariesRef = useRef<number[]>([]);
  /** Preview-area ref. */
  const previewAreaRef = useRef<HTMLDivElement>(null);
  /** Wheel accumulator (used to control wheel sensitivity). */
  const scrollAccumulator = useRef<number>(0);

  // ========== UI state ==========

  /** Sidebar width (pixels). */
  const [sidebarWidth, setSidebarWidth] = useState<number>(320);
  /** Whether the splitter bar is being dragged. */
  const [isDragging, setIsDragging] = useState(false);
  /** Ref to the sidebar. */
  const sidebarRef = useRef<HTMLDivElement>(null);
  /** Ref to the tree container. */
  const treeContainerRef = useRef<HTMLDivElement>(null);
  /** Currently highlighted node ID (used for scroll positioning at the end of playback). */
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(
    null
  );
  /** Currently clicked node ID (used for click-highlight; separate from checkbox selection). */
  const [clickedNodeId, setClickedNodeId] = useState<string | null>(null);
  /** Node-element map (used for scrolling to a specific node). */
  const nodeElementMap = useRef<Map<string, HTMLDivElement>>(new Map());

  // ========== Utility functions ==========

  /**
   * Index the tree structure.
   * Adds a node to the map for quick lookup.
   * @param n - node to index
   */
  const indexTree = useCallback(function index(n: FileNode) {
    nodeMap.current.set(n.id, n);
    if (n.kind === "directory" && n.children) {
      n.children.forEach((child) => {
        parentMap.current.set(child.id, n);
        index(child);
      });
    }
  }, []);

  /**
   * Select/deselect all folders.
   * Toggles the selection state of every folder.
   */
  const toggleSelectAll = useCallback(() => {
    const allFolderIds = new Set<string>();
    const collectFolders = (nodes: FileNode[]) => {
      for (const node of nodes) {
        if (node.kind === "directory") {
          allFolderIds.add(node.id);
          if (node.children) collectFolders(node.children);
        }
      }
    };
    collectFolders(rootNodes);

    setConfig((prev) => {
      const newSelected = new Set(prev.selectedFolderIds);
      // if everything is selected, deselect all; otherwise select all
      const allSelected =
        allFolderIds.size > 0 &&
        Array.from(allFolderIds).every((id) => newSelected.has(id));
      if (allSelected) {
        allFolderIds.forEach((id) => newSelected.delete(id));
      } else {
        allFolderIds.forEach((id) => newSelected.add(id));
      }
      return { ...prev, selectedFolderIds: newSelected };
    });
  }, [rootNodes]);

  /**
   * Clear all imported paths.
   * Removes all root nodes and resets related state.
   */
  const clearAllPaths = useCallback(() => {
    if (rootNodes.length === 0) return;
    if (!confirm("確定要清除所有已匯入的路徑嗎？")) return;

    // clear the preview
    setPreviewSrc((prev) => {
      if (prev && prev.startsWith("blob:")) {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    setPreviewNode(null);
    setCurrentTags([]);

    // clear all root nodes
    setRootNodes([]);
    nodeMap.current.clear();
    parentMap.current.clear();

    // reset the config
    setConfig((prev) => ({
      ...prev,
      selectedFolderIds: new Set(),
      expandedFolderIds: new Set(),
    }));
  }, [rootNodes]);

  /**
   * Collapse every expanded folder.
   * Sets the expand state of all folders to collapsed.
   */
  const collapseAllFolders = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      expandedFolderIds: new Set(),
    }));
  }, []);

  /**
   * Add a root node.
   * Adds a new folder to the root list and auto-expands and selects it.
   * @param node - root node to add
   */
  const addRootNode = useCallback(
    (node: FileNode) => {
      indexTree(node);
      setRootNodes((prev) => [...prev, node]);
      setConfig((prev) => {
        const newExpanded = new Set(prev.expandedFolderIds);
        newExpanded.add(node.id);
        const newSelected = new Set(prev.selectedFolderIds);
        newSelected.add(node.id);
        return {
          ...prev,
          expandedFolderIds: newExpanded,
          selectedFolderIds: newSelected,
        };
      });
    },
    [indexTree]
  );

  /**
   * Recursively remove a node and its children from the map.
   * @param nodeId - ID of the node to remove
   */
  const removeNodeFromMaps = useCallback((nodeId: string) => {
    const node = nodeMap.current.get(nodeId);
    if (!node) return;

    // remove the node itself
    nodeMap.current.delete(nodeId);
    parentMap.current.delete(nodeId);

    // recursively remove children
    if (node.kind === "directory" && node.children) {
      node.children.forEach((child) => {
        removeNodeFromMaps(child.id);
      });
    }
  }, []);

  /**
   * Remove a directory from the root nodes.
   * @param nodeId - ID of the root node to remove
   */
  const removeRootNode = useCallback(
    (nodeId: string) => {
      const node = nodeMap.current.get(nodeId);
      if (!node) return;

      // if the currently previewed item is this directory or a descendant, clear the preview
      if (previewNode) {
        const isInRemovedTree =
          previewNode.id === nodeId ||
          previewNode.id.startsWith(nodeId + "/");
        if (isInRemovedTree) {
          setPreviewSrc((prev) => {
            if (prev && prev.startsWith("blob:")) {
              URL.revokeObjectURL(prev);
            }
            return null;
          });
          setPreviewNode(null);
          setCurrentTags([]);
        }
      }

      // remove from the root-node list
      setRootNodes((prev) => prev.filter((n) => n.id !== nodeId));

      // remove the node and all its descendants from the map
      removeNodeFromMaps(nodeId);

      // remove the related state from the config
      setConfig((prev) => {
        const newSelected = new Set(prev.selectedFolderIds);
        const newExpanded = new Set(prev.expandedFolderIds);
        newSelected.delete(nodeId);
        newExpanded.delete(nodeId);
        return {
          ...prev,
          selectedFolderIds: newSelected,
          expandedFolderIds: newExpanded,
        };
      });
    },
    [previewNode, removeNodeFromMaps]
  );

  /**
   * Remove a file or directory from its parent's children.
   * @param nodeId - ID of the node to remove
   */
  const removeNodeFromParent = useCallback(
    (nodeId: string) => {
      const node = nodeMap.current.get(nodeId);
      if (!node || !node.parentId) return;

      const parent = nodeMap.current.get(node.parentId);
      if (!parent || parent.kind !== "directory" || !parent.children) return;

      // if the currently previewed item is this node or a descendant, clear the preview
      if (previewNode) {
        const isInRemovedTree =
          previewNode.id === nodeId ||
          previewNode.id.startsWith(nodeId + "/");
        if (isInRemovedTree) {
          setPreviewSrc((prev) => {
            if (prev && prev.startsWith("blob:")) {
              URL.revokeObjectURL(prev);
            }
            return null;
          });
          setPreviewNode(null);
          setCurrentTags([]);
        }
      }

      // remove from the parent's children
      const removeFromNode = (targetNode: FileNode): FileNode => {
        if (targetNode.id === node.parentId) {
          return {
            ...targetNode,
            children: targetNode.children?.filter((c) => c.id !== nodeId),
          };
        }
        if (targetNode.children) {
          return {
            ...targetNode,
            children: targetNode.children.map(removeFromNode),
          };
        }
        return targetNode;
      };

      setRootNodes((prev) => prev.map(removeFromNode));

      // remove the node and all its descendants from the map
      removeNodeFromMaps(nodeId);

      // remove the related state from the config
      setConfig((prev) => {
        const newSelected = new Set(prev.selectedFolderIds);
        const newExpanded = new Set(prev.expandedFolderIds);
        newSelected.delete(nodeId);
        newExpanded.delete(nodeId);
        return {
          ...prev,
          selectedFolderIds: newSelected,
          expandedFolderIds: newExpanded,
        };
      });
    },
    [previewNode, removeNodeFromMaps]
  );

  /**
   * Delete a file and move it to trash (Electron only).
   * @param nodeId - ID of the file node to delete
   */
  const deleteFile = useCallback(
    async (nodeId: string) => {
      const node = nodeMap.current.get(nodeId);
      if (!node || node.kind !== "file" || !node.path) return;

      if (!window.electron?.moveFileToTrash) {
        alert("刪除檔案功能僅在 Electron 環境中可用");
        return;
      }

      if (!confirm(`確定要刪除檔案 "${node.name}" 並移至資源回收桶嗎？`)) {
        return;
      }

      try {
        const success = await window.electron.moveFileToTrash(node.path);
        if (success) {
          // remove the file from its parent node
          removeNodeFromParent(nodeId);
        } else {
          alert("刪除檔案失敗");
        }
      } catch (error) {
        console.error("刪除檔案時發生錯誤:", error);
        alert("刪除檔案時發生錯誤");
      }
    },
    [removeNodeFromParent]
  );

  // Load global tags on mount
  useEffect(() => {
    const saved = localStorage.getItem("immerseview_global_tags");
    if (saved) {
      try {
        setKnownTags(JSON.parse(saved));
      } catch (e) {}
    }
  }, []);

  /**
   * Update the global tag list.
   * Adds a new tag to the known-tag list and saves to local storage.
   * @param newTag - new tag to add
   */
  const updateGlobalTags = (newTag: string) => {
    if (!knownTags.includes(newTag)) {
      const updated = [...knownTags, newTag].sort();
      setKnownTags(updated);
      localStorage.setItem("immerseview_global_tags", JSON.stringify(updated));
    }
  };

  /**
   * Handle importing folders.
   * Opens the file picker, scans the chosen folders, and adds them as root nodes.
   * Supports importing multiple folders at once.
   */
  const handleImport = async () => {
    try {
      if (
        window.electron?.pickDirectory &&
        window.electron?.scanDirectoryPath
      ) {
        // Electron environment: multi-select is supported
        const dirPaths = await window.electron.pickDirectory();
        if (!dirPaths || dirPaths.length === 0) return;

        // iterate and import every selected path
        for (const dirPath of dirPaths) {
          const persisted = await window.electron.scanDirectoryPath(dirPath);
          if (persisted) {
            const node = mapPathNodeToFileNode(persisted);
            addRootNode(node);
          }
        }
      } else {
        // Web environment: showDirectoryPicker doesn't support multi-select, but we can loop and let the user pick several times
        // keep single-select behaviour here; users can click the import button multiple times to add several folders
        const handle = await (window as any).showDirectoryPicker();
        const node = await scanDirectory(handle);
        if (node) {
          addRootNode(node);
        }
      }
    } catch (e) {
      console.log("User cancelled or error", e);
    }
  };

  /**
   * Ensure the folder's tags are loaded.
   * @param parent - parent folder node
   * @returns tag map
   */
  const ensureFolderTags = useCallback(
    async (parent: FileNode): Promise<TagMap> => {
      if (folderTagsCache[parent.id]) return folderTagsCache[parent.id];
      let tags: TagMap = {};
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
   * File-navigation hook.
   */
  const { loadFileNode } = useFileNavigation(
    setPreviewSrc,
    setPreviewNode,
    setCurrentTags,
    setClickedNodeId,
    ensureFolderTags,
    parentMap
  );

  /**
   * Load a file and display its preview (alias, kept for backward compatibility).
   * @param node - file node to load
   */
  const loadFile = useCallback(
    async (node: FileNode) => {
      await loadFileNode(node);
    },
    [loadFileNode]
  );

  /**
   * Handle clicking a folder.
   * Clicking a folder switches to its first file.
   * @param node - clicked folder node
   */
  const handleFolderClick = useCallback(
    async (node: FileNode) => {
      if (node.kind !== "directory") return;

      // set the click highlight
      setClickedNodeId(node.id);

      // fetch the folder's first image
      const firstImage = getFirstImage(node);
      if (firstImage) {
        await loadFile(firstImage);
      }
    },
    [loadFile]
  );

  useEffect(() => {
    if (!window.electron?.loadAppState) return;
    window.electron.loadAppState().then((state) => {
      if (state) {
        // restore sidebar width and other settings
        if (state.sidebarWidth) {
          setSidebarWidth(state.sidebarWidth);
        }
        if (state.autoDeselectReadFolders !== undefined) {
          setConfig((prev) => ({
            ...prev,
            autoDeselectReadFolders: state.autoDeselectReadFolders!,
          }));
        }
        if (state.autoPageSeconds !== undefined) {
          setConfig((prev) => ({
            ...prev,
            autoPageSeconds: state.autoPageSeconds!,
          }));
        }
        // restore the window position and size
        if (state.windowBounds && window.electron?.setWindowBounds) {
          window.electron.setWindowBounds(state.windowBounds).catch((e) => {
            console.error("Failed to restore window bounds", e);
          });
        }
        setSavedState(state);
      }
    });
  }, []);

  useEffect(() => {
    const state = savedState;
    if (!state || appliedSavedStateRef.current) return;
    const persistedState = state;

    const paths = (persistedState.rootPaths || []) as string[];
    if (paths.length === 0) {
      appliedSavedStateRef.current = true;
      return;
    }

    const importPaths = async () => {
      if (!window.electron?.scanDirectoryPath) {
        appliedSavedStateRef.current = true;
        return;
      }

      const uniquePaths = Array.from(new Set(paths));
      for (const dirPath of uniquePaths) {
        if (!dirPath) continue;
        const persisted = await window.electron.scanDirectoryPath(dirPath);
        if (persisted) {
          addRootNode(mapPathNodeToFileNode(persisted));
        }
      }

      setConfig((prev) => {
        const selected = new Set<string>();
        persistedState.selectedFolderIds.forEach((id) => {
          if (nodeMap.current.has(id)) selected.add(id);
        });
        const expanded = new Set<string>();
        persistedState.expandedFolderIds.forEach((id) => {
          if (nodeMap.current.has(id)) expanded.add(id);
        });
        return {
          ...prev,
          selectedFolderIds: selected,
          expandedFolderIds: expanded,
        };
      });

      if (persistedState.previewNodeId) {
        const preview = nodeMap.current.get(persistedState.previewNodeId);
        if (preview) {
          loadFile(preview);
        }
      }

      appliedSavedStateRef.current = true;
    };

    importPaths();
  }, [savedState, addRootNode, loadFile]);

  /**
   * Generate the playlist.
   * Builds the image play sequence from the selected folders and play mode.
   * @returns playlist result (image array and folder boundaries)
   */
  const generatePlaylistLocal = useCallback((): PlaylistResult => {
    return generatePlaylist(
      rootNodes,
      config.selectedFolderIds,
      config.playMode,
      nodeMap.current
    );
  }, [rootNodes, config.selectedFolderIds, config.playMode]);

  /**
   * Get all images in the current playlist (used for navigation outside slideshow mode).
   * @returns array of images across all selected folders
   */
  const getAllSelectedImages = useCallback((): FileNode[] => {
    const { images } = generatePlaylistLocal();
    return images;
  }, [generatePlaylistLocal]);

  /**
   * Start slideshow mode.
   * Generates the playlist from the selected folders and play mode, enters fullscreen, and starts playback.
   */
  const startSlideshow = async () => {
    // every time slideshow mode starts, rebuild the play sequence from the selected folders
    const { images: playlist, folderBoundaries } = generatePlaylistLocal();
    if (playlist.length === 0) {
      alert("No images found in selected folders.");
      return;
    }

    let startIndex = 0;
    let reorderedPlaylist = playlist;
    let reorderedBoundaries = folderBoundaries;

    if (config.playMode === "sequential") {
      // sequential mode: start from the current single-selected (highlighted) file; if none, start from the current preview file
      const startNode = clickedNodeId
        ? nodeMap.current.get(clickedNodeId)
        : previewNode;
      if (startNode && startNode.kind === "file") {
        const idx = playlist.findIndex((n) => n.id === startNode.id);
        if (idx !== -1) {
          startIndex = 0;
          // reorder: start from the current file, then the files after it, then the files before it
          const before = playlist.slice(0, idx);
          const fromCurrent = playlist.slice(idx);
          reorderedPlaylist = [...fromCurrent, ...before];

          // recompute folder boundaries
          reorderedBoundaries = [0];
          let currentFolderId: string | undefined = undefined;

          for (let i = 0; i < reorderedPlaylist.length; i++) {
            const file = reorderedPlaylist[i];
            if (file.parentId !== currentFolderId) {
              if (currentFolderId !== undefined) {
                reorderedBoundaries.push(i);
              }
              currentFolderId = file.parentId;
            }
          }
        }
      } else if (previewNode) {
        // if no single-selected file, use the current preview file
        const idx = playlist.findIndex((n) => n.id === previewNode.id);
        if (idx !== -1) {
          startIndex = 0;
          const before = playlist.slice(0, idx);
          const fromCurrent = playlist.slice(idx);
          reorderedPlaylist = [...fromCurrent, ...before];

          reorderedBoundaries = [0];
          let currentFolderId: string | undefined = undefined;

          for (let i = 0; i < reorderedPlaylist.length; i++) {
            const file = reorderedPlaylist[i];
            if (file.parentId !== currentFolderId) {
              if (currentFolderId !== undefined) {
                reorderedBoundaries.push(i);
              }
              currentFolderId = file.parentId;
            }
          }
        }
      }
    } else {
      // random-folder mode: playlistGenerator has already shuffled the folder order
      // use the first image of the first folder directly (index 0)
      // no need to randomize again — folder order is already randomized in generatePlaylist
      startIndex = 0;
      // use the already-shuffled playlist as-is; no need to reshuffle
      reorderedPlaylist = playlist;
      reorderedBoundaries = folderBoundaries;
    }

    // find the folder containing the current index
    let folderIdx = 0;
    for (let i = reorderedBoundaries.length - 1; i >= 0; i--) {
      if (startIndex >= reorderedBoundaries[i]) {
        folderIdx = i;
        break;
      }
    }

    // set state first, then enter fullscreen and load the file
    folderBoundariesRef.current = reorderedBoundaries;
    setCurrentFolderIndex(folderIdx);
    setFolderStartIndex(reorderedBoundaries[folderIdx] || 0);

    setSlideshow({
      isActive: true,
      isPaused: false,
      currentIndex: startIndex,
      zoom: 1,
      playlist: reorderedPlaylist,
    });

    // async operations: enter fullscreen and load the file
    try {
      isInitializingFullscreen.current = true;
      await setNativeFullscreen(true);
      // load the first image of the first folder
      await loadFile(reorderedPlaylist[startIndex]);
      // give a moment for fullscreen state to sync
      setTimeout(() => {
        isInitializingFullscreen.current = false;
      }, 100);
    } catch (error) {
      console.error("Failed to start slideshow", error);
      // if it fails, restore the state
      setSlideshow((prev) => ({ ...prev, isActive: false }));
      isInitializingFullscreen.current = false;
    }
  };

  /**
   * Navigation while not in slideshow mode.
   * Moves to the previous/next image in browse mode.
   * If a single file is selected, navigation stays within its folder.
   * @param direction - direction: 'next' or 'prev'
   */
  const navigatePreview = useCallback(
    async (direction: "next" | "prev") => {
      if (slideshow.isActive) return;

      // if a single file is selected, navigation stays within its folder
      let imagesToNavigate: FileNode[] = [];

      if (clickedNodeId) {
        const clickedNode = nodeMap.current.get(clickedNodeId);
        if (clickedNode) {
          // if it's a file, fetch every image in its folder
          if (clickedNode.kind === "file") {
            const parent = parentMap.current.get(clickedNode.id);
            if (parent && parent.children) {
              imagesToNavigate = parent.children.filter(
                (c) => c.kind === "file"
              );
            }
          } else if (clickedNode.kind === "directory" && clickedNode.children) {
            // if it's a folder, fetch every image in it
            imagesToNavigate = clickedNode.children.filter(
              (c) => c.kind === "file"
            );
          }
        }
      }

      // if there's no single-selected file or no image is found, fall back to every selected folder's images
      if (imagesToNavigate.length === 0) {
        imagesToNavigate = getAllSelectedImages();
      }

      if (imagesToNavigate.length === 0) return;

      // find the current preview file's position in the navigation list
      let currentIndex = -1;
      if (previewNode) {
        currentIndex = imagesToNavigate.findIndex(
          (n) => n.id === previewNode.id
        );
      }

      // if the current file is not in the list, use the first
      if (currentIndex === -1) {
        currentIndex = 0;
      }

      let nextIndex = currentIndex + (direction === "next" ? 1 : -1);
      if (nextIndex < 0) nextIndex = imagesToNavigate.length - 1;
      if (nextIndex >= imagesToNavigate.length) nextIndex = 0;

      const nextNode = imagesToNavigate[nextIndex];
      await loadFile(nextNode);

      // update the left-side single-select highlight
      setClickedNodeId(nextNode.id);
    },
    [
      slideshow.isActive,
      previewNode,
      clickedNodeId,
      getAllSelectedImages,
      loadFile,
    ]
  );

  /**
   * Scroll to a specific node.
   * Expands all parent folders and scrolls the view to the node.
   * @param nodeId - node ID to scroll to
   */
  const scrollToNode = useCallback((nodeId: string) => {
    const element = nodeElementMap.current.get(nodeId);
    if (element && treeContainerRef.current) {
      // expand every parent folder
      const expandParents = (nodeId: string) => {
        const node = nodeMap.current.get(nodeId);
        if (node && node.parentId) {
          setConfig((prevConfig) => {
            const newExpanded = new Set(prevConfig.expandedFolderIds);
            newExpanded.add(node.parentId!);
            return { ...prevConfig, expandedFolderIds: newExpanded };
          });
          expandParents(node.parentId);
        }
      };
      expandParents(nodeId);

      // wait for expansion to finish before scrolling
      setTimeout(() => {
        const container = treeContainerRef.current;
        const elem = nodeElementMap.current.get(nodeId);
        if (container && elem) {
          const containerRect = container.getBoundingClientRect();
          const elemRect = elem.getBoundingClientRect();

          // compute the scroll distance
          const scrollTop = container.scrollTop;
          const elemTop = elemRect.top - containerRect.top + scrollTop;
          const elemBottom = elemTop + elemRect.height;
          const containerHeight = container.clientHeight;

          // if the element is outside the visible area, scroll to an appropriate position
          if (elemTop < scrollTop) {
            container.scrollTo({ top: elemTop - 10, behavior: "smooth" });
          } else if (elemBottom > scrollTop + containerHeight) {
            container.scrollTo({
              top: elemBottom - containerHeight + 10,
              behavior: "smooth",
            });
          }
        }
      }, 100);
    }
  }, []);

  /**
   * Stop the slideshow.
   * Exits fullscreen and stops playback, expands the current file's folder, collapses the rest, selects the file, and scrolls it into view.
   */
  const stopSlideshow = useCallback(() => {
    if (isFullscreen) {
      void setNativeFullscreen(false);
    }
    setSlideshow((prev) => {
      // when leaving slideshow mode, expand the current file's folder, collapse the rest, select the file, and scroll it into view
      if (prev.isActive && prev.playlist[prev.currentIndex]) {
        const currentNode = prev.playlist[prev.currentIndex];

        // handle auto-uncheck: check whether the current folder has been fully consumed
        if (config.autoDeselectReadFolders) {
          const folderBoundaries = folderBoundariesRef.current;
          const currentFolderStart = folderStartIndex;
          const currentFolderEnd =
            folderBoundaries[currentFolderIndex + 1] || prev.playlist.length;
          // check whether the current folder has been fully consumed (current index >= folder-end index - 1)
          const currentFolderFullyRead =
            prev.currentIndex >= currentFolderEnd - 1;

          if (
            currentFolderFullyRead &&
            currentFolderStart < prev.playlist.length
          ) {
            const currentFolderFirstImage = prev.playlist[currentFolderStart];
            if (currentFolderFirstImage && currentFolderFirstImage.parentId) {
              const parentNode = parentMap.current.get(
                currentFolderFirstImage.id
              );
              if (parentNode && parentNode.kind === "directory") {
                setConfig((prevConfig) => {
                  const newSelected = new Set(prevConfig.selectedFolderIds);
                  newSelected.delete(parentNode.id);
                  return { ...prevConfig, selectedFolderIds: newSelected };
                });
              }
            }
          }
        }

        // collect every ancestor folder ID along the current file's path
        const currentPathFolderIds = new Set<string>();
        const collectParentFolders = (nodeId: string) => {
          const node = nodeMap.current.get(nodeId);
          if (node && node.parentId) {
            currentPathFolderIds.add(node.parentId);
            collectParentFolders(node.parentId);
          }
        };
        collectParentFolders(currentNode.id);

        // update expand state: only expand folders along the current file's path; collapse all others
        setConfig((prevConfig) => {
          const newExpanded = new Set<string>();
          // keep only the folders along the current file's path
          currentPathFolderIds.forEach((folderId) => {
            newExpanded.add(folderId);
          });
          return { ...prevConfig, expandedFolderIds: newExpanded };
        });

        // set the click highlight
        setClickedNodeId(currentNode.id);
        setHighlightedNodeId(currentNode.id);

        // scroll to the node
        setTimeout(() => {
          scrollToNode(currentNode.id);
        }, 200);
      }
      return { ...prev, isActive: false };
    });
  }, [
    isFullscreen,
    setNativeFullscreen,
    scrollToNode,
    config.autoDeselectReadFolders,
    currentFolderIndex,
    folderStartIndex,
  ]);

  /**
   * Persist app state.
   * Saves the current app state to local storage, including window position and selection state.
   */
  const persistState = useCallback(async () => {
    if (!window.electron?.saveAppState) return;
    const rootPaths = rootNodes
      .map((node) => node.path)
      .filter(Boolean) as string[];

    // get the window position and size
    let windowBounds:
      | { x: number; y: number; width: number; height: number }
      | undefined;
    if (window.electron?.getWindowBounds) {
      try {
        windowBounds = await window.electron.getWindowBounds();
      } catch (e) {
        console.error("Failed to get window bounds", e);
      }
    }

    const snapshot: AppStateSnapshot = {
      rootPaths,
      selectedFolderIds: Array.from(config.selectedFolderIds),
      expandedFolderIds: Array.from(config.expandedFolderIds),
      previewNodeId: previewNode?.id ?? undefined,
      slideshowIndex: slideshow.isActive ? slideshow.currentIndex : undefined,
      autoDeselectReadFolders: config.autoDeselectReadFolders,
      autoPageSeconds: config.autoPageSeconds,
      sidebarWidth: sidebarWidth,
      windowBounds: windowBounds,
    };
    await window.electron.saveAppState(snapshot);
  }, [
    rootNodes,
    config.selectedFolderIds,
    config.expandedFolderIds,
    config.autoDeselectReadFolders,
    config.autoPageSeconds,
    previewNode?.id,
    slideshow.currentIndex,
    slideshow.isActive,
    sidebarWidth,
  ]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      persistState();
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [persistState]);

  useEffect(() => {
    const handleUnload = () => {
      void persistState();
    };
    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [persistState]);

  /**
   * Navigation within slideshow mode.
   * Moves to the previous/next image in the playlist; handles folder boundaries and auto-uncheck.
   * @param direction - direction: 'next' or 'prev'
   */
  const navigate = useCallback(
    (direction: "next" | "prev") => {
      setSlideshow((prev) => {
        if (!prev.isActive) return prev;

        const folderBoundaries = folderBoundariesRef.current;
        let nextIndex = prev.currentIndex + (direction === "next" ? 1 : -1);

        if (nextIndex >= prev.playlist.length) {
          // when auto-stopping at the final image, also sync the selection and scroll
          const lastNode = prev.playlist[prev.currentIndex];
          if (lastNode) {
            setHighlightedNodeId(lastNode.id);
            scrollToNode(lastNode.id);
          }

          // handle auto-uncheck: check whether the current folder has been fully consumed
          if (config.autoDeselectReadFolders) {
            const currentFolderStart = folderStartIndex;
            const currentFolderEnd =
              folderBoundaries[currentFolderIndex + 1] || prev.playlist.length;
            // check whether the current folder has been fully consumed (current index >= folder-end index - 1)
            const currentFolderFullyRead =
              prev.currentIndex >= currentFolderEnd - 1;

            if (
              currentFolderFullyRead &&
              currentFolderStart < prev.playlist.length
            ) {
              const currentFolderFirstImage = prev.playlist[currentFolderStart];
              if (currentFolderFirstImage && currentFolderFirstImage.parentId) {
                const parentNode = parentMap.current.get(
                  currentFolderFirstImage.id
                );
                if (parentNode && parentNode.kind === "directory") {
                  setConfig((prevConfig) => {
                    const newSelected = new Set(prevConfig.selectedFolderIds);
                    newSelected.delete(parentNode.id);
                    return { ...prevConfig, selectedFolderIds: newSelected };
                  });
                }
              }
            }
          }

          return { ...prev, isActive: false };
        }
        if (nextIndex < 0) nextIndex = 0; // Clamp start

        // check whether we switched to a new folder
        let newFolderIdx = currentFolderIndex;
        for (let i = folderBoundaries.length - 1; i >= 0; i--) {
          if (nextIndex >= folderBoundaries[i]) {
            newFolderIdx = i;
            break;
          }
        }

        // if we've moved to a new folder, handle auto-uncheck
        // only uncheck folders that were fully consumed
        if (
          newFolderIdx !== currentFolderIndex &&
          config.autoDeselectReadFolders
        ) {
          const prevFolderStart = folderStartIndex;
          const prevFolderEnd =
            folderBoundaries[newFolderIdx] || prev.playlist.length;
          // check whether the previous folder has been fully consumed (current index >= folder-end index - 1)
          const prevFolderFullyRead = prev.currentIndex >= prevFolderEnd - 1;

          if (prevFolderFullyRead && prevFolderStart < prev.playlist.length) {
            const prevFolderFirstImage = prev.playlist[prevFolderStart];
            if (prevFolderFirstImage && prevFolderFirstImage.parentId) {
              const parentNode = parentMap.current.get(prevFolderFirstImage.id);
              if (parentNode && parentNode.kind === "directory") {
                setConfig((prevConfig) => {
                  const newSelected = new Set(prevConfig.selectedFolderIds);
                  newSelected.delete(parentNode.id);
                  return { ...prevConfig, selectedFolderIds: newSelected };
                });
              }
            }
          }
        }

        setCurrentFolderIndex(newFolderIdx);
        setFolderStartIndex(folderBoundaries[newFolderIdx] || 0);

        loadFile(prev.playlist[nextIndex]);
        return { ...prev, currentIndex: nextIndex, zoom: 1 };
      });
    },
    [
      currentFolderIndex,
      folderStartIndex,
      config.autoDeselectReadFolders,
      scrollToNode,
    ]
  );

  /**
   * Handle mouse clicks in slideshow mode.
   * Left click: next image; right click: previous image.
   * @param event - mouse event
   */
  const handleSlideshowMouse = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!slideshow.isActive) return;
      if (event.button === 0) {
        event.preventDefault();
        navigate("next");
      } else if (event.button === 2) {
        event.preventDefault();
        navigate("prev");
      }
    },
    [navigate, slideshow.isActive]
  );

  // Auto-flip Timer
  useEffect(() => {
    let timer: number;
    if (slideshow.isActive && !slideshow.isPaused) {
      timer = window.setInterval(() => {
        navigate("next");
      }, config.autoPageSeconds * 1000);
    }
    return () => clearInterval(timer);
  }, [
    slideshow.isActive,
    slideshow.isPaused,
    config.autoPageSeconds,
    navigate,
  ]);

  /**
   * Handle wheel events.
   * Switches images when scrolling in slideshow mode or over the preview area.
   * Sensitivity: one switch per ~90 pixels of wheel movement.
   * @param e - wheel event
   */
  const handleWheel = useCallback(
    (e: WheelEvent) => {
      if (slideshow.isActive) {
        // playback state: wheel handling
        e.preventDefault();
        scrollAccumulator.current += Math.abs(e.deltaY);
        if (scrollAccumulator.current >= 75) {
          const direction = e.deltaY > 0 ? "next" : "prev";
          navigate(direction);
          scrollAccumulator.current = 0;
        }
      } else if (
        previewAreaRef.current &&
        previewAreaRef.current.contains(e.target as Node)
      ) {
        // outside slideshow mode with the cursor inside the preview area
        e.preventDefault();
        scrollAccumulator.current += Math.abs(e.deltaY);
        if (scrollAccumulator.current >= 75) {
          const direction = e.deltaY > 0 ? "next" : "prev";
          navigatePreview(direction);
          scrollAccumulator.current = 0;
        }
      }
    },
    [slideshow.isActive, navigate, navigatePreview]
  );

  useEffect(() => {
    window.addEventListener("wheel", handleWheel, { passive: false });
    return () => window.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);

  // Keyboard Controls
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (slideshow.isActive) {
        // keyboard controls during playback
        switch (e.key) {
          case "ArrowRight":
            navigate("next");
            break;
          case "ArrowLeft":
            navigate("prev");
            break;
          case " ":
            setSlideshow((prev) => ({ ...prev, isPaused: !prev.isPaused }));
            break;
          case "Escape":
            e.preventDefault();
            stopSlideshow();
            break;
          case "ArrowUp":
            setSlideshow((prev) => ({
              ...prev,
              zoom: Math.min(prev.zoom + 0.5, 5),
            }));
            break;
          case "ArrowDown":
            setSlideshow((prev) => ({
              ...prev,
              zoom: Math.max(prev.zoom - 0.5, 0.5),
            }));
            break;
          case "0":
            setSlideshow((prev) => ({ ...prev, zoom: 1 }));
            break;
        }
      } else {
        // keyboard controls outside slideshow mode
        switch (e.key) {
          case "ArrowRight":
            e.preventDefault();
            navigatePreview("next");
            break;
          case "ArrowLeft":
            e.preventDefault();
            navigatePreview("prev");
            break;
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [slideshow.isActive, navigate, navigatePreview, stopSlideshow]);

  /**
   * Handle mouse events on the preview area while not in slideshow mode.
   * Left click: next image; right click: previous image.
   * @param event - mouse event
   */
  const handlePreviewMouse = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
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

  /**
   * Exit fullscreen when playback becomes inactive.
   */
  useEffect(() => {
    if (!slideshow.isActive) {
      setNativeFullscreen(false);
    }
  }, [slideshow.isActive, setNativeFullscreen]);

  /**
   * Listen for fullscreen-state changes.
   * If the user manually exits fullscreen during playback, stop the slideshow.
   * Note: we exclude the initialization window to avoid accidentally stopping playback while entering fullscreen.
   */
  useEffect(() => {
    if (
      slideshow.isActive &&
      !isFullscreen &&
      !isInitializingFullscreen.current
    ) {
      stopSlideshow();
    }
  }, [isFullscreen, slideshow.isActive, stopSlideshow]);

  /**
   * Handle adding a tag.
   * Adds a tag to the currently previewed file and updates the local cache and filesystem.
   * @param tag - tag to add
   */
  const handleAddTag = async (tag: string) => {
    if (!previewNode || !previewNode.parentId) return;
    const parentId = previewNode.parentId;
    const parentNode = parentMap.current.get(previewNode.id);
    if (!parentNode) return;

    const cleanTag = tag.trim();
    if (!cleanTag) return;

    // Update Global
    updateGlobalTags(cleanTag);

    // Update Local Cache
    const currentFolderTags = folderTagsCache[parentId] || {};
    const fileTags = currentFolderTags[previewNode.name] || [];
    if (!fileTags.includes(cleanTag)) {
      const newFileTags = [...fileTags, cleanTag];
      const newFolderTags = {
        ...currentFolderTags,
        [previewNode.name]: newFileTags,
      };

      setFolderTagsCache((prev) => ({ ...prev, [parentId]: newFolderTags }));
      setCurrentTags(newFileTags);
      setTagInput("");

      if (parentNode.handle) {
        await saveFolderTags(
          parentNode.handle as FileSystemDirectoryHandle,
          newFolderTags
        );
      } else if (parentNode.path && window.electron?.saveFolderTagsByPath) {
        await window.electron.saveFolderTagsByPath(
          parentNode.path,
          newFolderTags
        );
      }
    }
  };

  /**
   * Handle removing a tag.
   * Removes the tag from the currently previewed file and updates both the local cache and the filesystem.
   * @param tagToRemove - tag to remove
   */
  const handleRemoveTag = async (tagToRemove: string) => {
    if (!previewNode || !previewNode.parentId) return;
    const parentId = previewNode.parentId;
    const parentNode = parentMap.current.get(previewNode.id);
    if (!parentNode) return;

    const currentFolderTags = folderTagsCache[parentId] || {};
    const fileTags = currentFolderTags[previewNode.name] || [];
    const newFileTags = fileTags.filter((t) => t !== tagToRemove);
    const newFolderTags = {
      ...currentFolderTags,
      [previewNode.name]: newFileTags,
    };

    setFolderTagsCache((prev) => ({ ...prev, [parentId]: newFolderTags }));
    setCurrentTags(newFileTags);

    if (parentNode.handle) {
      await saveFolderTags(
        parentNode.handle as FileSystemDirectoryHandle,
        newFolderTags
      );
    } else if (parentNode.path && window.electron?.saveFolderTagsByPath) {
      await window.electron.saveFolderTagsByPath(
        parentNode.path,
        newFolderTags
      );
    }
  };

  /**
   * Toggle a node's selection state.
   * Recursively updates the folder and its subfolders and handles preview switching.
   * @param nodeId - node ID to toggle
   * @param isSelected - whether the node is selected
   */
  const toggleSelection = useCallback(
    async (nodeId: string, isSelected: boolean) => {
      const node = nodeMap.current.get(nodeId);
      if (!node) return;

      const toUpdate = new Set(config.selectedFolderIds);

      // Select node
      if (isSelected) toUpdate.add(nodeId);
      else toUpdate.delete(nodeId);

      // If directory, propagate to children folders
      if (node.kind === "directory" && node.children) {
        const propagate = (n: FileNode) => {
          if (n.kind === "directory") {
            if (isSelected) toUpdate.add(n.id);
            else toUpdate.delete(n.id);
            n.children?.forEach(propagate);
          }
        };
        node.children.forEach(propagate);
      }

      setConfig((prev) => ({ ...prev, selectedFolderIds: toUpdate }));

      // handle preview switching
      if (!slideshow.isActive) {
        // if the currently displayed file/folder is being deselected
        if (!isSelected && previewNode) {
          const isCurrentNodeOrParent =
            previewNode.id === nodeId ||
            (node.kind === "directory" && previewNode.parentId === nodeId) ||
            (previewNode.parentId &&
              nodeMap.current.get(previewNode.parentId)?.id === nodeId);

          if (isCurrentNodeOrParent) {
            // find the first image of any other selected file/folder
            const firstImage = getFirstImageFromSelectedIds(
              toUpdate as Set<string>,
              rootNodes
            );
            if (firstImage) {
              await loadFile(firstImage);
            } else {
              // nothing selected; clear the preview
              setPreviewSrc((prev) => {
                if (prev && prev.startsWith("blob:")) {
                  URL.revokeObjectURL(prev);
                }
                return null;
              });
              setPreviewNode(null);
              setCurrentTags([]);
            }
          }
        } else if (isSelected && !previewNode) {
          // if the right-side preview is empty and the user checks any folder/file, show that file or the folder's first file on the right
          const firstImage = getFirstImage(node);
          if (firstImage) {
            await loadFile(firstImage);
          }
        }
      }
    },
    [
      config.selectedFolderIds,
      previewNode,
      slideshow.isActive,
      getFirstImageFromSelectedIds,
      getFirstImage,
      loadFile,
    ]
  );

  // ========== Splitter-bar drag handling ==========

  /**
   * Handle drag start.
   */
  const handleDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  /**
   * Handle drag move.
   */
  const handleDrag = useCallback(
    (e: MouseEvent) => {
      if (!isDragging) return;
      const newWidth = Math.max(200, Math.min(800, e.clientX));
      setSidebarWidth(newWidth);
    },
    [isDragging]
  );

  /**
   * Handle drag end.
   */
  const handleDragEnd = useCallback(() => {
    setIsDragging(false);
  }, []);

  /**
   * Listen for drag events.
   */
  useEffect(() => {
    if (isDragging) {
      document.addEventListener("mousemove", handleDrag);
      document.addEventListener("mouseup", handleDragEnd);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      return () => {
        document.removeEventListener("mousemove", handleDrag);
        document.removeEventListener("mouseup", handleDragEnd);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      };
    }
  }, [isDragging, handleDrag, handleDragEnd]);

  // ========== Render helpers ==========

  /**
   * Compute playback progress info.
   * Returns the current folder's progress and a countdown number (shown for the last few images).
   * @returns progress percentage and countdown number
   */
  const getProgressInfo = () => {
    if (!slideshow.isActive || slideshow.playlist.length === 0) {
      return { progress: 0, countdown: null };
    }

    const folderBoundaries = folderBoundariesRef.current;
    const currentFolderStart = folderStartIndex;
    const currentFolderEnd =
      folderBoundaries[currentFolderIndex + 1] || slideshow.playlist.length;
    const currentFolderTotal = currentFolderEnd - currentFolderStart;
    const currentFolderProgress =
      slideshow.currentIndex - currentFolderStart + 1;
    const progress =
      currentFolderTotal > 0 ? currentFolderProgress / currentFolderTotal : 0;

    // check whether this is the final folder
    const isLastFolder = currentFolderIndex === folderBoundaries.length - 1;
    let countdown: number | null = null;
    if (isLastFolder) {
      const remaining = currentFolderTotal - currentFolderProgress;
      if (remaining <= 6 && remaining > 0) {
        countdown = remaining;
      }
    }

    return { progress, countdown };
  };

  // ========== Rendering ==========

  // slideshow view
  if (slideshow.isActive) {
    const { progress, countdown } = getProgressInfo();

    return (
      <SlideshowView
        slideshow={slideshow}
        setSlideshow={setSlideshow}
        previewNode={previewNode}
        previewSrc={previewSrc}
        currentTags={currentTags}
        tagInput={tagInput}
        setTagInput={setTagInput}
        knownTags={knownTags}
        isFullscreen={isFullscreen}
        progress={progress}
        countdown={countdown}
        onMouseDown={handleSlideshowMouse}
        onStop={stopSlideshow}
        onNavigate={navigate}
        onToggleFullscreen={toggleFullscreen}
        onAddTag={handleAddTag}
        onRemoveTag={handleRemoveTag}
      />
    );
  }

  // browse-mode view
  return (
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
    />
  );
}
