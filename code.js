"use strict";
/**
 * OLED Display Simulator - Main Figma Plugin Sandbox Code
 * Perceptual OKLab/OKLCH appearance simulation between LCD and OLED displays.
 * Kept in a single file without module exports for direct Figma sandbox compatibility.
 */
const LCD_STANDARD = {
    name: "Standard LCD",
    gamma: 2.2,
    blackLuminance: 0.3,
    whiteLuminance: 300,
    contrastRatio: 1000,
    colorGamut: "sRGB",
    gamutVolume: 100,
};
const OLED_STANDARD = {
    name: "OLED Display",
    gamma: 2.4,
    blackLuminance: 0.0001,
    whiteLuminance: 800,
    contrastRatio: 8000000,
    colorGamut: "DCI-P3",
    gamutVolume: 125,
};
function clamp01(value) {
    return Math.max(0, Math.min(1, value));
}
function sRGBToLinear(value) {
    const normalized = clamp01(value / 255);
    if (normalized <= 0.04045) {
        return normalized / 12.92;
    }
    return Math.pow((normalized + 0.055) / 1.055, 2.4);
}
function linearToSRGB(value) {
    const clamped = clamp01(value);
    if (clamped <= 0.0031308) {
        return Math.round(clamped * 12.92 * 255);
    }
    return Math.round((1.055 * Math.pow(clamped, 1 / 2.4) - 0.055) * 255);
}
function srgbToOklab(color) {
    const r = sRGBToLinear(color.r);
    const g = sRGBToLinear(color.g);
    const b = sRGBToLinear(color.b);
    const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
    const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
    const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
    const lRoot = Math.cbrt(l);
    const mRoot = Math.cbrt(m);
    const sRoot = Math.cbrt(s);
    return [
        0.2104542553 * lRoot + 0.793617785 * mRoot - 0.0040720468 * sRoot,
        1.9779984951 * lRoot - 2.428592205 * mRoot + 0.4505937099 * sRoot,
        0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.808675766 * sRoot,
    ];
}
function oklabToLinearSrgb(L, a, b) {
    const lRoot = L + 0.3963377774 * a + 0.2158037573 * b;
    const mRoot = L - 0.1055613458 * a - 0.0638541728 * b;
    const sRoot = L - 0.0894841775 * a - 1.291485548 * b;
    const l = lRoot * lRoot * lRoot;
    const m = mRoot * mRoot * mRoot;
    const s = sRoot * sRoot * sRoot;
    return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
}
function isInSrgbGamut(r, g, b, eps = 1e-4) {
    return (r >= -eps &&
        r <= 1 + eps &&
        g >= -eps &&
        g <= 1 + eps &&
        b >= -eps &&
        b <= 1 + eps);
}
function maxSrgbChroma(L, hueDeg) {
    const rad = (hueDeg * Math.PI) / 180;
    const cosH = Math.cos(rad);
    const sinH = Math.sin(rad);
    let lo = 0;
    let hi = 0.5;
    for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        const [r, g, b] = oklabToLinearSrgb(L, mid * cosH, mid * sinH);
        if (isInSrgbGamut(r, g, b)) {
            lo = mid;
        }
        else {
            hi = mid;
        }
    }
    return lo;
}
const hueCuspCache = new Map();
function findHueCusp(hueDeg) {
    const key = Math.round((((hueDeg % 360) + 360) % 360) * 2) / 2;
    const cached = hueCuspCache.get(key);
    if (cached) {
        return cached;
    }
    let bestL = 0.5;
    let bestC = 0;
    for (let L = 0.25; L <= 0.96; L += 0.01) {
        const c = maxSrgbChroma(L, key);
        if (c > bestC) {
            bestC = c;
            bestL = L;
        }
    }
    const start = Math.max(0.2, bestL - 0.012);
    const end = Math.min(0.98, bestL + 0.012);
    for (let L = start; L <= end; L += 0.0005) {
        const c = maxSrgbChroma(L, key);
        if (c > bestC) {
            bestC = c;
            bestL = L;
        }
    }
    const result = { L: bestL, C: bestC };
    hueCuspCache.set(key, result);
    return result;
}
function oklabToSrgbGamutMapped(L, a, b) {
    const [r, g, bl] = oklabToLinearSrgb(L, a, b);
    if (isInSrgbGamut(r, g, bl)) {
        return {
            r: linearToSRGB(r),
            g: linearToSRGB(g),
            b: linearToSRGB(bl),
        };
    }
    const C = Math.hypot(a, b);
    const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    const maxC = maxSrgbChroma(L, hue);
    const scale = maxC / (C || 1);
    const [fr, fg, fb] = oklabToLinearSrgb(L, a * scale, b * scale);
    return {
        r: linearToSRGB(fr),
        g: linearToSRGB(fg),
        b: linearToSRGB(fb),
    };
}
function angleDiff(a, b) {
    return ((a - b + 540) % 360) - 180;
}
function hueGaussian(hue, center, sigma) {
    const d = angleDiff(hue, center);
    return Math.exp(-(d * d) / (2 * sigma * sigma));
}
function applyOledLightness(L, vividWeight, strength) {
    // Preserve near-cusp saturated primaries while deepening shadows (black crush) on neutrals & dark surfaces
    const satDamp = clamp01(1 - Math.pow(vividWeight, 1.8));
    const shadowMask = Math.max(0, 1 - L / 0.55);
    const blackCrush = -0.07 * shadowMask * (L > 0.001 ? clamp01(L / 0.14) : 0);
    const midContrast = -0.025 * Math.sin(Math.PI * clamp01(L)) * (1 - L);
    return clamp01(L + (blackCrush + midContrast) * satDamp * strength);
}
function applyLcdLightness(L, strength) {
    // Model LCD backlight bleed in linear light plus flatter midtone contrast
    const linL = L * L * L;
    const bleedLin = 0.003 * Math.min(1.5, Math.max(0, strength));
    const liftedL = Math.cbrt(clamp01(linL + bleedLin * (1 - linL)));
    const flatten = -0.03 * (L - 0.45) * Math.min(1.5, Math.max(0, strength));
    return clamp01(liftedL + flatten);
}
/**
 * Simulate how a color picked on an LCD appears on an OLED display (perceptual compensation).
 */
