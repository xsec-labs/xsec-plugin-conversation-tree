import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

// The 39 names Desktop writes to --xsec-<name> (go/internal/app/webplugins.go, themeVars).
// This plugin must read only these; a name outside the list is a token the host never sends.
const HOST_THEME_NAMES = new Set([
  "window-background", "content-surface", "bg-subtle", "bg-hover",
  "text-primary", "text-secondary", "text-accent", "accent",
  "border-default", "border-subtle",
  "status-error", "status-success", "status-warning",
  "radius-md", "radius-lg", "space-1", "space-2", "space-3", "space-4", "space-5", "space-6",
  "on-primary", "on-accent", "focus",
  "radius-control", "radius-panel", "radius-popover", "control-height",
  "motion-state", "motion-popover", "motion-panel",
  "font-size-base", "font-scale", "color-mode", "density",
  "reduced-motion", "ui-density", "ui-font-size", "reduce-motion",
]);

const srcRoot = new URL("../src/", import.meta.url);
const sourceFiles = (await readdir(srcRoot)).filter((name) => name.endsWith(".js"));
const sources = new Map(await Promise.all(sourceFiles.map(async (name) => [
  name,
  await readFile(new URL(name, srcRoot), "utf8"),
])));

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "");
}

// Returns the text of the @supports block whose condition starts with `condition`, plus the text outside it.
function splitGuard(css, condition) {
  const start = css.indexOf(condition);
  assert.notEqual(start, -1, `missing guard ${condition}`);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    if (css[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        return { guarded: css.slice(open, index + 1), outside: css.slice(0, start) + css.slice(index + 1) };
      }
    }
  }
  assert.fail(`unterminated guard ${condition}`);
}

function declarations(css) {
  return [...css.matchAll(/([-\w]+)\s*:\s*([^;{}]*)/g)].map(([, name, value]) => ({ name, value }));
}

test("frontend reads only the theme names Desktop pushes", () => {
  const read = new Set();
  for (const source of sources.values()) {
    for (const [, name] of source.matchAll(/--xsec-([a-z0-9-]+)/g)) read.add(name);
  }
  assert.ok(read.size > 0, "frontend reads no host theme tokens");
  const unknown = [...read].filter((name) => !HOST_THEME_NAMES.has(name));
  assert.deepEqual(unknown, [], "frontend reads host tokens that Desktop does not push");
});

test("text-accent is only a solid fill and accent carries text and focus", () => {
  const css = stripComments([...sources.values()].join("\n"));
  for (const token of ["var(--ui-accent-fill)", "var(--xsec-text-accent"]) {
    const misuse = declarations(css).filter(({ name, value }) =>
      value.includes(token) && name !== "background" && !name.startsWith("--"));
    assert.deepEqual(misuse, [], `${token} must only fill backgrounds, not colour text or outlines`);
  }
  const theme = stripComments(sources.get("theme.js"));
  assert.match(theme, /--ui-accent:\s*var\(--xsec-accent,/);
  assert.match(theme, /--ui-accent-fill:\s*var\(--xsec-text-accent,/);
  assert.match(theme, /--ui-on-accent:\s*var\(--xsec-on-accent,/);
});

test("color-mix() appears only in a @supports guard that has solid fallbacks outside it", () => {
  const theme = stripComments(sources.get("theme.js"));
  const styles = stripComments(sources.get("styles.js"));
  assert.doesNotMatch(stripComments([...sources.values()].join("\n")), /oklch\(from/);
  assert.doesNotMatch(styles, /color-mix\(/, "styles.js must not mix colours directly");

  const { guarded, outside } = splitGuard(theme, "@supports (color: color-mix(");
  assert.match(guarded, /color-mix\(/);
  assert.doesNotMatch(outside, /color-mix\(/, "a colour mix outside the guard breaks old WebViews");

  const overridden = [...guarded.matchAll(/(--[a-z0-9-]+)\s*:/g)].map(([, name]) => name);
  assert.ok(overridden.length > 0);
  for (const name of overridden) {
    assert.match(outside, new RegExp(`${name}\\s*:`), `${name} needs a solid value outside the @supports guard`);
  }
});
