import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Fullscreen management hook.
 * Manages fullscreen state and listeners.
 * @returns fullscreen state and setter
 */
export const useFullscreen = () => {
  /** Whether fullscreen. */
  const [isFullscreen, setIsFullscreen] = useState(false);
  /** Whether fullscreen is being initialized (used to avoid accidentally triggering stop while entering fullscreen). */
  const isInitializingFullscreen = useRef<boolean>(false);

  /**
   * Set the fullscreen state.
   * @param enter - whether to enter fullscreen
   * @returns the resulting fullscreen state
   */
  const setNativeFullscreen = useCallback(async (enter: boolean): Promise<boolean> => {
    if (window.electron?.setFullscreen) {
      const state = await window.electron.setFullscreen(enter);
      setIsFullscreen(state);
      return state;
    }

    if (typeof document === 'undefined') return false;
    try {
      if (enter && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else if (!enter && document.fullscreenElement) {
        await document.exitFullscreen?.();
      }
      const state = Boolean(document.fullscreenElement);
      setIsFullscreen(state);
      return state;
    } catch (e) {
      console.error('Fullscreen change failed', e);
      return false;
    }
  }, []);

  /**
   * Toggle fullscreen.
   */
  const toggleFullscreen = useCallback(async () => {
    await setNativeFullscreen(!isFullscreen);
  }, [isFullscreen, setNativeFullscreen]);

  /**
   * Listen for Electron fullscreen-state changes.
   */
  useEffect(() => {
    if (window.electron?.onFullscreenChanged) {
      const cleanup = window.electron.onFullscreenChanged((state) => {
        setIsFullscreen(state);
      });
      return cleanup;
    }

    if (typeof document === 'undefined') return;
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  /**
   * Check the current fullscreen state on initialization.
   */
  useEffect(() => {
    if (!window.electron?.isFullscreen) return;
    window.electron.isFullscreen().then(state => setIsFullscreen(state));
  }, []);

  return {
    isFullscreen,
    setNativeFullscreen,
    toggleFullscreen,
    isInitializingFullscreen
  };
};