function simulateOLEDAppearance(color, strength = 1.0) {
    const s = Math.max(0, Math.min(1.5, strength));
    if (s <= 0) {
        return { r: color.r, g: color.g, b: color.b };
    }
    const maxRGB = Math.max(color.r, color.g, color.b);
    const minRGB = Math.min(color.r, color.g, color.b);
    const hsvSat = maxRGB === 0 ? 0 : (maxRGB - minRGB) / maxRGB;
    const [L0, a0, b0] = srgbToOklab(color);
    const C0 = Math.hypot(a0, b0);
    const vividWeight = clamp01((C0 / 0.22) * (0.4 + 0.6 * hsvSat));
    let LNew = applyOledLightness(L0, vividWeight, s);
    if (C0 < 0.002) {
        return oklabToSrgbGamutMapped(LNew, 0, 0);
    }
    const h0 = ((Math.atan2(b0, a0) * 180) / Math.PI + 360) % 360;
    const cWeight = clamp01(C0 / 0.08);
    // 1. Red-Orange (29.25°..58°): pull toward pure OLED Red (29.0°)
    const dFromRed = angleDiff(h0, 29.25);
    const wRed = dFromRed > 0 ? hueGaussian(h0, 37, 13) : 0;
    const shiftRed = -angleDiff(h0, 29.0) * 0.99 * wRed;
    // 2. Amber / Warm Gold (56°..104°): deepens warm gold toward orange-amber
    const dFromGold = angleDiff(h0, 56.0);
    const dToYellow = angleDiff(104.0, h0);
    const wAmber = dFromGold > 0 && dToYellow > 0 ? hueGaussian(h0, 74, 13) : 0;
    const shiftAmber = -dFromGold * 0.45 * wAmber;
    // 3. Yellow-Green / Lime (112°..142.5°): strips yellow phosphor cast toward pure emerald green
    const dToEmerald = angleDiff(142.5, h0);
    const dFromYellow = angleDiff(h0, 112.0);
    const wGreen = dToEmerald > 0 && dFromYellow > 0 ? hueGaussian(h0, 130, 11) : 0;
    const shiftGreen = dToEmerald * 0.72 * wGreen;
    // 4. Sky-Blue / Cyan-Aqua (190°..248°): crisp azure/cyan separation
    const dToAzure = angleDiff(248.0, h0);
    const wCyan = dToAzure > 0 ? hueGaussian(h0, 224, 18) : 0;
    const shiftCyan = Math.min(10, dToAzure * 0.3) * wCyan;
    // 5. Blue-Violet (267.5°..314°): red subpixel pops on OLED -> pulls toward purple-violet
    const dFromPureBlue = angleDiff(h0, 267.5);
    const dToPurple = angleDiff(314.0, h0);
    const wViolet = dFromPureBlue > 0 && dToPurple > 0 ? hueGaussian(h0, 285, 16) : 0;
    const shiftViolet = dToPurple * 0.85 * wViolet;
    // 6. Pink-Rose / Magenta-Red (332°..15°): pulls soft LCD rose toward crimson-pink
    const dToRose = angleDiff(15.0, h0);
    const dFromMagenta = angleDiff(h0, 332.0);
    const wRose = dToRose > 0 && dFromMagenta > 0 ? hueGaussian(h0, 3.0, 14) : 0;
    const shiftRose = dToRose * 0.65 * wRose;
    const totalHueShift = (shiftRed +
        shiftAmber +
        shiftGreen +
        shiftCyan +
        shiftViolet +
        shiftRose) *
        cWeight *
        s;
    const hNew = (h0 + totalHueShift + 360) % 360;
    const maxC0 = Math.max(0.04, maxSrgbChroma(L0, h0));
    const relC_srgb = clamp01(C0 / maxC0);
    const newCusp = findHueCusp(hNew);
    const hueMoveFrac = clamp01(Math.abs(totalHueShift) / 6.0);
    const vividRamp = clamp01((vividWeight - 0.35) / 0.45);
    // Pull lightness downward toward deeper primary cusps only for genuinely vivid shifted hues
    if (newCusp.L < LNew && vividRamp > 0) {
        const cuspTrack = vividRamp * hueMoveFrac * clamp01(s);
        LNew = LNew + (newCusp.L - LNew) * cuspTrack;
    }
    if (L0 > 0.72 && vividWeight < 0.45) {
        LNew = clamp01(LNew - 0.025 * (1 - vividWeight) * clamp01(s));
    }
    // 7. Dark tinted surfaces (L < 0.30) keep subtle tint crisp against black crush; pastels gain vibrancy
    const darkTintBoost = L0 < 0.3 ? 1 + 0.16 * (1 - L0 / 0.3) : 1;
    const pastelBoost = 1 + 0.42 * (1 - 0.72 * vividWeight) * s;
    const vividCuspTarget = relC_srgb * newCusp.C * vividRamp * hueMoveFrac * clamp01(s);
    const CTarget = Math.max(C0 * pastelBoost * darkTintBoost, vividCuspTarget);
    const rad = (hNew * Math.PI) / 180;
    return oklabToSrgbGamutMapped(LNew, CTarget * Math.cos(rad), CTarget * Math.sin(rad));
}
/**
 * Simulate how an OLED design color actually looks on a standard LCD display.
 */
