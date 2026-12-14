/**
 * Regression tests for the compiled Figma plugin sandbox code (code.js).
 * Runs code.js inside a lightweight Node vm context with a mock Figma API.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadSandbox(initialSelection = [], pageNodes = []) {
  const postedMessages = [];
  const notifications = [];
  const handlers = {};

  const nodes = [];
  const currentPage = {
    selection: [],
    backgrounds: [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }],
    findAll(pred) {
      const result = [];
      for (const n of nodes) {
        if (pred(n)) result.push(n);
      }
      return result;
    },
    appendChild(node) {
      node.parent = currentPage;
      if (!nodes.includes(node)) {
        nodes.push(node);
      }
    },
  };

  const cloneable = (node) => ({
    ...node,
    fills: node.fills ? JSON.parse(JSON.stringify(node.fills)) : undefined,
    strokes: node.strokes
      ? JSON.parse(JSON.stringify(node.strokes))
      : undefined,
    parent: currentPage,
    absoluteBoundingBox: node.absoluteBoundingBox || {
      x: node.x || 0,
      y: node.y || 0,
      width: node.width || 100,
      height: node.height || 100,
    },
    findAll(pred) {
      return (this.children || []).filter(pred);
    },
    clone() {
      const copy = cloneable({
        ...this,
        id: `${this.id}-clone`,
        children: (this.children || []).map((c) => ({ ...c })),
      });
      nodes.push(copy);
      return copy;
    },
  });

  for (const n of pageNodes) {
    nodes.push(cloneable(n));
  }
  currentPage.selection = initialSelection.map((id) =>
    nodes.find((n) => n.id === id),
  );

  const figmaMock = {
    mixed: Symbol("mixed"),
    showUI() {},
    notify(msg, opts) {
      notifications.push({ msg, opts });
    },
    on(evt, cb) {
      handlers[evt] = cb;
    },
    viewport: {
      scrollAndZoomIntoView() {},
    },
    currentPage,
    ui: {
      onmessage: null,
      postMessage(msg) {
        postedMessages.push(msg);
      },
    },
  };

  const code = fs.readFileSync(
    path.resolve(__dirname, "..", "code.js"),
    "utf8",
  );
  const context = {
    figma: figmaMock,
    __html__: "",
    Math,
    Map,
    Set,
    Array,
    Object,
    Number,
    String,
    Boolean,
    console,
  };
  vm.createContext(context);
  vm.runInContext(code, context);

  return { context, figmaMock, nodes, postedMessages, notifications, handlers };
}

function rgbDist(a, b) {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

// 1. Reference expectations from visual test cases
{
  const { context } = loadSandbox();
  const { hexToRgb, rgbToHex, simulateOLEDAppearance, simulateLCDAppearance } =
    context;

  const violet = hexToRgb("#5B23FF");
  const violetOled = simulateOLEDAppearance(violet, 1.0);
  const violetOledExpected = hexToRgb("#9100D9");
  assert.ok(
    rgbDist(violetOled, violetOledExpected) < 12,
    `#5B23FF OLED should land near #9100D9, got ${rgbToHex(violetOled)}`,
  );
  assert.ok(
    violetOled.r > violet.r && violetOled.g < violet.g,
    `#5B23FF OLED must shift toward purple (higher R, suppressed G), got ${rgbToHex(violetOled)}`,
  );

  const violetLcd = simulateLCDAppearance(violet, 1.0);
  assert.ok(
    violetLcd.r < violet.r && violetLcd.b > violetLcd.r,
    `#5B23FF LCD must shift cooler/bluer, got ${rgbToHex(violetLcd)}`,
  );

  const orange = hexToRgb("#FF5722");
  const orangeOled = simulateOLEDAppearance(orange, 1.0);
  const orangeOledExpected = hexToRgb("#FF0004");
  assert.ok(
    rgbDist(orangeOled, orangeOledExpected) < 10,
    `#FF5722 OLED should land near #FF0004, got ${rgbToHex(orangeOled)}`,
  );

  const orangeLcd = simulateLCDAppearance(orange, 1.0);
  assert.ok(
    orangeLcd.r < orange.r && orangeLcd.g > orangeOled.g,
    `#FF5722 LCD must appear softer/warmer than OLED, got ${rgbToHex(orangeLcd)}`,
  );
}

// 2. Additional 5 recommended zones + primaries + neutrals + strength=0 identity
{
  const { context } = loadSandbox();
  const { hexToRgb, rgbToHex, simulateOLEDAppearance, simulateLCDAppearance } =
    context;

  // Primaries & neutrals stay anchored in OLED simulation
  for (const anchored of ["#FF0000", "#00FF00", "#0000FF", "#FFFF00", "#000000", "#FFFFFF"]) {
    const out = rgbToHex(simulateOLEDAppearance(hexToRgb(anchored), 1.0));
    assert.equal(out, anchored, `Primary/extreme ${anchored} drifted to ${out}`);
  }

  // Strength 0% is exact identity
  for (const hex of ["#5B23FF", "#FF5722", "#F06292", "#8BC34A", "#38BDF8", "#1A1B2E"]) {
    const orig = hexToRgb(hex);
    assert.equal(rgbToHex(simulateOLEDAppearance(orig, 0)), hex);
    assert.equal(rgbToHex(simulateLCDAppearance(orig, 0)), hex);
  }

  // Pink-Rose becomes hotter crimson/rose on OLED (higher R/B contrast, lower G)
  const rose = hexToRgb("#F06292");
  const roseOled = simulateOLEDAppearance(rose, 1.0);
  assert.ok(roseOled.g < rose.g && roseOled.r >= rose.r);

  // Yellow-Green shifts cleaner emerald (R drops relative to G)
  const lime = hexToRgb("#8BC34A");
  const limeOled = simulateOLEDAppearance(lime, 1.0);
  assert.ok(limeOled.r < lime.r);

  // Dark surface crushes closer to black on OLED and lifts on LCD
  const dark = hexToRgb("#121212");
  const darkOled = simulateOLEDAppearance(dark, 1.0);
  const darkLcd = simulateLCDAppearance(dark, 1.0);
  assert.ok(darkOled.r < dark.r && darkLcd.r > dark.r);
}

// 3. Multi-fill + gradient restore + Duplicate Preview safety
{
  const multiNode = {
    id: "n1",
    name: "MultiLayer",
    x: 0,
    y: 0,
    width: 120,
    height: 80,
    fills: [
      { type: "SOLID", color: { r: 91 / 255, g: 35 / 255, b: 1 } },
      { type: "SOLID", color: { r: 1, g: 87 / 255, b: 34 / 255 } },
    ],
    strokes: [
      {
        type: "GRADIENT_LINEAR",
        gradientStops: [
          { position: 0, color: { r: 91 / 255, g: 35 / 255, b: 1, a: 1 } },
          { position: 1, color: { r: 1, g: 87 / 255, b: 34 / 255, a: 0.5 } },
        ],
      },
    ],
  };

  const { figmaMock, nodes, postedMessages } = loadSandbox(["n1"], [multiNode]);
  const origFillsJson = JSON.stringify(nodes[0].fills);
  const origStrokesJson = JSON.stringify(nodes[0].strokes);

  // Activate in-place simulation
  figmaMock.ui.onmessage({
    type: "toggle-simulation",
    mode: "oled",
    scope: "page",
    strength: 1.0,
  });
  assert.notEqual(JSON.stringify(nodes[0].fills), origFillsJson);
  assert.notEqual(JSON.stringify(nodes[0].strokes), origStrokesJson);

  // Duplicate preview while active must NOT mutate original restore or double-simulate
  figmaMock.ui.onmessage({
    type: "duplicate-preview",
    mode: "oled",
    strength: 1.0,
  });
  assert.equal(nodes.length, 2);
  assert.equal(nodes[1].name, "[OLED Preview] MultiLayer");
  assert.equal(
    Math.round(nodes[1].fills[0].color.r * 255),
    Math.round(nodes[0].fills[0].color.r * 255),
    "Duplicate clone while active should match single-pass simulation",
  );

  const cloneFillsSnapshot = JSON.stringify(nodes[1].fills);

  // Live strength update changes original node but leaves preview clone untouched
  figmaMock.ui.onmessage({ type: "update-strength", strength: 0.5 });
  assert.equal(JSON.stringify(nodes[1].fills), cloneFillsSnapshot);

  // Deactivate restores BOTH solid fills and gradient stops accurately, leaving preview clone intact
  figmaMock.ui.onmessage({ type: "toggle-simulation" });
  assert.equal(JSON.stringify(nodes[0].fills), origFillsJson);
  assert.equal(JSON.stringify(nodes[0].strokes), origStrokesJson);
  assert.equal(JSON.stringify(nodes[1].fills), cloneFillsSnapshot);

  // Quick Hex Tester message produces 3-POV payload
  figmaMock.ui.onmessage({
    type: "simulate-color",
    hex: "#FF5722",
    strength: 1.0,
  });
  const simMsg = postedMessages.find((m) => m.type === "color-simulated");
  assert.ok(simMsg && simMsg.data.oledHex && simMsg.data.lcdHex);
}

console.log("All OLED/LCD perceptual simulation & Figma sandbox tests passed.");
