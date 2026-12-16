# OLED ↔ LCD Display Simulator (Figma Plugin)

A perceptual color-appearance simulator for **Figma** and **FigJam** that previews how UI and graphic design colors chosen on a standard sRGB WLED LCD monitor look on a wide-gamut, high-contrast OLED screen (**OLED View**), and conversely how OLED-designed palettes wash out or shift when viewed on a standard LCD (**LCD View**).

> **Academic Research Context (*Skripsi*)**
> - **Title:** *Analisis Efektivitas Plugin Simulasi Warna OLED untuk Layar LCD pada Figma (Studi Kasus: @labkompunsika)*
> - **Author:** Brandon Haniif Lastomo (`2310631170128`) — Program Studi S1 Informatika, Fakultas Ilmu Komputer, Universitas Singaperbangsa Karawang (UNSIKA), 2026.
> - **Methodology:** SDLC **Prototype Model** (*Requirements Gathering & Analysis → Quick Design → Build Prototype → User Evaluation → Refining Prototype → Engineer Product*).
> - **Evaluation Framework:** Functional **Black Box Testing**, **CIE 1976 $L^*a^*b^*$ Euclidean Color Distance ($\Delta E^*$)**, and **System Usability Scale (SUS)** with 5 LCD-based graphic designers from `@labkompunsika`.

---

## 1. Problem Statement & Motivation

UI/UX and graphic designers working on standard office or laptop LCDs (typically sRGB, ~1000:1 contrast, WLED backlight with elevated black floor and weaker red spectral purity) frequently experience unexpected visual shifts when their designs are viewed on OLED smartphones and laptops (DCI-P3 wide gamut, effectively infinite contrast, narrow-band self-emissive RGB primaries):

1. **Chromatic Dominance & Hue Drift:** Hybrid colors containing red—such as deep orange (`#FF5722`) or electric blue-violet (`#5B23FF`)—appear softer or bluer on WLED LCDs, but shift noticeably deeper and warmer toward red-orange (`#FF3600`) or vivid violet (`#7900F1`) on OLED panels.
2. **Chroma Expansion on Pastels & Midtones:** Colors that look muted on an LCD due to backlight bleed and narrower gamut gain higher chroma saturation on OLED.
3. **OLED Black Crush vs. LCD Backlight Bleed:** Near-black dark-mode surfaces (`#343434`, `#121212`) compress toward true black on OLED (`gamma ≈ 2.4`, `0.0001` nits black floor), whereas pure OLED blacks lift into dark gray on LCDs (`gamma ≈ 2.2`, `0.3` nits black floor).

Because an sRGB LCD monitor cannot physically emit DCI-P3 primaries or 800-nit highlights, this plugin performs **perceptual appearance compensation** inside sRGB so designers can visually anticipate cross-display shifts directly inside Figma and measure them quantitatively in **CIE 1976 $L^*a^*b^*$ (D65)**.

---

## 2. Color Science & Evaluation Methodology

### Perceptual Appearance Engine (`OKLab / OKLCH`)
All color transformations run in **OKLab / OKLCH** (`sRGB ↔ Linear RGB ↔ OKLab ↔ OKLCH`) parameterized by two physical display profiles:

| Parameter | `LCD_STANDARD` | `OLED_STANDARD` | Role in Model |
| :--- | :---: | :---: | :--- |
| **Gamma** | `2.2` | `2.4` | Shadow compression & midtone contrast slope |
| **Black Luminance** | `0.3` cd/m² | `0.0001` cd/m² | OLED black crush vs. LCD linear backlight bleed |
| **White Luminance** | `300` cd/m² | `800` cd/m² | Black-to-white luminance floor ratio |
| **Gamut Volume** | `100%` (sRGB) | `125%` (DCI-P3) | Perceptual chroma expansion / LCD desaturation |

