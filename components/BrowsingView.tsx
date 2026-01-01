import React, {
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
} from "react";
import {
  FileNode,
  AppConfig,
  SlideShowState,
  FolderTags,
  GlobalTagsData,
  Tag,
} from "../types";
import { TreeNode } from "./TreeNode";
import { ContextMenu, MenuItem } from "./ContextMenu";
import { TagEditDialog } from "./TagEditDialog";
import { DeleteFolderDialog } from "./DeleteFolderDialog";
import { ExtractTagsDialog } from "./ExtractTagsDialog";
import {
  Play,
  CheckSquare,
  FolderOpen,
  Shuffle,
  Repeat,
  File as FileIcon,
  X,
  ChevronUp,
  Tag as TagIcon,
  Search,
} from "lucide-react";
import {
  shouldShowNode,
  generateSearchSuggestions,
} from "../utils/searchUtils";

/**
 * Props for BrowsingView.
 */
interface BrowsingViewProps {
  /** Root-node array (imported folders). */
  rootNodes: FileNode[];
  /** App config. */
  config: AppConfig;
  /** Set the app config. */
  setConfig: React.Dispatch<React.SetStateAction<AppConfig>>;
  /** Sidebar width (pixels). */
  sidebarWidth: number;
  /** Ref to the sidebar. */
  sidebarRef: React.RefObject<HTMLDivElement>;
  /** Ref to the tree container. */
  treeContainerRef: React.RefObject<HTMLDivElement>;
  /** Currently previewed node. */
  previewNode: FileNode | null;
  /** Current preview image URL. */
  previewSrc: string | null;
  /** Tags on the current folder. */
  currentTags: Tag[];
  /** Tag-filter input. */
  tagFilter: string;
  /** Set the tag-filter value. */
  setTagFilter: React.Dispatch<React.SetStateAction<string>>;
  /** Playback state. */
  slideshow: SlideShowState;
  /** Preview-area ref. */
  previewAreaRef: React.RefObject<HTMLDivElement>;
  /** Currently highlighted node ID. */
  highlightedNodeId: string | null;
  /** Currently clicked node ID. */
  clickedNodeId: string | null;
  /** Node-element map. */
  nodeElementMap: React.MutableRefObject<Map<string, HTMLDivElement>>;
  /** Node map (id -> FileNode). */
  nodeMap: React.MutableRefObject<Map<string, FileNode>>;
  /** Handle importing folders. */
  onImport: () => void;
  /** Select all / deselect all. */
  onToggleSelectAll: () => void;
  /** Toggle expand state. */
  onToggleExpand: (id: string) => void;
  /** Toggle selection. */
  onToggleSelect: (id: string, isSelected: boolean) => void;
  /** Select a node. */
  onSelectNode: (node: FileNode) => void;
  /** Handle folder clicks. */
  onFolderClick: (node: FileNode) => void;
  /** Handle mouse events on the preview area. */
  onPreviewMouse: (event: React.MouseEvent<HTMLDivElement>) => void;
  /** Handle drag start. */
  onDragStart: (e: React.MouseEvent) => void;
  /** Start playback. */
  onStartSlideshow: () => void;
  /** Clear all imported paths. */
  onClearAllPaths: () => void;
  /** Collapse every expanded folder. */
  onCollapseAllFolders: () => void;
  /** Remove a root node (directory). */
  onRemoveRootNode?: (nodeId: string) => void;
  /** Remove a node (from its parent). */
  onRemoveNode?: (nodeId: string) => void;
  /** Delete a file (move to trash). */
  onDeleteFile?: (nodeId: string) => void;
  /** Delete a folder (directory/folder/drive). */
  onDeleteFolder?: (
    nodeId: string,
    mode: "directory" | "folder" | "permanent"
  ) => Promise<void>;
  /** Open the tag-manager window. */
  onOpenTagManager?: () => void;
  /** Globally known tags (for autocomplete; canonical tags only). */
  knownTags: string[];
  /** Complete tag data (including equivalence relations, for fuzzy search). */
  tagsData?: GlobalTagsData | null;
  /** Folder-tag cache (new format). */
  folderTagsCache: Record<string, FolderTags>;
  /** Ensure tags are loaded. */
  ensureFolderTags: (node: FileNode) => Promise<FolderTags>;
  /** Add a tag to the path. */
  onAddTagToFolder: (nodeId: string, tag: string | Tag) => Promise<void>;
  /** Update global tags. */
  onUpdateGlobalTags?: (tag: Tag) => Promise<void>;
  /** Reload tag data. */
  onReloadTagsData?: () => Promise<void>;
  /** Remove a tag from a path (returns whether it was also removed from global). */
  onRemoveTagFromFolder: (nodeId: string, tag: string) => Promise<boolean>;
  /** Edit a tag on the path. */
  onEditTagInFolder: (
    nodeId: string,
    oldTag: string,
    newTag: string
  ) => Promise<void>;
  /** Bulk-add tags. */
  onBatchAddTag: (nodeIds: string[], tag: string) => Promise<void>;
  /** Whether the previous session's state is being restored. */
  isRestoringState?: boolean;
  /** Whether a directory import is in progress. */
  isImporting?: boolean;
}

