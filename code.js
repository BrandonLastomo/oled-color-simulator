"use strict";
/**
 * OLED Display Simulator - Main Figma Plugin Sandbox Code
 * Perceptual OKLab/OKLCH appearance simulation between LCD and OLED displays,
 * evaluated with CIE 1976 L*a*b* (D65, 2° observer) color-difference metrics.
 * Kept in a single file without module exports for direct Figma sandbox compatibility.
 */
const LCD_STANDARD = {
    gamma: 2.2,
    blackLuminance: 0.3,
    whiteLuminance: 300,
    gamutVolume: 100,
};
const OLED_STANDARD = {
    gamma: 2.4,
    blackLuminance: 0.0001,
    whiteLuminance: 800,
    gamutVolume: 125,
};
function clamp01(value) {
    return Math.max(0, Math.min(1, value));
}
function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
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
/**
 * Convert sRGB (0-255) to CIE 1976 L*a*b* under D65 standard illuminant (2° observer).
 */
function srgbToCielab(rgb) {
    const r = sRGBToLinear(rgb.r);
    const g = sRGBToLinear(rgb.g);
    const b = sRGBToLinear(rgb.b);
    const X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b;
    const Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
    const Z = 0.0193339 * r + 0.119192 * g + 0.9503041 * b;
    const Xn = 0.95047;
    const Yn = 1.0;
    const Zn = 1.08883;
    const epsilon = 216 / 24389;
    const kappa = 24389 / 27;
    const f = (t) => t > epsilon ? Math.cbrt(t) : (kappa * t + 16) / 116;
    const fx = f(X / Xn);
    const fy = f(Y / Yn);
    const fz = f(Z / Zn);
    return {
        L: 116 * fy - 16,
        a: 500 * (fx - fy),
        b: 200 * (fy - fz),
    };
}
/**
 * Compute CIE 1976 L*a*b* color-difference metrics (ΔL*, ΔC*, ΔE*_ab) between original and simulated RGB.
 */
