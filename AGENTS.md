# AGENTS.md — Autonomous Agent Build & Maintenance Guide

This file is the **single source of truth** for AI coding agents working on the **OLED ↔ LCD Display Simulator** Figma plugin (`color-correction-figma-plugin`). Reading this file gives you everything required to build, test, modify, and verify the project safely without breaking Figma's runtime sandbox or color-science invariants.

---

## 1. Project Snapshot & Academic Thesis Context

- **Thesis Foundation:** Developed for the undergraduate Informatics thesis (*Skripsi*):
  - **Title:** *"Analisis Efektivitas Plugin Simulasi Warna OLED untuk Layar LCD pada Figma (Studi Kasus: @labkompunsika)"*
  - **Author:** Brandon Haniif Lastomo (NPM `2310631170128`), Program Studi S1 Informatika, Fakultas Ilmu Komputer, Universitas Singaperbangsa Karawang (UNSIKA), 2026 (Advisor: Garno, M.Kom.).
  - **Case Study:** Graphic designers managing Instagram social media designs (`@labkompunsika`) on standard LCD monitors while targeting audiences viewing content predominantly on OLED smartphones.
  - **SDLC Methodology:** **Prototype Model** (6 stages: *Requirements Gathering and Analysis* → *Quick Design* → *Build Prototype* [legacy `dist/`] → *User Evaluation* → *Refining Prototype* [current OKLab/OKLCH + 3-POV CIELAB] → *Engineer Product*).
  - **Three Effectiveness Evaluation Pillars:**
    1. **Black Box Testing** (functional validation + usability issue severity classification: *Low*, *Medium*, *High* per Lorincz et al., 2026).
    2. **CIELAB Euclidean Color Distance ($\Delta E^*$)** ($\Delta L^* = L^*_1 - L^*_2$, $\Delta C^* = C^*_1 - C^*_2$, $\Delta E^* = \sqrt{(\Delta L^*)^2 + (\Delta a^*)^2 + (\Delta b^*)^2}$, perceptual threshold $\Delta E^* > 1$ per Dugonik et al., 2025).
    3. **System Usability Scale (SUS)** (10-item Likert 1–5 survey across 5 LCD-based graphic designers at Fasilkom UNSIKA / `@labkompunsika`).
  - **Thesis Scope Constraint:** Targets **static design elements** (shapes and text) in Figma; excludes animations and video fills (enforced in code by skipping `VIDEO` paints with a `figma.notify()` warning).
