#!/usr/bin/env node
// Hardware WebGL benchmark & optional screenshot capture comparing Procedural vs ?models=glb vehicles.
// Usage: node tools/blender/measure-vehicle.cjs [port] [--shots <dir>]
const { chromium } = require("@playwright/test");
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const argv = process.argv.slice(2);
const shotsIdx = argv.indexOf("--shots");
const SHOTS_DIR = shotsIdx >= 0 ? argv[shotsIdx + 1] : "";
const PORT = Number(argv.find((a, i) => /^\d+$/.test(a) && i !== shotsIdx + 1)) || 4199;

async function waitForServer(url, ms = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Server failed to start at " + url);
}

async function runMode(browser, query, tag) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const requests = [];
  page.on("request", (req) => {
    if (/GLTFLoader|\.glb/i.test(req.url())) requests.push(req.url());
  });
  await page.addInitScript(() => { window.__autostart = true; });
  await page.goto(`http://127.0.0.1:${PORT}/index.html${query}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.getElementById("gui") && !document.getElementById("gui").classList.contains("hide"), { timeout: 60000 });
  if (query.includes("models=glb")) {
    await page.waitForFunction(() => {
      if (typeof MODELS === "undefined" || typeof CAR_GLB_SPECS === "undefined") return false;
      return Object.values(CAR_GLB_SPECS).every((s) => {
        const m = MODELS.files.get(s.url);
        return m && m.state === "ready";
      });
    }, { timeout: 25000 });
  }
  // Open Auto Gallery showroom & select a GT car for like-for-like showroom comparison
  await page.evaluate(() => {
    if (typeof openDealer === "function" && typeof CARS !== "undefined") {
      openDealer();
      const idx = CARS.findIndex((c) => c.shape === "gt");
      if (idx >= 0 && typeof dPick === "function") dPick(idx);
    }
  });
  await page.waitForTimeout(700);
  if (SHOTS_DIR) {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS_DIR, `showroom_gt_${tag}.png`) });
  }
  const metrics = await page.evaluate(async () => {
    const gl = document.getElementById("c").getContext("webgl2") || document.getElementById("c").getContext("webgl");
    const dbg = gl && gl.getExtension("WEBGL_debug_renderer_info");
    const rendererStr = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "unknown";
    const times = [];
    let last = performance.now();
    await new Promise((res) => {
      let n = 0;
      const tick = (now) => {
        if (n > 5) times.push(now - last);
        last = now;
        if (++n >= 75) res();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    times.sort((a, b) => a - b);
    const avg = times.reduce((s, v) => s + v, 0) / times.length;
    const p95 = times[Math.floor(times.length * 0.95)];
    const glbStates = {};
    if (typeof MODELS !== "undefined" && typeof CAR_GLB_SPECS !== "undefined") {
      for (const [k, s] of Object.entries(CAR_GLB_SPECS)) {
        const m = MODELS.files.get(s.url);
        glbStates[k] = m ? { state: m.state, ms: m.ms } : null;
      }
    }
    return {
      gpu: rendererStr,
      framesMeasured: times.length,
      avgFrameMs: +avg.toFixed(2),
      p95FrameMs: +p95.toFixed(2),
      avgFps: +(1000 / avg).toFixed(1),
      programs: typeof renderer !== "undefined" && renderer.info.programs ? renderer.info.programs.length : 0,
      calls: typeof renderer !== "undefined" ? renderer.info.render.calls : 0,
      triangles: typeof renderer !== "undefined" ? renderer.info.render.triangles : 0,
      glbStates,
      glError: gl ? gl.getError() : -1,
    };
  });
  await ctx.close();
  return { query, extraRequests: requests.length, ...metrics };
}

(async () => {
  const srv = spawn(process.execPath, [path.join(ROOT, "tests", "support", "server.js")], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });
  try {
    await waitForServer(`http://127.0.0.1:${PORT}/index.html`);
    const browser = await chromium.launch({
      headless: true,
      args: ["--use-gl=angle", "--use-angle=d3d11", "--ignore-gpu-blocklist"],
    });
    const procedural = await runMode(browser, "", "procedural");
    const glb = await runMode(browser, "?models=glb", "glb");
    await browser.close();
    console.log(JSON.stringify({ procedural, glb }, null, 2));
  } finally {
    srv.kill();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
