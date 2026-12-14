"use strict";
/**
 * Core mathematics for simulating OLED display characteristics
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.OLED_STANDARD = exports.LCD_STANDARD = void 0;
exports.sRGBToLinear = sRGBToLinear;
exports.linearToSRGB = linearToSRGB;
exports.applyGamma = applyGamma;
exports.removeGamma = removeGamma;
exports.simulateOLEDAppearance = simulateOLEDAppearance;
exports.simulateLCDAppearance = simulateLCDAppearance;
exports.rgbToHex = rgbToHex;
exports.hexToRgb = hexToRgb;
exports.calculateLightness = calculateLightness;
/**
 * Typical LCD monitor profile
 */
exports.LCD_STANDARD = {
    name: "Standard LCD",
    gamma: 2.2,
    blackLuminance: 0.3, // LCD blacks are grayish
    whiteLuminance: 300,
    contrastRatio: 1000,
    colorGamut: "sRGB",
    gamutVolume: 100,
};
/**
 * OLED display profile (e.g., iPhone, MacBook Pro)
 */
exports.OLED_STANDARD = {
    name: "OLED Display",
    gamma: 2.4,
    blackLuminance: 0.0001, // True black
    whiteLuminance: 800,
    contrastRatio: 8000000, // Effectively infinite
    colorGamut: "DCI-P3",
    gamutVolume: 125, // 25% wider than sRGB
};
/**
 * Convert sRGB (0-255) to Linear RGB (0-1)
 * Removes gamma correction
 */
function sRGBToLinear(value) {
    const normalized = value / 255;
    if (normalized <= 0.04045) {
        return normalized / 12.92;
    }
    return Math.pow((normalized + 0.055) / 1.055, 2.4);
}
/**
 * Convert Linear RGB (0-1) to sRGB (0-255)
 * Applies gamma correction
 */
function linearToSRGB(value) {
    if (value <= 0.0031308) {
        return Math.round(value * 12.92 * 255);
    }
    return Math.round((1.055 * Math.pow(value, 1 / 2.4) - 0.055) * 255);
}
/**
 * Convert sRGB color to linear with custom gamma
 */
function applyGamma(value, gamma) {
    const normalized = value / 255;
    return Math.pow(normalized, gamma);
}
/**
 * Convert linear color to sRGB with custom gamma
 */
function removeGamma(value, gamma) {
    return Math.round(Math.pow(value, 1 / gamma) * 255);
}
/**
 * Simulate how an sRGB color will appear on an OLED display
 * This is the CORE function - it doesn't change the color,
 * it shows what the color LOOKS LIKE on OLED
 */
function simulateOLEDAppearance(color, sourceDisplay, targetDisplay) {
    // Step 1: Convert sRGB to linear light (remove source gamma)
    let linearR = sRGBToLinear(color.r);
    let linearG = sRGBToLinear(color.g);
    let linearB = sRGBToLinear(color.b);
    // Step 2: Account for different black levels
    // LCD blacks aren't true black, they emit ~0.3 nits
    // OLED blacks are true black, ~0.0001 nits
    // This makes dark colors appear MUCH darker on OLED
    const sourceBlackLevel = sourceDisplay.blackLuminance / sourceDisplay.whiteLuminance;
    const targetBlackLevel = targetDisplay.blackLuminance / targetDisplay.whiteLuminance;
    // The color as displayed on source has added black level
    // Remove it to get the "true" color, then add target's black level
    const blackDifference = sourceBlackLevel - targetBlackLevel;
    // OLED has lower black level, so colors get darker
    linearR = Math.max(0, linearR - blackDifference);
    linearG = Math.max(0, linearG - blackDifference);
    linearB = Math.max(0, linearB - blackDifference);
    // Step 3: Apply gamma difference
    // LCD is typically 2.2, OLED is typically 2.4
    // Higher gamma = darker midtones, more "contrasty"
    const gammaRatio = targetDisplay.gamma / sourceDisplay.gamma;
    linearR = Math.pow(linearR, gammaRatio);
    linearG = Math.pow(linearG, gammaRatio);
    linearB = Math.pow(linearB, gammaRatio);
    // Step 4: Account for wider color gamut (DCI-P3 vs sRGB)
    // OLED displays can show more saturated colors
    // Colors will appear MORE vibrant on OLED
    if (targetDisplay.colorGamut === "DCI-P3" &&
        sourceDisplay.colorGamut === "sRGB") {
        // Calculate saturation increase
        const saturationBoost = 1.15; // DCI-P3 is ~15% more saturated
        // Find the gray point (no saturation)
        const gray = (linearR + linearG + linearB) / 3;
        // Increase distance from gray (= increase saturation)
        linearR = gray + (linearR - gray) * saturationBoost;
        linearG = gray + (linearG - gray) * saturationBoost;
        linearB = gray + (linearB - gray) * saturationBoost;
    }
    // Step 5: Simulate peak brightness difference
    // OLED can get brighter, making highlights more intense
    const luminanceRatio = targetDisplay.whiteLuminance / sourceDisplay.whiteLuminance;
    // Apply to highlights only (non-linear scaling)
    if (luminanceRatio > 1) {
        const luminance = 0.2126 * linearR + 0.7152 * linearG + 0.0722 * linearB;
        if (luminance > 0.5) {
            const highlightBoost = 1 + (luminanceRatio - 1) * (luminance - 0.5) * 0.3;
            linearR *= highlightBoost;
            linearG *= highlightBoost;
            linearB *= highlightBoost;
        }
    }
    // Step 6: Clamp and convert back to sRGB
    linearR = Math.max(0, Math.min(1, linearR));
    linearG = Math.max(0, Math.min(1, linearG));
    linearB = Math.max(0, Math.min(1, linearB));
    return {
        r: linearToSRGB(linearR),
        g: linearToSRGB(linearG),
        b: linearToSRGB(linearB),
    };
}
/**
 * Reverse simulation - show how OLED color looks on LCD
 */
