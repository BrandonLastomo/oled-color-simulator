"use strict";
/**
 * OLED Display Simulator - Main Plugin Code
 * This runs in Figma's sandbox environment
 */
Object.defineProperty(exports, "__esModule", { value: true });
const display_math_1 = require("./display-math");
// Show the UI
figma.showUI(__html__, {
    width: 420,
    height: 700,
    themeColors: true,
});
// Track simulation state
let isSimulationActive = false;
let simulationMode = "oled";
let originalColors = new Map(); // Store original colors
/**
 * Scan the entire page and apply OLED simulation to all colors
 */
function applySimulationToPage(mode) {
    const nodes = figma.currentPage.findAll((node) => {
        return "fills" in node || "strokes" in node || "effects" in node;
    });
    let processedCount = 0;
    nodes.forEach((node) => {
        // Process fills
        if ("fills" in node && Array.isArray(node.fills)) {
            const newFills = node.fills.map((fill) => {
                if (fill.type === "SOLID") {
                    const originalRGB = {
                        r: Math.round(fill.color.r * 255),
                        g: Math.round(fill.color.g * 255),
                        b: Math.round(fill.color.b * 255),
                    };
                    // Store original if not already stored
                    const nodeId = node.id;
                    if (!originalColors.has(`${nodeId}-fill`)) {
                        originalColors.set(`${nodeId}-fill`, originalRGB);
                    }
                    // Apply simulation
                    const simulated = mode === "oled"
                        ? (0, display_math_1.simulateOLEDAppearance)(originalRGB, display_math_1.LCD_STANDARD, display_math_1.OLED_STANDARD)
                        : (0, display_math_1.simulateLCDAppearance)(originalRGB, display_math_1.OLED_STANDARD, display_math_1.LCD_STANDARD);
                    processedCount++;
                    return Object.assign(Object.assign({}, fill), { color: {
                            r: simulated.r / 255,
                            g: simulated.g / 255,
                            b: simulated.b / 255,
                        } });
                }
                return fill;
            });
            node.fills = newFills;
        }
        // Process strokes
        if ("strokes" in node && Array.isArray(node.strokes)) {
            const newStrokes = node.strokes.map((stroke) => {
                if (stroke.type === "SOLID") {
                    const originalRGB = {
                        r: Math.round(stroke.color.r * 255),
                        g: Math.round(stroke.color.g * 255),
                        b: Math.round(stroke.color.b * 255),
                    };
                    const nodeId = node.id;
                    if (!originalColors.has(`${nodeId}-stroke`)) {
                        originalColors.set(`${nodeId}-stroke`, originalRGB);
                    }
                    const simulated = mode === "oled"
                        ? (0, display_math_1.simulateOLEDAppearance)(originalRGB, display_math_1.LCD_STANDARD, display_math_1.OLED_STANDARD)
                        : (0, display_math_1.simulateLCDAppearance)(originalRGB, display_math_1.OLED_STANDARD, display_math_1.LCD_STANDARD);
                    processedCount++;
                    return Object.assign(Object.assign({}, stroke), { color: {
                            r: simulated.r / 255,
                            g: simulated.g / 255,
                            b: simulated.b / 255,
                        } });
                }
                return stroke;
            });
            node.strokes = newStrokes;
        }
    });
    return processedCount;
}
/**
 * Restore all original colors
 */
function restoreOriginalColors() {
    const nodes = figma.currentPage.findAll((node) => {
        return "fills" in node || "strokes" in node;
    });
    nodes.forEach((node) => {
        const nodeId = node.id;
        // Restore fills
        if ("fills" in node && Array.isArray(node.fills)) {
            const originalFillKey = `${nodeId}-fill`;
            if (originalColors.has(originalFillKey)) {
                const original = originalColors.get(originalFillKey);
                const newFills = node.fills.map((fill) => {
                    if (fill.type === "SOLID") {
                        return Object.assign(Object.assign({}, fill), { color: {
                                r: original.r / 255,
                                g: original.g / 255,
                                b: original.b / 255,
                            } });
                    }
                    return fill;
                });
                node.fills = newFills;
            }
        }
        // Restore strokes
        if ("strokes" in node && Array.isArray(node.strokes)) {
            const originalStrokeKey = `${nodeId}-stroke`;
            if (originalColors.has(originalStrokeKey)) {
                const original = originalColors.get(originalStrokeKey);
                const newStrokes = node.strokes.map((stroke) => {
                    if (stroke.type === "SOLID") {
                        return Object.assign(Object.assign({}, stroke), { color: {
                                r: original.r / 255,
                                g: original.g / 255,
                                b: original.b / 255,
                            } });
                    }
                    return stroke;
                });
                node.strokes = newStrokes;
            }
        }
    });
    originalColors.clear();
}
/**
 * Get color info for selected object
 */
