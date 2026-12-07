// Browser fixtures and layout checks for the conversation-tree frontend. run.mjs serves this file
// as /harness.js next to page.html and the built frontend (/frontend/index.js), then calls
// window.conversationTreeTests.run(name) for each case. Each case mounts the frontend the way
// Desktop does: the host pushes --xsec-<name> theme variables and a context snapshot, and the
// checks compare computed styles and box geometry with those values.
import { activate } from "/frontend/index.js";

const VIEWPORT_HEIGHT = 1400;
const WIDTHS = [1440, 880, 560, 320];
const SCHEMES = ["light", "dark"];
const SESSION_ID = "session-1";
const LONG_PATH = "src/modules/conversation-tree/controller/with-a-deliberately-long-unbroken-segment/view-state.js";

// The names Desktop pushes that do not change between light and dark.
const SHARED_TOKENS = {
  "radius-md": "8px", "radius-lg": "12px", "radius-control": "6px", "radius-panel": "12px", "radius-popover": "10px",
  "control-height": "32px", "space-1": "4px", "space-2": "8px", "space-3": "12px", "space-4": "16px", "space-5": "20px",
  "space-6": "24px", "motion-state": "120ms", "motion-popover": "160ms", "motion-panel": "200ms",
  "font-size-base": "14px", "font-scale": "1.000", density: "comfortable", "ui-density": "comfortable",
  "ui-font-size": "14px", "reduced-motion": "false", "reduce-motion": "false",
};

const PALETTES = {
  light: {
    "color-mode": "light", "window-background": "#f7f7f8", "content-surface": "#ffffff", "bg-subtle": "#f0f0f2",
    "bg-hover": "#eaeaed", "text-primary": "#18181b", "text-secondary": "#62626b", "text-accent": "#0169cc",
    accent: "#015fb8", "border-default": "#dcdce1", "border-subtle": "#ececf0", "status-error": "#b42318",
    "status-success": "#187344", "status-warning": "#8a5700", "on-primary": "#ffffff", "on-accent": "#ffffff",
    focus: "#015fb8",
  },
  dark: {
    "color-mode": "dark", "window-background": "#111113", "content-surface": "#19191c", "bg-subtle": "#232327",
    "bg-hover": "#2d2d33", "text-primary": "#f4f4f5", "text-secondary": "#a1a1aa", "text-accent": "#0169cc",
    accent: "#67a5e0", "border-default": "#35353c", "border-subtle": "#2a2a30", "status-error": "#ff938a",
    "status-success": "#7ad6a0", "status-warning": "#e9bd70", "on-primary": "#ffffff", "on-accent": "#ffffff",
    focus: "#67a5e0",
  },
};

// Views: "tree" is the default selection (user turns, the latest user turn selected); "agents" shows
// agent turns and selects the leaf; "inspector" selects a turn on a branch that is not active; "empty"
// has no snapshot yet.
const VIEWS = ["tree", "agents", "inspector", "empty"];

function message(entryId, parentId, role, text, options) {
  return {
    entryId,
    parentId,
    branchGroupId: options.branchGroupId ?? null,
    role,
    text,
    thought: "",
    timestamp: options.timestamp,
    active: options.active,
  };
}

// formatTime takes epoch milliseconds; keep fixtures on a realistic date.
const at = (minute) => Date.UTC(2026, 11, 7, 1, minute);

const TREE_MESSAGES = [
  message("u1", null, "user", "帮我梳理这个插件的结构", { timestamp: at(0), active: true }),
  message("a1", "u1", "assistant", "先看目录，再看入口文件。", { timestamp: at(1), active: true }),
  message("u2", "a1", "user", `请检查 ${LONG_PATH} 里切换分支后的节点计数`, { timestamp: at(2), active: true, branchGroupId: "a1" }),
  message("a2", "u2", "assistant", "计数来自画布上的节点列表，已经核对。", { timestamp: at(3), active: true }),
  message("u3", "a1", "user", "换个方向：先看宿主推送的主题 token", { timestamp: at(4), active: false, branchGroupId: "a1" }),
  message("a3", "u3", "assistant", "宿主一共推送 39 个主题名。", { timestamp: at(5), active: false }),
];

