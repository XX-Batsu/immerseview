import React from "react";
import { X } from "lucide-react";

/**
 * Props for DeleteTagConfirmDialog.
 */
interface DeleteTagConfirmDialogProps {
  /** Whether to show the dialog. */
  isOpen: boolean;
  /** Tag name. */
  tag: string;
  /** Close the dialog and return a result. */
  onResult: (result: "all" | "local" | "cancel") => void;
  /** Simplified mode — confirm/cancel only, used by the tag-manager window. */
  isSimpleMode?: boolean;
}

/**
 * Delete-tag confirmation dialog.
 * Offers "all" and "local" options, or simplified mode (confirm/cancel only).
 */
export const DeleteTagConfirmDialog: React.FC<DeleteTagConfirmDialogProps> = ({
  isOpen,
  tag,
  onResult,
  isSimpleMode = false,
}) => {
  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center"
      style={{ zIndex: 2000 }}
      data-dialog="delete-tag-confirm"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          onResult("cancel");
        }
      }}
      onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
        }
      }}
    >
      <div
        data-dialog-content="delete-tag-confirm"
        className="bg-gray-900 border border-gray-800 rounded-lg shadow-2xl w-full max-w-md p-6"
        style={{ zIndex: 2001, position: "relative" }}
        onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
        onMouseDown={(e: React.MouseEvent<HTMLDivElement>) => {
          e.stopPropagation();
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-200">刪除標籤</h2>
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
            確定要刪除標籤{" "}
            <span className="font-semibold text-blue-400">"{tag}"</span> 嗎？
          </p>

          {!isSimpleMode && (
            <div className="bg-gray-800 border border-gray-700 rounded p-3 space-y-2">
              <p className="text-sm text-gray-400">
                <span className="font-semibold text-red-400">全部：</span>
                將從
                global、該目錄以及所有已匯入目錄中刪除此標籤，並清除任何可能額外存儲的標籤暫存、臨時記憶。
              </p>
              <p className="text-sm text-gray-400">
                <span className="font-semibold text-green-400">本地：</span>
                只從該目錄下刪除此標籤，不影響 global 和其他目錄。
              </p>
            </div>
          )}

          <div className="flex gap-2 justify-end">
            <button
              onClick={() => onResult("cancel")}
              className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded transition-colors"
            >
              取消
            </button>
            {isSimpleMode ? (
              <button
                onClick={() => onResult("all")}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded transition-colors"
              >
                確認
              </button>
            ) : (
              <>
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
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