function simulateLCDAppearance(color, strength = 1.0) {
    const s = Math.max(0, Math.min(1.5, strength));
    if (s <= 0) {
        return { r: color.r, g: color.g, b: color.b };
    }
    const [L0, a0, b0] = srgbToOklab(color);
    const C0 = Math.hypot(a0, b0);
    const LNew = applyLcdLightness(L0, s);
    if (C0 < 0.002) {
        return oklabToSrgbGamutMapped(LNew, 0, 0);
    }
    const h0 = ((Math.atan2(b0, a0) * 180) / Math.PI + 360) % 360;
    const cWeight = clamp01(C0 / 0.08);
    // Inverse chromatic drift: weak LCD red shifts orange warmer & pulls violet toward blue;
    // yellow-green phosphor shifts emerald warmer; rose washes cooler/paler
    const shiftRedWarm = 11.0 * hueGaussian(h0, 34, 18);
    const shiftVioletBlue = -26.0 * hueGaussian(h0, 290, 24);
    const shiftGreenYellow = -12.0 * hueGaussian(h0, 142, 18);
    const shiftRosePale = -8.0 * hueGaussian(h0, 6, 16);
    const dH = (shiftRedWarm + shiftVioletBlue + shiftGreenYellow + shiftRosePale) *
        cWeight *
        s;
    const hNew = (h0 + dH + 360) % 360;
    const desat = 1 - 0.24 * (0.6 + 0.4 * cWeight) * Math.min(1.2, s);
    const CNew = Math.max(0, C0 * desat);
    const rad = (hNew * Math.PI) / 180;
    return oklabToSrgbGamutMapped(LNew, CNew * Math.cos(rad), CNew * Math.sin(rad));
}
function simulateByMode(color, mode, strength) {
    return mode === "oled"
        ? simulateOLEDAppearance(color, strength)
        : simulateLCDAppearance(color, strength);
}
function rgbToHex(rgb) {
    const toHex = (n) => {
        const hex = Math.round(Math.max(0, Math.min(255, n)))
            .toString(16)
            .toUpperCase();
        return hex.length === 1 ? "0" + hex : hex;
    };
    return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}