function sessionFor(view) {
  const session = {
    session_id: SESSION_ID,
    status: "idle",
    consistency: "synchronized",
    pending_interactions: {},
    tree_capability: { snapshot: true, navigate: true },
    messages: [
      {
        entry_id: "u2",
        content: {
          parts: [{
            kind: "reference",
            reference: { kind: "project-outcome", title: "第二阶段 Token 分析与会话上下文用量环的验证结论（标题故意很长，用来检查窄屏下的同行信息）" },
          }],
        },
      },
      {
        entry_id: "u3",
        content: {
          parts: [
            { kind: "reference", reference: { kind: "line-comment", name: LONG_PATH, line: 128 } },
            { kind: "reference", reference: { kind: "traffic-flow", method: "POST", host: "api.example-long-host-name-for-layout-check.test" } },
          ],
        },
      },
    ],
    conversation_contexts: {
      u3: {
        model: "provider-model-with-a-long-display-name-2026",
        mode: "plan",
        thinking: "high",
        usage: { total_tokens: 128400 },
        command_names: ["git", "gh", "npm test", "rg"],
      },
    },
  };
  if (view !== "empty") {
    session.conversation_tree = {
      protocolVersion: 1,
      sessionId: SESSION_ID,
      activeLeafId: "a2",
      messages: TREE_MESSAGES,
      treeHash: "hash-1",
    };
  }
  return session;
}

function contextFor(view) {
  return { kind: "workspace-tool", visible: true, workspace: { session: sessionFor(view) } };
}

// The host object the frontend sees. The frontend makes host requests only from user actions
// (reading or navigating the tree), which these checks do not perform, so any request is a failure.
const host = {
  apiVersion: 2,
  request(method) {
    return Promise.reject(new Error(`unexpected host request: ${method}`));
  },
  onData() {
    return { dispose() {} };
  },
  onTheme() {
    return { dispose() {} };
  },
};

const problems = [];
const originalConsoleError = console.error.bind(console);
console.error = (...args) => {
  problems.push(args.map(String).join(" "));
  originalConsoleError(...args);
};
window.addEventListener("error", (event) => problems.push(String(event.message)));
window.addEventListener("unhandledrejection", (event) => problems.push(String(event.reason)));

let plugin = null;

function applyPalette(scheme) {
  const style = document.documentElement.style;
  const tokens = { ...SHARED_TOKENS, ...PALETTES[scheme] };
  for (const [name, value] of Object.entries(tokens)) style.setProperty(`--xsec-${name}`, value);
}

function select(entryId) {
  const node = document.querySelector(`.ct-node[data-entry-id="${entryId}"]`);
  if (!node) throw new Error(`node ${entryId} is not on the canvas`);
  node.click();
}

async function setupView(view, scheme) {
  if (!VIEWS.includes(view)) throw new Error(`unknown view ${view}`);
  await plugin?.dispose();
  plugin = null;
  applyPalette(scheme);
  const mountPoint = document.querySelector("[data-xsec-plugin-root]");
  mountPoint.replaceChildren();
  plugin = activate(host);
  await plugin.mount(mountPoint, contextFor(view));
  if (view === "agents") {
    document.querySelector(".ct-role-filter input").click();
    select("a2");
  }
  if (view === "inspector") select("u3");
  return contentHeight();
}

// The panel is a column whose last child has a 12px bottom margin; the screenshot is cropped to it.
function contentHeight() {
  const root = document.querySelector(".ct-root");
  const top = root.getBoundingClientRect().top;
  const bottom = Math.max(...Array.from(root.children, (child) => child.getBoundingClientRect().bottom));
  return Math.ceil(bottom - top + 12);
}

function isVisible(element) {
  return element.getClientRects().length > 0;
}

