import React from "react";
import { X } from "lucide-react";

/**
 * Props for DeleteFolderDialog.
 */
interface DeleteFolderDialogProps {
  /** Whether to show the dialog. */
  isOpen: boolean;
  /** Folder name. */
  folderName: string;
  /** Close the dialog and return a result. */
  onResult: (result: "directory" | "folder" | "permanent" | "cancel") => void;
}

/**
 * Delete-folder confirmation dialog.
 * Used by the directory-panel context menu's delete option.
 */
export const DeleteFolderDialog: React.FC<DeleteFolderDialogProps> = ({
  isOpen,
  folderName,
  onResult,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50"
      onClick={() => onResult("cancel")}
    >
      <div
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full max-w-md p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-200">刪除資料夾</h2>
          <button
            onClick={() => onResult("cancel")}
            className="text-gray-400 hover:text-gray-200 transition-colors p-1 rounded hover:bg-gray-800"
            title="關閉"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4">
          <p className="text-gray-300">
            確定要刪除資料夾{" "}
            <span className="font-semibold text-blue-400">"{folderName}"</span> 嗎？
          </p>

          <div className="bg-gray-800 border border-gray-700 rounded p-3 space-y-3">
            <div className="space-y-2">
              <button
                onClick={() => onResult("directory")}
                className="w-full text-left px-3 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded transition-colors"
              >
                <div className="font-semibold text-blue-400">1. 目錄</div>
                <div className="text-sm text-gray-400 mt-1">
                  從左邊目錄欄移除該項目，global 記錄檔內也移除
                </div>
              </button>

              <button
                onClick={() => onResult("folder")}
                className="w-full text-left px-3 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded transition-colors"
              >
                <div className="font-semibold text-yellow-400">2. 資料夾</div>
                <div className="text-sm text-gray-400 mt-1">
                  同第一項，並將硬碟上該目錄移至資源回收桶
                </div>
              </button>

              <button
                onClick={() => onResult("permanent")}
                className="w-full text-left px-3 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded transition-colors"
              >
                <div className="font-semibold text-red-400">3. 硬碟</div>
                <div className="text-sm text-gray-400 mt-1">
                  同第一項，並將該目錄從硬碟上永遠刪除
                </div>
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              onClick={() => onResult("cancel")}
              className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded transition-colors"
            >
              取消
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