function simulateLCDAppearance(color, sourceDisplay, targetDisplay) {
    // Essentially the inverse of simulateOLEDAppearance
    // Useful if designer is on OLED and wants to see LCD view
    let linearR = sRGBToLinear(color.r);
    let linearG = sRGBToLinear(color.g);
    let linearB = sRGBToLinear(color.b);
    // Reverse black level compensation
    const sourceBlackLevel = sourceDisplay.blackLuminance / sourceDisplay.whiteLuminance;
    const targetBlackLevel = targetDisplay.blackLuminance / targetDisplay.whiteLuminance;
    const blackDifference = targetBlackLevel - sourceBlackLevel;
    linearR = Math.min(1, linearR + blackDifference);
    linearG = Math.min(1, linearG + blackDifference);
    linearB = Math.min(1, linearB + blackDifference);
    // Reverse gamma
    const gammaRatio = targetDisplay.gamma / sourceDisplay.gamma;
    linearR = Math.pow(linearR, gammaRatio);
    linearG = Math.pow(linearG, gammaRatio);
    linearB = Math.pow(linearB, gammaRatio);
    // Reverse saturation
    if (sourceDisplay.colorGamut === "DCI-P3" &&
        targetDisplay.colorGamut === "sRGB") {
        const saturationReduction = 1 / 1.15;
        const gray = (linearR + linearG + linearB) / 3;
        linearR = gray + (linearR - gray) * saturationReduction;
        linearG = gray + (linearG - gray) * saturationReduction;
        linearB = gray + (linearB - gray) * saturationReduction;
    }
    linearR = Math.max(0, Math.min(1, linearR));
    linearG = Math.max(0, Math.min(1, linearG));
    linearB = Math.max(0, Math.min(1, linearB));
    return {
        r: linearToSRGB(linearR),
        g: linearToSRGB(linearG),
        b: linearToSRGB(linearB),
    };
}
/**
 * Helper: RGB to Hex
 */
function rgbToHex(rgb) {
    const toHex = (n) => {
        const hex = Math.round(Math.max(0, Math.min(255, n))).toString(16);
        return hex.length === 1 ? "0" + hex : hex;
    };
    return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}
/**
 * Helper: Hex to RGB
 */
function hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
        ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16),
        }
        : { r: 0, g: 0, b: 0 };
}
/**
 * Calculate perceptual lightness (L* in Lab color space)
 * Used to determine if a color is "dark" or "light"
 */
function calculateLightness(rgb) {
    // Convert to linear
    const r = sRGBToLinear(rgb.r);
    const g = sRGBToLinear(rgb.g);
    const b = sRGBToLinear(rgb.b);
    // Calculate relative luminance (Y in XYZ color space)
    const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // Convert to L* (CIE Lab lightness)
    if (Y <= 0.008856) {
        return 903.3 * Y;
    }
    return 116 * Math.pow(Y, 1 / 3) - 16;
}