function describe(element) {
  const classes = element.getAttribute("class");
  const name = element.tagName.toLowerCase();
  return classes ? `${name}.${classes.trim().split(/\s+/).join(".")}` : name;
}

// True when the element's box is not fully inside the container's box.
function escapes(element, container) {
  const box = element.getBoundingClientRect();
  const frame = container.getBoundingClientRect();
  return box.left < frame.left - 0.5 || box.right > frame.right + 0.5
    || box.top < frame.top - 0.5 || box.bottom > frame.bottom + 0.5;
}

function expectColor(failures, element, property, hex, label) {
  const actual = getComputedStyle(element)[property];
  const match = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(actual);
  const value = parseInt(hex.slice(1), 16);
  const expected = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const ok = match
    && Number(match[1]) === expected[0]
    && Number(match[2]) === expected[1]
    && Number(match[3]) === expected[2]
    && (match[4] === undefined || Number(match[4]) === 1);
  if (!ok) failures.push(`${label}: ${property} is ${actual}, expected ${hex}`);
}

function checkPanel(view, scheme) {
  const failures = [];
  const palette = PALETTES[scheme];
  const doc = document.documentElement;
  if (doc.scrollWidth > window.innerWidth) {
    failures.push(`page scrolls sideways: ${doc.scrollWidth} > ${window.innerWidth}`);
  }
  const root = document.querySelector(".ct-root");
  if (root.scrollWidth > root.clientWidth) {
    failures.push(`.ct-root scrolls sideways: ${root.scrollWidth} > ${root.clientWidth}`);
  }
  // Nothing outside the canvas may stick out sideways. The panel scrolls vertically in its own box,
  // so only the horizontal edges are checked here; canvas children are checked against their card.
  const frame = root.getBoundingClientRect();
  for (const element of root.querySelectorAll("*")) {
    if (!isVisible(element) || element.closest(".ct-canvas")) continue;
    const box = element.getBoundingClientRect();
    if (box.left < frame.left - 0.5 || box.right > frame.right + 0.5) {
      failures.push(`${describe(element)} leaves the panel sideways`);
    }
  }
  const canvas = root.querySelector(".ct-canvas");
  for (const control of canvas.querySelectorAll(".ct-zoom *")) {
    if (isVisible(control) && escapes(control, canvas)) failures.push(`${describe(control)} leaves the canvas`);
  }
  const title = root.querySelector(".ct-title strong");
  if (title.scrollWidth > title.clientWidth) failures.push(`title is squeezed: ${title.textContent}`);
  const toolbar = root.querySelector(".ct-toolbar");
  for (const element of toolbar.querySelectorAll(".ct-badge, .ct-icon-button")) {
    if (escapes(element, toolbar)) failures.push(`${describe(element)} leaves the toolbar`);
  }
  for (const node of root.querySelectorAll(".ct-node")) {
    for (const child of node.querySelectorAll("*")) {
      if (isVisible(child) && escapes(child, node)) {
        failures.push(`node ${node.dataset.entryId}: ${describe(child)} leaves the card`);
      }
    }
  }
  const inspector = root.querySelector(".ct-inspector");
  if (inspector && !inspector.hidden) {
    for (const child of inspector.querySelectorAll("*")) {
      if (isVisible(child) && escapes(child, inspector)) failures.push(`inspector: ${describe(child)} leaves the box`);
    }
    for (const label of inspector.querySelectorAll(".ct-facts dt, .ct-context dt")) {
      if (isVisible(label) && label.scrollWidth > label.clientWidth) {
        failures.push(`inspector label is truncated: ${label.textContent}`);
      }
    }
  }

  expectColor(failures, root, "backgroundColor", palette["content-surface"], "panel background");
  expectColor(failures, root, "color", palette["text-primary"], "panel text");
  expectColor(failures, root.querySelector(".ct-canvas"), "backgroundColor", palette["window-background"], "canvas background");
  const selected = root.querySelector(".ct-node.is-selected");
  if (view === "empty") {
    if (selected) failures.push("empty view has a selected node");
  } else if (!selected) {
    failures.push("no node is selected");
  } else {
    expectColor(failures, selected, "borderTopColor", palette.accent, "selected node border");
  }

  if (view === "tree") {
    if (root.querySelectorAll(".ct-node.role-assistant").length !== 0) failures.push("tree view shows agent nodes");
    if (root.querySelectorAll(".ct-node").length !== 3) failures.push("tree view should show the three user turns");
    if (selected?.dataset.entryId !== "u2") failures.push(`default selection is ${selected?.dataset.entryId}, expected u2`);
  }
  if (view === "agents") {
    if (root.querySelectorAll(".ct-node.role-assistant").length !== 3) failures.push("agent view should show three agent turns");
    if (selected?.dataset.entryId !== "a2") failures.push(`agent view selection is ${selected?.dataset.entryId}, expected a2`);
    const current = root.querySelector(".ct-tag.is-current");
    if (!current) failures.push("current-path tag is missing");
    else expectColor(failures, current, "color", palette.accent, "current-path tag");
    const marks = root.querySelectorAll(".ct-node-meta i");
    if (marks.length === 0) failures.push("leaf mark is missing");
    for (const mark of marks) expectColor(failures, mark, "color", palette.accent, "leaf mark");
  }
  if (view === "inspector") {
    if (selected?.dataset.entryId !== "u3") failures.push(`inspector selection is ${selected?.dataset.entryId}, expected u3`);
    const action = root.querySelector(".ct-action.is-primary");
    if (!action) {
      failures.push("branch switch button is missing");
    } else {
      expectColor(failures, action, "backgroundColor", palette["text-accent"], "branch switch button fill");
      expectColor(failures, action, "color", palette["on-accent"], "branch switch button text");
    }
    if (root.querySelectorAll(".ct-pills .ct-tag").length < 2) failures.push("inspector shows fewer than two model tags");
  }
  if (view === "empty") {
    const load = root.querySelector(".ct-empty .ct-action.is-primary");
    if (!load || !isVisible(load)) {
      failures.push("load button is missing");
    } else {
      expectColor(failures, load, "backgroundColor", palette["text-accent"], "load button fill");
      expectColor(failures, load, "color", palette["on-accent"], "load button text");
    }
  }

  if (problems.length) failures.push(`console or runtime errors: ${problems.join(" | ")}`);
  return failures;
}