/**
 * Browsing-mode view component.
 * Renders the file tree, preview area, and settings panel.
 */
export const BrowsingView: React.FC<BrowsingViewProps> = ({
  rootNodes,
  config,
  setConfig,
  sidebarWidth,
  sidebarRef,
  treeContainerRef,
  previewNode,
  previewSrc,
  currentTags,
  onUpdateGlobalTags,
  onReloadTagsData,
  tagFilter,
  setTagFilter,
  slideshow,
  previewAreaRef,
  highlightedNodeId,
  clickedNodeId,
  nodeElementMap,
  nodeMap,
  onImport,
  onToggleSelectAll,
  onToggleExpand,
  onToggleSelect,
  onSelectNode,
  onFolderClick,
  onPreviewMouse,
  onDragStart,
  onStartSlideshow,
  onClearAllPaths,
  onCollapseAllFolders,
  onRemoveRootNode,
  onRemoveNode,
  onDeleteFile,
  onDeleteFolder,
  onOpenTagManager,
  knownTags,
  tagsData,
  folderTagsCache,
  ensureFolderTags,
  onAddTagToFolder,
  onRemoveTagFromFolder,
  onEditTagInFolder,
  onBatchAddTag,
  isRestoringState = false,
  isImporting = false,
}) => {
  const [contextMenu, setContextMenu] = useState<{
    items: MenuItem[];
    position: { x: number; y: number };
  } | null>(null);

  const [tagEditDialog, setTagEditDialog] = useState<{
    isOpen: boolean;
    mode: "add" | "edit";
    initialTag?: string;
    targetNodeId?: string;
    targetNodeIds?: string[];
  } | null>(null);

  // delete-folder dialog state
  const [deleteFolderDialog, setDeleteFolderDialog] = useState<{
    isOpen: boolean;
    nodeId: string;
    folderName: string;
    isRootNode: boolean;
  } | null>(null);

  // drag-select related state
  const [isDraggingSelect, setIsDraggingSelect] = useState(false);
  // use a ref to track drag state and avoid closure issues
  const isDraggingSelectRef = React.useRef(false);
  // track nodes already selected in this drag
  const dragSelectedNodeIdsRef = React.useRef<Set<string>>(new Set());
  // track whether a drag occurred (used to suppress the click event)
  const [hasDragged, setHasDragged] = useState(false);
  // track whether drag-select should begin
  const dragStartTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);
  const dragStartPosRef = React.useRef<{ x: number; y: number } | null>(null);

  // search-related state
  const [searchQuery, setSearchQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);

  // tag-extraction popup state
  const [extractTagsDialog, setExtractTagsDialog] = useState<{
    isOpen: boolean;
    folderName: string;
    nodeId: string;
  } | null>(null);

  // responsive button-label display: show text depending on sidebar width
  const [showButtonText, setShowButtonText] = useState(true);
  useEffect(() => {
    // when the sidebar is narrower than 240px, show icons only
    setShowButtonText(sidebarWidth >= 240);
  }, [sidebarWidth]);

  /**
   * Get the node under the cursor.
   */
  const getNodeUnderMouse = useCallback(
    (x: number, y: number): string | null => {
      // use elementFromPoint to get the element under the cursor
      const element = document.elementFromPoint(x, y);
      if (!element) return null;

      // find the nearest .tree-node-item element
      const nodeElement = element.closest(".tree-node-item") as HTMLElement;
      if (!nodeElement) return null;

      // find the corresponding nodeId in nodeElementMap
      let foundNodeId: string | null = null;
      nodeElementMap.current.forEach((mappedElement, nodeId) => {
        if (mappedElement === nodeElement) {
          foundNodeId = nodeId;
        }
      });

      return foundNodeId;
    },
    []
  );

  /**
   * Check whether the element is interactive (input, button, etc.).
   */
  const isInteractiveElement = useCallback(
    (element: HTMLElement | null): boolean => {
      if (!element) return false;

      // check whether the target is an input, textarea, button, or other interactive element
      const tagName = element.tagName.toLowerCase();
      if (["input", "textarea", "button", "select"].includes(tagName)) {
        return true;
      }

      // check whether we're inside an input, button, or other interactive element
      if (
        element.closest(
          'input, textarea, button, select, [data-dialog], [data-dialog-content], [contenteditable="true"]'
        )
      ) {
        return true;
      }

      // check whether we're inside the search-input area
      if (searchInputRef.current && searchInputRef.current.contains(element)) {
        return true;
      }

      // check whether we're inside the suggestion list
      if (suggestionsRef.current && suggestionsRef.current.contains(element)) {
        return true;
      }

      return false;
    },
    []
  );

  /**
   * Handle drag-select start.
   */
  const handleDragSelectStart = useCallback(
    (e: React.MouseEvent) => {
      // only start drag-select on a left-click that is not on a button, input, or other interactive element
      if (e.button !== 0) return;

      // use a more precise check
      if (isInteractiveElement(e.target as HTMLElement)) {
        return;
      }

      // record the start position
      const startX = e.clientX;
      const startY = e.clientY;
      dragStartPosRef.current = { x: startX, y: startY };
      setHasDragged(false);
      dragSelectedNodeIdsRef.current = new Set<string>();

      // immediately listen for global mouse-move events to detect a drag
      const handleMove = (moveEvent: MouseEvent) => {
        const moved =
          Math.abs(moveEvent.clientX - startX) > 5 ||
          Math.abs(moveEvent.clientY - startY) > 5;
        if (moved) {
          // clear the deferred timer
          if (dragStartTimeoutRef.current) {
            clearTimeout(dragStartTimeoutRef.current);
            dragStartTimeoutRef.current = null;
          }
          // remove the temporary listener
          document.removeEventListener("mousemove", handleMove);
          document.removeEventListener("mouseup", handleUp);
          // start drag-select
          setHasDragged(true);
          isDraggingSelectRef.current = true;
          setIsDraggingSelect(true);

          // inspect the node at the start position
          const startNodeId = getNodeUnderMouse(startX, startY);
          if (startNodeId) {
            const node = nodeMap.current.get(startNodeId);
            if (node && node.kind === "directory") {
              // toggle selection: select if not selected, deselect if already selected
              const isSelected = config.selectedFolderIds.has(startNodeId);
              onToggleSelect(startNodeId, !isSelected);
              dragSelectedNodeIdsRef.current.add(startNodeId);
            }
          }
        }
      };

      const handleUp = () => {
        // clear the deferred timer
        if (dragStartTimeoutRef.current) {
          clearTimeout(dragStartTimeoutRef.current);
          dragStartTimeoutRef.current = null;
        }
        // remove the temporary listener
        document.removeEventListener("mousemove", handleMove);
        document.removeEventListener("mouseup", handleUp);
        dragStartPosRef.current = null;
      };

      // attach the temporary listener
      document.addEventListener("mousemove", handleMove);
      document.addEventListener("mouseup", handleUp);

      // set a timeout timer; if no movement occurs, clear the listener
      dragStartTimeoutRef.current = setTimeout(() => {
        document.removeEventListener("mousemove", handleMove);
        document.removeEventListener("mouseup", handleUp);
        dragStartPosRef.current = null;
      }, 200);
    },
    [
      getNodeUnderMouse,
      nodeMap,
      config.selectedFolderIds,
      onToggleSelect,
      isInteractiveElement,
    ]
  );

  /**
   * Handle drag-select move.
   */
  const handleDragSelectMove = useCallback(
    (e: MouseEvent) => {
      if (!isDraggingSelectRef.current) return;

      // get the node under the cursor
      const nodeId = getNodeUnderMouse(e.clientX, e.clientY);
      if (nodeId) {
        const node = nodeMap.current.get(nodeId);
        // if it's a folder that hasn't been processed in this drag yet, toggle its selection
        if (
          node &&
          node.kind === "directory" &&
          !dragSelectedNodeIdsRef.current.has(nodeId)
        ) {
          // toggle selection: select if not selected, deselect if already selected
          const isSelected = config.selectedFolderIds.has(nodeId);
          onToggleSelect(nodeId, !isSelected);
          // add to this drag's processed list
          dragSelectedNodeIdsRef.current.add(nodeId);
        }
      }
    },
    [getNodeUnderMouse, nodeMap, config.selectedFolderIds, onToggleSelect]
  );

  /**
   * Handle drag-select end.
   */
  const handleDragSelectEnd = useCallback(
    (e?: MouseEvent) => {
      // clear the deferred timer
      if (dragStartTimeoutRef.current) {
        clearTimeout(dragStartTimeoutRef.current);
        dragStartTimeoutRef.current = null;
      }

      if (!isDraggingSelectRef.current) {
        dragStartPosRef.current = null;
        // if no drag occurred, defer resetting the flag so click events can still fire
        setTimeout(() => {
          setHasDragged(false);
        }, 50);
        return;
      }

      // check the node at the end position (if the cursor is still on a node)
      if (e) {
        const endNodeId = getNodeUnderMouse(e.clientX, e.clientY);
        if (endNodeId) {
          const node = nodeMap.current.get(endNodeId);
          if (
            node &&
            node.kind === "directory" &&
            !dragSelectedNodeIdsRef.current.has(endNodeId)
          ) {
            // toggle selection: select if not selected, deselect if already selected
            const isSelected = config.selectedFolderIds.has(endNodeId);
            onToggleSelect(endNodeId, !isSelected);
            dragSelectedNodeIdsRef.current.add(endNodeId);
          }
        }
      }

      // clean up state
      isDraggingSelectRef.current = false;
      setIsDraggingSelect(false);
      dragSelectedNodeIdsRef.current = new Set<string>();
      dragStartPosRef.current = null;

      // defer resetting the drag flag so click events aren't triggered
      setTimeout(() => {
        setHasDragged(false);
      }, 200);
    },
    [getNodeUnderMouse, config.selectedFolderIds, onToggleSelect, nodeMap]
  );

  // listen for global mouse events
  React.useEffect(() => {
    if (isDraggingSelect) {
      document.addEventListener("mousemove", handleDragSelectMove);
      document.addEventListener("mouseup", handleDragSelectEnd);
      return () => {
        document.removeEventListener("mousemove", handleDragSelectMove);
        document.removeEventListener("mouseup", handleDragSelectEnd);
      };
    }
  }, [isDraggingSelect, handleDragSelectMove, handleDragSelectEnd]);

  // clean up the timer
  React.useEffect(() => {
    return () => {
      if (dragStartTimeoutRef.current) {
        clearTimeout(dragStartTimeoutRef.current);
      }
    };
  }, []);

  /**
   * Compute node visibility (based on the search query).
   */
  const nodeVisibilityMap = useMemo(() => {
    const visibilityMap = new Map<string, boolean>();

    if (!searchQuery.trim()) {
      // if there's no search query, every node is visible
      return visibilityMap;
    }

    const checkNode = (node: FileNode): boolean => {
      // directory node: check itself and its children
      if (node.kind === "directory") {
        const isVisible = shouldShowNode(
          node,
          searchQuery,
          folderTagsCache,
          tagsData
        );
        visibilityMap.set(node.id, isVisible);

        // recursively check children
        if (node.children) {
          let hasVisibleChild = false;
          for (const child of node.children) {
            if (child.kind === "directory") {
              if (checkNode(child)) {
                hasVisibleChild = true;
              }
            }
            // file-node visibility is decided by its parent; nothing to do here
          }
          // if any child is visible, the parent should be visible too
          if (hasVisibleChild && !isVisible) {
            visibilityMap.set(node.id, true);
            return true;
          }
        }

        return isVisible;
      }

      // file nodes shouldn't reach here (they should be handled at the parent)
      return false;
    };

    // check every root node
    rootNodes.forEach((node) => checkNode(node));

    return visibilityMap;
  }, [searchQuery, rootNodes, folderTagsCache, tagsData]);

  /**
   * Get whether a node is visible.
   */
  const getNodeVisibility = useCallback(
    (node: FileNode): boolean => {
      if (!searchQuery.trim()) {
        return true;
      }
      // file node: visible if its parent is visible
      if (node.kind === "file") {
        // check whether the parent is visible
        if (node.parentId) {
          const parentVisible = nodeVisibilityMap.get(node.parentId) ?? false;
          return parentVisible;
        }
        // no parent — visible by default (should not happen, but safe)
        return true;
      }
      // directory node: look it up directly in the map
      return nodeVisibilityMap.get(node.id) ?? false;
    },
    [searchQuery, nodeVisibilityMap]
  );

  /**
   * Generate autocomplete suggestions.
   */
  const searchSuggestions = useMemo(() => {
    if (!searchQuery.trim() || !showSuggestions) {
      return [];
    }
    return generateSearchSuggestions(
      searchQuery,
      rootNodes,
      folderTagsCache,
      tagsData,
      10
    );
  }, [searchQuery, rootNodes, folderTagsCache, tagsData, showSuggestions]);

  /**
   * Handle search-input changes.
   */
  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearchQuery(e.target.value);
      setShowSuggestions(true);
    },
    []
  );

  /**
   * Handle focus on the search input.
   */
  const handleSearchFocus = useCallback(() => {
    if (searchQuery.trim()) {
      setShowSuggestions(true);
    }
  }, [searchQuery]);

  /**
   * Handle selecting a suggestion.
   */
  const handleSelectSuggestion = useCallback((suggestion: string) => {
    setSearchQuery(suggestion);
    setShowSuggestions(false);
    searchInputRef.current?.focus();
  }, []);

  /**
   * Handle keyboard events on the search input.
   */
  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Escape") {
        setShowSuggestions(false);
        searchInputRef.current?.blur();
      } else if (e.key === "Enter" && searchSuggestions.length > 0) {
        handleSelectSuggestion(searchSuggestions[0]);
      }
    },
    [searchSuggestions, handleSelectSuggestion]
  );

  /**
   * Close the suggestion list on outside clicks.
   */
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        suggestionsRef.current &&
        !suggestionsRef.current.contains(event.target as Node) &&
        searchInputRef.current &&
        !searchInputRef.current.contains(event.target as Node)
      ) {
        setShowSuggestions(false);
      }
    };

    if (showSuggestions) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [showSuggestions]);

  /**
   * Handle the context menu on a node.
   */
  const handleContextMenu = async (node: FileNode, event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();

    const items: MenuItem[] = [];

    if (node.kind === "directory") {
      // context menu for paths (directories)
      // check whether it's a root node
      const isRootNode = rootNodes.some((n) => n.id === node.id);

      // get every tag on the path
      const folderTags = await ensureFolderTags(node);
      const tags = folderTags.tags || [];

      // add the "Tags" expandable submenu option
      if (tags.length > 0) {
        const tagSubmenu: MenuItem[] = tags.map((tag) => ({
          label: tag.label,
          submenu: [
            {
              label: "刪除",
              onClick: async () => {
                await onRemoveTagFromFolder(node.id, tag.label);
                setContextMenu(null);
              },
            },
          ],
        }));

        items.push({
          label: "標籤",
          submenu: tagSubmenu,
        });
      }

      // add the "Add tag" click option
      items.push({
        label: "新增標籤",
        onClick: () => {
          setContextMenu(null);
          // use setTimeout to ensure the ContextMenu is removed from the DOM first
          setTimeout(() => {
            setTagEditDialog({
              isOpen: true,
              mode: "add",
              targetNodeId: node.id,
            });
          }, 50);
        },
      });

      // add the "Bulk-add tag" click option
      items.push({
        label: "批量新增標籤",
        onClick: () => {
          const selectedIds = Array.from(config.selectedFolderIds);
          if (selectedIds.length === 0) {
            alert("請先勾選要新增標籤的路徑");
            setContextMenu(null);
            return;
          }
          setContextMenu(null);
          // use setTimeout to ensure the ContextMenu is removed from the DOM first
          setTimeout(() => {
            setTagEditDialog({
              isOpen: true,
              mode: "add",
              targetNodeIds: selectedIds,
            });
          }, 50);
        },
      });

      items.push({
        separator: true,
      });

      // add the "Extract tags" option
      items.push({
        label: "抽取標籤",
        onClick: () => {
          setContextMenu(null);
          setTimeout(() => {
            setExtractTagsDialog({
              isOpen: true,
              folderName: node.name,
              nodeId: node.id,
            });
          }, 50);
        },
      });

      items.push({
        separator: true,
      });

      items.push({
        label: "刪除",
        onClick: () => {
          setContextMenu(null);
          // use setTimeout to ensure the ContextMenu is removed from the DOM first
          setTimeout(() => {
            setDeleteFolderDialog({
              isOpen: true,
              nodeId: node.id,
              folderName: node.name,
              isRootNode,
            });
          }, 50);
        },
      });
    } else if (node.kind === "file") {
      // context menu for image files
      items.push({
        label: "移除",
        onClick: () => {
          if (onRemoveNode) {
            onRemoveNode(node.id);
          }
          setContextMenu(null);
        },
      });

      items.push({
        label: "刪除檔案",
        onClick: () => {
          if (onDeleteFile) {
            onDeleteFile(node.id);
          }
          setContextMenu(null);
        },
      });
    }

    if (items.length > 0) {
      setContextMenu({
        items,
        position: { x: event.clientX, y: event.clientY },
      });
    }
  };

  return (
    <div
      className="flex h-screen bg-gray-950 text-gray-200 overflow-hidden"
      onClick={() => setContextMenu(null)}
    >
      {}
      <div
        ref={sidebarRef}
        className="bg-gray-900 border-r border-gray-800 flex flex-col shrink-0"
        style={{ width: `${sidebarWidth}px` }}
      >
        <div className="p-4 border-b border-gray-800">
          <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-purple-400 mb-4">
            ImmerseView Pro
          </h1>

          {}
          <div className="relative mb-2">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              size={18}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              onFocus={(e) => {
                handleSearchFocus();
                // stop focus events from bubbling
                e.stopPropagation();
              }}
              onKeyDown={handleSearchKeyDown}
              onMouseDown={(e: React.MouseEvent<HTMLInputElement>) => {
                // only stop propagation; do not prevent default (allow the browser to handle focus)
                e.stopPropagation();
              }}
              onClick={(e: React.MouseEvent<HTMLInputElement>) => {
                // only stop propagation; do not prevent default
                e.stopPropagation();
              }}
              placeholder="搜索目錄名或標籤..."
              className="w-full bg-gray-800 border border-gray-700 rounded px-10 py-2 text-sm text-gray-200 placeholder-gray-500 focus:border-blue-500 focus:outline-none"
              style={{ pointerEvents: "auto" }}
            />
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setShowSuggestions(false);
                  searchInputRef.current?.focus();
                }}
                onMouseDown={(e: React.MouseEvent<HTMLButtonElement>) =>
                  e.stopPropagation()
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 transition-colors p-1 rounded hover:bg-gray-700"
                title="清除搜索"
              >
                <X size={16} />
              </button>
            )}

            {}
            {showSuggestions && searchSuggestions.length > 0 && (
              <div
                ref={suggestionsRef}
                className="absolute z-50 w-full mt-1 bg-gray-800 border border-gray-700 rounded shadow-lg max-h-60 overflow-y-auto"
                onMouseDown={(e: React.MouseEvent<HTMLDivElement>) =>
                  e.stopPropagation()
                }
              >
                {searchSuggestions.map((suggestion, index) => (
                  <div
                    key={index}
                    onClick={() => handleSelectSuggestion(suggestion)}
                    className="px-3 py-2 text-sm text-gray-200 hover:bg-gray-700 cursor-pointer transition-colors"
                  >
                    {suggestion}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2 mb-2">
            <button
              onClick={onImport}
              className="flex-1 flex items-center justify-center gap-1.5 bg-gray-800 hover:bg-gray-700 text-white py-2 px-2 rounded-md transition-colors border border-gray-700 text-sm whitespace-nowrap min-w-0"
              title="Import"
            >
              <FolderOpen size={16} className="flex-shrink-0" />
              {showButtonText && <span>Import</span>}
            </button>
            <button
              onClick={onToggleSelectAll}
              className="flex-1 flex items-center justify-center gap-1.5 bg-gray-800 hover:bg-gray-700 text-white py-2 px-2 rounded-md transition-colors border border-gray-700 text-sm whitespace-nowrap min-w-0"
              title="全選/取消全選"
            >
              <CheckSquare size={16} className="flex-shrink-0" />
              {showButtonText && <span>全選</span>}
            </button>
            <button
              onClick={onClearAllPaths}
              className="flex-1 flex items-center justify-center gap-1.5 bg-red-800 hover:bg-red-700 text-white py-2 px-2 rounded-md transition-colors border border-red-700 text-sm whitespace-nowrap min-w-0"
              title="清除所有已匯入的路徑"
              disabled={rootNodes.length === 0}
            >
              <X size={16} className="flex-shrink-0" />
              {showButtonText && <span>清除</span>}
            </button>
            <button
              onClick={onCollapseAllFolders}
              className="flex-1 flex items-center justify-center gap-1.5 bg-gray-800 hover:bg-gray-700 text-white py-2 px-2 rounded-md transition-colors border border-gray-700 text-sm whitespace-nowrap min-w-0"
              title="收起所有已展開的資料夾"
              disabled={config.expandedFolderIds.size === 0}
            >
              <ChevronUp size={16} className="flex-shrink-0" />
              {showButtonText && <span>收起</span>}
            </button>
          </div>
        </div>

        {}
        <div
          ref={treeContainerRef}
          className="flex-1 overflow-y-auto p-2 relative"
          style={{
            scrollbarWidth: "thin",
            scrollbarColor: "#4a5568 #2d3748",
          }}
          onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
            // if the click is on an interactive element, skip drag-select
            if (!isInteractiveElement(e.target as HTMLElement)) {
              handleDragSelectStart(e);
            }
          }}
        >
          {}
          {(isRestoringState || isImporting) && (
            <div className="absolute inset-0 bg-gray-900/80 backdrop-blur-sm flex items-center justify-center z-10">
              <div className="flex flex-col items-center gap-3">
                <div className="relative w-12 h-12">
                  <div className="absolute inset-0 border-4 border-blue-500/30 rounded-full"></div>
                  <div className="absolute inset-0 border-4 border-transparent border-t-blue-500 rounded-full animate-spin"></div>
                </div>
                <span className="text-sm text-gray-400">
                  {isRestoringState ? "正在恢復狀態..." : "正在匯入目錄..."}
                </span>
              </div>
            </div>
          )}
          {rootNodes.map((node) => {
            const isVisible = getNodeVisibility(node);
            return (
              <TreeNode
                key={node.id}
                node={node}
                config={config}
                onToggleExpand={onToggleExpand}
                onToggleSelect={onToggleSelect}
                onSelectNode={onSelectNode}
                searchTags={{}}
                highlightedNodeId={highlightedNodeId}
                clickedNodeId={clickedNodeId}
                onFolderClick={onFolderClick}
                onContextMenu={handleContextMenu}
                nodeRef={(node, element) => {
                  if (element) {
                    nodeElementMap.current.set(node.id, element);
                  } else {
                    nodeElementMap.current.delete(node.id);
                  }
                }}
                sidebarWidth={sidebarWidth}
                isDragSelected={false}
                hasDragged={hasDragged}
                isVisible={isVisible}
                getChildVisibility={getNodeVisibility}
              />
            );
          })}
          {rootNodes.length === 0 && (
            <div className="text-center text-gray-600 mt-10 p-4">
              Import folders to begin.
              <br />
              Recursively scans for images.
            </div>
          )}
        </div>

        {}
        <div className="p-4 border-t border-gray-800 bg-gray-900/50">
          <div className="space-y-4">
            <div className="hidden">
              <label className="text-xs text-gray-500 uppercase font-semibold block mb-2">
                Tag Filter
              </label>
              <input
                type="text"
                value={tagFilter}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setTagFilter(e.target.value)
                }
                placeholder="Filter files by tag..."
                className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm focus:border-blue-500 outline-none"
              />
            </div>

            {onOpenTagManager && (
              <div className="flex gap-2">
                <button
                  onClick={onOpenTagManager}
                  className="flex-1 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded flex items-center justify-center gap-1.5 transition-colors border border-gray-700 text-xs whitespace-nowrap min-w-0"
                  title="標籤總管理"
                >
                  <TagIcon size={14} className="flex-shrink-0" />
                  {showButtonText && <span>標籤管理</span>}
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-sm flex-shrink-0">Auto-Flip</span>
              <div className="flex items-center gap-2 flex-shrink-0">
                <input
                  type="number"
                  value={config.autoPageSeconds}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setConfig({
                      ...config,
                      autoPageSeconds: parseInt(e.target.value) || 5,
                    })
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
                  className="w-12 bg-gray-800 border border-gray-700 rounded px-1 text-center text-sm"
                  style={{ pointerEvents: "auto" }}
                />
                <span className="text-xs text-gray-500">sec</span>
              </div>
              <span className="text-sm flex-shrink-0">閱畢消勾</span>
              <button
                onClick={() =>
                  setConfig({
                    ...config,
                    autoDeselectReadFolders: !config.autoDeselectReadFolders,
                  })
                }
                className={`w-12 h-6 rounded-full transition-colors flex-shrink-0 ${
                  config.autoDeselectReadFolders ? "bg-blue-600" : "bg-gray-700"
                }`}
              >
                <div
                  className={`w-5 h-5 bg-white rounded-full transition-transform ${
                    config.autoDeselectReadFolders
                      ? "translate-x-6"
                      : "translate-x-0.5"
                  }`}
                  style={{ marginTop: "2px" }}
                />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                onClick={onStartSlideshow}
                className="flex-[8] py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold rounded shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95"
              >
                <Play size={18} fill="currentColor" /> Start Presentation
              </button>
              <button
                onClick={() =>
                  setConfig({
                    ...config,
                    playMode:
                      config.playMode === "sequential"
                        ? "random-folder"
                        : "sequential",
                  })
                }
                className={`flex-[2] py-3 rounded shadow-lg flex items-center justify-center transition-all active:scale-95 ${
                  config.playMode === "sequential"
                    ? "bg-blue-600 hover:bg-blue-500 text-white"
                    : "bg-purple-600 hover:bg-purple-500 text-white"
                }`}
                title={
                  config.playMode === "sequential"
                    ? "Sequential Mode"
                    : "Random Dir Mode"
                }
              >
                {config.playMode === "sequential" ? (
                  <Repeat size={18} />
                ) : (
                  <Shuffle size={18} />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {}
      {!slideshow.isActive && (
        <div
          className="shrink-0 relative group"
          style={{
            width: "4px",
            cursor: "col-resize",
            zIndex: 5,
          }}
          onMouseDown={onDragStart}
        >
          {}
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-1 bg-gray-700 hover:bg-gray-600 transition-colors" />
          {}
          <div
            className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-4 group-hover:bg-blue-500/20"
            style={{
              cursor: "col-resize",
              zIndex: 1,
            }}
          />
        </div>
      )}

      {}
      <div className="flex-1 bg-black flex flex-col relative">
        {previewSrc ? (
          <>
            <div
              ref={previewAreaRef}
              className="flex-1 flex items-center justify-center p-4 overflow-hidden"
              onMouseDown={onPreviewMouse}
              onContextMenu={(e) => e.preventDefault()}
            >
              <img
                src={previewSrc}
                className="max-w-full max-h-full object-contain shadow-2xl"
                alt="Preview"
              />
            </div>

            {}
            <div className="h-12 bg-gray-900 border-t border-gray-800 flex items-center px-4 justify-between shrink-0">
              <div className="flex items-center gap-4 overflow-hidden">
                <span className="text-sm font-semibold truncate text-gray-200">
                  {previewNode?.name}
                </span>
                <span className="text-xs text-gray-500 truncate max-w-md">
                  {previewNode?.parentId}
                </span>
              </div>
              <div className="flex gap-2 hidden">
                {currentTags.map((t) => (
                  <span
                    key={t.label}
                    className="text-xs bg-gray-800 text-gray-300 px-2 py-0.5 rounded border border-gray-700"
                  >
                    {t.label}
                  </span>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-600">
            <div className="w-16 h-16 rounded-2xl bg-gray-900 flex items-center justify-center mb-4">
              <FileIcon size={32} />
            </div>
            <p>Select an image to preview</p>
          </div>
        )}
      </div>

      {}
      {contextMenu && (
        <ContextMenu
          items={contextMenu.items}
          position={contextMenu.position}
          onClose={() => setContextMenu(null)}
        />
      )}

      {}
      {tagEditDialog &&
        (() => {
          // save the state value at render time to ensure correct values are used in async operations
          const currentDialog = tagEditDialog;
          return (
            <TagEditDialog
              isOpen={currentDialog.isOpen}
              onClose={() => setTagEditDialog(null)}
              onConfirm={async (tag: string) => {
                try {
                  if (
                    currentDialog.mode === "edit" &&
                    currentDialog.targetNodeId &&
                    currentDialog.initialTag
                  ) {
                    // edit mode: replace existing tags
                    await onEditTagInFolder(
                      currentDialog.targetNodeId,
                      currentDialog.initialTag,
                      tag
                    );
                  } else if (currentDialog.mode === "add") {
                    // add mode: add a new tag
                    if (currentDialog.targetNodeId) {
                      await onAddTagToFolder(currentDialog.targetNodeId, tag);
                    } else if (currentDialog.targetNodeIds) {
                      await onBatchAddTag(currentDialog.targetNodeIds, tag);
                    }
                  }
                } catch (error) {
                  console.error("標籤操作失敗:", error);
                } finally {
                  // clean up state on both success and failure
                  setTagEditDialog(null);
                }
              }}
              mode={currentDialog.mode}
              initialTag={currentDialog.initialTag}
              knownTags={knownTags}
              tagsData={tagsData}
              existingTags={
                currentDialog.targetNodeId
                  ? folderTagsCache[currentDialog.targetNodeId]?.tags || []
                  : []
              }
            />
          );
        })()}

      {}
      {deleteFolderDialog && onDeleteFolder && (
        <DeleteFolderDialog
          isOpen={deleteFolderDialog.isOpen}
          folderName={deleteFolderDialog.folderName}
          onResult={async (result) => {
            if (result === "cancel") {
              setDeleteFolderDialog(null);
              return;
            }

            // call the delete function
            await onDeleteFolder(
              deleteFolderDialog.nodeId,
              result as "directory" | "folder" | "permanent"
            );
            setDeleteFolderDialog(null);
          }}
        />
      )}

      {}
      {extractTagsDialog && (
        <ExtractTagsDialog
          isOpen={extractTagsDialog.isOpen}
          folderName={extractTagsDialog.folderName}
          nodeId={extractTagsDialog.nodeId}
          tagsData={tagsData || null}
          onClose={() => setExtractTagsDialog(null)}
          onAddTagToFolder={async (nodeId: string, tag: Tag) => {
            await onAddTagToFolder(nodeId, tag);
          }}
          onUpdateGlobalTags={onUpdateGlobalTags || (async () => {})}
          onTagsDataUpdated={onReloadTagsData}
        />
      )}
    </div>
  );
};
