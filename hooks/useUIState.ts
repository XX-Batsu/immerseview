import { useState, useRef, useCallback, useEffect, type Dispatch, type SetStateAction, type MutableRefObject } from 'react';
import { FileNode, AppConfig } from '../types';

/**
 * UI-state management hook.
 * Handles sidebar width, highlight state, scroll positioning, and other UI state.
 */
export const useUIState = (
  nodeMap: MutableRefObject<Map<string, FileNode>>,
  setConfig: Dispatch<SetStateAction<AppConfig>>,
  initialSidebarWidth?: number
) => {
  // ========== UI state ==========

  /** Sidebar width (pixels). */
  const [sidebarWidth, setSidebarWidth] = useState<number>(
    initialSidebarWidth ?? 320
  );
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
  /** Preview-area ref. */
  const previewAreaRef = useRef<HTMLDivElement>(null);

  // ========== Sidebar drag handling ==========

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
      document.addEventListener('mousemove', handleDrag);
      document.addEventListener('mouseup', handleDragEnd);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      return () => {
        document.removeEventListener('mousemove', handleDrag);
        document.removeEventListener('mouseup', handleDragEnd);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };
    }
  }, [isDragging, handleDrag, handleDragEnd]);

  // ========== Scroll positioning ==========

  /**
   * Scroll to a specific node.
   * Expands all parent folders and scrolls the view to the node.
   * @param nodeId - node ID to scroll to
   */
  const scrollToNode = useCallback(
    (nodeId: string) => {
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
              container.scrollTo({ top: elemTop - 10, behavior: 'smooth' });
            } else if (elemBottom > scrollTop + containerHeight) {
              container.scrollTo({
                top: elemBottom - containerHeight + 10,
                behavior: 'smooth',
              });
            }
          }
        }, 100);
      }
    },
    [nodeMap, setConfig]
  );

  return {
    // state
    sidebarWidth,
    setSidebarWidth,
    isDragging,
    sidebarRef,
    treeContainerRef,
    highlightedNodeId,
    setHighlightedNodeId,
    clickedNodeId,
    setClickedNodeId,
    nodeElementMap,
    previewAreaRef,
    // function
    handleDragStart,
    scrollToNode,
  };
};

