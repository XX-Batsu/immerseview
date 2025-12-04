import React from "react";
import { SlideshowDialog } from "./SlideshowDialog";

/**
 * Props for SlideshowDeleteFolderDialog.
 */
interface SlideshowDeleteFolderDialogProps {
  /** Whether to show the dialog. */
  isOpen: boolean;
  /** Folder name. */
  folderName: string;
  /** Close the dialog and return a result. */
  onResult: (result: "trash" | "permanent" | "cancel") => void;
}

/**
 * Delete-folder confirmation dialog for slideshow mode.
 * Built on SlideshowDialog so it appears above the fullscreen slideshow.
 */
export const SlideshowDeleteFolderDialog: React.FC<
  SlideshowDeleteFolderDialogProps
> = ({ isOpen, folderName, onResult }) => {
  return (
    <SlideshowDialog
      isOpen={isOpen}
      title="刪除資料夾"
      onClose={() => onResult("cancel")}
    >
      <div className="space-y-4">
        <p className="text-gray-300">
          確定要刪除資料夾{" "}
          <span className="font-semibold text-blue-400">"{folderName}"</span> 嗎？
        </p>

        <div className="bg-gray-800 border border-gray-700 rounded p-3 space-y-2">
          <p className="text-sm text-gray-400">
            <span className="font-semibold text-yellow-400">資源回收桶：</span>
            將資料夾移至資源回收桶，之後可以從資源回收桶中恢復。
          </p>
          <p className="text-sm text-gray-400">
            <span className="font-semibold text-red-400">永久刪除：</span>
            永久刪除資料夾，無法恢復。請謹慎操作。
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
            onClick={() => onResult("trash")}
            className="px-4 py-2 bg-yellow-600 hover:bg-yellow-500 text-white rounded transition-colors"
          >
            資源回收桶
          </button>
          <button
            onClick={() => onResult("permanent")}
            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded transition-colors"
          >
            永久刪除
          </button>
        </div>
      </div>
    </SlideshowDialog>
  );
};