function computeCielabDifference(orig, sim) {
    const lab1 = srgbToCielab(orig);
    const lab2 = srgbToCielab(sim);
    const deltaL = lab1.L - lab2.L;
    const C1 = Math.hypot(lab1.a, lab1.b);
    const C2 = Math.hypot(lab2.a, lab2.b);
    const deltaC = C1 - C2;
    const deltaA = lab1.a - lab2.a;
    const deltaB = lab1.b - lab2.b;
    const deltaE = Math.hypot(deltaL, deltaA, deltaB);
    return {
        L1: lab1.L,
        a1: lab1.a,
        b1: lab1.b,
        L2: lab2.L,
        a2: lab2.a,
        b2: lab2.b,
        C1,
        C2,
        deltaL,
        deltaC,
        deltaE,
    };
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
    // Drive shadow compression & gamma contrast from OLED_STANDARD vs LCD_STANDARD profiles
    const gammaGain = (OLED_STANDARD.gamma - LCD_STANDARD.gamma) / LCD_STANDARD.gamma;
    const blackFloorDiff = LCD_STANDARD.blackLuminance / LCD_STANDARD.whiteLuminance -
        OLED_STANDARD.blackLuminance / OLED_STANDARD.whiteLuminance;
    const satDamp = clamp01(1 - Math.pow(vividWeight, 1.8));
    const highlightProtect = 1 - smoothstep(0.9, 0.96, L);
    const shadowMask = 1 - smoothstep(0.08, 0.58, L);
    const nearZeroRamp = smoothstep(0.0, 0.12, L);
    const blackCrush = -(0.55 * gammaGain + 12 * blackFloorDiff) * shadowMask * nearZeroRamp;
    const midContrast = -0.24 * gammaGain * Math.sin(Math.PI * clamp01(L)) * (1 - L);
    return clamp01(L + (blackCrush + midContrast) * satDamp * highlightProtect * strength);
}
function applyLcdLightness(L, strength) {
    // Model LCD backlight bleed and flatter gamma directly from LCD_STANDARD vs OLED_STANDARD
    const s = Math.min(1.5, Math.max(0, strength));
    const blackFloorDiff = LCD_STANDARD.blackLuminance / LCD_STANDARD.whiteLuminance -
        OLED_STANDARD.blackLuminance / OLED_STANDARD.whiteLuminance;
    const gammaFlatten = 1 - LCD_STANDARD.gamma / OLED_STANDARD.gamma;
    const linL = L * L * L;
    const bleedLin = 3.0 * blackFloorDiff * s;
    const liftedL = Math.cbrt(clamp01(linL + bleedLin * (1 - linL)));
    const flatten = -0.34 * gammaFlatten * (L - 0.45) * s;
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
    // Strictly achromatic grayscale fast path (R === G === B)
    if (color.r === color.g && color.g === color.b) {
        const [L0] = srgbToOklab(color);
        return oklabToSrgbGamutMapped(applyOledLightness(L0, 0, s), 0, 0);
    }
    const maxRGB = Math.max(color.r, color.g, color.b);
    const minRGB = Math.min(color.r, color.g, color.b);
    const hsvSat = maxRGB === 0 ? 0 : (maxRGB - minRGB) / maxRGB;
    const [L0, a0, b0] = srgbToOklab(color);
    const C0 = Math.hypot(a0, b0);
    const vividWeight = clamp01((C0 / 0.22) * (0.4 + 0.6 * hsvSat));
    let LNew = applyOledLightness(L0, vividWeight, s);
    if (C0 < 1e-6) {
        return oklabToSrgbGamutMapped(LNew, 0, 0);
    }
    const h0 = ((Math.atan2(b0, a0) * 180) / Math.PI + 360) % 360;
    // Smooth C¹ transitions eliminate the C0 = 0.002 step cliff and protect near-whites (#FEFCFB)
    const chromaGate = smoothstep(0.004, 0.065, C0);
    const highlightProtect = 1 - smoothstep(0.91, 0.95, L0);
    // 1. Red-Orange (29.25°..58°): moderated gain (~0.46) deepens orange-red without collapsing G to 0
    const dFromRed = angleDiff(h0, 29.25);
    const wRed = dFromRed > 0
        ? smoothstep(0, 3.0, dFromRed) * hueGaussian(h0, 37, 13)
        : 0;
    const shiftRed = -angleDiff(h0, 29.0) * 0.46 * wRed;
    // 2. Amber / Warm Gold (56°..104°): softened warm gold enrichment
    const dFromGold = angleDiff(h0, 56.0);
    const dToYellow = angleDiff(104.0, h0);
    const wAmber = dFromGold > 0 && dToYellow > 0
        ? smoothstep(0, 5.0, dFromGold) *
            smoothstep(0, 5.0, dToYellow) *
            hueGaussian(h0, 74, 13)
        : 0;
    const shiftAmber = -dFromGold * 0.27 * wAmber;
    // 3. Yellow-Green / Lime (112°..142.5°): moderated shift toward cleaner emerald green
    const dToEmerald = angleDiff(142.5, h0);
    const dFromYellow = angleDiff(h0, 112.0);
    const wGreen = dToEmerald > 0 && dFromYellow > 0
        ? smoothstep(0, 5.0, dToEmerald) *
            smoothstep(0, 5.0, dFromYellow) *
            hueGaussian(h0, 130, 11)
        : 0;
    const shiftGreen = dToEmerald * 0.43 * wGreen;
    // 4. Sky-Blue / Cyan-Aqua (190°..248°): subtle azure separation
    const dToAzure = angleDiff(248.0, h0);
    const wCyan = dToAzure > 0
        ? smoothstep(0, 6.0, dToAzure) * hueGaussian(h0, 224, 18)
        : 0;
    const shiftCyan = Math.min(6, dToAzure * 0.18) * wCyan;
    // 5. Blue-Violet (277.5°..314°): preserves ColorChecker blues (<277.5°) while warming electric blue-violet (#5B23FF)
    const dFromBlue = angleDiff(h0, 277.5);
    const dToPurple = angleDiff(314.0, h0);
    const wViolet = dFromBlue > 0 && dToPurple > 0
        ? smoothstep(0, 3.2, dFromBlue) *
            smoothstep(0, 5.0, dToPurple) *
            hueGaussian(h0, 286, 15)
        : 0;
    const shiftViolet = dToPurple * 0.42 * wViolet;
    // 6. Pink-Rose / Magenta-Red (332°..15°): moderated crimson-rose richness
    const dToRose = angleDiff(15.0, h0);
    const dFromMagenta = angleDiff(h0, 332.0);
    const wRose = dToRose > 0 && dFromMagenta > 0
        ? smoothstep(0, 4.0, dToRose) *
            smoothstep(0, 5.0, dFromMagenta) *
            hueGaussian(h0, 3.0, 14)
        : 0;
    const shiftRose = dToRose * 0.38 * wRose;
    const totalHueShift = (shiftRed +
        shiftAmber +
        shiftGreen +
        shiftCyan +
        shiftViolet +
        shiftRose) *
        chromaGate *
        s;
    const hNew = (h0 + totalHueShift + 360) % 360;
    const maxC0 = Math.max(0.04, maxSrgbChroma(L0, h0));
    const relC_srgb = clamp01(C0 / maxC0);
    const newCusp = findHueCusp(hNew);
    const hueMoveFrac = clamp01(Math.abs(totalHueShift) / 3.2);
    const vividRamp = clamp01((vividWeight - 0.35) / 0.45);
    // Pull lightness downward toward deeper primary cusps only for genuinely vivid shifted hues
    if (newCusp.L < LNew && vividRamp > 0) {
        const cuspTrack = vividRamp * hueMoveFrac * clamp01(s);
        LNew = LNew + (newCusp.L - LNew) * cuspTrack;
    }
    // Smooth pastel headroom easing (vanishes on near-whites L > 0.92 and near-neutrals C < 0.004)
    const pastelLightGate = smoothstep(0.7, 0.8, L0) *
        highlightProtect *
        chromaGate *
        clamp01(1 - vividWeight / 0.45);
    LNew = clamp01(LNew - 0.014 * pastelLightGate * clamp01(s));
    const gamutGain = (OLED_STANDARD.gamutVolume - LCD_STANDARD.gamutVolume) /
        LCD_STANDARD.gamutVolume;
    const darkTintMask = 1 - smoothstep(0.1, 0.32, L0);
    const darkTintBoost = 1 + 0.12 * darkTintMask * chromaGate * clamp01(s);
    const pastelBoost = 1 + gamutGain * 0.92 * chromaGate * (1 - 0.68 * vividWeight) * s;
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
    if (color.r === color.g && color.g === color.b) {
        const [L0] = srgbToOklab(color);
        return oklabToSrgbGamutMapped(applyLcdLightness(L0, s), 0, 0);
    }
    const [L0, a0, b0] = srgbToOklab(color);
    const C0 = Math.hypot(a0, b0);
    const LNew = applyLcdLightness(L0, s);
    if (C0 < 1e-6) {
        return oklabToSrgbGamutMapped(LNew, 0, 0);
    }
    const h0 = ((Math.atan2(b0, a0) * 180) / Math.PI + 360) % 360;
    const chromaGate = smoothstep(0.004, 0.065, C0);
    // Balanced inverse chromatic drift matching moderated OLED zones
    const shiftRedWarm = 6.0 * hueGaussian(h0, 34, 18);
    const shiftVioletBlue = -13.5 * hueGaussian(h0, 294, 20);
    const shiftGreenYellow = -7.0 * hueGaussian(h0, 142, 18);
    const shiftRosePale = -4.5 * hueGaussian(h0, 6, 16);
    const dH = (shiftRedWarm + shiftVioletBlue + shiftGreenYellow + shiftRosePale) *
        chromaGate *
        s;
    const hNew = (h0 + dH + 360) % 360;
    const gamutRatio = (OLED_STANDARD.gamutVolume - LCD_STANDARD.gamutVolume) /
        OLED_STANDARD.gamutVolume;
    const desat = 1 - gamutRatio * 0.9 * (0.5 + 0.5 * chromaGate) * Math.min(1.2, s);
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
    return srgbToCielab(rgb).L;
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
    const origLab = srgbToCielab(originalRGB);
    const oledLab = srgbToCielab(oledSimulated);
    const lcdLab = srgbToCielab(lcdSimulated);
    const oledDiff = computeCielabDifference(originalRGB, oledSimulated);
    return {
        original: originalRGB,
        originalHex: rgbToHex(originalRGB),
        oledSimulated,
        oledHex: rgbToHex(oledSimulated),
        lcdSimulated,
        lcdHex: rgbToHex(lcdSimulated),
        origLab,
        oledLab,
        lightness: origLab.L,
        oledLightness: oledLab.L,
        lcdLightness: lcdLab.L,
        lightnessChange: oledLab.L - origLab.L,
        lcdLightnessChange: lcdLab.L - origLab.L,
        cielabDeltaE: oledDiff.deltaE,
        cielabDeltaC: oledDiff.deltaC,
        cielabDeltaL: oledDiff.deltaL,
        perceptualDelta: oledDiff.deltaE,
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
const PLUGIN_KEY_ORIGINAL = "oledSimOriginal";
const PLUGIN_KEY_ACTIVE = "oledSimActive";
const PLUGIN_KEY_PAGE_BG = "oledSimPageBg";
const PLUGIN_KEY_PREVIEW = "oledSimPreview";
let simulationMode = "oled";
let simulationScope = "page";
let simulationStrength = 1.0;
const originalNodePaints = new Map();
const previewCloneIds = new Set();
let originalPageBackgrounds = null;
let lastSkippedVideoCount = 0;
function getNodePluginData(node, key) {
    if ("getPluginData" in node && typeof node.getPluginData === "function") {
        return node.getPluginData(key) || "";
    }
    return "";
}
function setNodePluginData(node, key, value) {
    if ("setPluginData" in node && typeof node.setPluginData === "function") {
        node.setPluginData(key, value);
    }
}
function isPreviewCloneNode(node) {
    if (previewCloneIds.has(node.id))
        return true;
    return getNodePluginData(node, PLUGIN_KEY_PREVIEW) === "1";
}
function markAsPreviewClone(node) {
    const stamp = (target) => {
        previewCloneIds.add(target.id);
        setNodePluginData(target, PLUGIN_KEY_PREVIEW, "1");
        setNodePluginData(target, PLUGIN_KEY_ORIGINAL, "");
        setNodePluginData(target, PLUGIN_KEY_ACTIVE, "");
    };
    stamp(node);
    if ("findAll" in node) {
        for (const desc of node.findAll(() => true)) {
            stamp(desc);
        }
    }
}
function readSavedNodePaints(node) {
    const raw = getNodePluginData(node, PLUGIN_KEY_ORIGINAL);
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") {
                return parsed;
            }
        }
        catch (_a) {
            // Fall back to in-memory map if JSON is malformed
        }
    }
    return originalNodePaints.get(node.id);
}
function writeSavedNodePaints(node, data) {
    originalNodePaints.set(node.id, data);
    setNodePluginData(node, PLUGIN_KEY_ORIGINAL, JSON.stringify(data));
    setNodePluginData(node, PLUGIN_KEY_ACTIVE, "1");
}
function clearSavedNodePaints(node) {
    originalNodePaints.delete(node.id);
    setNodePluginData(node, PLUGIN_KEY_ORIGINAL, "");
    setNodePluginData(node, PLUGIN_KEY_ACTIVE, "");
}
function readSavedPageBackgrounds() {
    const raw = getNodePluginData(figma.currentPage, PLUGIN_KEY_PAGE_BG);
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                return parsed;
            }
        }
        catch (_a) {
            // Fall back to in-memory reference
        }
    }
    return originalPageBackgrounds;
}
function detectPersistedSimulationOnPage() {
    if (originalNodePaints.size > 0 || originalPageBackgrounds !== null) {
        return true;
    }
    if (getNodePluginData(figma.currentPage, PLUGIN_KEY_PAGE_BG) !== "") {
        return true;
    }
    const activeNodes = figma.currentPage.findAll((n) => !isPreviewCloneNode(n) &&
        (getNodePluginData(n, PLUGIN_KEY_ACTIVE) === "1" ||
            getNodePluginData(n, PLUGIN_KEY_ORIGINAL) !== ""));
    return activeNodes.length > 0;
}
let isSimulationActive = detectPersistedSimulationOnPage();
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
    let skippedVideos = 0;
    const nextPaints = paints.map((paint) => {
        if (paint.type === "VIDEO") {
            skippedVideos++;
            return paint;
        }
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
    return { paints: nextPaints, count, skippedVideos };
}
function notifySkippedVideosIfAny(skippedVideos) {
    if (skippedVideos > 0) {
        figma.notify(`Skipped ${skippedVideos} video/animated fill(s) — simulation targets static shapes and text.`);
    }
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
    let totalSkippedVideos = 0;
    for (const node of nodes) {
        const existingSaved = saveOriginals ? readSavedNodePaints(node) : undefined;
        const savedEntry = saveOriginals
            ? existingSaved || {}
            : undefined;
        let nodeMutated = false;
        if ("fills" in node) {
            if (Array.isArray(node.fills)) {
                let baseFills = node.fills;
                if (saveOriginals && savedEntry) {
                    if (savedEntry.fills) {
                        baseFills = savedEntry.fills;
                    }
                    else {
                        savedEntry.fills = baseFills.map(clonePaint);
                        if ("fillStyleId" in node &&
                            typeof node.fillStyleId === "string" &&
                            node.fillStyleId.length > 0) {
                            savedEntry.fillStyleId = node.fillStyleId;
                        }
                    }
                }
                const { paints, count, skippedVideos } = transformPaintArray(baseFills, mode, strength);
                totalSkippedVideos += skippedVideos;
                if (count > 0) {
                    node.fills = paints;
                    processedCount += count;
                    nodeMutated = true;
                }
            }
            else if (node.type === "TEXT" &&
                node.fills === figma.mixed &&
                "getStyledTextSegments" in node &&
                "setRangeFills" in node) {
                let baseSegments;
                if (saveOriginals && savedEntry) {
                    if (savedEntry.mixedTextSegments) {
                        baseSegments = savedEntry.mixedTextSegments;
                    }
                    else {
                        const rawSegs = node.getStyledTextSegments(["fills"]);
                        baseSegments = rawSegs.map((seg) => ({
                            start: seg.start,
                            end: seg.end,
                            fills: seg.fills.map(clonePaint),
                        }));
                        savedEntry.mixedTextSegments = baseSegments;
                    }
                }
                else {
                    baseSegments = node.getStyledTextSegments(["fills"]).map((seg) => ({
                        start: seg.start,
                        end: seg.end,
                        fills: seg.fills.map(clonePaint),
                    }));
                }
                for (const seg of baseSegments) {
                    const { paints, count, skippedVideos } = transformPaintArray(seg.fills, mode, strength);
                    totalSkippedVideos += skippedVideos;
                    if (count > 0) {
                        node.setRangeFills(seg.start, seg.end, paints);
                        processedCount += count;
                        nodeMutated = true;
                    }
                }
            }
        }
        if ("strokes" in node && Array.isArray(node.strokes)) {
            let baseStrokes = node.strokes;
            if (saveOriginals && savedEntry) {
                if (savedEntry.strokes) {
                    baseStrokes = savedEntry.strokes;
                }
                else {
                    savedEntry.strokes = baseStrokes.map(clonePaint);
                    if ("strokeStyleId" in node &&
                        typeof node.strokeStyleId === "string" &&
                        node.strokeStyleId.length > 0) {
                        savedEntry.strokeStyleId = node.strokeStyleId;
                    }
                }
            }
            const { paints, count, skippedVideos } = transformPaintArray(baseStrokes, mode, strength);
            totalSkippedVideos += skippedVideos;
            if (count > 0) {
                node.strokes = paints;
                processedCount += count;
                nodeMutated = true;
            }
        }
        if (saveOriginals &&
            savedEntry &&
            (nodeMutated || existingSaved !== undefined) &&
            (savedEntry.fills ||
                savedEntry.strokes ||
                savedEntry.mixedTextSegments)) {
            writeSavedNodePaints(node, savedEntry);
        }
    }
    return { processedCount, skippedVideos: totalSkippedVideos };
}
function applySimulation(mode, scope, strength) {
    const nodes = collectTargetNodes(scope).filter((n) => !isPreviewCloneNode(n));
    const { processedCount: nodeColors, skippedVideos: nodeVideos } = applySimulationToNodes(nodes, mode, strength, true);
    let processedCount = nodeColors;
    let totalSkippedVideos = nodeVideos;
    if (scope === "page" && Array.isArray(figma.currentPage.backgrounds)) {
        const persistedBgs = readSavedPageBackgrounds();
        const baseBgs = persistedBgs ||
            figma.currentPage.backgrounds.map(clonePaint);
        const { paints, count, skippedVideos } = transformPaintArray(baseBgs, mode, strength);
        totalSkippedVideos += skippedVideos;
        if (count > 0) {
            if (!persistedBgs) {
                originalPageBackgrounds = baseBgs.map(clonePaint);
                setNodePluginData(figma.currentPage, PLUGIN_KEY_PAGE_BG, JSON.stringify(originalPageBackgrounds));
            }
            figma.currentPage.backgrounds = paints;
            processedCount += count;
        }
    }
    lastSkippedVideoCount = totalSkippedVideos;
    notifySkippedVideosIfAny(totalSkippedVideos);
    return processedCount;
}
function restoreStyleIdSafely(node, prop, styleId) {
    if (!(prop in node) || !styleId)
        return;
    try {
        node[prop] = styleId;
    }
    catch (_a) {
        const asyncMethod = prop === "fillStyleId" ? "setFillStyleIdAsync" : "setStrokeStyleIdAsync";
        const maybeAsync = node[asyncMethod];
        if (typeof maybeAsync === "function") {
            maybeAsync.call(node, styleId).catch(() => { });
        }
    }
}
function restoreOriginalColors() {
    const candidateNodes = figma.currentPage.findAll((node) => !isPreviewCloneNode(node) &&
        (originalNodePaints.has(node.id) ||
            getNodePluginData(node, PLUGIN_KEY_ACTIVE) === "1" ||
            getNodePluginData(node, PLUGIN_KEY_ORIGINAL) !== ""));
    for (const node of candidateNodes) {
        const saved = readSavedNodePaints(node);
        if (saved) {
            if (saved.mixedTextSegments &&
                node.type === "TEXT" &&
                "setRangeFills" in node) {
                for (const seg of saved.mixedTextSegments) {
                    node.setRangeFills(seg.start, seg.end, seg.fills.map(clonePaint));
                }
            }
            else if (saved.fills && "fills" in node) {
                node.fills = saved.fills.map(clonePaint);
                if (saved.fillStyleId) {
                    restoreStyleIdSafely(node, "fillStyleId", saved.fillStyleId);
                }
            }
            if (saved.strokes && "strokes" in node && Array.isArray(node.strokes)) {
                node.strokes = saved.strokes.map(clonePaint);
                if (saved.strokeStyleId) {
                    restoreStyleIdSafely(node, "strokeStyleId", saved.strokeStyleId);
                }
            }
        }
        clearSavedNodePaints(node);
    }
    originalNodePaints.clear();
    const savedPageBgs = readSavedPageBackgrounds();
    if (savedPageBgs) {
        figma.currentPage.backgrounds = savedPageBgs.map(clonePaint);
    }
    originalPageBackgrounds = null;
    setNodePluginData(figma.currentPage, PLUGIN_KEY_PAGE_BG, "");
}
function duplicatePreviewSelection(mode, strength) {
    const selection = figma.currentPage.selection;
    if (selection.length === 0) {
        return { cloneCount: 0, colorCount: 0, skippedVideos: 0 };
    }
    const createdClones = [];
    let totalColors = 0;
    let totalSkippedVideos = 0;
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
        const { processedCount, skippedVideos } = applySimulationToNodes(targets, mode, strength, false);
        totalColors += processedCount;
        totalSkippedVideos += skippedVideos;
        markAsPreviewClone(cloned);
        createdClones.push(cloned);
    }
    if (createdClones.length > 0) {
        figma.currentPage.selection = createdClones;
        figma.viewport.scrollAndZoomIntoView(createdClones);
    }
    lastSkippedVideoCount = totalSkippedVideos;
    notifySkippedVideosIfAny(totalSkippedVideos);
    return {
        cloneCount: createdClones.length,
        colorCount: totalColors,
        skippedVideos: totalSkippedVideos,
    };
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
    const saved = isSimulationActive ? readSavedNodePaints(node) : undefined;
    let color = null;
    if (saved && saved.fills) {
        color = extractPrimaryColorFromPaints(saved.fills);
    }
    else if (saved && saved.mixedTextSegments) {
        for (const seg of saved.mixedTextSegments) {
            color = extractPrimaryColorFromPaints(seg.fills);
            if (color)
                break;
        }
    }
    else if ("fills" in node) {
        if (node.type === "TEXT" &&
            node.fills === figma.mixed &&
            "getStyledTextSegments" in node) {
            for (const seg of node.getStyledTextSegments(["fills"])) {
                color = extractPrimaryColorFromPaints(seg.fills);
                if (color)
                    break;
            }
        }
        else {
            color = extractPrimaryColorFromPaints(node.fills);
        }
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
            isSimulationActive = detectPersistedSimulationOnPage();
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
            if (!isSimulationActive && !detectPersistedSimulationOnPage()) {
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
                if (lastSkippedVideoCount === 0) {
                    figma.notify(`${simulationMode.toUpperCase()} simulation active (${count} colors, ${Math.round(simulationStrength * 100)}%)`);
                }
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
                if (lastSkippedVideoCount === 0) {
                    figma.notify(`Switched to ${simulationMode.toUpperCase()} View (${count} colors)`);
                }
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
                const wasActive = isSimulationActive || detectPersistedSimulationOnPage();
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
            const previousSelection = [...figma.currentPage.selection];
            const wasActive = isSimulationActive || detectPersistedSimulationOnPage();
            if (wasActive) {
                restoreOriginalColors();
            }
            const { cloneCount, colorCount, skippedVideos } = duplicatePreviewSelection(mode, strength);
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
            if (skippedVideos === 0) {
                figma.notify(`Created ${cloneCount} ${mode.toUpperCase()} preview clone(s) (${colorCount} colors)`);
            }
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
    if (isSimulationActive || detectPersistedSimulationOnPage()) {
        restoreOriginalColors();
    }
});
