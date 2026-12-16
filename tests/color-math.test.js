/**
 * Regression tests for the compiled Figma plugin sandbox code (code.js).
 * Runs code.js inside a lightweight Node vm context with a mock Figma API
 * supporting pluginData persistence, style IDs, mixed-fill TEXT nodes, and VIDEO paints.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const MIXED_SYMBOL = Symbol("mixed");

function createMockDocument(initialSelection = [], pageNodes = [], pageBgs = null) {
  const nodes = [];
  const pagePluginData = new Map();

  const currentPage = {
    id: "page-1",
    selection: [],
    backgrounds: pageBgs
      ? JSON.parse(JSON.stringify(pageBgs))
      : [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }],
    getPluginData(key) {
      return pagePluginData.get(key) || "";
    },
    setPluginData(key, val) {
      if (!val) pagePluginData.delete(key);
      else pagePluginData.set(key, String(val));
    },
    findAll(pred) {
      const result = [];
      const visit = (list) => {
        for (const n of list) {
          if (pred(n)) result.push(n);
          if (Array.isArray(n.children)) visit(n.children);
        }
      };
      visit(nodes);
      return result;
    },
    appendChild(node) {
      node.parent = currentPage;
      if (!nodes.includes(node)) {
        nodes.push(node);
      }
    },
  };

  const makeNode = (raw) => {
    const pluginData = new Map(
      raw._pluginData ? Array.from(raw._pluginData.entries()) : [],
    );
    let _fills =
      raw.fills === MIXED_SYMBOL
        ? MIXED_SYMBOL
        : raw.fills
          ? JSON.parse(JSON.stringify(raw.fills))
          : undefined;
    let _strokes = raw.strokes
      ? JSON.parse(JSON.stringify(raw.strokes))
      : undefined;
    let _fillStyleId = raw.fillStyleId || "";
    let _strokeStyleId = raw.strokeStyleId || "";
    let _textSegments = raw.textSegments
      ? JSON.parse(JSON.stringify(raw.textSegments))
      : null;

    const nodeObj = {
      id: raw.id,
      name: raw.name || raw.id,
      type: raw.type || "RECTANGLE",
      x: raw.x || 0,
      y: raw.y || 0,
      width: raw.width || 100,
      height: raw.height || 100,
      parent: currentPage,
      children: (raw.children || []).map(makeNode),
      absoluteBoundingBox: raw.absoluteBoundingBox || {
        x: raw.x || 0,
        y: raw.y || 0,
        width: raw.width || 100,
        height: raw.height || 100,
      },
      get fills() {
        return _fills;
      },
      set fills(val) {
        _fills = val === MIXED_SYMBOL ? MIXED_SYMBOL : JSON.parse(JSON.stringify(val));
        // Mimic Figma behavior: directly assigning fills detaches fillStyleId
        _fillStyleId = "";
      },
      get strokes() {
        return _strokes;
      },
      set strokes(val) {
        _strokes = JSON.parse(JSON.stringify(val));
        _strokeStyleId = "";
      },
      get fillStyleId() {
        return _fillStyleId;
      },
      set fillStyleId(id) {
        _fillStyleId = id;
      },
      get strokeStyleId() {
        return _strokeStyleId;
      },
      set strokeStyleId(id) {
        _strokeStyleId = id;
      },
      getPluginData(key) {
        return pluginData.get(key) || "";
      },
      setPluginData(key, val) {
        if (!val) pluginData.delete(key);
        else pluginData.set(key, String(val));
      },
      findAll(pred) {
        const out = [];
        const walk = (list) => {
          for (const c of list) {
            if (pred(c)) out.push(c);
            if (Array.isArray(c.children)) walk(c.children);
          }
        };
        walk(this.children || []);
        return out;
      },
      clone() {
        const copy = makeNode({
          id: `${this.id}-clone`,
          name: this.name,
          type: this.type,
          x: this.x,
          y: this.y,
          width: this.width,
          height: this.height,
          fills: _fills,
          strokes: _strokes,
          fillStyleId: _fillStyleId,
          strokeStyleId: _strokeStyleId,
          textSegments: _textSegments,
          _pluginData: pluginData,
          children: [],
        });
        nodes.push(copy);
        return copy;
      },
    };

    if (nodeObj.type === "TEXT") {
      nodeObj.getStyledTextSegments = () => {
        return (_textSegments || []).map((seg) => ({
          start: seg.start,
          end: seg.end,
          characters: seg.characters || "",
          fills: JSON.parse(JSON.stringify(seg.fills)),
        }));
      };
      nodeObj.setRangeFills = (start, end, paints) => {
        if (!_textSegments) return;
        for (const seg of _textSegments) {
          if (seg.start === start && seg.end === end) {
            seg.fills = JSON.parse(JSON.stringify(paints));
          }
        }
      };
    }

    return nodeObj;
  };

  for (const n of pageNodes) {
    nodes.push(makeNode(n));
  }
  currentPage.selection = initialSelection
    .map((id) => nodes.find((n) => n.id === id))
    .filter(Boolean);

  return { currentPage, nodes };
}

function bootPluginOnDocument(doc) {
  const postedMessages = [];
  const notifications = [];
  const handlers = {};

  const figmaMock = {
    mixed: MIXED_SYMBOL,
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
    currentPage: doc.currentPage,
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
    JSON,
    console,
  };
  vm.createContext(context);
  vm.runInContext(code, context);

  return {
    context,
    figmaMock,
    nodes: doc.nodes,
    currentPage: doc.currentPage,
    postedMessages,
    notifications,
    handlers,
  };
}

function loadSandbox(initialSelection = [], pageNodes = [], pageBgs = null) {
  const doc = createMockDocument(initialSelection, pageNodes, pageBgs);
  return { doc, ...bootPluginOnDocument(doc) };
}

function cielabHueDeg(lab) {
  return ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;
}

function circularAngleDist(h1, h2) {
  return Math.abs(((h2 - h1 + 540) % 360) - 180);
}

// 1. Exact CIELAB (D65, 2° observer) math verification
{
  const { context } = loadSandbox();
  const {
    hexToRgb,
    srgbToCielab,
    computeCielabDifference,
    computeColorComparison,
  } = context;

  const whiteLab = srgbToCielab({ r: 255, g: 255, b: 255 });
  assert.ok(Math.abs(whiteLab.L - 100) < 1e-3, `White L* expected ~100, got ${whiteLab.L}`);
  assert.ok(Math.abs(whiteLab.a) < 1e-3, `White a* expected ~0, got ${whiteLab.a}`);
  assert.ok(Math.abs(whiteLab.b) < 1e-3, `White b* expected ~0, got ${whiteLab.b}`);

  const blackLab = srgbToCielab({ r: 0, g: 0, b: 0 });
  assert.equal(blackLab.L, 0);
  assert.equal(blackLab.a, 0);
  assert.equal(blackLab.b, 0);

  const sameDiff = computeCielabDifference(hexToRgb("#5B23FF"), hexToRgb("#5B23FF"));
  assert.equal(sameDiff.deltaE, 0);
  assert.equal(sameDiff.deltaL, 0);
  assert.equal(sameDiff.deltaC, 0);

  const cmp = computeColorComparison(hexToRgb("#5B23FF"), 1.0);
  assert.equal(typeof cmp.cielabDeltaE, "number");
  assert.equal(typeof cmp.cielabDeltaC, "number");
  assert.equal(typeof cmp.cielabDeltaL, "number");
  assert.ok(cmp.origLab && cmp.oledLab);
}

// 2. Moderated hue shifts, ColorChecker blue preservation, near-white continuity, and neutrals
{
  const { context } = loadSandbox();
  const {
    hexToRgb,
    rgbToHex,
    srgbToCielab,
    computeCielabDifference,
    simulateOLEDAppearance,
    simulateLCDAppearance,
  } = context;

  // #FF5722 deepens to vibrant orange-red with G > 0 (no clipping to pure red #FF0003/#FF0004)
  const orange = hexToRgb("#FF5722");
  const orangeOled = simulateOLEDAppearance(orange, 1.0);
  const orangeDiff = computeCielabDifference(orange, orangeOled);
  assert.ok(
    orangeOled.g > 20 && orangeOled.g < orange.g,
    `#FF5722 OLED should deepen orange-red while keeping G > 0, got ${rgbToHex(orangeOled)}`,
  );
  assert.ok(
    orangeDiff.C2 > orangeDiff.C1,
    `#FF5722 OLED should increase CIELAB chroma, got C1=${orangeDiff.C1}, C2=${orangeDiff.C2}`,
  );

  // #5B23FF shifts richer violet on OLED (R > orig.R) and cooler/bluer on LCD (R < orig.R)
  const violet = hexToRgb("#5B23FF");
  const violetOled = simulateOLEDAppearance(violet, 1.0);
  const violetLcd = simulateLCDAppearance(violet, 1.0);
  assert.ok(
    violetOled.r > violet.r && violetOled.g < violet.g,
    `#5B23FF OLED must shift richer violet, got ${rgbToHex(violetOled)}`,
  );
  assert.ok(
    violetLcd.r < violet.r && violetLcd.b > violetLcd.r,
    `#5B23FF LCD must shift cooler/bluer, got ${rgbToHex(violetLcd)}`,
  );

  // ColorChecker 13_Blue (#383E96) and 08_PurplishBlue (#4F5BA5) preserve blue hue (< 8° CIELAB shift)
  for (const blueHex of ["#383E96", "#4F5BA5"]) {
    const orig = hexToRgb(blueHex);
    const sim = simulateOLEDAppearance(orig, 1.0);
    const lab1 = srgbToCielab(orig);
    const lab2 = srgbToCielab(sim);
    const hueShift = circularAngleDist(cielabHueDeg(lab1), cielabHueDeg(lab2));
    assert.ok(
      hueShift < 8.0,
      `${blueHex} CIELAB hue shifted too far toward purple: ${hueShift.toFixed(2)}° (${rgbToHex(sim)})`,
    );
  }

  // Warm off-white #FEFCFB stays clean and bright (fixes C0 = 0.002 step discontinuity)
  const offWhite = hexToRgb("#FEFCFB");
  const offWhiteOled = simulateOLEDAppearance(offWhite, 1.0);
  const offWhiteDiff = computeCielabDifference(offWhite, offWhiteOled);
  assert.ok(
    offWhiteDiff.deltaE < 1.5,
    `#FEFCFB should stay clean with ΔE* < 1.5, got ΔE*=${offWhiteDiff.deltaE.toFixed(2)} (${rgbToHex(offWhiteOled)})`,
  );

  // Neutrals (#F3F3F3, #C8C8C8, #7A7A7A, #343434) remain achromatic (C2* < 0.1) with monotonic dark compression
  const neutralHexes = ["#F3F3F3", "#C8C8C8", "#7A7A7A", "#343434"];
  const neutralDeltaLs = [];
  for (const nHex of neutralHexes) {
    const orig = hexToRgb(nHex);
    const sim = simulateOLEDAppearance(orig, 1.0);
    const diff = computeCielabDifference(orig, sim);
    assert.ok(diff.C2 < 0.1, `Neutral ${nHex} gained chroma C2*=${diff.C2}`);
    neutralDeltaLs.push(diff.deltaL);
  }
  assert.ok(
    neutralDeltaLs[0] <= neutralDeltaLs[1] &&
      neutralDeltaLs[1] < neutralDeltaLs[2] &&
      neutralDeltaLs[2] < neutralDeltaLs[3],
    `Expected monotonic shadow compression across neutrals, got ΔL*=${neutralDeltaLs.map((v) => v.toFixed(2)).join(", ")}`,
  );

  // Soft pastel #FFD6CC enriches gently without artificial neon blow-out
  const pastel = hexToRgb("#FFD6CC");
  const pastelDiff = computeCielabDifference(
    pastel,
    simulateOLEDAppearance(pastel, 1.0),
  );
  assert.ok(
    pastelDiff.deltaE > 0.3 && pastelDiff.deltaE < 6.0,
    `#FFD6CC expected gentle OLED enrichment, got ΔE*=${pastelDiff.deltaE.toFixed(2)}`,
  );

  // Primaries & extremes stay anchored in OLED simulation; strength=0 is exact identity
  for (const anchored of ["#FF0000", "#00FF00", "#0000FF", "#FFFF00", "#000000", "#FFFFFF"]) {
    const out = rgbToHex(simulateOLEDAppearance(hexToRgb(anchored), 1.0));
    assert.equal(out, anchored, `Primary/extreme ${anchored} drifted to ${out}`);
  }
  for (const hex of ["#5B23FF", "#FF5722", "#383E96", "#FEFCFB", "#FFD6CC"]) {
    const orig = hexToRgb(hex);
    assert.equal(rgbToHex(simulateOLEDAppearance(orig, 0)), hex);
    assert.equal(rgbToHex(simulateLCDAppearance(orig, 0)), hex);
  }
}

// 3. Persistent pluginData restore across plugin reload, style IDs, and mixed-fill TEXT nodes
{
  const styledShape = {
    id: "shape-1",
    name: "StyledCard",
    type: "RECTANGLE",
    fillStyleId: "S:brand-violet-style",
    strokeStyleId: "S:brand-stroke-style",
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

  const mixedTextNode = {
    id: "text-1",
    name: "MixedHeading",
    type: "TEXT",
    fills: MIXED_SYMBOL,
    textSegments: [
      {
        start: 0,
        end: 5,
        characters: "Hello",
        fills: [{ type: "SOLID", color: { r: 91 / 255, g: 35 / 255, b: 1 } }],
      },
      {
        start: 5,
        end: 10,
        characters: "World",
        fills: [{ type: "SOLID", color: { r: 1, g: 87 / 255, b: 34 / 255 } }],
      },
    ],
  };

  const initialPageBgs = [
    { type: "SOLID", color: { r: 52 / 255, g: 52 / 255, b: 52 / 255 } },
  ];

  const session1 = loadSandbox(
    ["shape-1"],
    [styledShape, mixedTextNode],
    initialPageBgs,
  );
  const origShapeFills = JSON.stringify(session1.nodes[0].fills);
  const origShapeStrokes = JSON.stringify(session1.nodes[0].strokes);
  const origTextSegs = JSON.stringify(
    session1.nodes[1].getStyledTextSegments(["fills"]),
  );
  const origPageBgs = JSON.stringify(session1.currentPage.backgrounds);

  // Activate simulation in Session 1
  session1.figmaMock.ui.onmessage({
    type: "toggle-simulation",
    mode: "oled",
    scope: "page",
    strength: 1.0,
  });

  // Verify fills, mixed text segments, and page bg changed, style IDs detached by Figma fill setter, and pluginData persisted
  assert.notEqual(JSON.stringify(session1.nodes[0].fills), origShapeFills);
  assert.notEqual(JSON.stringify(session1.nodes[0].strokes), origShapeStrokes);
  assert.equal(session1.nodes[0].fillStyleId, "");
  assert.equal(session1.nodes[0].getPluginData("oledSimActive"), "1");
  assert.notEqual(
    JSON.stringify(session1.nodes[1].getStyledTextSegments(["fills"])),
    origTextSegs,
  );
  assert.equal(session1.nodes[1].getPluginData("oledSimActive"), "1");
  assert.notEqual(
    JSON.stringify(session1.currentPage.backgrounds),
    origPageBgs,
  );

  // Duplicate Preview while active keeps single-pass accuracy and never marks clone as oledSimActive
  session1.figmaMock.ui.onmessage({
    type: "duplicate-preview",
    mode: "oled",
    strength: 1.0,
  });
  assert.equal(session1.nodes.length, 3);
  assert.equal(session1.nodes[2].getPluginData("oledSimPreview"), "1");
  assert.equal(session1.nodes[2].getPluginData("oledSimActive"), "");

  // Simulate crash / page reload: boot a brand-new sandbox instance with empty in-memory Maps on the same document!
  const session2 = bootPluginOnDocument(session1.doc);
  session2.figmaMock.ui.onmessage({ type: "init" });
  const initMsg = session2.postedMessages.find((m) => m.type === "init-state");
  assert.ok(
    initMsg && initMsg.isActive === true,
    "Reloaded plugin must detect active simulation from persisted pluginData",
  );

  // Restore from persisted pluginData in Session 2
  session2.figmaMock.ui.onmessage({ type: "toggle-simulation" });
  assert.equal(JSON.stringify(session2.nodes[0].fills), origShapeFills);
  assert.equal(JSON.stringify(session2.nodes[0].strokes), origShapeStrokes);
  assert.equal(session2.nodes[0].fillStyleId, "S:brand-violet-style");
  assert.equal(session2.nodes[0].strokeStyleId, "S:brand-stroke-style");
  assert.equal(session2.nodes[0].getPluginData("oledSimActive"), "");
  assert.equal(session2.nodes[0].getPluginData("oledSimOriginal"), "");
  assert.equal(
    JSON.stringify(session2.nodes[1].getStyledTextSegments(["fills"])),
    origTextSegs,
  );
  assert.equal(session2.nodes[1].getPluginData("oledSimActive"), "");
  assert.equal(
    JSON.stringify(session2.currentPage.backgrounds),
    origPageBgs,
  );
  assert.equal(session2.currentPage.getPluginData("oledSimPageBg"), "");
}

// 4. VIDEO paint skip & warning notification test
{
  const videoNode = {
    id: "vid-1",
    name: "HeroVideo",
    type: "RECTANGLE",
    fills: [
      { type: "VIDEO", videoHash: "hash-video-001" },
      { type: "SOLID", color: { r: 1, g: 87 / 255, b: 34 / 255 } },
    ],
  };

  const { figmaMock, nodes, notifications } = loadSandbox(["vid-1"], [videoNode]);
  const origVideoPaint = JSON.stringify(nodes[0].fills[0]);

  figmaMock.ui.onmessage({
    type: "toggle-simulation",
    mode: "oled",
    scope: "page",
    strength: 1.0,
  });

  // Video paint is left 100% untouched while static solid overlay still simulates
  assert.equal(JSON.stringify(nodes[0].fills[0]), origVideoPaint);
  assert.ok(
    notifications.some((n) => /video/i.test(n.msg)),
    `Expected figma.notify warning for skipped VIDEO fill, got: ${JSON.stringify(notifications)}`,
  );

  // Duplicate preview also warns and preserves VIDEO paint untouched
  notifications.length = 0;
  figmaMock.ui.onmessage({
    type: "duplicate-preview",
    mode: "oled",
    strength: 1.0,
  });
  assert.equal(JSON.stringify(nodes[1].fills[0]), origVideoPaint);
  assert.ok(
    notifications.some((n) => /video/i.test(n.msg)),
    `Expected figma.notify warning on duplicate-preview for VIDEO fill`,
  );
}

console.log("All OLED/LCD CIELAB, moderated OKLCH, persistent pluginData, mixed-text, and VIDEO tests passed.");
