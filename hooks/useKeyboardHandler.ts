import { useEffect } from 'react';
import { SlideShowState } from '../types';

/**
 * Keyboard event handler hook.
 * Handles shortcuts for both slideshow and non-slideshow modes.
 *
 * Slideshow shortcuts:
 * - Left/Right arrow: previous/next image
 * - Space: pause/resume
 * - ESC: exit slideshow
 * - Up/Down arrow: zoom
 * - 0: reset zoom
 *
 * Non-slideshow shortcuts:
 * - Left/Right arrow: previous/next image (preview mode)
 */
export const useKeyboardHandler = (
  slideshow: SlideShowState,
  setSlideshow: React.Dispatch<React.SetStateAction<SlideShowState>>,
  navigate: (direction: 'next' | 'prev') => void,
  navigatePreview: (direction: 'next' | 'prev') => void,
  stopSlideshow: () => void,
  resetTimer?: () => void
) => {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      // check whether a dialog is open (TagEditDialog or TagManagerView)
      const target = e.target as Element;
      const isDialogOpen =
        target instanceof Element &&
        (target.closest('[data-dialog="tag-edit"]') ||
          target.closest('[data-dialog="tag-manager"]') ||
          target.closest('[data-dialog-content="tag-edit"]') ||
          target.closest('[data-dialog-content="tag-manager"]'));

      // if a dialog is open, skip all keyboard handling entirely (let the dialog handle it)
      if (isDialogOpen) {
        // only handle ESC to close the dialog (the dialog handles this itself; nothing needed here)
        return;
      }

      if (slideshow.isActive) {
        // keyboard controls during playback
        if (slideshow.isPaused) {
          // check whether the focus is in an input (the tag input in the pause UI)
          const isInInput =
            target instanceof Element &&
            (target.tagName === "INPUT" || target.closest("input"));

          // when focused on an input, only handle ESC (to exit slideshow)
          if (isInInput) {
            if (e.key === "Escape") {
              e.preventDefault();
              stopSlideshow();
            }
            return;
          }

          // while paused, only allow Space (resume) and ESC (exit)
          switch (e.key) {
            case " ":
              e.preventDefault();
              setSlideshow((prev) => ({ ...prev, isPaused: false }));
              resetTimer?.();
              break;
            case "Escape":
              e.preventDefault();
              stopSlideshow();
              break;
          }
          return;
        }

        // normal playback: keyboard controls
        switch (e.key) {
          case "ArrowRight":
            navigate("next");
            break;
          case "ArrowLeft":
            navigate("prev");
            break;
          case " ":
            e.preventDefault();
            setSlideshow((prev) => ({ ...prev, isPaused: !prev.isPaused }));
            resetTimer?.();
            break;
          case "Escape":
            e.preventDefault();
            stopSlideshow();
            break;
          case "ArrowUp":
            setSlideshow((prev) => ({
              ...prev,
              zoom: Math.min(prev.zoom + 0.5, 5),
            }));
            resetTimer?.();
            break;
          case "ArrowDown":
            setSlideshow((prev) => ({
              ...prev,
              zoom: Math.max(prev.zoom - 0.5, 0.5),
            }));
            resetTimer?.();
            break;
          case "0":
            setSlideshow((prev) => ({ ...prev, zoom: 1 }));
            resetTimer?.();
            break;
        }
      } else {
        // keyboard controls outside slideshow mode
        // if a dialog is open, don't handle arrow keys
        if (!isDialogOpen) {
          switch (e.key) {
            case "ArrowRight":
              e.preventDefault();
              navigatePreview("next");
              break;
            case "ArrowLeft":
              e.preventDefault();
              navigatePreview("prev");
              break;
          }
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [
    slideshow.isActive,
    slideshow.isPaused,
    navigate,
    navigatePreview,
    stopSlideshow,
    resetTimer,
  ]);
};