Key algorithmic properties:
- **$C^1$-Continuous Smooth Gates (`smoothstep`):** Smooth chroma (`chromaGate`) and highlight (`highlightProtect`) transitions prevent step discontinuities on off-whites (`#FEFCFB` stays clean with $\Delta E^* < 1.5$) while keeping pure neutrals (`R = G = B`) strictly achromatic ($C^*_2 < 0.1$).
- **Moderated 6-Zone Gaussian Hue Attractors:** Models spectral primary differences across *Red–Orange*, *Amber/Gold*, *Yellow–Green*, *Sky-Blue/Cyan*, *Blue–Violet*, and *Pink–Rose* while protecting standard X-Rite ColorChecker blues (`#383E96`, `#4F5BA5` stay within $< 8^\circ$ CIELAB hue shift) and preventing channel clipping on vivid oranges (`#FF5722` retains $G > 0$).
- **Cusp-Aware sRGB Gamut Mapping:** Projects out-of-gamut `(L, C, h)` coordinates onto the exact sRGB gamut boundary via binary search (`maxSrgbChroma`, memoized `findHueCusp`) rather than hard per-channel RGB clipping.

### Quantitative Colorimetry (`CIE 1976 L*a*b*`, D65, 2° Observer)
The 3-POV Color Inspector evaluates every simulated color using IEC 61966-2-1 linearization and the D65 white reference ($X_n = 0.95047, Y_n = 1.00000, Z_n = 1.08883$):
- $\Delta L^* = L^*_1 - L^*_2$ *(Lightness difference)*
- $\Delta C^* = C^*_1 - C^*_2$ *(Chroma difference)*
- $\Delta E^*_{ab} = \sqrt{(\Delta L^*)^2 + (a^*_1 - a^*_2)^2 + (b^*_1 - b^*_2)^2}$ *(Total perceptual color difference)*

Impact classification follows standard CIE perceptibility thresholds:
- **Imperceptible ($\le 1$):** $\Delta E^*_{ab} \le 1.0$
- **Perceptible Shift:** $1.0 < \Delta E^*_{ab} \le 5.0$
- **High OLED Shift:** $\Delta E^*_{ab} > 5.0$

### Sample Benchmark Output (`Strength = 100%`)

| Patch / Role | Original HEX | OLED View | LCD View | $\Delta L^*$ | $\Delta C^*$ | $\Delta E^*_{ab}$ |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: |
| Electric Blue-Violet | `#5B23FF` | `#7900F1` | `#394CE8` | `+0.40` | `+2.26` | `9.03` |
| Deep Orange 500 | `#FF5722` | `#FF3600` | `#EC6A32` | `+4.07` | `-12.26` | `13.17` |
| ColorChecker 13 Blue | `#383E96` | `#32339A` | `#2F488C` | `+2.82` | `-9.87` | `10.74` |
| ColorChecker 08 Purplish Blue | `#4F5BA5` | `#4955AC` | `#49619B` | `+1.60` | `-8.10` | `8.45` |
| Warm Off-White | `#FEFCFB` | `#FEFCFB` | `#F9F7F6` | `+0.00` | `+0.00` | `0.00` |
| ColorChecker 19 White | `#F3F3F3` | `#F3F3F3` | `#EEEEEE` | `+0.00` | `+0.00` | `0.00` |
| ColorChecker 24 Dark Gray | `#343434` | `#292929` | `#373737` | `+5.12` | `+0.00` | `5.12` |
| Soft Pastel Peach | `#FFD6CC` | `#FFD2C8` | `#F6D4CA` | `+1.05` | `-1.56` | `1.93` |

---

## 3. Key Features

