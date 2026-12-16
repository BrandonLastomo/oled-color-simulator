# `tests/` Directory Context

## Purpose
Contains the zero-dependency automated regression test suite that verifies both the **color-science mathematics** (OKLab/OKLCH perceptual simulation + CIE 1976 $L^*a^*b^*$ D65 metrics) and the **Figma sandbox state machine** (In-Place simulation, `pluginData` crash/reload persistence, style ID restoration, mixed-fill `TEXT` nodes, Duplicate Preview isolation, and `VIDEO` paint warnings).

## Files in This Folder

| File | Role |
| :--- | :--- |
| `color-math.test.js` | Node.js test script using built-in `node:assert/strict`, `node:fs`, `node:path`, and `node:vm`. Reads and executes the compiled `../code.js` inside an isolated `vm` context backed by a mock Figma Document & Plugin API. |

## How the Test Harness Works
1. **Executes Compiled `../code.js` Directly:**
   - `bootPluginOnDocument(doc)` loads `../code.js` into `vm.createContext(...)` with `figma` mocked and `__html__: ""`.
   - Because it tests `../code.js`, **you must compile `code.ts` (`npm run build` or `node ./node_modules/typescript/bin/tsc`) before running this test**, otherwise you will be testing stale compiled output.
2. **Realistic Figma Document Mock (`createMockDocument`):**
   - Models `currentPage` and `SceneNode` trees with `getPluginData` / `setPluginData`.
   - Mimics Figma's side effect where assigning `node.fills = ...` or `node.strokes = ...` automatically clears `node.fillStyleId` / `node.strokeStyleId` to `""`, ensuring style re-attachment (`restoreStyleIdSafely`) is genuinely tested.
   - Models `TEXT` nodes with `fills === figma.mixed` via `getStyledTextSegments(["fills"])` and `setRangeFills(start, end, paints)`.
   - Supports multi-session persistence testing by calling `bootPluginOnDocument(session1.doc)` a second time on the same document object with fresh empty in-memory `Map`s, simulating a plugin close/crash/reload.

## Running Tests
```bash
npm test
# Or directly via Node (bypasses Windows PowerShell .ps1 policy):
node tests/color-math.test.js
```

## Guidelines When Adding Tests
- Add assertions to `color-math.test.js` whenever modifying color curves, `pluginData` schemas, supported node/paint types, or `figma.ui.onmessage` handlers.
- Keep tests deterministic, fast (< 1 second), and free of external npm test-runner dependencies so `node tests/color-math.test.js` always runs out of the box.