function getSelectedColorInfo() {
    const selection = figma.currentPage.selection;
    if (selection.length !== 1) {
        return null;
    }
    const node = selection[0];
    if (!("fills" in node)) {
        return null;
    }
    const fills = node.fills;
    if (fills.length === 0 || fills[0].type !== "SOLID") {
        return null;
    }
    const color = fills[0].color;
    const originalRGB = {
        r: Math.round(color.r * 255),
        g: Math.round(color.g * 255),
        b: Math.round(color.b * 255),
    };
    const oledSimulated = (0, display_math_1.simulateOLEDAppearance)(originalRGB, display_math_1.LCD_STANDARD, display_math_1.OLED_STANDARD);
    const lightness = (0, display_math_1.calculateLightness)(originalRGB);
    const oledLightness = (0, display_math_1.calculateLightness)(oledSimulated);
    return {
        original: originalRGB,
        originalHex: (0, display_math_1.rgbToHex)(originalRGB),
        oledSimulated: oledSimulated,
        oledHex: (0, display_math_1.rgbToHex)(oledSimulated),
        lightness: lightness,
        oledLightness: oledLightness,
        lightnessChange: oledLightness - lightness,
    };
}
// Listen for selection changes
figma.on("selectionchange", () => {
    if (!isSimulationActive) {
        const colorInfo = getSelectedColorInfo();
        if (colorInfo) {
            figma.ui.postMessage({
                type: "selection-changed",
                data: colorInfo,
            });
        }
        else {
            figma.ui.postMessage({
                type: "selection-cleared",
            });
        }
    }
});
// Listen for messages from UI
figma.ui.onmessage = (msg) => {
    switch (msg.type) {
        case "init":
            // Send initial state
            const initialColorInfo = getSelectedColorInfo();
            if (initialColorInfo) {
                figma.ui.postMessage({
                    type: "selection-changed",
                    data: initialColorInfo,
                });
            }
            break;
        case "toggle-simulation":
            isSimulationActive = !isSimulationActive;
            if (isSimulationActive) {
                simulationMode = msg.mode || "oled";
                const count = applySimulationToPage(simulationMode);
                figma.ui.postMessage({
                    type: "simulation-activated",
                    mode: simulationMode,
                    colorCount: count,
                });
                figma.notify(`✨ ${simulationMode.toUpperCase()} simulation active (${count} colors processed)`);
            }
            else {
                restoreOriginalColors();
                figma.ui.postMessage({
                    type: "simulation-deactivated",
                });
                figma.notify("Original colors restored");
            }
            break;
        case "change-mode":
            if (isSimulationActive) {
                // Restore first, then apply new mode
                restoreOriginalColors();
                simulationMode = msg.mode;
                const count = applySimulationToPage(simulationMode);
                figma.ui.postMessage({
                    type: "mode-changed",
                    mode: simulationMode,
                    colorCount: count,
                });
            }
            break;
        case "simulate-color":
            const rgb = (0, display_math_1.hexToRgb)(msg.hex);
            const simulated = (0, display_math_1.simulateOLEDAppearance)(rgb, display_math_1.LCD_STANDARD, display_math_1.OLED_STANDARD);
            figma.ui.postMessage({
                type: "color-simulated",
                original: msg.hex,
                simulated: (0, display_math_1.rgbToHex)(simulated),
            });
            break;
    }
};
// Cleanup on close
figma.on("close", () => {
    if (isSimulationActive) {
        restoreOriginalColors();
    }
});