// A case that breaks layout can report every SVG path, so only the first lines of a failure are printed.
const MAX_REPORTED_FAILURES = 10;

async function run(name) {
  const testCase = cases.find((candidate) => candidate.name === name);
  if (!testCase) return { name, ok: false, error: "unknown case" };
  problems.length = 0;
  try {
    await setupView(testCase.view, testCase.scheme);
    const failures = checkPanel(testCase.view, testCase.scheme);
    if (!failures.length) return { name, ok: true };
    const shown = failures.slice(0, MAX_REPORTED_FAILURES);
    if (failures.length > shown.length) shown.push(`and ${failures.length - shown.length} more`);
    return { name, ok: false, error: shown.join("\n      ") };
  } catch (error) {
    return { name, ok: false, error: error instanceof Error ? error.stack ?? error.message : String(error) };
  }
}

const cases = SCHEMES.flatMap((scheme) => WIDTHS.flatMap((width) => VIEWS.map((view) => ({
  name: `${scheme} ${width}px ${view}`,
  scheme,
  view,
  viewport: { width, height: VIEWPORT_HEIGHT },
}))));

// Screenshots: light and dark, four widths, the tree view and the inspector.
const screenshots = SCHEMES.flatMap((scheme) => WIDTHS.flatMap((width) => ["tree", "inspector"].map((view) => ({
  name: `${scheme}-${width}-${view}`,
  scheme,
  view,
  viewport: { width, height: VIEWPORT_HEIGHT },
}))));

window.conversationTreeTests = { cases, screenshots, run, setupView };
