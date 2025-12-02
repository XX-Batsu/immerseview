import React, { useState, useRef } from "react";
import { FileNode, AppConfig } from "../types";
import { smartTruncateName } from "../services/fileSystem";
import {
  Folder,
  File as FileIcon,
  ChevronRight,
  ChevronDown,
  CheckSquare,
  Square,
} from "lucide-react";
import { ContextMenu, MenuItem } from "./ContextMenu";

/**
 * Props for TreeNode.
 */
export type TreeNodeProps = {
  /** Node to display. */
  node: FileNode;
  /** Node depth in the tree (used for indentation). */
  level?: number;
  /** App config (including expand/selection state). */
  config: AppConfig;
  /** Callback to toggle expand state. */
  onToggleExpand: (id: string) => void;
  /** Callback to toggle selection. */
  onToggleSelect: (id: string, selected: boolean) => void;
  /** Node-selection callback (used to load a file). */
  onSelectNode: (node: FileNode) => void;
  /** Search tags (not currently used). */
  searchTags: Record<string, string[]>;
  /** Currently highlighted node ID (used for scroll positioning). */
  highlightedNodeId?: string | null;
  /** Currently clicked node ID (used for click-highlight display). */
  clickedNodeId?: string | null;
  /** Node-element ref callback (used for scroll positioning). */
  nodeRef?: (node: FileNode, element: HTMLDivElement | null) => void;
  /** Sidebar width (used to compute filename truncation length). */
  sidebarWidth?: number;
  /** Callback for folder clicks. */
  onFolderClick?: (node: FileNode) => void;
  /** Callback to handle the context menu. */
  onContextMenu?: (node: FileNode, event: React.MouseEvent) => void;
  /** Whether within the drag-select range. */
  isDragSelected?: boolean;
  /** Whether a drag occurred (used to suppress the click event). */
  hasDragged?: boolean;
  /** Whether the node is visible (used for search filtering). */
  isVisible?: boolean;
  /** Function to get child-node visibility (used for recursive filtering). */
  getChildVisibility?: (node: FileNode) => boolean;
};

/**
 * Recursive tree-node component.
 * Renders folder/file tree structures.
 */
