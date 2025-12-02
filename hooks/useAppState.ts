import { useState, useEffect, useRef, useCallback, type Dispatch, type SetStateAction, type MutableRefObject } from 'react';
import { AppConfig, AppStateSnapshot, FileNode } from '../types';
import { mapPathNodeToFileNode } from '../utils/fileHelpers';

/**
 * App-state management hook.
 * Handles app-state restoration and persistence.
 */
export const useAppState = (
  rootNodes: FileNode[],
  _setRootNodes: Dispatch<SetStateAction<FileNode[]>>,
  config: AppConfig,
  setConfig: Dispatch<SetStateAction<AppConfig>>,
  previewNode: FileNode | null,
  slideshow: { isActive: boolean; currentIndex: number },
  sidebarWidth: number,
  nodeMap: MutableRefObject<Map<string, FileNode>>,
  addRootNode: (node: FileNode) => void,
  loadFile: (node: FileNode) => Promise<void>,
  setIsRestoringState: Dispatch<SetStateAction<boolean>>,
  setSidebarWidth?: (width: number) => void
) => {
  /** Saved state (used for restoration). */
  const [savedState, setSavedState] = useState<AppStateSnapshot | null>(null);
  /** Whether saved state has been applied. */
  const appliedSavedStateRef = useRef(false);

  // ========== State restoration ==========

  // ========== State restoration ==========

  /**
   * Load saved app state.
   * Restores app state from Electron or local storage.
   */
  useEffect(() => {
    if (!window.electron?.loadAppState) return;
    setIsRestoringState(true);
    window.electron.loadAppState().then((state) => {
      if (state) {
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
        // restore sidebar width
        if (state.sidebarWidth && setSidebarWidth) {
          setSidebarWidth(state.sidebarWidth);
        }
        // restore the window position and size
        if (state.windowBounds && window.electron?.setWindowBounds) {
          window.electron.setWindowBounds(state.windowBounds).catch((e) => {
            console.error('Failed to restore window bounds', e);
          });
        }
        setSavedState(state);
      } else {
        setIsRestoringState(false);
      }
    });
  }, [setConfig, setIsRestoringState, setSidebarWidth]);

  /**
   * Apply saved state.
   * Restores root nodes, selection state, expand state, and the preview node.
   */
  useEffect(() => {
    const state = savedState;
    if (!state || appliedSavedStateRef.current) return;
    const persistedState = state;

    const paths = (persistedState.rootPaths || []) as string[];
    if (paths.length === 0) {
      appliedSavedStateRef.current = true;
      setIsRestoringState(false);
      return;
    }

    const importPaths = async () => {
      if (!window.electron?.scanDirectoryPath) {
        appliedSavedStateRef.current = true;
        setIsRestoringState(false);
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
      setIsRestoringState(false);
    };

    importPaths();
  }, [savedState, addRootNode, loadFile, setConfig, nodeMap, setIsRestoringState]);

  // ========== State persistence ==========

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
        console.error('Failed to get window bounds', e);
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

  /**
   * Auto-save state.
   * Saves automatically whenever the relevant state changes.
   */
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      persistState();
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [persistState]);

  /**
   * Save state on page unload.
   */
  useEffect(() => {
    const handleUnload = () => {
      void persistState();
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [persistState]);

  return {
    savedState,
    persistState,
  };
};

