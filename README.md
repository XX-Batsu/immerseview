# ImmerseView

> 階層式圖片瀏覽與幻燈片播放桌面應用，內建每資料夾標籤與多語關鍵字抽取。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Electron](https://img.shields.io/badge/Electron-28-47848f?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![Platform](https://img.shields.io/badge/Platform-Windows-0078d4?logo=windows&logoColor=white)](#建置)

以 React 19 + TypeScript + Electron 打造，專為大量巢狀圖片集合設計；主要以 Windows portable 執行檔發佈，渲染層任何 Vite 支援的環境皆可運行。

## 功能

- **遞迴資料夾瀏覽**：自動識別圖片、支援多根目錄匯入、拖曳多選
- **順序／隨機幻燈片**：全螢幕播放、自動翻頁、倒數提示、縮放控制
- **每資料夾標籤**：存放於 `.immerse_tags.json` 旁置檔，支援自動完成與模糊搜尋
- **等價標籤組**：宣告多個標籤為同義並設定代表標籤，拖曳重新排序
- **多語關鍵字抽取**：以 kuromoji 做日文形態分析、jieba 做中文斷詞，支援假名／羅馬字轉換
- **右鍵選單**：資料夾刪除、快速操作，播放與瀏覽模式均可用

## 快速開始

```bash
npm install
npm run dev                     # 開發（瀏覽器渲染）
npm run package:win:portable    # 打包 Windows 可攜版
```

打包產物會輸出至 `dist-electron/`。非 Windows 環境需 Wine，可使用專案內附的 [`.devcontainer/`](./.devcontainer/)。

## 鍵盤快捷鍵

| 情境 | 按鍵 | 動作 |
|---|---|---|
| 幻燈片 | `←` / `→` | 上／下一張 |
| 幻燈片 | `Space` | 暫停／繼續 |
| 幻燈片 | `Esc` | 離開播放 |
| 幻燈片 | `↑` / `↓` / `0` | 縮放／重置 |
| 瀏覽 | `←` / `→` 或 滾輪 | 切換圖片 |

## 專案結構

```
immerseview/
├── App.tsx              # 根元件，連接 hooks 與 views
├── components/          # 對話框與展示元件
├── hooks/               # 狀態與行為 hooks
├── utils/               # 純函式工具
├── services/            # 檔案系統與語言服務
├── electron/            # main / preload / node FS
├── build/               # 圖示產生器與 Windows 打包腳本
└── .devcontainer/       # Linux + Wine 打包環境
```

## 疑難排解

WSL2 環境下 `electron-builder` 可能遇到 I/O 錯誤，詳見 [TROUBLESHOOTING.md](./TROUBLESHOOTING.md)。

## 授權

MIT License — 詳見 [LICENSE](./LICENSE)。

第三方元件授權見 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)；上游專案商標歸各自持有者所有，詳見 [NOTICE](./NOTICE)。

歡迎 issue 與 PR。功能級別變更請先開 issue 討論範圍。
