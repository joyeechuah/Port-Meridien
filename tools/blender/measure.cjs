// Measures the harbour boat on this computer's real GPU: what it costs to draw built in code and from the Blender
// model (the same scene, camera, hour and picture size), and how long a frame takes when the model replaces the boat
// while it is being sailed. Development only. From the repository root, after npm ci:
//     node tools/blender/measure.cjs [runs] > results.json
/* global BOAT, BOAT_MODEL, FOOT, MODELS, P, PIER, TRAFFIC, applyDayNight, boatPlace, camera, driveUpdate, renderer, save, scene, state */
// It refuses to report numbers from a software renderer. They are this computer's numbers, not a phone's.
const { spawn } = require("child_process");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", ".."),
  PORT = process.env.PORT || "4184",
  RUNS = Number(process.argv[2]) || 3;
const URL = `http://127.0.0.1:${PORT}/index.html?scale=1`;
const q = (a, p) => {
  const s = a.slice().sort((x, y) => x - y);
  return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : null;
};

const launch = () => chromium.launch({ channel: "chromium", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"] });

// opens the game and drives out to the pier; hold keeps the model back until the returned release() is called
async function open(browser, model, hold) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  let release = () => {};
  if (hold) {
    const held = new Promise((r) => (release = r));
    await page.route((u) => u.pathname.endsWith(".glb"), async (r) => {
      await held;
      await r.continue();
    });
  }
  await page.addInitScript(() => {
    window.__autostart = window.__noHints = window.__noCrime = 1;
    window.__modelWait = 6e5;
  });
  await page.goto(URL + (model ? "&models=glb" : ""));
  await page.waitForFunction(() => state==='GARAGE'&&MODELS.started, null, { timeout: 240000 });
  if (model && !hold) await page.waitForFunction(() => !!BOAT.skin, null, { timeout: 60000 });
  await page.click("#drive");
  await page.waitForFunction(() => state==='DRIVE', null, { timeout: 60000 });
  // the same noon and the same spot beside the pier every time, with the traffic out of the way
  await page.evaluate(() => {
    for (const t of TRAFFIC) {
      t.e = null;
      t.lost = false;
      t.wx = t.wz = 1e6;
    }
    save.todMode = 2;
    save.tod = 13;
    P.x = PIER.x0 - 14;
    P.z = 0;
    P.h = Math.PI / 2;
    P.vx = P.vz = 0;
    driveUpdate(1 / 60);
  });
  await page.waitForTimeout(3000);
  return { page, release };
}

// 300 draws of the same view in one task, each waited for (readPixels), so neither the screen's refresh nor the
// game's own work is in the numbers
async function draw(browser, model) {
  const { page } = await open(browser, model, false);
  const r = await page.evaluate(() => {
    applyDayNight();boatPlace(0);
    const R=renderer,gl=R.getContext(),px=new Uint8Array(4),ms=[];let cost=null;
    camera.position.set(BOAT.x-Math.sin(BOAT.h)*9.5,4.6,BOAT.z-Math.cos(BOAT.h)*9.5);
    camera.lookAt(BOAT.x+Math.sin(BOAT.h)*9,1.2,BOAT.z+Math.cos(BOAT.h)*9);camera.updateProjectionMatrix();
    R.info.autoReset=false;
    for(let i=0;i<330;i++){
      R.info.reset();const t0=performance.now();
      R.render(scene,camera);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
      if(i>=30)ms.push(performance.now()-t0);
      cost={calls:R.info.render.calls,triangles:R.info.render.triangles}}
    R.info.autoReset=true;
    const x=gl.getExtension("WEBGL_debug_renderer_info");
    return{ms,cost,memory:{geometries:R.info.memory.geometries,textures:R.info.memory.textures},
      size:[R.domElement.width,R.domElement.height],gpu:x?gl.getParameter(x.UNMASKED_RENDERER_WEBGL):"unknown"}});
  await page.close();
  return r;
}

// sails at full power, lets the model arrive, and keeps sailing: frame times before, across and after the swap. Each
// time in a new browser, as on a first visit: one that has drawn the model before keeps its programs, and made the
// swap look five to ten times quicker (about 75 ms, not 400 to 700)
async function swap() {
  const browser = await launch();
  try {
    return await swapIn(browser);
  } finally {
    await browser.close();
  }
}
async function swapIn(browser) {
  const { page, release } = await open(browser, true, true);
  await page.keyboard.press("f");
  await page.evaluate(() => {
    FOOT.x = BOAT.x;
    FOOT.z = PIER.z0 + 0.8;
    FOOT.y = PIER.y;
    FOOT.h = Math.PI;
    driveUpdate(1 / 60);
  });
  await page.keyboard.press("e");
  await page.waitForFunction(() => BOAT.on, null, { timeout: 10000 });
  await page.keyboard.down("w");
  await page.evaluate(() => {
    window.__t = [];
    (function f() {
      window.__t.push(performance.now());
      requestAnimationFrame(f);
    })();
  });
  await page.waitForTimeout(5000);
  release();
  await page.waitForFunction(() => BOAT.skin&&BOAT.skin.ms!==undefined, null, { timeout: 60000 });
  await page.waitForTimeout(5000);
  const r = await page.evaluate(() => ({ t: window.__t, at: BOAT.skin.at, swapMs: BOAT.skin.ms, sailing: BOAT.on, speed: BOAT.v }));
  await page.keyboard.up("w");
  const d = r.t.slice(1).map((t, i) => ({ t, ms: t - r.t[i] }));
  const part = (f) => {
    const a = d.filter(f).map((x) => x.ms);
    return { frames: a.length, p50: q(a, 0.5), p95: q(a, 0.95), max: q(a, 1) };
  };
  return {
    before: part((x) => x.t < r.at - 500),
    // from half a second before the look changes, so that receiving and reading the model is in it too
    across: part((x) => x.t >= r.at - 500 && x.t <= r.at + 1000),
    after: part((x) => x.t > r.at + 1000),
    swapMs: r.swapMs,
    stillSailing: r.sailing,
    speed: +r.speed.toFixed(1),
  };
}

(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, "tests", "support", "server.js")], { env: { ...process.env, PORT }, stdio: ["ignore", "pipe", "inherit"] });
  let browser = null;
  try {
    // our own server or nothing: another checkout's could already be on the port
    await new Promise((ok, no) => {
      server.stdout.once("data", ok);
      server.once("exit", () => no(new Error("the server didn't start: is port " + PORT + " in use?")));
    });
    browser = await launch();
    const out = { date: new Date().toISOString(), browser: browser.version(), runs: RUNS, gpu: "", size: [], draw: { code: [], model: [] }, swapWhileSailing: [] };
    for (let i = 0; i < RUNS; i++)
      // the order alternates, so warming up favours neither
      for (const mode of i % 2 ? ["model", "code"] : ["code", "model"]) {
        const r = await draw(browser, mode === "model");
        if (/swiftshader|software|basic render|unknown/i.test(r.gpu)) throw new Error("not a real GPU: " + r.gpu);
        out.gpu = r.gpu;
        out.size = r.size;
        out.draw[mode].push({ ...r.cost, ...r.memory, p50: q(r.ms, 0.5), p95: q(r.ms, 0.95) });
        console.error(mode, JSON.stringify(out.draw[mode].at(-1)));
      }
    for (let i = 0; i < RUNS; i++) {
      out.swapWhileSailing.push(await swap());
      console.error("swap", JSON.stringify(out.swapWhileSailing.at(-1)));
    }
    console.log(JSON.stringify(out, null, 2));
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
})().catch((e) => {
  console.error("measure failed:", e.message);
  process.exitCode = 1;
});