- **What it is technically:** A Figma & FigJam plugin (`manifest.json`, `documentAccess: "dynamic-page"`) implementing a Dual-Thread Sandbox–Iframe MVC separation (`code.ts` = Model & Controller in Figma's main sandbox; `ui.html` = View in an iframe) that perceptually simulates how UI colors chosen on a standard sRGB WLED LCD appear on a wide-gamut high-contrast OLED screen (**OLED View**: LCD → OLED), and conversely how OLED-tuned designs wash out or shift on a standard LCD (**LCD View**: OLED → LCD).
- **Tech stack:** TypeScript `^5.9.3`, `@figma/plugin-typings` `^1.123.0`, Vanilla HTML/CSS/JS UI (`ui.html`), zero runtime npm dependencies, zero bundler, and a zero-dependency Node `vm` regression test runner (`tests/color-math.test.js`).
- **Folder map (each folder also has a local `CONTEXT.md`):**
  - `./` ([CONTEXT.md](./CONTEXT.md)) — Active plugin manifest, single-file TypeScript source (`code.ts`), compiled Figma entry (`code.js`), inline UI (`ui.html`), and project description ([README.md](./README.md)).
  - `./tests/` ([tests/CONTEXT.md](./tests/CONTEXT.md)) — Node `vm` regression suite (`tests/color-math.test.js`) testing compiled `code.js` against a mock Figma API.
  - `./evaluation/` ([evaluation/CONTEXT.md](./evaluation/CONTEXT.md)) — Thesis evaluation instruments: Black Box test scenarios, 5-respondent SUS questionnaire/tabulation template ([evaluation/BLACKBOX_AND_SUS.md](./evaluation/BLACKBOX_AND_SUS.md)), and automated CIELAB $\Delta E^*$ report generator ([evaluation/extract-cielab-report.js](./evaluation/extract-cielab-report.js)).
  - `./dist/` ([dist/CONTEXT.md](./dist/CONTEXT.md)) — **Legacy/inactive** multi-file CommonJS artifacts from the initial *Build Prototype* iteration. Do **not** edit or point `manifest.json` here.

---

## 2. Build, Test, & Verification Commands

### Standard Commands
```bash
npm run build         # Runs tsc: compiles ./code.ts -> ./code.js
npm test              # Runs node tests/color-math.test.js against compiled ./code.js
npm run eval:report   # Generates CIELAB ΔE*, ΔC*, ΔL* benchmark & @labkompunsika palette tables
```

### Windows PowerShell ExecutionPolicy Fallback (Direct `node` Invocation)
On Windows PowerShell 5.1, `.ps1` shims (`npm.ps1`, `npx.ps1`) may be blocked by system `ExecutionPolicy`, and `&&` is not valid syntax in PowerShell 5.1. Invoke `tsc` and tests directly via `node`:

```powershell
node ./node_modules/typescript/bin/tsc
if ($LASTEXITCODE -eq 0) { node tests/color-math.test.js }
```

> **CRITICAL RULE:** `tests/color-math.test.js` loads and executes the compiled `./code.js` (NOT `code.ts`). **Always recompile `code.ts` → `code.js` before running tests**, and always commit/keep `code.js` in sync with `code.ts`.

### Post-Edit Integrity Check (Run After Every Change)
Verify that:
1. `tsc` exits with `0`.
2. `code.js` contains **no** CommonJS `Object.defineProperty(exports` or `require(` calls.
3. `ui.html`'s inline `<script>` parses without syntax errors and `manifest.json` is valid JSON.
4. `node tests/color-math.test.js` passes all assertions.

One-command verification (PowerShell-safe):
```powershell
node ./node_modules/typescript/bin/tsc; if ($LASTEXITCODE -eq 0) { node -e "const fs=require('fs'), vm=require('vm'); JSON.parse(fs.readFileSync('manifest.json','utf8')); const code=fs.readFileSync('code.js','utf8'); if (/Object\.defineProperty\(exports|require\(/.test(code)) throw new Error('CommonJS leaked into code.js'); const html=fs.readFileSync('ui.html','utf8'); const m=html.match(/<script>([\s\S]*?)<\/script>/); if (!m) throw new Error('Missing inline script in ui.html'); new vm.Script(m[1]); console.log('Integrity check OK');"; if ($LASTEXITCODE -eq 0) { node tests/color-math.test.js } }
```

---

## 3. Hard Architectural Constraints (Do Not Violate)

1. **No `import` or `export` in `code.ts`:**
   - There is **no bundler** (no Webpack/esbuild/Vite). `tsconfig.json` compiles `code.ts` directly to `./code.js` (`target: "ES2017"`).
   - Adding even `export {}` or `export function ...` causes TypeScript to emit `Object.defineProperty(exports, "__esModule", { value: true })`, which immediately crashes Figma's QuickJS plugin sandbox (`ReferenceError: exports is not defined`).
   - Keep all sandbox logic and color math in `code.ts` as top-level declarations; `tests/color-math.test.js` accesses them directly on the `vm` global context.
2. **All UI assets inline in `ui.html`:**
   - Figma loads `ui.html` into `__html__` and renders it inside a sandboxed `data:` / `null`-origin `<iframe>`.
   - External local `<link rel="stylesheet" href="...">` or `<script src="...">` files **will fail to load** in Figma. Keep all CSS and JS inline inside `ui.html`.
   - Preserve Figma light/dark theme compatibility via CSS variables (`--figma-color-bg`, `--figma-color-text`, etc., enabled by `themeColors: true` in `figma.showUI`).
3. **`documentAccess: "dynamic-page"` Compatibility (`manifest.json`):**
   - In Figma's `dynamic-page` mode, direct synchronous setters like `node.fillStyleId = id` can throw at runtime in newer Figma versions (requiring `setFillStyleIdAsync`). Always use `restoreStyleIdSafely()` in `code.ts`, which attempts synchronous assignment (working in mocks/older APIs) and falls back to `setFillStyleIdAsync` / `setStrokeStyleIdAsync`.
4. **Iframe Clipboard Restrictions (`copyHex` in `ui.html`):**
   - `navigator.clipboard.writeText()` frequently rejects inside Figma's sandboxed iframe. Keep the `fallbackCopyText()` `<textarea>` + `document.execCommand("copy")` fallback and only display `"Copied ..."` when one of the two paths succeeds.

---

## 4. Color Science & Quantitative Evaluation Invariants

The color engine in `code.ts` separates **perceptual appearance transformation** from **colorimetric difference reporting**:

### A. Appearance Engine (`OKLab / OKLCH`)
- Pipeline: `sRGB (0..255)` → IEC 61966-2-1 `Linear RGB (0..1)` → `OKLab (L, a, b)` → `OKLCH (L, C, h)` → display lightness/hue/chroma transform → cusp-aware binary-search gamut mapping (`oklabToSrgbGamutMapped`, `maxSrgbChroma`, memoized `findHueCusp`) → `sRGB`.
- Display profiles (`LCD_STANDARD` vs `OLED_STANDARD`) actively drive lightness contrast/black-crush (`applyOledLightness`), LCD backlight bleed/flattening (`applyLcdLightness`), and gamut chroma scaling (`gamutVolume`: `100` vs `125`). Do not leave unused dead fields on `DisplayProfile`.
- **Mandatory Mathematical Invariants (tested in `tests/color-math.test.js`):**
  1. **`C¹` Smooth Continuity Near White & Gray (`smoothstep`):** Never reintroduce abrupt branches like `if (C0 < 0.002)` or unguarded `if (L0 > 0.72)` lightness drops. Warm/cool off-whites like `#FEFCFB` must remain clean (`CIELAB ΔE* < 1.5`) via `chromaGate = smoothstep(0.004, 0.065, C0)` and `highlightProtect = 1 - smoothstep(0.91, 0.95, L0)`.
  2. **Pure Achromatic Neutrals (`R === G === B`):** Grayscale colors (`#F3F3F3`, `#C8C8C8`, `#7A7A7A`, `#343434`, `#121212`) must exit with zero chroma (`CIELAB C2* < 0.1`) and strictly monotonic shadow compression (`ΔL*` increases as `L*` gets darker).
  3. **Moderated 6-Zone Hue Attractors (No Overfitting / Clipping):**
     - **Zone 1 (Red-Orange, `29.25°–58°`, gain `0.46`):** `#FF5722` deepens to vibrant red-orange (`#FF3600`, `G > 20`, `C2* > C1*`) — must **never** clip `G` to `0` (`#FF0003`/`#FF0004`).
     - **Zone 5 (Blue-Violet, `277.5°–314°`, gain `0.42`):** Lower bound `277.5°` protects X-Rite ColorChecker blues (`#383E96` at `275.3°`, `#4F5BA5` at `274.4°`) so their CIELAB hue shift stays `< 8°`, while electric blue-violet (`#5B23FF` at `281°`) shifts warmer/richer violet (`#7900F1`) on OLED and cooler blue (`#394CE8`) on LCD.
     - **Zones 2, 3, 4, 6 (`Amber`, `Yellow-Green`, `Sky-Blue/Cyan`, `Pink-Rose`) & `pastelBoost`:** Keep moderated gains so pastels (`#FFD6CC`) enrich gently (`0.3 < ΔE* < 6.0`) without artificial neon blow-out.
  4. **Anchored Primaries & Identity at `strength = 0`:** `#FF0000`, `#00FF00`, `#0000FF`, `#FFFF00`, `#000000`, `#FFFFFF` must map to themselves in `simulateOLEDAppearance(color, 1.0)`. `strength = 0` must return exact input RGB in both modes.

### B. Evaluation Metrics (`CIE 1976 L*a*b*`, D65, 2° Observer)
- Implemented in `srgbToCielab()` (`Xn = 0.95047, Yn = 1.0, Zn = 1.08883`, `epsilon = 216/24389`, `kappa = 24389/27`) and `computeCielabDifference(orig, sim)`.
- **Sign Convention (Thesis Methodology — Keep Exact):**
  - `L1, a1, b1` = original; `L2, a2, b2` = simulated.
  - `deltaL = L1 - L2` (positive `ΔL*` means simulated color is darker than original).
  - `deltaC = C1 - C2` (negative `ΔC*` means simulated color is more saturated/higher chroma than original).
  - `deltaE = Math.hypot(deltaL, a1 - a2, b1 - b2)`.
- UI impact badge thresholds in `ui.html`:
  - `ΔE* <= 1.0` → `Imperceptible (≤1)` (`.impact-low`)
  - `1.0 < ΔE* <= 5.0` → `Perceptible Shift` (`.impact-medium`)
  - `ΔE* > 5.0` → `High OLED Shift` (`.impact-high`)

---

## 5. Non-Destructive State, `pluginData` Keys, & Supported Node Types

When In-Place simulation mutates canvas paints, data loss across page switches, plugin reloads, or crashes is prevented via `setPluginData`:

| Target | `pluginData` Key | Value & Purpose |
| :--- | :--- | :--- |
| `SceneNode` | `oledSimOriginal` | JSON of `SavedNodePaints` (`{ fills?, strokes?, fillStyleId?, strokeStyleId?, mixedTextSegments? }`) |
| `SceneNode` | `oledSimActive` | `"1"` while node holds simulated paints; `""` (deleted) once restored |
| `SceneNode` | `oledSimPreview` | `"1"` on clones created by **Duplicate Preview** (and all descendants). Excluded from In-Place simulation and restoration so clones are never double-simulated or reverted |
| `PageNode` | `oledSimPageBg` | JSON of original `figma.currentPage.backgrounds` (`Paint[]`); `""` once restored |

- **Supported Paints:** `SOLID` and `GRADIENT_LINEAR | GRADIENT_RADIAL | GRADIENT_ANGULAR | GRADIENT_DIAMOND` (each stop RGB transformed, alpha preserved).
- **Mixed-Fill `TEXT` Nodes:** When `node.type === "TEXT"` and `node.fills === figma.mixed`, segments are read via `node.getStyledTextSegments(["fills"])` and written/restored via `node.setRangeFills(start, end, paints)`.
- **Unsupported `VIDEO` Paints:** Skipped untouched in `transformPaintArray`, counted in `skippedVideos`, and reported via `figma.notify("Skipped N video/animated fill(s) — simulation targets static shapes and text.")`.

---

## 6. UI ↔ Sandbox Message Protocol

### UI → Sandbox (`parent.postMessage({ pluginMessage }, "*")`)
- `{ type: "init" }` — Queries persisted active state and current selection on UI load.
- `{ type: "toggle-simulation", mode, scope, strength }` — Activates In-Place simulation or restores original paints/styles.
- `{ type: "change-mode", mode }` — Switches `"oled"` ↔ `"lcd"` (re-applies from saved originals if active).
- `{ type: "update-strength", strength }` — Updates strength (`0..1.5`, i.e., `0%–150%`), live-updating active canvas from saved originals and refreshing selection comparison.
- `{ type: "change-scope", scope }` — Switches `"page"` ↔ `"selection"` (restores active simulation first if active).
- `{ type: "duplicate-preview", mode, strength }` — Temporarily restores originals if active, clones selection side-by-side (`[OLED Preview] ...` / `[LCD Preview] ...`, Auto-Layout-safe), stamps `oledSimPreview = "1"`, and re-applies active state to originals.
- `{ type: "simulate-color", hex, strength }` — Evaluates an arbitrary `#RRGGBB` string for the Quick Hex Tester.

### Sandbox → UI (`figma.ui.postMessage(...)`)
- `init-state` (`{ isActive, mode, scope, strength, selectionCount }`)
- `simulation-activated` (`{ mode, scope, strength, colorCount }`)
- `simulation-deactivated`
- `simulation-error` (`{ message }`)
- `mode-changed` (`{ mode, colorCount }`)
- `strength-updated` (`{ strength, colorCount }`)
- `preview-duplicated` (`{ mode, cloneCount, colorCount }`)
- `selection-changed` (`{ data }` from `computeColorComparison`)
- `selection-cleared` (`{ hasSelection }`)
- `color-simulated` (`{ data }` from `computeColorComparison`)
