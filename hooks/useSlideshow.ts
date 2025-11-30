import { useState, useRef, useCallback, useEffect } from 'react';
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
  setConfig: React.Dispatch<React.SetStateAction<AppConfig>>,
  nodeMap: React.MutableRefObject<Map<string, FileNode>>,
  parentMap: React.MutableRefObject<Map<string, FileNode>>,
  previewNode: FileNode | null,
  clickedNodeId: string | null,
  setClickedNodeId: React.Dispatch<React.SetStateAction<string | null>>,
  setHighlightedNodeId: React.Dispatch<React.SetStateAction<string | null>>,
  loadFile: (node: FileNode) => Promise<void>,
  setNativeFullscreen: (enter: boolean) => Promise<boolean>,
  isInitializingFullscreen: React.MutableRefObject<boolean>,
  scrollToNode: (nodeId: string) => void,
  previewAreaRef: React.RefObject<HTMLDivElement>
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
  /** Wheel accumulator (used to control wheel sensitivity). */
  const scrollAccumulator = useRef<number>(0);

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
      startIndex = 0;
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
        return { ...prev, currentIndex: nextIndex, zoom: 1 };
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

  /**
   * Handle mouse clicks in slideshow mode.
   * Left click: next image; right click: previous image.
   * When paused, clicking the image area resumes playback.
   * @param event - mouse event
   */
  const handleSlideshowMouse = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!slideshow.isActive) return;

      // if paused, clicking the image area resumes (don't trigger a switch)
      if (slideshow.isPaused) {
        // check whether the click was on the image (and not on the control panel)
        const target = event.target as HTMLElement;
        if (target.tagName === 'IMG') {
          event.preventDefault();
          setSlideshow((prev) => ({ ...prev, isPaused: false }));
        }
        return;
      }

      // normal playback: switching logic
      if (event.button === 0) {
        event.preventDefault();
        navigate('next');
      } else if (event.button === 2) {
        event.preventDefault();
        navigate('prev');
      }
    },
    [navigate, slideshow.isActive, slideshow.isPaused]
  );

  /**
   * Handle wheel events.
   * Switches images when scrolling in slideshow mode or over the preview area.
   * Sensitivity: one switch per ~75 pixels of wheel movement.
   * @param e - wheel event
   */
  const handleWheel = useCallback(
    (e: WheelEvent) => {
      if (slideshow.isActive) {
        // when paused, ignore wheel events
        if (slideshow.isPaused) return;

        // playback state: wheel handling
        e.preventDefault();
        scrollAccumulator.current += Math.abs(e.deltaY);
        if (scrollAccumulator.current >= 75) {
          const direction = e.deltaY > 0 ? 'next' : 'prev';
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
          const direction = e.deltaY > 0 ? 'next' : 'prev';
          navigatePreview(direction);
          scrollAccumulator.current = 0;
        }
      }
    },
    [slideshow.isActive, slideshow.isPaused, navigate, navigatePreview]
  );

  // ========== Auto-advance timer ==========

  useEffect(() => {
    let timer: number;
    if (slideshow.isActive && !slideshow.isPaused) {
      timer = window.setInterval(() => {
        navigate('next');
      }, config.autoPageSeconds * 1000);
    }
    return () => clearInterval(timer);
  }, [slideshow.isActive, slideshow.isPaused, config.autoPageSeconds, navigate]);

  // ========== Wheel-event listener ==========

  useEffect(() => {
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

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
    handleSlideshowMouse,
    getAllSelectedImages,
  };
};