export const TreeNode: React.FC<TreeNodeProps> = ({
  node,
  level = 0,
  config,
  onToggleExpand,
  onToggleSelect,
  onSelectNode,
  searchTags,
  highlightedNodeId,
  clickedNodeId,
  nodeRef,
  sidebarWidth = 320,
  onFolderClick,
  onContextMenu,
  isDragSelected = false,
  hasDragged = false,
  isVisible = true,
  getChildVisibility,
}) => {
  const isExpanded = config.expandedFolderIds.has(node.id);
  const isSelected = config.selectedFolderIds.has(node.id);
  const isHighlighted = highlightedNodeId === node.id;
  const isClicked = clickedNodeId === node.id;

  // track whether a drag occurred (local detection)
  const localHasDraggedRef = useRef(false);
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null);

  /**
   * Ref callback for a node element.
   * Uses a plain ref callback (no useCallback) to avoid hook-order issues.
   */
  const setNodeRef = (element: HTMLDivElement | null) => {
    if (nodeRef) {
      nodeRef(node, element);
    }
  };

  /**
   * Handle clicks on the select button.
   * Stops propagation so the parent's expand/collapse handler is not triggered.
   */
  const handleSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleSelect(node.id, !isSelected);
  };

  /**
   * Mouse-down handler.
   * Records the position but does not stop propagation, so the container can also handle drag-select.
   */
  const handleMouseDown = (e: React.MouseEvent) => {
    // if the click was on a button, skip
    const target = e.target as HTMLElement;
    if (target.closest("button")) {
      return;
    }
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    localHasDraggedRef.current = false;

    // listen for global mouse-move events to detect a drag
    const handleMove = (moveEvent: MouseEvent) => {
      if (mouseDownPosRef.current) {
        const dx = Math.abs(moveEvent.clientX - mouseDownPosRef.current.x);
        const dy = Math.abs(moveEvent.clientY - mouseDownPosRef.current.y);
        if (dx > 5 || dy > 5) {
          localHasDraggedRef.current = true;
        }
      }
    };

    const handleUp = () => {
      document.removeEventListener("mousemove", handleMove);
      document.removeEventListener("mouseup", handleUp);
      // delay the reset so the click event can inspect it
      setTimeout(() => {
        mouseDownPosRef.current = null;
        localHasDraggedRef.current = false;
      }, 100);
    };

    document.addEventListener("mousemove", handleMove);
    document.addEventListener("mouseup", handleUp);
  };

  // if the node is not visible, skip rendering
  if (!isVisible) {
    return null;
  }

  // if it's a file node, render the file item
  if (node.kind === "file") {
    return (
      <div
        ref={setNodeRef}
        className={`tree-node-item flex items-center py-1.5 px-2 hover:bg-gray-800 cursor-pointer text-sm text-gray-300 transition-colors rounded ${
          isHighlighted ? "bg-blue-900/50 border-l-2 border-blue-400" : ""
        } ${isClicked ? "bg-purple-900/50 border-l-2 border-purple-400" : ""} ${
          isDragSelected ? "bg-blue-600/30 border-l-2 border-blue-500" : ""
        }`}
        style={{ paddingLeft: `${level * 16 + 12}px` }}
        onMouseDown={handleMouseDown}
        onClick={(e: React.MouseEvent<HTMLDivElement>) => {
          // if a drag occurred, don't trigger the click event
          if (hasDragged || localHasDraggedRef.current) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          onSelectNode(node);
        }}
        onContextMenu={(e: React.MouseEvent<HTMLDivElement>) => {
          e.preventDefault();
          if (onContextMenu) {
            onContextMenu(node, e);
          }
        }}
      >
        <FileIcon size={14} className="mr-2 text-blue-400 shrink-0" />
        <span
          title={node.name}
          className="line-clamp-2 break-words"
          style={{ maxWidth: "calc(100% - 30px)" }}
        >
          {smartTruncateName(
            node.name,
            Math.max(20, Math.floor((sidebarWidth - level * 16 - 50) / 8))
          )}
        </span>
      </div>
    );
  }

  // if it's a folder node, render the folder item and its children
  return (
    <div>
      <div
        ref={setNodeRef}
        className={`tree-node-item flex items-center py-1.5 px-2 hover:bg-gray-800 cursor-pointer text-sm font-medium text-gray-200 select-none transition-colors rounded ${
          isHighlighted ? "bg-blue-900/50 border-l-2 border-blue-400" : ""
        } ${isClicked ? "bg-purple-900/50 border-l-2 border-purple-400" : ""} ${
          isDragSelected ? "bg-blue-600/30 border-l-2 border-blue-500" : ""
        }`}
        style={{ paddingLeft: `${level * 16}px` }}
        onMouseDown={handleMouseDown}
        onClick={(e: React.MouseEvent<HTMLDivElement>) => {
          // if a drag occurred, don't trigger the click event
          if (hasDragged || localHasDraggedRef.current) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          // if the click is on the select button or the expand/collapse icon, skip the folder-click handler
          const target = e.target as HTMLElement;
          if (target.closest("button") || target.closest(".mr-1")) {
            // only handle expand/collapse; don't handle folder click
            return;
          }
          // handle folder click (switch to the first file)
          if (onFolderClick) {
            onFolderClick(node);
          }
          // also expand/collapse the folder
          onToggleExpand(node.id);
        }}
        onContextMenu={(e: React.MouseEvent<HTMLDivElement>) => {
          e.preventDefault();
          if (onContextMenu) {
            onContextMenu(node, e);
          }
        }}
      >
        <button
          onClick={handleSelect}
          className="p-1 hover:text-white text-gray-400 mr-1 shrink-0"
        >
          {isSelected ? (
            <CheckSquare size={14} className="text-green-500" />
          ) : (
            <Square size={14} />
          )}
        </button>
        <div className="mr-1 text-gray-500 shrink-0">
          {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </div>
        <Folder size={16} className="mr-2 text-yellow-500 shrink-0" />
        <span
          title={node.name}
          className="line-clamp-2 break-words"
          style={{ maxWidth: "calc(100% - 60px)" }}
        >
          {smartTruncateName(
            node.name,
            Math.max(20, Math.floor((sidebarWidth - level * 16 - 80) / 8))
          )}
        </span>
      </div>
      {isExpanded && node.children && (
        <div>
          {node.children.map((child) => {
            const childVisible = getChildVisibility
              ? getChildVisibility(child)
              : true;
            return (
              <TreeNode
                key={child.id}
                node={child}
                level={level + 1}
                config={config}
                onToggleExpand={onToggleExpand}
                onToggleSelect={onToggleSelect}
                onSelectNode={onSelectNode}
                searchTags={searchTags}
                highlightedNodeId={highlightedNodeId}
                clickedNodeId={clickedNodeId}
                nodeRef={nodeRef}
                sidebarWidth={sidebarWidth}
                onFolderClick={onFolderClick}
                onContextMenu={onContextMenu}
                isDragSelected={isDragSelected}
                hasDragged={hasDragged}
                isVisible={childVisible}
                getChildVisibility={getChildVisibility}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
