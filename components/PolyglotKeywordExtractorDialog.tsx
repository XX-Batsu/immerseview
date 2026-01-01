import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { PolyglotKeywordExtractor } from './PolyglotKeywordExtractor';

interface PolyglotKeywordExtractorDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Polyglot keyword-extractor popup component.
 * Displays the keyword-extraction feature in fullscreen mode.
 */
export const PolyglotKeywordExtractorDialog: React.FC<PolyglotKeywordExtractorDialogProps> = ({
  isOpen,
  onClose,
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
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center"
      style={{ zIndex: 2000 }}
      data-dialog="polyglot-keyword-extractor"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        // if the click is on the backdrop, stop propagation
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
    >
      <div
        data-dialog-content="polyglot-keyword-extractor"
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full h-full flex flex-col"
        style={{ zIndex: 2001, position: "relative" }}
        onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
          e.stopPropagation();
        }}
        onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
          // stop propagation of all keyboard events to avoid triggering the parent's keyboard handler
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
        {}
        <div className="flex items-center justify-between p-4 border-b border-gray-800 shrink-0">
          <h2 className="text-xl font-bold text-gray-200">關鍵字抽取器</h2>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
            className="text-gray-400 hover:text-gray-200 transition-colors p-1 rounded hover:bg-gray-800"
            title="關閉"
          >
            <X size={20} />
          </button>
        </div>

        {}
        <div className="flex-1 overflow-hidden">
          <PolyglotKeywordExtractor />
        </div>
      </div>
    </div>
  );
};

