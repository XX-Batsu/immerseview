# ImmerseView

> A desktop app for hierarchical image browsing and fullscreen slideshows, with per-folder tagging and polyglot keyword extraction built in.

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-2ea44f?logo=github&logoColor=white)](https://xx-batsu.github.io/immerseview/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Electron](https://img.shields.io/badge/Electron-28-47848f?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)](https://vite.dev/)
[![Platform](https://img.shields.io/badge/Platform-Windows-0078d4?logo=windows&logoColor=white)](#building)

Built with React 19 + TypeScript + Electron and designed for large, deeply nested image collections. Distributed primarily as a Windows portable executable; the renderer runs anywhere Vite does.

## Live Demo

**→ [xx-batsu.github.io/immerseview](https://xx-batsu.github.io/immerseview/)**

The renderer is deployed to GitHub Pages. It opens folders straight from your own machine through the [File System Access API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_Access_API) — no upload, no server, no telemetry; your images never leave the browser.

**Requires a Chromium-based browser** (Chrome, Edge, Arc, Opera). Firefox and Safari do not implement directory picking, so the import button will not work there.

What the demo covers, and what it doesn't:

| | Browser demo | Desktop app |
|---|---|---|
| Recursive browsing, slideshows, zoom | ✅ | ✅ |
| Per-folder tags in `.immerse_tags.json` | ✅ | ✅ |
| Known-tag list | `localStorage` | global tags file |
| Multi-folder import in one dialog | one at a time | ✅ |
| Folder deletion / move to trash | ❌ | ✅ |
| Tag equivalence groups | ❌ | ✅ |
| Session and window-bounds restore | ❌ | ✅ |

For the full feature set, build the Windows executable — see [Quick Start](#quick-start).

## Features

- **Recursive folder browsing** — automatic image detection, multiple root directories, drag-and-drop multi-select
- **Sequential / random-folder slideshows** — fullscreen playback, auto-advance, end-of-run countdown, zoom controls
- **Per-folder tags** — stored in a `.immerse_tags.json` sidecar file next to each folder, with autocomplete and fuzzy search
- **Tag equivalence groups** — declare multiple tags as synonyms with a canonical representative, reorder by drag-and-drop
- **Polyglot keyword extraction** — Japanese morphological analysis via kuromoji, Chinese segmentation via jieba, plus kana/romaji conversion
- **Context menus** — folder deletion (move to trash or permanent) and quick actions, available in both browsing and slideshow modes
- **Session persistence** — imported roots, folder selection, expanded state, sidebar width, and window bounds are restored on launch

## Quick Start

```bash
npm install
npm run dev                     # development (browser-based renderer)
npm run package:win:portable    # build the Windows portable executable
```

Build output goes to `dist-electron/`. Packaging on non-Windows hosts requires Wine — the bundled [`.devcontainer/`](./.devcontainer/) provides a ready-made Linux + Wine environment.

## Keyboard Shortcuts

| Context | Key | Action |
|---|---|---|
| Slideshow | `←` / `→` | Previous / next image |
| Slideshow | `Space` | Pause / resume |
| Slideshow | `Esc` | Exit slideshow |
| Slideshow | `↑` / `↓` / `0` | Zoom in / out / reset |
| Browsing | `←` / `→` or mouse wheel | Cycle images |

## Project Structure

```
immerseview/
├── App.tsx              # Root component wiring hooks and views
├── components/          # Dialogs and presentational components
├── hooks/               # State and behavior hooks
├── utils/               # Pure utility functions
├── services/            # File system and language services
├── electron/            # main / preload / node FS bridge
├── build/               # Icon generator and Windows packaging scripts
└── .devcontainer/       # Linux + Wine packaging environment
```

## Troubleshooting

`electron-builder` may hit I/O errors under WSL2 — see [TROUBLESHOOTING.md](./TROUBLESHOOTING.md).

## License

MIT License — see [LICENSE](./LICENSE).

Third-party component licenses are listed in [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md); upstream trademarks belong to their respective owners, see [NOTICE](./NOTICE).

Issues and PRs are welcome. For feature-level changes, please open an issue first to discuss scope.
