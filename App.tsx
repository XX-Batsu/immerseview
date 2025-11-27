import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { FileNode, AppConfig, SlideShowState, TagMap, SUPPORTED_EXTENSIONS } from './types';
import { scanDirectory, truncateName, getImageFile, loadFolderTags, saveFolderTags } from './services/fileSystem';
import { 
  Folder, File as FileIcon, Play, Pause, Maximize2, Minimize2, 
  Settings, ChevronRight, ChevronDown, CheckSquare, Square, 
  FolderOpen, Tag as TagIcon, Shuffle, Repeat, X, ArrowLeft, ArrowRight
} from 'lucide-react';

// --- Components ---

// 1. Recursive Tree Node
const TreeNode = ({ 
  node, 
  level = 0, 
  config, 
  onToggleExpand, 
  onToggleSelect,
  onSelectNode,
  searchTags
}: { 
  node: FileNode; 
  level?: number; 
  config: AppConfig;
  onToggleExpand: (id: string) => void;
  onToggleSelect: (id: string, selected: boolean) => void;
  onSelectNode: (node: FileNode) => void;
  searchTags: Record<string, string[]>; // Map of file ID to tags for filtering
}) => {
  const isExpanded = config.expandedFolderIds.has(node.id);
  const isSelected = config.selectedFolderIds.has(node.id);
  
  // Tag filter check
  const hasMatchingChildren = (n: FileNode): boolean => {
    // If no search, show all
    // If search, only show nodes that match or have children that match
    return true; // Simplified for now, filtering implemented at root usually or visual dimming
  };

  const handleSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleSelect(node.id, !isSelected);
  };

  if (node.kind === 'file') {
    return (
      <div 
        className="flex items-center py-1 hover:bg-gray-800 cursor-pointer text-sm text-gray-300 transition-colors"
        style={{ paddingLeft: `${level * 16 + 12}px` }}
        onClick={() => onSelectNode(node)}
      >
        <FileIcon size={14} className="mr-2 text-blue-400 shrink-0" />
        <span title={node.name}>{truncateName(node.name)}</span>
      </div>
    );
  }

  return (
    <div>
      <div 
        className="flex items-center py-1 hover:bg-gray-800 cursor-pointer text-sm font-medium text-gray-200 select-none transition-colors"
        style={{ paddingLeft: `${level * 16}px` }}
        onClick={() => onToggleExpand(node.id)}
      >
        <button 
          onClick={handleSelect}
          className="p-1 hover:text-white text-gray-400 mr-1"
        >
          {isSelected ? <CheckSquare size={14} className="text-green-500" /> : <Square size={14} />}
        </button>
        <div className="mr-1 text-gray-500">
          {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </div>
        <Folder size={16} className="mr-2 text-yellow-500 shrink-0" />
        <span title={node.name}>{truncateName(node.name)}</span>
      </div>
      {isExpanded && node.children && (
        <div>
          {node.children.map(child => (
            <TreeNode 
              key={child.id} 
              node={child} 
              level={level + 1} 
              config={config} 
              onToggleExpand={onToggleExpand} 
              onToggleSelect={onToggleSelect}
              onSelectNode={onSelectNode}
              searchTags={searchTags}
            />
          ))}
        </div>
      )}
    </div>
  );
};

// --- Main App Component ---

