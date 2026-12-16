# `dist/` Directory Context (Legacy / Inactive)

## Status: Legacy Prototype Artifacts — Do Not Use
The files in `dist/` are **inactive build outputs from an early prototype** of the plugin, before the codebase was consolidated into the root single-file architecture (`../code.ts` → `../code.js`).

## Files in This Folder

| File | Historical Role & Why It Is Inactive |
| :--- | :--- |
| `code.js` | Early compiled CommonJS entry that called `require("./display-math")` and emitted `Object.defineProperty(exports, "__esModule", { value: true })`. Because the project does not use a JS bundler, Figma's plugin sandbox cannot resolve `require()` or `exports` at runtime. |
| `display-math.js` | Early first-generation per-channel linear RGB color math (`gammaRatio = 2.4 / 2.2`, unweighted `(R + G + B) / 3` saturation boost). Replaced by the OKLab/OKLCH perceptual appearance model and exact CIELAB (D65) evaluation in `../code.ts`. |

## Rules for Agents & Contributors
1. **Do NOT edit `dist/code.js` or `dist/display-math.js`** expecting changes to appear in Figma or in tests.
2. **Do NOT point `manifest.json` `"main"` to `dist/code.js`** unless a bundler (such as `esbuild`) is explicitly introduced and configured by the project owner.
3. Active compilation outputs directly to the repository root (`../code.ts` → `../code.js`) as configured in `../tsconfig.json` (`"outDir": "./"`) and `../manifest.json` (`"main": "code.js"`).
