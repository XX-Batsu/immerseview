import React from "react";
import { SlideshowDialog } from "./SlideshowDialog";

/**
 * Props for SlideshowDeleteTagDialog.
 */
interface SlideshowDeleteTagDialogProps {
  /** Whether to show the dialog. */
  isOpen: boolean;
  /** Tag name. */
  tag: string;
  /** Close the dialog and return a result. */
  onResult: (result: "all" | "local" | "cancel") => void;
}

/**
 * Delete-tag confirmation dialog for slideshow mode.
 * Built on SlideshowDialog so it appears above the fullscreen slideshow.
 */
export const SlideshowDeleteTagDialog: React.FC<
  SlideshowDeleteTagDialogProps
> = ({ isOpen, tag, onResult }) => {
  return (
    <SlideshowDialog
      isOpen={isOpen}
      title="刪除標籤"
      onClose={() => onResult("cancel")}
    >
      <div className="space-y-4">
        <p className="text-gray-300">
          確定要刪除標籤{" "}
          <span className="font-semibold text-blue-400">"{tag}"</span> 嗎？
        </p>

        <div className="bg-gray-800 border border-gray-700 rounded p-3 space-y-2">
          <p className="text-sm text-gray-400">
            <span className="font-semibold text-red-400">全部：</span>
            將從 global、該目錄以及所有已匯入目錄中刪除此標籤，並清除任何可能額外存儲的標籤暫存、臨時記憶。
          </p>
          <p className="text-sm text-gray-400">
            <span className="font-semibold text-green-400">本地：</span>
            只從該目錄下刪除此標籤，不影響 global 和其他目錄。
          </p>
        </div>

        <div className="flex gap-2 justify-end">
          <button
            onClick={() => onResult("cancel")}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded transition-colors"
          >
            取消
          </button>
          <button
            onClick={() => onResult("local")}
            className="px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded transition-colors"
          >
            本地
          </button>
          <button
            onClick={() => onResult("all")}
            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded transition-colors"
          >
            全部
          </button>
        </div>
      </div>
    </SlideshowDialog>
  );
};