- **Bidirectional Simulation (`OLED View` & `LCD View`):** Preview either `LCD → OLED` vividness/contrast shifts or `OLED → LCD` wash-out/backlight bleed.
- **Adjustable Simulation Strength (`0%–150%`):** Interpolate smoothly from `0%` (identity) through `60%` (calibrated OLED) to `100%–150%` (vivid AMOLED).
- **Two Non-Destructive Canvas Workflows:**
  - **Duplicate Preview (100% Non-Destructive):** Clones selected frames or layers side-by-side (`[OLED Preview] ...` / `[LCD Preview] ...`, Auto-Layout aware) without touching original layers, Figma Color Styles, or Variables.
  - **In-Place Simulation (`Entire Page` or `Selection`) with Crash-Safe `pluginData` Backup:** Persists original `SOLID` paints, `GRADIENT_*` stops, `fillStyleId` / `strokeStyleId`, mixed-fill `TEXT` segments, and page backgrounds into Figma `pluginData`, automatically detecting and restoring originals even after a plugin reload.
- **3-POV Color Inspector & Quick Hex Tester:** Displays *Picked (As Is)*, *OLED View*, and *LCD View* swatches side-by-side with click-to-copy HEX codes, $L^*$, and CIELAB $\Delta E^* / \Delta C^* / \Delta L^*$ readouts, plus 1-click preset chips and a custom hex/color picker.
- **Adaptive Figma Theme UI:** Built with native Figma CSS variables (`themeColors: true`) for seamless Light and Dark mode support, plus graceful warnings when skipping unsupported `VIDEO` fills.

---

## 4. Getting Started

### Prerequisites
- **Node.js** (v18+ recommended)
- **Figma Desktop App** (for importing local development plugins)

### Install, Build, Test, & Generate Thesis Evaluation Tables
```bash
npm install
npm run build         # Compiles code.ts -> code.js
npm test              # Runs regression suite in tests/color-math.test.js
npm run eval:report   # Generates CIELAB ΔE*, ΔC*, ΔL* evaluation tables (or pass custom HEX args)
```

*(If Windows PowerShell blocks `npm.ps1`, run `node ./node_modules/typescript/bin/tsc`, `node tests/color-math.test.js`, and `node evaluation/extract-cielab-report.js`.)*

### Load in Figma Desktop
1. Open **Figma Desktop** and open any design file.
2. Go to **Menu → Plugins → Development → Import plugin from manifest...**
3. Select [`manifest.json`](./manifest.json) in this repository.
4. Run via **Plugins → Development → OLED Display Simulator**.

---

## 5. Repository Structure & Architecture

In alignment with the Figma Plugin Dual-Thread architecture (mapping MVC separation to Figma's security model), [`code.ts`](./code.ts) acts as the **Model & Controller** inside Figma's main sandbox thread, while [`ui.html`](./ui.html) acts as the **View** inside a sandboxed iframe communicating via `postMessage`.

- [`AGENTS.md`](./AGENTS.md) — Complete build, architecture, thesis context, and invariant guide for AI coding agents.
- [`CONTEXT.md`](./CONTEXT.md) — Root directory file responsibilities and boundaries.
- [`manifest.json`](./manifest.json) — Figma plugin manifest (`dynamic-page`, Figma & FigJam; replace placeholder `id` with official Figma Community ID prior to public publishing in the *Engineer Product* stage).
- [`code.ts`](./code.ts) / [`code.js`](./code.js) — Single-file TypeScript sandbox source and compiled JavaScript entry.
- [`ui.html`](./ui.html) — Inline HTML/CSS/JS plugin window (`440×760`).
- [`tests/`](./tests/CONTEXT.md) — Node `vm` regression suite (`tests/color-math.test.js`).
- [`evaluation/`](./evaluation/CONTEXT.md) — Thesis testing & evaluation instruments ([`BLACKBOX_AND_SUS.md`](./evaluation/BLACKBOX_AND_SUS.md) and [`extract-cielab-report.js`](./evaluation/extract-cielab-report.js)).
- [`dist/`](./dist/CONTEXT.md) — Legacy multi-file *Build Prototype* v1 artifacts (inactive, preserved for historical prototype comparison).
