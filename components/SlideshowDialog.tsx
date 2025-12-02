import React, { useEffect } from "react";
import { X } from "lucide-react";

/**
 * Props for SlideshowDialog.
 * A high-layer dialog element designed for slideshow mode.
 */
interface SlideshowDialogProps {
  /** Whether to show the dialog. */
  isOpen: boolean;
  /** Title. */
  title: string;
  /** Content. */
  children: React.ReactNode;
  /** Close the dialog. */
  onClose: () => void;
  /** Custom z-index (defaults to 10000 to ensure the dialog appears above the fullscreen slideshow). */
  zIndex?: number;
}

/**
 * Dialog component specialized for slideshow mode.
 * Uses a very high z-index so it appears above the fullscreen slideshow.
 */
export const SlideshowDialog: React.FC<SlideshowDialogProps> = ({
  isOpen,
  title,
  children,
  onClose,
  zIndex = 10000,
}) => {
  // handle ESC to close
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center"
      style={{ zIndex }}
      data-dialog="slideshow-dialog"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
    >
      <div
        data-dialog-content="slideshow-dialog"
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full max-w-md p-6"
        style={{ zIndex: zIndex + 1, position: "relative" }}
        onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
          e.stopPropagation();
        }}
        onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
          // stop propagation of all keyboard events to avoid triggering slideshow-mode keyboard controls
          if (
            e.key === "ArrowLeft" ||
            e.key === "ArrowRight" ||
            e.key === "ArrowUp" ||
            e.key === "ArrowDown" ||
            e.key === " " ||
            e.key === "Escape"
          ) {
            e.stopPropagation();
          }
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-200">{title}</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-200 transition-colors p-1 rounded hover:bg-gray-800"
            title="關閉"
          >
            <X size={20} />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
};
