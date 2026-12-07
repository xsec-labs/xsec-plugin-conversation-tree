// Runs the conversation-tree browser checks. It serves the frontend module and page.html on
// 127.0.0.1, starts headless Chrome, drives it over the DevTools protocol and exits 1 when a
// check fails. Needs Node 22 or later and Chrome or Chromium; CHROME_BIN picks the binary.
//
//   node test/frontend_ui/run.mjs [--frontend <path/to/index.js>] [--screenshots <dir>]
//
// --frontend runs the same checks against another build of the frontend module.
// --screenshots writes light and dark PNGs at 1440, 880, 560 and 320 px for the tree and inspector views.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const defaultFrontend = resolve(here, "../../com.xsec.desktop/frontend/index.js");
const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];
const CONTENT_TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" };

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

function parseArgs(argv) {
  const options = { frontend: defaultFrontend, screenshots: "" };
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (value === undefined) throw new Error(`missing value for ${flag}`);
    if (flag === "--frontend") options.frontend = resolve(value);
    else if (flag === "--screenshots") options.screenshots = resolve(value);
    else throw new Error(`unknown argument: ${flag}`);
  }
  return options;
}

function findChrome() {
  const found = CHROME_CANDIDATES.find((candidate) => candidate && existsSync(candidate));
  if (!found) throw new Error("Chrome or Chromium not found; set CHROME_BIN to its path");
  return found;
}

function startServer(frontend) {
  const files = {
    "/page.html": join(here, "page.html"),
    "/harness.js": join(here, "harness.js"),
    "/frontend/index.js": frontend,
  };
  const server = createServer((request, response) => {
    const file = files[new URL(request.url, "http://127.0.0.1").pathname];
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "content-type": CONTENT_TYPES[extname(file)], "cache-control": "no-store" });
    response.end(readFileSync(file));
  });
  return new Promise((resolveStart) => server.listen(0, "127.0.0.1", () => resolveStart(server)));
}

async function launchChrome(chromePath, profile) {
  const child = spawn(chromePath, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", "--remote-allow-origins=*",
    `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-1000);
  });
  const file = join(profile, "DevToolsActivePort");
  const deadline = Date.now() + 20000;
  for (;;) {
    if (existsSync(file)) {
      const [port, path] = readFileSync(file, "utf8").split("\n");
      if (port && path?.trim()) return { child, url: `ws://127.0.0.1:${port}${path.trim()}` };
    }
    if (child.exitCode !== null || Date.now() > deadline) {
      child.kill();
      throw new Error(`Chrome did not open a DevTools port: ${stderr.trim() || chromePath}`);
    }
    await sleep(100);
  }
}

// Resolves with the promise's value, or rejects with message after ms. The timer is cleared
// either way, so it cannot keep the process alive.
function within(promise, ms, message) {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}

// Stops Chrome and waits for it to exit, killing it if it ignores the first signal.
async function stopChrome(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill();
  try {
    await within(exited, 5000, "Chrome did not exit");
  } catch {
    child.kill("SIGKILL");
    await exited;
  }
}

// Chrome can still write to its profile for a moment after it exits, so retry the removal and
// only warn if it keeps failing: cleanup must not change the result of the checks.
async function removeProfile(profile) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      rmSync(profile, { recursive: true, force: true });
      return;
    } catch {
      await sleep(200);
    }
  }
  console.warn(`could not remove Chrome profile ${profile}`);
}

// A small DevTools protocol client: request/response by id, plus one-shot event waits.
function connect(url) {
  const ws = new WebSocket(url);
  const pending = new Map();
  const listeners = new Set();
  let nextId = 0;
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id === undefined) {
      for (const listener of listeners) listener(message);
      return;
    }
    const call = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) call.reject(new Error(`${call.method}: ${message.error.message}`));
    else call.resolve(message.result);
  });
  return {
    opened: new Promise((resolveOpen, rejectOpen) => {
      ws.addEventListener("open", resolveOpen, { once: true });
      ws.addEventListener("error", () => rejectOpen(new Error("DevTools connection failed")), { once: true });
    }),
    send(method, params = {}, sessionId) {
      const id = ++nextId;
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      return new Promise((resolveCall, rejectCall) => pending.set(id, { method, resolve: resolveCall, reject: rejectCall }));
    },
    nextEvent(method, sessionId) {
      return new Promise((resolveEvent) => {
        const listener = (message) => {
          if (message.method === method && message.sessionId === sessionId) {
            listeners.delete(listener);
            resolveEvent(message.params);
          }
        };
        listeners.add(listener);
      });
    },
    close() {
      ws.close();
    },
  };
}

async function evaluate(cdp, sessionId, expression) {
  const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

// The harness module runs after the page loads, so wait for the global it defines.
async function waitForHarness(cdp, sessionId) {
  const deadline = Date.now() + 10000;
  while (!(await evaluate(cdp, sessionId, "Boolean(window.conversationTreeTests)"))) {
    if (Date.now() > deadline) throw new Error("test harness did not start");
    await sleep(100);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const chromePath = findChrome();
  const server = await startServer(options.frontend);
  const { port } = server.address();
  const profile = mkdtempSync(join(tmpdir(), "conversation-tree-frontend-ui-"));
  const chrome = await launchChrome(chromePath, profile);
  const cdp = connect(chrome.url);
  let failures = 0;
  try {
    await cdp.opened;
    await cdp.send("Browser.setDownloadBehavior", { behavior: "deny" });
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    await cdp.send("Page.enable", {}, sessionId);
    const loaded = cdp.nextEvent("Page.loadEventFired", sessionId);
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}/page.html` }, sessionId);
    await within(loaded, 20000, "test page did not load");
    await waitForHarness(cdp, sessionId);

    const setScheme = (scheme) =>
      cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] }, sessionId);
    const setViewport = ({ width, height }) =>
      cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);

    const cases = await evaluate(cdp, sessionId, "window.conversationTreeTests.cases");
    for (const testCase of cases) {
      await setScheme(testCase.scheme);
      await setViewport(testCase.viewport);
      const result = await evaluate(cdp, sessionId, `window.conversationTreeTests.run(${JSON.stringify(testCase.name)})`);
      if (result.ok) {
        console.log(`ok    ${result.name}`);
      } else {
        failures += 1;
        console.log(`FAIL  ${result.name}\n      ${result.error}`);
      }
    }
    console.log(`${cases.length - failures} of ${cases.length} checks passed`);

    if (options.screenshots) {
      mkdirSync(options.screenshots, { recursive: true });
      const shots = await evaluate(cdp, sessionId, "window.conversationTreeTests.screenshots");
      for (const shot of shots) {
        await setScheme(shot.scheme);
        await setViewport(shot.viewport);
        const height = await evaluate(cdp, sessionId, `window.conversationTreeTests.setupView(${JSON.stringify(shot.view)}, ${JSON.stringify(shot.scheme)})`);
        const { data } = await cdp.send("Page.captureScreenshot", {
          format: "png",
          captureBeyondViewport: true,
          clip: { x: 0, y: 0, width: shot.viewport.width, height: Math.min(height, shot.viewport.height), scale: 1 },
        }, sessionId);
        const file = join(options.screenshots, `${shot.name}.png`);
        writeFileSync(file, Buffer.from(data, "base64"));
        console.log(`shot  ${file}`);
      }
    }
  } finally {
    cdp.close();
    server.close();
    await stopChrome(chrome.child);
    await removeProfile(profile);
  }
  process.exitCode = failures ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
