import React, { useState } from 'react';
import { FileNode, AppConfig, SlideShowState } from '../types';
import { TreeNode } from './TreeNode';
import { ContextMenu, MenuItem } from './ContextMenu';
import { 
  Play, CheckSquare, FolderOpen, Shuffle, Repeat, File as FileIcon, 
  X, ChevronUp
} from 'lucide-react';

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
  /** Tags on the current file. */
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
  onDeleteFile
}) => {
  const [contextMenu, setContextMenu] = useState<{
    items: MenuItem[];
    position: { x: number; y: number };
  } | null>(null);

  /**
   * Handle the context menu on a node.
   */
  const handleContextMenu = (node: FileNode, event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();

    const items: MenuItem[] = [];

    if (node.kind === 'directory') {
      // context menu for paths (directories)
      // check whether it's a root node
      const isRootNode = rootNodes.some(n => n.id === node.id);
      
      items.push({
        label: '移除',
        onClick: () => {
          if (isRootNode && onRemoveRootNode) {
            onRemoveRootNode(node.id);
          } else if (!isRootNode && onRemoveNode) {
            onRemoveNode(node.id);
          }
          setContextMenu(null);
        }
      });
    } else if (node.kind === 'file') {
      // context menu for image files
      items.push({
        label: '移除',
        onClick: () => {
          if (onRemoveNode) {
            onRemoveNode(node.id);
          }
          setContextMenu(null);
        }
      });
      
      items.push({
        label: '刪除檔案',
        onClick: () => {
          if (onDeleteFile) {
            onDeleteFile(node.id);
          }
          setContextMenu(null);
        }
      });
    }

    if (items.length > 0) {
      setContextMenu({
        items,
        position: { x: event.clientX, y: event.clientY }
      });
    }
  };

  return (
    <div className="flex h-screen bg-gray-950 text-gray-200 overflow-hidden" onClick={() => setContextMenu(null)}>
      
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
          className="flex-1 overflow-y-auto p-2"
          style={{ 
            scrollbarWidth: 'thin',
            scrollbarColor: '#4a5568 #2d3748'
          }}
        >
           {rootNodes.map(node => (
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
               Import folders to begin.<br/>Recursively scans for images.
             </div>
           )}
        </div>

        {}
        <div className="p-4 border-t border-gray-800 bg-gray-900/50">
           <div className="space-y-4">
             <div>
               <label className="text-xs text-gray-500 uppercase font-semibold block mb-2">Tag Filter</label>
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
                    onChange={(e) => setConfig({...config, autoPageSeconds: parseInt(e.target.value) || 5})}
                    className="w-12 bg-gray-800 border border-gray-700 rounded px-1 text-center text-sm" 
                  />
                  <span className="text-xs text-gray-500">sec</span>
               </div>
             </div>

             <div className="flex gap-2">
                <button 
                  onClick={() => setConfig({...config, playMode: 'sequential'})}
                  className={`flex-1 py-2 rounded flex items-center justify-center gap-2 text-xs ${config.playMode === 'sequential' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400'}`}
                >
                  <Repeat size={14} /> Sequential
                </button>
                <button 
                  onClick={() => setConfig({...config, playMode: 'random-folder'})}
                  className={`flex-1 py-2 rounded flex items-center justify-center gap-2 text-xs ${config.playMode === 'random-folder' ? 'bg-purple-600 text-white' : 'bg-gray-800 text-gray-400'}`}
                >
                  <Shuffle size={14} /> Random Dir
                </button>
             </div>

             <div className="flex items-center justify-between">
               <span className="text-sm">讀完後自動取消勾選</span>
               <button
                 onClick={() => setConfig({...config, autoDeselectReadFolders: !config.autoDeselectReadFolders})}
                 className={`w-12 h-6 rounded-full transition-colors ${config.autoDeselectReadFolders ? 'bg-blue-600' : 'bg-gray-700'}`}
               >
                 <div className={`w-5 h-5 bg-white rounded-full transition-transform ${config.autoDeselectReadFolders ? 'translate-x-6' : 'translate-x-0.5'}`} style={{ marginTop: '2px' }} />
               </button>
             </div>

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
            width: '4px',
            cursor: 'col-resize',
            zIndex: 5
          }}
          onMouseDown={onDragStart}
        >
          {}
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-1 bg-gray-700 hover:bg-gray-600 transition-colors" />
          {}
          <div 
            className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-4 group-hover:bg-blue-500/20"
            style={{ 
              cursor: 'col-resize',
              zIndex: 1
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
               <img src={previewSrc} className="max-w-full max-h-full object-contain shadow-2xl" alt="Preview" />
            </div>
            
            {}
            <div className="h-12 bg-gray-900 border-t border-gray-800 flex items-center px-4 justify-between shrink-0">
               <div className="flex items-center gap-4 overflow-hidden">
                 <span className="text-sm font-semibold truncate text-gray-200">{previewNode?.name}</span>
                 <span className="text-xs text-gray-500 truncate max-w-md">{previewNode?.parentId}</span>
               </div>
               <div className="flex gap-2">
                 {currentTags.map(t => (
                   <span key={t} className="text-xs bg-gray-800 text-gray-300 px-2 py-0.5 rounded border border-gray-700">{t}</span>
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
    </div>
  );
};

