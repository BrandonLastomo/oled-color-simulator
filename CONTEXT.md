# Root Directory Context (`./`)

## Purpose
The root directory holds the active Figma plugin configuration, the single-file TypeScript sandbox source (`code.ts`), its compiled JavaScript output (`code.js`), the self-contained plugin UI (`ui.html`), and top-level project/agent documentation.

## Files in This Folder

| File | Role | Edit Policy |
| :--- | :--- | :--- |
| `manifest.json` | Figma plugin manifest (`id: "oled-simulator-12345"`, `main: "code.js"`, `ui: "ui.html"`, `editorType: ["figma", "figjam"]`, `documentAccess: "dynamic-page"`). | Edit only when changing plugin metadata, permissions, or entry points. |
| `code.ts` | **Primary sandbox source file.** Contains the OKLab/OKLCH perceptual color engine, exact CIELAB (D65) color-difference functions, `pluginData` persistence, mixed-fill `TEXT` handling, `VIDEO` fill skip warnings, Duplicate Preview cloning, and `figma.ui.onmessage` handlers. | **Edit here** for any color math or Figma canvas behavior changes. Never use `import` or `export`. |
| `code.js` | **Generated output** compiled from `code.ts` by TypeScript (`tsc`, `outDir: "./"`). Loaded directly by Figma at runtime and by `tests/color-math.test.js` in Node `vm`. | **Do not hand-edit.** Always regenerate from `code.ts` via `npm run build` (or `node ./node_modules/typescript/bin/tsc`). |
| `ui.html` | **Self-contained plugin UI** (`440×760`, `themeColors: true`). Contains all CSS (`--figma-color-*` variables), 3-POV Color Inspector markup, Quick Hex Tester, mode/scope/strength controls, clipboard fallback, and `postMessage` bridge inline. | **Edit here** for UI layout, styling, inspector formatting, or client event logic. Keep all CSS/JS inline. |
| `tsconfig.json` | TypeScript compiler config targeting `ES2017` (`strict: true`, `include: ["code.ts"]`, `outDir: "./"`). | Keep `outDir: "./"` aligned with `manifest.json` (`"main": "code.js"`). |
| `package.json` / `package-lock.json` | Dev dependencies (`@figma/plugin-typings`, `typescript`) and npm scripts (`build`, `test`, `eval:report`). | Zero runtime dependencies are bundled into the plugin; keep dependencies dev-only unless introducing a bundler. |
| `AGENTS.md` | Comprehensive build, architecture, protocol, and invariant reference for AI coding agents. | Update whenever architectural constraints, message payloads, or color invariants change. |
| `README.md` | Human-facing project description, color-science methodology, benchmark table, and setup guide. | Update when user-facing features or benchmark metrics change. |

## Subfolders
- [`tests/`](./tests/CONTEXT.md) — Automated Node `vm` regression tests executing compiled `./code.js`.
- [`evaluation/`](./evaluation/CONTEXT.md) — Thesis evaluation instruments (Black Box test scenarios, 5-respondent SUS survey kit, and CIELAB $\Delta E^*$ report generator for `@labkompunsika` palettes).
- [`dist/`](./dist/CONTEXT.md) — Legacy multi-file CommonJS build artifacts from the initial *Build Prototype* v1 stage (inactive).