function hexToRgb(hex) {
    const cleaned = hex.trim();
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(cleaned);
    return result
        ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16),
        }
        : null;
}
function calculateLightness(rgb) {
    const r = sRGBToLinear(rgb.r);
    const g = sRGBToLinear(rgb.g);
    const b = sRGBToLinear(rgb.b);
    const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (Y <= 0.008856) {
        return 903.3 * Y;
    }
    return 116 * Math.pow(Y, 1 / 3) - 16;
}
function figmaColorToRgb(color) {
    return {
        r: Math.round(color.r * 255),
        g: Math.round(color.g * 255),
        b: Math.round(color.b * 255),
    };
}
function rgbToFigmaColor(rgb) {
    return {
        r: rgb.r / 255,
        g: rgb.g / 255,
        b: rgb.b / 255,
    };
}
function computeColorComparison(originalRGB, strength) {
    const oledSimulated = simulateOLEDAppearance(originalRGB, strength);
    const lcdSimulated = simulateLCDAppearance(originalRGB, strength);
    const lightness = calculateLightness(originalRGB);
    const oledLightness = calculateLightness(oledSimulated);
    const lcdLightness = calculateLightness(lcdSimulated);
    // Measure perceptual Euclidean shift in OKLab (scaled roughly to 0-100) for impact badge
    const [L0, a0, b0] = srgbToOklab(originalRGB);
    const [L1, a1, b1] = srgbToOklab(oledSimulated);
    const deltaE = Math.hypot(L1 - L0, a1 - a0, b1 - b0) * 100;
    return {
        original: originalRGB,
        originalHex: rgbToHex(originalRGB),
        oledSimulated,
        oledHex: rgbToHex(oledSimulated),
        lcdSimulated,
        lcdHex: rgbToHex(lcdSimulated),
        lightness,
        oledLightness,
        lcdLightness,
        lightnessChange: oledLightness - lightness,
        lcdLightnessChange: lcdLightness - lightness,
        perceptualDelta: deltaE,
    };
}
// ============================================================================
// FIGMA PLUGIN SANDBOX LOGIC
// ============================================================================
figma.showUI(__html__, {
    width: 440,
    height: 760,
    themeColors: true,
});
let isSimulationActive = false;
let simulationMode = "oled";
let simulationScope = "page";
let simulationStrength = 1.0;
const originalNodePaints = new Map();
const previewCloneIds = new Set();
let originalPageBackgrounds = null;
function isPreviewCloneNode(node) {
    if (previewCloneIds.has(node.id))
        return true;
    if ("getPluginData" in node && typeof node.getPluginData === "function") {
        return node.getPluginData("oledSimPreview") === "1";
    }
    return false;
}
function markAsPreviewClone(node) {
    previewCloneIds.add(node.id);
    if ("setPluginData" in node && typeof node.setPluginData === "function") {
        node.setPluginData("oledSimPreview", "1");
    }
    if ("findAll" in node) {
        for (const desc of node.findAll(() => true)) {
            previewCloneIds.add(desc.id);
            if ("setPluginData" in desc && typeof desc.setPluginData === "function") {
                desc.setPluginData("oledSimPreview", "1");
            }
        }
    }
}
function clonePaint(paint) {
    if (paint.type === "SOLID") {
        return Object.assign(Object.assign({}, paint), { color: Object.assign({}, paint.color) });
    }
    if (paint.type === "GRADIENT_LINEAR" ||
        paint.type === "GRADIENT_RADIAL" ||
        paint.type === "GRADIENT_ANGULAR" ||
        paint.type === "GRADIENT_DIAMOND") {
        return Object.assign(Object.assign({}, paint), { gradientStops: paint.gradientStops.map((stop) => ({
                position: stop.position,
                color: Object.assign({}, stop.color),
            })) });
    }
    return Object.assign({}, paint);
}
function transformPaintArray(paints, mode, strength) {
    let count = 0;
    const nextPaints = paints.map((paint) => {
        if (paint.type === "SOLID") {
            const simulated = simulateByMode(figmaColorToRgb(paint.color), mode, strength);
            count++;
            return Object.assign(Object.assign({}, paint), { color: rgbToFigmaColor(simulated) });
        }
        if (paint.type === "GRADIENT_LINEAR" ||
            paint.type === "GRADIENT_RADIAL" ||
            paint.type === "GRADIENT_ANGULAR" ||
            paint.type === "GRADIENT_DIAMOND") {
            const nextStops = paint.gradientStops.map((stop) => {
                const simulated = simulateByMode(figmaColorToRgb(stop.color), mode, strength);
                count++;
                return {
                    position: stop.position,
                    color: Object.assign(Object.assign({}, rgbToFigmaColor(simulated)), { a: stop.color.a }),
                };
            });
            return Object.assign(Object.assign({}, paint), { gradientStops: nextStops });
        }
        return paint;
    });
    return { paints: nextPaints, count };
}
function collectTargetNodes(scope) {
    if (scope === "page") {
        return figma.currentPage.findAll((node) => "fills" in node || "strokes" in node);
    }
    const seen = new Set();
    const collected = [];
    const addIfPaintable = (node) => {
        if (!seen.has(node.id) && ("fills" in node || "strokes" in node)) {
            seen.add(node.id);
            collected.push(node);
        }
    };
    for (const selected of figma.currentPage.selection) {
        addIfPaintable(selected);
        if ("findAll" in selected) {
            const descendants = selected.findAll((node) => "fills" in node || "strokes" in node);
            for (const desc of descendants) {
                addIfPaintable(desc);
            }
        }
    }
    return collected;
}
function applySimulationToNodes(nodes, mode, strength, saveOriginals) {
    let processedCount = 0;
    for (const node of nodes) {
        const savedEntry = saveOriginals
            ? originalNodePaints.get(node.id) || {}
            : undefined;
        if ("fills" in node && Array.isArray(node.fills)) {
            let baseFills = node.fills;
            if (saveOriginals) {
                if (savedEntry.fills) {
                    baseFills = savedEntry.fills;
                }
                else {
                    savedEntry.fills = baseFills.map(clonePaint);
                }
            }
            const { paints, count } = transformPaintArray(baseFills, mode, strength);
            if (count > 0) {
                node.fills = paints;
                processedCount += count;
            }
        }
        if ("strokes" in node && Array.isArray(node.strokes)) {
            let baseStrokes = node.strokes;
            if (saveOriginals) {
                if (savedEntry.strokes) {
                    baseStrokes = savedEntry.strokes;
                }
                else {
                    savedEntry.strokes = baseStrokes.map(clonePaint);
                }
            }
            const { paints, count } = transformPaintArray(baseStrokes, mode, strength);
            if (count > 0) {
                node.strokes = paints;
                processedCount += count;
            }
        }
        if (saveOriginals &&
            savedEntry &&
            (savedEntry.fills || savedEntry.strokes)) {
            originalNodePaints.set(node.id, savedEntry);
        }
    }
    return processedCount;
}
function applySimulation(mode, scope, strength) {
    const nodes = collectTargetNodes(scope).filter((n) => !isPreviewCloneNode(n));
    let processedCount = applySimulationToNodes(nodes, mode, strength, true);
    if (scope === "page" && Array.isArray(figma.currentPage.backgrounds)) {
        const baseBgs = originalPageBackgrounds ||
            figma.currentPage.backgrounds.map(clonePaint);
        if (!originalPageBackgrounds) {
            originalPageBackgrounds = baseBgs.map(clonePaint);
        }
        const { paints, count } = transformPaintArray(baseBgs, mode, strength);
        if (count > 0) {
            figma.currentPage.backgrounds = paints;
            processedCount += count;
        }
    }
    return processedCount;
}
function restoreOriginalColors() {
    if (originalNodePaints.size > 0) {
        const allNodes = figma.currentPage.findAll((node) => originalNodePaints.has(node.id));
        for (const node of allNodes) {
            const saved = originalNodePaints.get(node.id);
            if (!saved)
                continue;
            if (saved.fills && "fills" in node && Array.isArray(node.fills)) {
                node.fills = saved.fills.map(clonePaint);
            }
            if (saved.strokes && "strokes" in node && Array.isArray(node.strokes)) {
                node.strokes = saved.strokes.map(clonePaint);
            }
        }
        originalNodePaints.clear();
    }
    if (originalPageBackgrounds) {
        figma.currentPage.backgrounds = originalPageBackgrounds.map(clonePaint);
        originalPageBackgrounds = null;
    }
}
function duplicatePreviewSelection(mode, strength) {
    const selection = figma.currentPage.selection;
    if (selection.length === 0) {
        return { cloneCount: 0, colorCount: 0 };
    }
    const createdClones = [];
    let totalColors = 0;
    // Compute rightmost X across selected items for clean side-by-side offset
    let maxRightX = -Infinity;
    for (const node of selection) {
        const bounds = node.absoluteBoundingBox;
        if (bounds) {
            maxRightX = Math.max(maxRightX, bounds.x + bounds.width);
        }
        else if ("x" in node && "width" in node) {
            maxRightX = Math.max(maxRightX, node.x + node.width);
        }
    }
    let runningOffset = 0;
    for (const node of selection) {
        const cloned = node.clone();
        const label = mode === "oled" ? "OLED Preview" : "LCD Preview";
        cloned.name = `[${label}] ${node.name}`;
        const origParent = node.parent;
        const isAutoLayoutParent = origParent !== null &&
            "layoutMode" in origParent &&
            origParent.layoutMode !== "NONE";
        const origBounds = node.absoluteBoundingBox;
        if (isAutoLayoutParent && origBounds) {
            // Place on currentPage next to original so Auto Layout containers aren't mutated
            figma.currentPage.appendChild(cloned);
            cloned.x = maxRightX + 40 + runningOffset;
            cloned.y = origBounds.y;
            runningOffset += origBounds.width + 24;
        }
        else if (origParent === figma.currentPage && origBounds) {
            cloned.x = maxRightX + 40 + runningOffset;
            cloned.y = node.y;
            runningOffset += origBounds.width + 24;
        }
        else if ("x" in node && "width" in node) {
            cloned.x = node.x + node.width + 40 + runningOffset;
            cloned.y = node.y;
            runningOffset += node.width + 24;
        }
        const targets = [];
        if ("fills" in cloned || "strokes" in cloned) {
            targets.push(cloned);
        }
        if ("findAll" in cloned) {
            const descendants = cloned.findAll((n) => "fills" in n || "strokes" in n);
            for (const d of descendants) {
                targets.push(d);
            }
        }
        totalColors += applySimulationToNodes(targets, mode, strength, false);
        markAsPreviewClone(cloned);
        createdClones.push(cloned);
    }
    if (createdClones.length > 0) {
        figma.currentPage.selection = createdClones;
        figma.viewport.scrollAndZoomIntoView(createdClones);
    }
    return { cloneCount: createdClones.length, colorCount: totalColors };
}
function extractPrimaryColorFromPaints(paints) {
    if (!Array.isArray(paints) || paints.length === 0) {
        return null;
    }
    for (const paint of paints) {
        if (paint.visible === false)
            continue;
        if (paint.type === "SOLID") {
            return figmaColorToRgb(paint.color);
        }
        if ((paint.type === "GRADIENT_LINEAR" ||
            paint.type === "GRADIENT_RADIAL" ||
            paint.type === "GRADIENT_ANGULAR" ||
            paint.type === "GRADIENT_DIAMOND") &&
            paint.gradientStops.length > 0) {
            return figmaColorToRgb(paint.gradientStops[0].color);
        }
    }
    return null;
}
function getSelectedColorInfo(strength) {
    const selection = figma.currentPage.selection;
    if (selection.length !== 1) {
        return null;
    }
    const node = selection[0];
    const saved = isSimulationActive
        ? originalNodePaints.get(node.id)
        : undefined;
    let color = null;
    if (saved && saved.fills) {
        color = extractPrimaryColorFromPaints(saved.fills);
    }
    else if ("fills" in node) {
        color = extractPrimaryColorFromPaints(node.fills);
    }
    if (!color) {
        if (saved && saved.strokes) {
            color = extractPrimaryColorFromPaints(saved.strokes);
        }
        else if ("strokes" in node) {
            color = extractPrimaryColorFromPaints(node.strokes);
        }
    }
    if (!color) {
        return null;
    }
    return computeColorComparison(color, strength);
}
function sendSelectionUpdate() {
    const colorInfo = getSelectedColorInfo(simulationStrength);
    if (colorInfo) {
        figma.ui.postMessage({
            type: "selection-changed",
            data: colorInfo,
        });
    }
    else {
        figma.ui.postMessage({
            type: "selection-cleared",
            hasSelection: figma.currentPage.selection.length > 0,
        });
    }
}
figma.on("selectionchange", () => {
    sendSelectionUpdate();
});
figma.ui.onmessage = (msg) => {
    switch (msg.type) {
        case "init":
            figma.ui.postMessage({
                type: "init-state",
                isActive: isSimulationActive,
                mode: simulationMode,
                scope: simulationScope,
                strength: simulationStrength,
                selectionCount: figma.currentPage.selection.length,
            });
            sendSelectionUpdate();
            break;
        case "toggle-simulation": {
            if (!isSimulationActive) {
                simulationMode = msg.mode || simulationMode;
                simulationScope = msg.scope || simulationScope;
                if (typeof msg.strength === "number") {
                    simulationStrength = msg.strength;
                }
                if (simulationScope === "selection" &&
                    figma.currentPage.selection.length === 0) {
                    figma.notify("Select at least one frame or layer first, or switch scope to Entire Page.", { error: true });
                    figma.ui.postMessage({
                        type: "simulation-error",
                        message: "Select at least one object for Selection scope.",
                    });
                    break;
                }
                isSimulationActive = true;
                const count = applySimulation(simulationMode, simulationScope, simulationStrength);
                figma.ui.postMessage({
                    type: "simulation-activated",
                    mode: simulationMode,
                    scope: simulationScope,
                    strength: simulationStrength,
                    colorCount: count,
                });
                figma.notify(`${simulationMode.toUpperCase()} simulation active (${count} colors, ${Math.round(simulationStrength * 100)}%)`);
                sendSelectionUpdate();
            }
            else {
                isSimulationActive = false;
                restoreOriginalColors();
                figma.ui.postMessage({
                    type: "simulation-deactivated",
                });
                figma.notify("Original colors restored");
                sendSelectionUpdate();
            }
            break;
        }
        case "change-mode":
            simulationMode = msg.mode || simulationMode;
            if (isSimulationActive) {
                const count = applySimulation(simulationMode, simulationScope, simulationStrength);
                figma.ui.postMessage({
                    type: "mode-changed",
                    mode: simulationMode,
                    colorCount: count,
                });
                figma.notify(`Switched to ${simulationMode.toUpperCase()} View (${count} colors)`);
            }
            break;
        case "update-strength":
            if (typeof msg.strength === "number") {
                simulationStrength = Math.max(0, Math.min(1.5, msg.strength));
                if (isSimulationActive) {
                    const count = applySimulation(simulationMode, simulationScope, simulationStrength);
                    figma.ui.postMessage({
                        type: "strength-updated",
                        strength: simulationStrength,
                        colorCount: count,
                    });
                }
                sendSelectionUpdate();
            }
            break;
        case "change-scope":
            if (msg.scope === "selection" || msg.scope === "page") {
                const wasActive = isSimulationActive;
                if (wasActive) {
                    restoreOriginalColors();
                    isSimulationActive = false;
                    figma.ui.postMessage({
                        type: "simulation-deactivated",
                    });
                }
                simulationScope = msg.scope;
            }
            break;
        case "duplicate-preview": {
            const mode = msg.mode || simulationMode;
            const strength = typeof msg.strength === "number"
                ? Math.max(0, Math.min(1.5, msg.strength))
                : simulationStrength;
            if (figma.currentPage.selection.length === 0) {
                figma.notify("Select at least one frame or layer to duplicate.", {
                    error: true,
                });
                figma.ui.postMessage({
                    type: "simulation-error",
                    message: "Select at least one frame or layer to duplicate.",
                });
                break;
            }
            // If in-place simulation is currently mutating selected nodes, temporarily restore originals
            // before cloning so the duplicate doesn't get double-simulated, and re-apply to original selection.
            const previousSelection = [...figma.currentPage.selection];
            const wasActive = isSimulationActive;
            if (wasActive) {
                restoreOriginalColors();
            }
            const { cloneCount, colorCount } = duplicatePreviewSelection(mode, strength);
            if (wasActive) {
                const createdSelection = [...figma.currentPage.selection];
                figma.currentPage.selection = previousSelection;
                applySimulation(simulationMode, simulationScope, simulationStrength);
                figma.currentPage.selection = createdSelection;
            }
            figma.ui.postMessage({
                type: "preview-duplicated",
                mode,
                cloneCount,
                colorCount,
            });
            figma.notify(`Created ${cloneCount} ${mode.toUpperCase()} preview clone(s) (${colorCount} colors)`);
            break;
        }
        case "simulate-color": {
            const rgb = hexToRgb(msg.hex || "");
            const strength = typeof msg.strength === "number"
                ? Math.max(0, Math.min(1.5, msg.strength))
                : simulationStrength;
            if (rgb) {
                figma.ui.postMessage({
                    type: "color-simulated",
                    data: computeColorComparison(rgb, strength),
                });
            }
            break;
        }
    }
};
figma.on("close", () => {
    if (isSimulationActive) {
        restoreOriginalColors();
    }
});
