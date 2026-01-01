import { useState, useRef, useCallback, useEffect, type Dispatch, type SetStateAction, type MutableRefObject } from 'react';
import { FileNode, AppConfig, SlideShowState } from '../types';
import { generatePlaylist, PlaylistResult } from '../utils/playlistGenerator';
import { getFirstImage, getFirstImageFromSelectedIds } from '../utils/fileHelpers';

/**
 * Slideshow-mode hook.
 * Handles playlist generation, navigation, auto-advance, and related playback logic.
 */
export const useSlideshow = (
  rootNodes: FileNode[],
  config: AppConfig,
  setConfig: Dispatch<SetStateAction<AppConfig>>,
  nodeMap: MutableRefObject<Map<string, FileNode>>,
  parentMap: MutableRefObject<Map<string, FileNode>>,
  previewNode: FileNode | null,
  clickedNodeId: string | null,
  setClickedNodeId: Dispatch<SetStateAction<string | null>>,
  setHighlightedNodeId: Dispatch<SetStateAction<string | null>>,
  loadFile: (node: FileNode) => Promise<void>,
  setNativeFullscreen: (enter: boolean) => Promise<boolean>,
  isInitializingFullscreen: MutableRefObject<boolean>,
  scrollToNode: (nodeId: string) => void
) => {
  // ========== Playback state ==========

  /** Playback state. */
  const [slideshow, setSlideshow] = useState<SlideShowState>({
    isActive: false,
    isPaused: true,
    currentIndex: -1,
    zoom: 1,
    playlist: [],
  });

  /** Currently playing folder index. */
  const [currentFolderIndex, setCurrentFolderIndex] = useState<number>(-1);
  /** Start index of the current folder. */
  const [folderStartIndex, setFolderStartIndex] = useState<number>(0);
  /** Folder-boundary index array. */
  const folderBoundariesRef = useRef<number[]>([]);
  /** Auto-advance timer ID. */
  const timerRef = useRef<number | null>(null);
  /** Ref to the navigate function (for use inside timers). */
  const navigateRef = useRef<((direction: 'next' | 'prev') => void) | undefined>(undefined);

  // ========== Playlist generation ==========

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

  // ========== Playback controls ==========

  /**
   * Start slideshow mode.
   * Generates the playlist from the selected folders and play mode, enters fullscreen, and starts playback.
   */
  const startSlideshow = useCallback(async () => {
    // every time slideshow mode starts, rebuild the play sequence from the selected folders
    const { images: playlist, folderBoundaries } = generatePlaylistLocal();
    if (playlist.length === 0) {
      alert('No images found in selected folders.');
      return;
    }

    let startIndex = 0;
    let reorderedPlaylist = playlist;
    let reorderedBoundaries = folderBoundaries;
    let highlightedFileOriginalIndex: number | undefined = undefined;
    let highlightedFileOriginalFolderTotal: number | undefined = undefined;

    if (config.playMode === 'sequential') {
      // sequential mode: start from the current single-selected (highlighted) file; if none, start from the current preview file
      const startNode = clickedNodeId
        ? nodeMap.current.get(clickedNodeId)
        : previewNode;
      if (startNode && startNode.kind === 'file') {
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
          
          // compute and record the highlighted file's position in its original folder
          if (startNode.parentId) {
            const originalFolder = nodeMap.current.get(startNode.parentId);
            if (originalFolder && originalFolder.kind === 'directory' && originalFolder.children) {
              const folderFiles = originalFolder.children.filter(c => c.kind === 'file');
              const originalIndex = folderFiles.findIndex(f => f.id === startNode.id);
              if (originalIndex !== -1) {
                highlightedFileOriginalIndex = originalIndex + 1; // 1-based
                highlightedFileOriginalFolderTotal = folderFiles.length;
              }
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
          
          // compute and record the highlighted file's position in its original folder
          if (previewNode.parentId) {
            const originalFolder = nodeMap.current.get(previewNode.parentId);
            if (originalFolder && originalFolder.kind === 'directory' && originalFolder.children) {
              const folderFiles = originalFolder.children.filter(c => c.kind === 'file');
              const originalIndex = folderFiles.findIndex(f => f.id === previewNode.id);
              if (originalIndex !== -1) {
                highlightedFileOriginalIndex = originalIndex + 1; // 1-based
                highlightedFileOriginalFolderTotal = folderFiles.length;
              }
            }
          }
        }
      }
    } else {
      // random-folder mode: check whether a highlighted folder or file should take priority
      const clickedNode = clickedNodeId
        ? nodeMap.current.get(clickedNodeId)
        : null;
      
      // check whether there is a highlighted folder
      const highlightedFolder = clickedNode && clickedNode.kind === 'directory'
        ? clickedNode
        : null;
      
      // check whether there is a highlighted file (could be clickedNode or previewNode)
      let highlightedFile: FileNode | null = null;
      if (clickedNode && clickedNode.kind === 'file') {
        highlightedFile = clickedNode;
      } else if (previewNode && previewNode.kind === 'file') {
        highlightedFile = previewNode;
      }
      
      // if a highlighted file exists, check its parent folder
      const highlightedFileFolder = highlightedFile?.parentId
        ? nodeMap.current.get(highlightedFile.parentId)
        : null;
      
      // decide which folder takes priority (order: highlighted folder > parent of highlighted file)
      const priorityFolder = highlightedFolder || 
        (highlightedFileFolder && highlightedFileFolder.kind === 'directory' 
          ? highlightedFileFolder 
          : null);
      
      // case A: a highlighted folder exists
      if (highlightedFolder && config.selectedFolderIds.has(highlightedFolder.id)) {
        // find every file in this folder within the playlist
        const folderFiles: FileNode[] = [];
        
        // find this folder's position in the list
        for (let i = 0; i < playlist.length; i++) {
          if (playlist[i].parentId === highlightedFolder.id) {
            folderFiles.push(playlist[i]);
          }
        }
        
        if (folderFiles.length > 0) {
          // check whether a highlighted file is in this folder
          let highlightedFileInFolder: FileNode | null = null;
          let highlightedFileIndexInFolder = -1;
          
          if (highlightedFile && highlightedFile.parentId === highlightedFolder.id) {
            highlightedFileIndexInFolder = folderFiles.findIndex(
              (f) => f.id === highlightedFile!.id
            );
            if (highlightedFileIndexInFolder !== -1) {
              highlightedFileInFolder = highlightedFile;
            }
          }
          
          // handle the highlighted file: if it exists and is not already first, remove the preceding files
          let finalFolderFiles: FileNode[] = folderFiles;
          if (highlightedFileInFolder && highlightedFileIndexInFolder > 0) {
            // keep only the highlighted file and the files after it
            finalFolderFiles = folderFiles.slice(highlightedFileIndexInFolder);
            // move the highlighted file to the first position (if it isn't already)
            if (finalFolderFiles[0].id !== highlightedFileInFolder.id) {
              const fileIdx = finalFolderFiles.findIndex(
                (f) => f.id === highlightedFileInFolder!.id
              );
              if (fileIdx > 0) {
                const [file] = finalFolderFiles.splice(fileIdx, 1);
                finalFolderFiles.unshift(file);
              }
            }
          } else if (highlightedFileInFolder && highlightedFileIndexInFolder === 0) {
            // the highlighted file is already first; no adjustment needed
            finalFolderFiles = folderFiles;
          }
          
          // reorder the list: the folder's files first, then the rest
          const otherFiles = playlist.filter(
            (f) => f.parentId !== highlightedFolder.id
          );
          reorderedPlaylist = [...finalFolderFiles, ...otherFiles];
          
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
          
          // start playback from the first file (index 0)
          startIndex = 0;
          
          // if the highlighted file is inside the folder, compute and record its position in the original folder
          if (highlightedFileInFolder && highlightedFileInFolder.parentId) {
            const originalFolder = nodeMap.current.get(highlightedFileInFolder.parentId);
            if (originalFolder && originalFolder.kind === 'directory' && originalFolder.children) {
              const folderFiles = originalFolder.children.filter(c => c.kind === 'file');
              const originalIndex = folderFiles.findIndex(f => f.id === highlightedFileInFolder.id);
              if (originalIndex !== -1) {
                highlightedFileOriginalIndex = originalIndex + 1; // 1-based
                highlightedFileOriginalFolderTotal = folderFiles.length;
              }
            }
          }
        } else {
          // this folder has no files in the list; fall back to the default logic
          startIndex = 0;
          reorderedPlaylist = playlist;
          reorderedBoundaries = folderBoundaries;
        }
      }
      // case B: no highlighted folder, but a highlighted file exists
      else if (highlightedFile && !highlightedFolder) {
        // check whether the highlighted file is in the playlist
        const highlightedIndex = playlist.findIndex(
          (n) => n.id === highlightedFile!.id
        );
        
        if (highlightedIndex !== -1) {
          // the highlighted file is in the list; move it to the first position
          const before = playlist.slice(0, highlightedIndex);
          const fromCurrent = playlist.slice(highlightedIndex);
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
          
          // start playback from the highlighted file (index 0)
          startIndex = 0;
          
          // compute and record the highlighted file's position in its original folder
          if (highlightedFile.parentId) {
            const originalFolder = nodeMap.current.get(highlightedFile.parentId);
            if (originalFolder && originalFolder.kind === 'directory' && originalFolder.children) {
              const folderFiles = originalFolder.children.filter(c => c.kind === 'file');
              const originalIndex = folderFiles.findIndex(f => f.id === highlightedFile.id);
              if (originalIndex !== -1) {
                highlightedFileOriginalIndex = originalIndex + 1; // 1-based
                highlightedFileOriginalFolderTotal = folderFiles.length;
              }
            }
          }
        } else {
          // the highlighted file is not in the list; fall back to the default logic
          startIndex = 0;
          reorderedPlaylist = playlist;
          reorderedBoundaries = folderBoundaries;
        }
      } else {
        // no highlighted folder or file; fall back to the default logic
        startIndex = 0;
        reorderedPlaylist = playlist;
        reorderedBoundaries = folderBoundaries;
      }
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
      highlightedFileOriginalIndex,
      highlightedFileOriginalFolderTotal,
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
      console.error('Failed to start slideshow', error);
      // if it fails, restore the state
      setSlideshow((prev) => ({ ...prev, isActive: false }));
      isInitializingFullscreen.current = false;
    }
  }, [
    generatePlaylistLocal,
    config.playMode,
    clickedNodeId,
    previewNode,
    nodeMap,
    setNativeFullscreen,
    isInitializingFullscreen,
    loadFile,
  ]);

  /**
   * Stop the slideshow.
   * Exits fullscreen and stops playback, expands the current file's folder, collapses the rest, selects the file, and scrolls it into view.
   */
  const stopSlideshow = useCallback(
    (isFullscreen: boolean) => {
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
                if (parentNode && parentNode.kind === 'directory') {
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
    },
    [
      setNativeFullscreen,
      scrollToNode,
      config.autoDeselectReadFolders,
      currentFolderIndex,
      folderStartIndex,
      setConfig,
      nodeMap,
      parentMap,
      setClickedNodeId,
      setHighlightedNodeId,
    ]
  );


  /**
   * Navigation within slideshow mode.
   * Moves to the previous/next image in the playlist; handles folder boundaries and auto-uncheck.
   * @param direction - direction: 'next' or 'prev'
   */
  const navigate = useCallback(
    (direction: 'next' | 'prev') => {
      // reset the timer (via navigateRef to avoid a circular dependency)
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (slideshow.isActive && !slideshow.isPaused && navigateRef.current) {
        timerRef.current = window.setInterval(() => {
          if (navigateRef.current) {
            navigateRef.current('next');
          }
        }, config.autoPageSeconds * 1000);
      }
      setSlideshow((prev) => {
        if (!prev.isActive || prev.isPaused) return prev;

        const folderBoundaries = folderBoundariesRef.current;
        let nextIndex = prev.currentIndex + (direction === 'next' ? 1 : -1);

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
                if (parentNode && parentNode.kind === 'directory') {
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
              if (parentNode && parentNode.kind === 'directory') {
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
        
        // if it leaves the first position, clear the highlighted-file info
        const shouldClearHighlightInfo = nextIndex !== 0 && 
          (prev.highlightedFileOriginalIndex !== undefined || 
           prev.highlightedFileOriginalFolderTotal !== undefined);
        
        return { 
          ...prev, 
          currentIndex: nextIndex, 
          zoom: 1,
          ...(shouldClearHighlightInfo ? {
            highlightedFileOriginalIndex: undefined,
            highlightedFileOriginalFolderTotal: undefined,
          } : {})
        };
      });
    },
    [
      currentFolderIndex,
      folderStartIndex,
      config.autoDeselectReadFolders,
      scrollToNode,
      setConfig,
      parentMap,
      setHighlightedNodeId,
      loadFile,
      slideshow.isActive,
      slideshow.isPaused,
      config.autoPageSeconds,
    ]
  );

  /**
   * Navigation while not in slideshow mode.
   * Moves to the previous/next image in browse mode.
   * If a single file is selected, navigation stays within its folder.
   * @param direction - direction: 'next' or 'prev'
   */
  const navigatePreview = useCallback(
    async (direction: 'next' | 'prev') => {
      if (slideshow.isActive) return;

      // if a single file is selected, navigation stays within its folder
      let imagesToNavigate: FileNode[] = [];

      if (clickedNodeId) {
        const clickedNode = nodeMap.current.get(clickedNodeId);
        if (clickedNode) {
          // if it's a file, fetch every image in its folder
          if (clickedNode.kind === 'file') {
            const parent = parentMap.current.get(clickedNode.id);
            if (parent && parent.children) {
              imagesToNavigate = parent.children.filter(
                (c) => c.kind === 'file'
              );
            }
          } else if (
            clickedNode.kind === 'directory' &&
            clickedNode.children
          ) {
            // if it's a folder, fetch every image in it
            imagesToNavigate = clickedNode.children.filter(
              (c) => c.kind === 'file'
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

      let nextIndex = currentIndex + (direction === 'next' ? 1 : -1);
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
      nodeMap,
      parentMap,
      setClickedNodeId,
    ]
  );

  // ========== Auto-advance timer ==========

  /**
   * Reset the auto-advance timer.
   * Clears any existing timer; if playing and not paused, restarts it.
   */
  const resetTimer = useCallback(() => {
    // clear the existing timer
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // if playing and not paused, restart the timer
    if (slideshow.isActive && !slideshow.isPaused && navigateRef.current) {
      timerRef.current = window.setInterval(() => {
        if (navigateRef.current) {
          navigateRef.current('next');
        }
      }, config.autoPageSeconds * 1000);
    }
  }, [slideshow.isActive, slideshow.isPaused, config.autoPageSeconds]);

  // update navigateRef
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  // watch playback and pause state; reset the timer when either changes
  useEffect(() => {
    resetTimer();
    return () => {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [resetTimer]);

  return {
    // state
    slideshow,
    setSlideshow,
    currentFolderIndex,
    folderStartIndex,
    folderBoundariesRef,
    // function
    startSlideshow,
    stopSlideshow,
    navigate,
    navigatePreview,
    getAllSelectedImages,
    resetTimer,
  };
};

