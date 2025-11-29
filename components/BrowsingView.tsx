import React, { useState } from "react";
import { FileNode, AppConfig, SlideShowState, FolderTags } from "../types";
import { TreeNode } from "./TreeNode";
import { ContextMenu, MenuItem } from "./ContextMenu";
import { TagEditDialog } from "./TagEditDialog";
import {
  Play,
  CheckSquare,
  FolderOpen,
  Shuffle,
  Repeat,
  File as FileIcon,
  X,
  ChevronUp,
  Tag,
} from "lucide-react";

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
  currentTags: string[];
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
  /** Open the tag-manager window. */
  onOpenTagManager?: () => void;
  /** Globally known tags (for autocomplete). */
  knownTags: string[];
  /** Folder-tag cache (new format). */
  folderTagsCache: Record<string, FolderTags>;
  /** Ensure tags are loaded. */
  ensureFolderTags: (node: FileNode) => Promise<FolderTags>;
  /** Add a tag to the path. */
  onAddTagToFolder: (nodeId: string, tag: string) => Promise<void>;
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
  tagFilter,
  setTagFilter,
  slideshow,
  previewAreaRef,
  highlightedNodeId,
  clickedNodeId,
  nodeElementMap,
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
  onOpenTagManager,
  knownTags,
  folderTagsCache,
  ensureFolderTags,
  onAddTagToFolder,
  onRemoveTagFromFolder,
  onEditTagInFolder,
  onBatchAddTag,
  isRestoringState = false,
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
          label: tag,
          submenu: [
            {
              label: "刪除",
              onClick: async () => {
                await onRemoveTagFromFolder(node.id, tag);
                setContextMenu(null);
              },
            },
            {
              label: "編輯",
              onClick: () => {
                setContextMenu(null);
                // use setTimeout to ensure the ContextMenu is removed from the DOM first
                setTimeout(() => {
                  setTagEditDialog({
                    isOpen: true,
                    mode: "edit",
                    initialTag: tag,
                    targetNodeId: node.id,
                  });
                }, 0);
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
          }, 0);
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
          }, 0);
        },
      });

      items.push({
        separator: true,
      });

      items.push({
        label: "移除",
        onClick: () => {
          if (isRootNode && onRemoveRootNode) {
            onRemoveRootNode(node.id);
          } else if (!isRootNode && onRemoveNode) {
            onRemoveNode(node.id);
          }
          setContextMenu(null);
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
          <div className="flex flex-col gap-2 mb-2">
            <div className="flex gap-2">
              <button
                onClick={onImport}
                className="flex-1 flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700 text-white py-2 px-4 rounded-md transition-colors border border-gray-700"
              >
                <FolderOpen size={18} /> Import
              </button>
              <button
                onClick={onToggleSelectAll}
                className="flex-1 flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700 text-white py-2 px-4 rounded-md transition-colors border border-gray-700"
                title="全選/取消全選"
              >
                <CheckSquare size={18} />
              </button>
            </div>
            <div className="flex gap-2">
              <button
                onClick={onClearAllPaths}
                className="flex-1 flex items-center justify-center gap-2 bg-red-800 hover:bg-red-700 text-white py-2 px-3 rounded-md transition-colors border border-red-700 text-sm"
                title="清除所有已匯入的路徑"
                disabled={rootNodes.length === 0}
              >
                <X size={16} /> 清除
              </button>
              <button
                onClick={onCollapseAllFolders}
                className="flex-1 flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700 text-white py-2 px-3 rounded-md transition-colors border border-gray-700 text-sm"
                title="收起所有已展開的資料夾"
                disabled={config.expandedFolderIds.size === 0}
              >
                <ChevronUp size={16} /> 收起
              </button>
            </div>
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
        >
          {}
          {isRestoringState && (
            <div className="absolute inset-0 bg-gray-900/80 backdrop-blur-sm flex items-center justify-center z-10">
              <div className="flex flex-col items-center gap-3">
                <div className="relative w-12 h-12">
                  <div className="absolute inset-0 border-4 border-blue-500/30 rounded-full"></div>
                  <div className="absolute inset-0 border-4 border-transparent border-t-blue-500 rounded-full animate-spin"></div>
                </div>
                <span className="text-sm text-gray-400">正在恢復狀態...</span>
              </div>
            </div>
          )}
          {rootNodes.map((node) => (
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
            />
          ))}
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
                onChange={(e) => setTagFilter(e.target.value)}
                placeholder="Filter files by tag..."
                className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm focus:border-blue-500 outline-none"
              />
            </div>

            <div className="flex justify-between items-center">
              <span className="text-sm">Auto-Flip</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={config.autoPageSeconds}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoPageSeconds: parseInt(e.target.value) || 5,
                    })
                  }
                  className="w-12 bg-gray-800 border border-gray-700 rounded px-1 text-center text-sm"
                />
                <span className="text-xs text-gray-500">sec</span>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setConfig({ ...config, playMode: "sequential" })}
                className={`flex-1 py-2 rounded flex items-center justify-center gap-2 text-xs ${
                  config.playMode === "sequential"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-800 text-gray-400"
                }`}
              >
                <Repeat size={14} /> Sequential
              </button>
              <button
                onClick={() =>
                  setConfig({ ...config, playMode: "random-folder" })
                }
                className={`flex-1 py-2 rounded flex items-center justify-center gap-2 text-xs ${
                  config.playMode === "random-folder"
                    ? "bg-purple-600 text-white"
                    : "bg-gray-800 text-gray-400"
                }`}
              >
                <Shuffle size={14} /> Random Dir
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm">讀完後自動取消勾選</span>
              <button
                onClick={() =>
                  setConfig({
                    ...config,
                    autoDeselectReadFolders: !config.autoDeselectReadFolders,
                  })
                }
                className={`w-12 h-6 rounded-full transition-colors ${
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

            {onOpenTagManager && (
              <button
                onClick={onOpenTagManager}
                className="w-full py-2 bg-gray-800 hover:bg-gray-700 text-white rounded flex items-center justify-center gap-2 transition-colors border border-gray-700"
                title="標籤總管理"
              >
                <Tag size={16} /> 標籤管理
              </button>
            )}

            <button
              onClick={onStartSlideshow}
              className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold rounded shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <Play size={18} fill="currentColor" /> Start Presentation
            </button>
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
                    key={t}
                    className="text-xs bg-gray-800 text-gray-300 px-2 py-0.5 rounded border border-gray-700"
                  >
                    {t}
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
      {tagEditDialog && (
        <TagEditDialog
          isOpen={tagEditDialog.isOpen}
          onClose={() => setTagEditDialog(null)}
          onConfirm={async (tag: string) => {
            try {
              if (
                tagEditDialog.mode === "edit" &&
                tagEditDialog.targetNodeId &&
                tagEditDialog.initialTag
              ) {
                await onEditTagInFolder(
                  tagEditDialog.targetNodeId,
                  tagEditDialog.initialTag,
                  tag
                );
              } else if (tagEditDialog.mode === "add") {
                if (tagEditDialog.targetNodeId) {
                  await onAddTagToFolder(tagEditDialog.targetNodeId, tag);
                } else if (tagEditDialog.targetNodeIds) {
                  await onBatchAddTag(tagEditDialog.targetNodeIds, tag);
                }
              }
            } catch (error) {
              console.error("標籤操作失敗:", error);
            } finally {
              // clean up state on both success and failure
              setTagEditDialog(null);
            }
          }}
          mode={tagEditDialog.mode}
          initialTag={tagEditDialog.initialTag}
          knownTags={knownTags}
          existingTags={
            tagEditDialog.targetNodeId
              ? folderTagsCache[tagEditDialog.targetNodeId]?.tags || []
              : []
          }
        />
      )}
    </div>
  );
};
