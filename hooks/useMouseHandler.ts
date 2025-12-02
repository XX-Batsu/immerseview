import { useRef, useCallback, useEffect, type RefObject, type MouseEvent } from 'react';
import { SlideShowState } from '../types';

/**
 * Mouse-event handler hook.
 * Handles clicks and wheel events in slideshow mode.
 */
export const useMouseHandler = (
  slideshow: SlideShowState,
  setSlideshow: React.Dispatch<React.SetStateAction<SlideShowState>>,
  navigate: (direction: 'next' | 'prev') => void,
  navigatePreview: (direction: 'next' | 'prev') => void,
  previewAreaRef: RefObject<HTMLDivElement>,
  resetTimer?: () => void
) => {
  /** Wheel accumulator (used to control wheel sensitivity). */
  const scrollAccumulator = useRef<number>(0);

  /**
   * Handle mouse clicks in slideshow mode.
   * Left click: next image; right click: previous image.
   * When paused, clicking the image area resumes playback.
   * @param event - mouse event
   */
  const handleSlideshowMouse = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (!slideshow.isActive) return;

      // if paused, clicking the image area resumes (don't trigger a switch)
      if (slideshow.isPaused) {
        // check whether the click was on the image (and not on the control panel)
        const target = event.target as HTMLElement;
        if (target.tagName === 'IMG') {
          event.preventDefault();
          setSlideshow((prev) => ({ ...prev, isPaused: false }));
          // reset the timer
          resetTimer?.();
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
    [navigate, slideshow.isActive, slideshow.isPaused, resetTimer]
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
    [slideshow.isActive, slideshow.isPaused, navigate, navigatePreview, previewAreaRef]
  );

  // ========== Wheel-event listener ==========

  useEffect(() => {
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  return {
    handleSlideshowMouse,
  };
};

