# Third-Party Licenses

ImmerseView depends on and ships with the following third-party components.
This document lists their SPDX license identifiers, upstream project URLs,
and, where relevant, the licenses of their bundled transitive dependencies.

Version numbers reflect the `package.json` declared ranges at the time of
the initial public release (v0.0.2). Run `npm ls <package>` for the exact
resolved versions in any given install.

## Runtime dependencies

### React ecosystem

| Package | SPDX | Project |
|---|---|---|
| `react` ^19.2.0 | MIT | https://react.dev/ |
| `react-dom` ^19.2.0 | MIT | https://react.dev/ |
| `lucide-react` ^0.555.0 | ISC | https://lucide.dev/ |

### Japanese / Chinese / mixed tokenization

| Package | SPDX | Project |
|---|---|---|
| `kuromoji` ^0.1.2 | Apache-2.0 | https://github.com/takuyaa/kuromoji.js |
| `kuromoji.js` ^0.1.6 | Apache-2.0 | https://github.com/takuyaa/kuromoji.js |
| `wanakana` ^5.3.1 | MIT | https://wanakana.com/ |
| `moji` ^0.5.1 | MIT | https://github.com/koyopro/moji |
| `tiny-segmenter` ^0.2.0 | BSD-3-Clause | http://chasen.org/~taku/software/TinySegmenter/ |
| `nodejieba` ^3.5.2 | MIT | https://github.com/yanyiwu/nodejieba |
| `jieba-js` ^1.0.2 | MIT | https://github.com/qinwf/jieba-js |
| `mecab-async` ^0.1.2 | MIT | https://github.com/hecomi/node-mecab-async |
| `keyword-extractor` ^0.0.28 | GPL-2.0 (library) | https://github.com/michaeldelorenzo/keyword-extractor |

**Bundled native / transitive components worth calling out:**

- `nodejieba` bundles the C++ implementation **CppJieba** (MIT,
  https://github.com/yanyiwu/cppjieba) and its header-only utility library
  **limonp** (Apache-2.0, https://github.com/yanyiwu/limonp).
- `mecab-async` is a Node wrapper around the **MeCab** morphological
  analyzer (BSD-3-Clause / LGPL / GPL triple license; the BSD-3-Clause
  terms are relied upon here, https://taku910.github.io/mecab/).

`keyword-extractor` is GPL-2.0; because this project does not statically
link against it in a way that would trigger redistribution of modified
versions, and because it is consumed as a separate npm package at runtime,
its GPL terms apply to that package only and not to the ImmerseView source
tree as a whole.

### Language detection and search

| Package | SPDX | Project |
|---|---|---|
| `franc` ^6.2.0 | MIT | https://github.com/wooorm/franc |
| `languagedetect` ^2.0.0 | MIT | https://github.com/FGRibreau/node-language-detect |
| `fuse` ^0.12.1 | Apache-2.0 | https://github.com/mattbasta/fuse.js (historical fork) |

## Components shipped via build output (even though listed as devDependencies)

| Package | SPDX | Project |
|---|---|---|
| `tailwindcss` ^4.1.17 | MIT | https://tailwindcss.com/ |
| `@tailwindcss/postcss` ^4.1.17 | MIT | https://tailwindcss.com/ |
| `autoprefixer` ^10.4.22 | MIT | https://github.com/postcss/autoprefixer |
| `postcss` ^8.5.6 | MIT | https://postcss.org/ |

## Build-time-only tools (not shipped)

For completeness — these do not appear in the runtime bundle:

| Package | SPDX |
|---|---|
| `electron` ^28.0.0 | MIT (plus bundled Chromium BSD-style + Node.js MIT) |
| `electron-builder` ^24.8.0 | MIT |
| `vite` ^6.2.0 | MIT |
| `@vitejs/plugin-react` ^5.0.0 | MIT |
| `typescript` ~5.8.2 | Apache-2.0 |
| `cross-env` ^7.0.3 | MIT |
| `png2icons` ^2.0.1 | BSD-2-Clause |
| `@types/*` | MIT |

## Attribution

Full license text for each package lives in the `node_modules/<pkg>/LICENSE`
file installed alongside that dependency. This document is a summary to
satisfy attribution requirements; it is not a substitute for the original
LICENSE files, which must not be removed from installed copies.

If you believe a package is listed with the wrong license or is missing
from this document, please open an issue.