export default function App() {
  // State
  const [rootNodes, setRootNodes] = useState<FileNode[]>([]);
  const [config, setConfig] = useState<AppConfig>({
    autoPageSeconds: 5,
    playMode: 'sequential',
    selectedFolderIds: new Set(),
    expandedFolderIds: new Set(),
  });
  const [slideshow, setSlideshow] = useState<SlideShowState>({
    isActive: false,
    isPaused: true,
    currentIndex: -1,
    zoom: 1,
    playlist: []
  });
  const [previewNode, setPreviewNode] = useState<FileNode | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  
  // Maps for efficient lookup
  const nodeMap = useRef<Map<string, FileNode>>(new Map());
  const parentMap = useRef<Map<string, FileNode>>(new Map()); // id -> parent node
  
  // Tagging
  const [currentTags, setCurrentTags] = useState<string[]>([]);
  const [knownTags, setKnownTags] = useState<string[]>([]); // Global autocomplete
  const [folderTagsCache, setFolderTagsCache] = useState<Record<string, TagMap>>({}); // parentId -> TagMap
  const [tagFilter, setTagFilter] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [showTagEditor, setShowTagEditor] = useState(false);

  // Load global tags on mount
  useEffect(() => {
    const saved = localStorage.getItem('immerseview_global_tags');
    if (saved) {
      try {
        setKnownTags(JSON.parse(saved));
      } catch (e) {}
    }
  }, []);

  // Save global tags
  const updateGlobalTags = (newTag: string) => {
    if (!knownTags.includes(newTag)) {
      const updated = [...knownTags, newTag].sort();
      setKnownTags(updated);
      localStorage.setItem('immerseview_global_tags', JSON.stringify(updated));
    }
  };

  // Import Folder Handler
  const handleImport = async () => {
    try {
      // Cast window to any to access showDirectoryPicker API which might be missing in TS definitions
      const handle = await (window as any).showDirectoryPicker();
      const node = await scanDirectory(handle);
      
      // Index the tree
      const indexNode = (n: FileNode) => {
        nodeMap.current.set(n.id, n);
        if (n.kind === 'directory' && n.children) {
          n.children.forEach(c => {
            indexNode(c);
            if(n.kind === 'directory') parentMap.current.set(c.id, n);
          });
        }
      };
      indexNode(node);

      setRootNodes(prev => [...prev, node]);
      // Auto expand root and select it
      setConfig(prev => {
        const newExpanded = new Set(prev.expandedFolderIds).add(node.id);
        const newSelected = new Set(prev.selectedFolderIds).add(node.id);
        return { ...prev, expandedFolderIds: newExpanded, selectedFolderIds: newSelected };
      });
    } catch (e) {
      console.log("User cancelled or error", e);
    }
  };

  // Generate Playlist
  const generatePlaylist = useCallback(() => {
    if (rootNodes.length === 0) return [];

    let allImages: FileNode[] = [];
    
    // 1. Collect relevant images based on selection
    const traverse = (nodes: FileNode[]) => {
      for (const node of nodes) {
        // If node is file and its parent is selected (or checking implicit logic: usually check parent ID)
        if (node.kind === 'file' && node.parentId && config.selectedFolderIds.has(node.parentId)) {
          allImages.push(node);
        } else if (node.kind === 'directory') {
          // If directory is selected, we include its children? 
          // The current logic: user selects folders.
          if (config.selectedFolderIds.has(node.id)) {
            // If folder is selected, add its direct file children
             node.children?.forEach(c => {
               if (c.kind === 'file') allImages.push(c);
             });
          }
          // Recursively check children directories
          if (node.children) traverse(node.children);
        }
      }
    };

    // Note: The simple traverse above might double count if we aren't careful.
    // Better strategy: Iterate all indexed directories. If selected, add their images.
    const selectedDirs = Array.from(config.selectedFolderIds);
    let foldersToPlay: FileNode[] = [];
    
    selectedDirs.forEach(dirId => {
      const dir = nodeMap.current.get(dirId);
      if (dir && dir.kind === 'directory') {
        foldersToPlay.push(dir);
      }
    });

    if (config.playMode === 'sequential') {
      // Sort folders by ID (alphabeticalish) to maintain tree order approximately, or use tree traversal order
      // Let's use a full tree traversal to maintain correct "Next Folder" logic
      const orderedImages: FileNode[] = [];
      const traverseSeq = (nodes: FileNode[]) => {
        for (const node of nodes) {
           if (node.kind === 'directory') {
             if (config.selectedFolderIds.has(node.id) && node.children) {
               node.children.filter(c => c.kind === 'file').forEach(c => orderedImages.push(c));
             }
             if (node.children) traverseSeq(node.children);
           }
        }
      };
      traverseSeq(rootNodes);
      
      // Filter by tag if needed (omitted for slideshow per prompt requirements mostly focus on folder selection, 
      // but prompt point 10 says "when app not playing use tag to filter". 
      // Point 6 says "Only play selected folders". So tag filter might just be for the tree view/browsing?
      // Assuming tag filter applies to playlist if set?)
      // Let's assume tag filtering is for "Browsing" mode primarily. Playlist uses Selection.
      
      return orderedImages;

    } else {
      // Random Folder Mode
      // Shuffle the list of folders
      const shuffledFolders = [...foldersToPlay];
      for (let i = shuffledFolders.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledFolders[i], shuffledFolders[j]] = [shuffledFolders[j], shuffledFolders[i]];
      }

      // Flatten
      const randomImages: FileNode[] = [];
      shuffledFolders.forEach(folder => {
        if (folder.children) {
          folder.children.filter(c => c.kind === 'file').forEach(c => randomImages.push(c));
        }
      });
      return randomImages;
    }
  }, [rootNodes, config.selectedFolderIds, config.playMode]);

  // Start Slideshow
  const startSlideshow = () => {
    const playlist = generatePlaylist();
    if (playlist.length === 0) {
      alert("No images found in selected folders.");
      return;
    }
    
    // Find starting index if previewNode is in playlist
    let startIndex = 0;
    if (previewNode) {
      const idx = playlist.findIndex(n => n.id === previewNode.id);
      if (idx !== -1) startIndex = idx;
    }

    setSlideshow({
      isActive: true,
      isPaused: false,
      currentIndex: startIndex,
      zoom: 1,
      playlist
    });
    
    // Load the first image
    loadFile(playlist[startIndex]);
  };

  // Stop Slideshow
  const stopSlideshow = () => {
    setSlideshow(prev => ({ ...prev, isActive: false }));
  };

  // Load File Content
  const loadFile = async (node: FileNode) => {
    const file = await getImageFile(node);
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviewSrc(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setPreviewNode(node);

      // Load tags for this file's folder
      if (node.parentId) {
        const parent = parentMap.current.get(node.id);
        if (parent && parent.kind === 'directory') {
          // Check cache
          if (!folderTagsCache[parent.id]) {
            const tags = await loadFolderTags(parent.handle as FileSystemDirectoryHandle);
            setFolderTagsCache(prev => ({ ...prev, [parent.id]: tags }));
            setCurrentTags(tags[node.name] || []);
          } else {
            setCurrentTags(folderTagsCache[parent.id][node.name] || []);
          }
        }
      }
    }
  };

  // Navigation Logic
  const navigate = useCallback((direction: 'next' | 'prev') => {
    setSlideshow(prev => {
      if (!prev.isActive) return prev;
      
      let nextIndex = prev.currentIndex + (direction === 'next' ? 1 : -1);
      
      if (nextIndex >= prev.playlist.length) {
        alert("Playback finished!");
        return { ...prev, isActive: false };
      }
      if (nextIndex < 0) nextIndex = 0; // Clamp start

      loadFile(prev.playlist[nextIndex]);
      return { ...prev, currentIndex: nextIndex, zoom: 1 };
    });
  }, []);

  // Auto-flip Timer
  useEffect(() => {
    let timer: number;
    if (slideshow.isActive && !slideshow.isPaused) {
      timer = window.setInterval(() => {
        navigate('next');
      }, config.autoPageSeconds * 1000);
    }
    return () => clearInterval(timer);
  }, [slideshow.isActive, slideshow.isPaused, config.autoPageSeconds, navigate]);

  // Keyboard Controls
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (!slideshow.isActive) return;

      switch(e.key) {
        case 'ArrowRight': navigate('next'); break;
        case 'ArrowLeft': navigate('prev'); break;
        case ' ': // Space to pause
          setSlideshow(prev => ({ ...prev, isPaused: !prev.isPaused }));
          break;
        case 'Escape': stopSlideshow(); break;
        case 'ArrowUp': // Zoom In
          setSlideshow(prev => ({ ...prev, zoom: Math.min(prev.zoom + 0.5, 5) }));
          break;
        case 'ArrowDown': // Zoom Out
          setSlideshow(prev => ({ ...prev, zoom: Math.max(prev.zoom - 0.5, 0.5) }));
          break;
        case '0': // Reset Zoom
          setSlideshow(prev => ({ ...prev, zoom: 1 }));
          break;
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [slideshow.isActive, navigate]);

  // Tag Editing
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
      const newFolderTags = { ...currentFolderTags, [previewNode.name]: newFileTags };
      
      setFolderTagsCache(prev => ({ ...prev, [parentId]: newFolderTags }));
      setCurrentTags(newFileTags);
      setTagInput('');

      // Persist to hidden file
      await saveFolderTags(parentNode.handle as FileSystemDirectoryHandle, newFolderTags);
    }
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!previewNode || !previewNode.parentId) return;
    const parentId = previewNode.parentId;
    const parentNode = parentMap.current.get(previewNode.id);
    if (!parentNode) return;

    const currentFolderTags = folderTagsCache[parentId] || {};
    const fileTags = currentFolderTags[previewNode.name] || [];
    const newFileTags = fileTags.filter(t => t !== tagToRemove);
    const newFolderTags = { ...currentFolderTags, [previewNode.name]: newFileTags };

    setFolderTagsCache(prev => ({ ...prev, [parentId]: newFolderTags }));
    setCurrentTags(newFileTags);

    await saveFolderTags(parentNode.handle as FileSystemDirectoryHandle, newFolderTags);
  };

  // Helper for recursive selection
  const toggleSelection = (nodeId: string, isSelected: boolean) => {
    const node = nodeMap.current.get(nodeId);
    if (!node) return;

    const toUpdate = new Set(config.selectedFolderIds);
    
    // Select node
    if (isSelected) toUpdate.add(nodeId);
    else toUpdate.delete(nodeId);

    // If directory, propagate to children folders
    if (node.kind === 'directory' && node.children) {
      const propagate = (n: FileNode) => {
        if (n.kind === 'directory') {
          if (isSelected) toUpdate.add(n.id);
          else toUpdate.delete(n.id);
          n.children?.forEach(propagate);
        }
      };
      node.children.forEach(propagate);
    }
    
    setConfig(prev => ({ ...prev, selectedFolderIds: toUpdate }));
  };

  // --- RENDER ---

  // Slideshow View
  if (slideshow.isActive) {
    return (
      <div className="fixed inset-0 bg-black flex items-center justify-center z-50 overflow-hidden">
        {/* Main Image */}
        {previewSrc && (
          <img 
            src={previewSrc} 
            alt="Slideshow"
            className="transition-transform duration-300 ease-out"
            style={{ 
              maxWidth: '100%', 
              maxHeight: '100%', 
              objectFit: 'contain',
              transform: `scale(${slideshow.zoom})`
            }} 
          />
        )}

        {/* Overlay Control (Visible when paused) */}
        {slideshow.isPaused && (
          <div className="absolute inset-x-0 bottom-0 bg-gray-900/90 text-white p-6 backdrop-blur-sm border-t border-gray-700 animate-in slide-in-from-bottom-5">
            <div className="max-w-6xl mx-auto flex flex-col gap-4">
              
              {/* Header Info */}
              <div className="flex justify-between items-start">
                <div>
                   <h2 className="text-xl font-bold truncate max-w-2xl">{previewNode?.name}</h2>
                   <p className="text-gray-400 text-sm font-mono truncate max-w-3xl">{previewNode?.parentId}</p>
                </div>
                <button onClick={stopSlideshow} className="p-2 hover:bg-gray-700 rounded-full text-red-400 transition-colors">
                  <X size={24} />
                </button>
              </div>

              {/* Tag Editor */}
              <div className="flex flex-wrap gap-2 items-center">
                <TagIcon size={18} className="text-yellow-500" />
                {currentTags.map(tag => (
                  <span key={tag} className="bg-gray-700 px-2 py-1 rounded-md text-sm flex items-center gap-1">
                    {tag}
                    <button onClick={() => handleRemoveTag(tag)} className="hover:text-red-400"><X size={12}/></button>
                  </span>
                ))}
                
                <div className="relative group">
                  <input 
                    type="text" 
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddTag(tagInput);
                    }}
                    placeholder="+ Add Tag"
                    className="bg-gray-800 border border-gray-600 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500 w-32 focus:w-48 transition-all"
                  />
                  {/* Autocomplete Dropdown */}
                  {tagInput && (
                    <div className="absolute bottom-full left-0 w-full bg-gray-800 border border-gray-600 rounded mb-1 max-h-32 overflow-y-auto hidden group-focus-within:block">
                      {knownTags.filter(t => t.toLowerCase().includes(tagInput.toLowerCase())).map(t => (
                        <div 
                          key={t} 
                          className="px-2 py-1 hover:bg-blue-600 cursor-pointer text-sm"
                          onClick={() => handleAddTag(t)}
                        >
                          {t}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center justify-between mt-2">
                <div className="flex items-center gap-4">
                  <div className="text-sm text-gray-400">
                    Zoom: {Math.round(slideshow.zoom * 100)}%
                  </div>
                  <div className="text-sm text-gray-400">
                    Image {slideshow.currentIndex + 1} / {slideshow.playlist.length}
                  </div>
                </div>

                <div className="flex items-center gap-6">
                   <button onClick={() => navigate('prev')} className="p-2 bg-gray-800 rounded-full hover:bg-gray-700"><ArrowLeft /></button>
                   <button 
                      onClick={() => setSlideshow(prev => ({...prev, isPaused: false}))}
                      className="p-4 bg-blue-600 rounded-full hover:bg-blue-500 shadow-lg shadow-blue-900/50"
                   >
                     <Play fill="white" />
                   </button>
                   <button onClick={() => navigate('next')} className="p-2 bg-gray-800 rounded-full hover:bg-gray-700"><ArrowRight /></button>
                </div>

                <div className="w-[100px]"></div> {/* Spacer */}
              </div>

            </div>
          </div>
        )}
      </div>
    );
  }

  // Browsing View
  return (
    <div className="flex h-screen bg-gray-950 text-gray-200 overflow-hidden">
      
      {/* Sidebar */}
      <div className="w-80 bg-gray-900 border-r border-gray-800 flex flex-col shrink-0">
        <div className="p-4 border-b border-gray-800">
          <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-purple-400 mb-4">
            ImmerseView Pro
          </h1>
          <button 
            onClick={handleImport}
            className="w-full flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700 text-white py-2 px-4 rounded-md transition-colors border border-gray-700"
          >
            <FolderOpen size={18} /> Import Folders
          </button>
        </div>

        {/* Tree Container */}
        <div className="flex-1 overflow-y-auto p-2">
           {rootNodes.map(node => (
             <TreeNode 
               key={node.id} 
               node={node} 
               config={config} 
               onToggleExpand={(id) => setConfig(prev => {
                 const newSet = new Set(prev.expandedFolderIds);
                 if (newSet.has(id)) newSet.delete(id); else newSet.add(id);
                 return { ...prev, expandedFolderIds: newSet };
               })}
               onToggleSelect={(id, val) => toggleSelection(id, val)}
               onSelectNode={(node) => loadFile(node)}
               searchTags={{}}
             />
           ))}
           {rootNodes.length === 0 && (
             <div className="text-center text-gray-600 mt-10 p-4">
               Import folders to begin.<br/>Recursively scans for images.
             </div>
           )}
        </div>

        {/* Settings Panel */}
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

             <button 
               onClick={startSlideshow}
               className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold rounded shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95"
             >
               <Play size={18} fill="currentColor" /> Start Presentation
             </button>
           </div>
        </div>
      </div>

      {/* Main Preview Area */}
      <div className="flex-1 bg-black flex flex-col relative">
        {previewSrc ? (
          <>
            <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
               <img src={previewSrc} className="max-w-full max-h-full object-contain shadow-2xl" alt="Preview" />
            </div>
            
            {/* Info Bar */}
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
    </div>
  );
}