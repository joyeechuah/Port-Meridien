// The harbour boat from the Blender model (?models=glb), drawn with real WebGL. On machines without a GPU (CI) Chrome
// draws with SwiftShader, a software renderer: these numbers prove what the scene asks of the GPU (draw calls,
// triangles, programs) and that it draws by day and night, with and without shadows, not how fast a phone runs it.
// Every picture is attached to the test's report (procedural "before" and model "after" from the same cameras).
const fs = require("fs");
const path = require("path");
const { test, expect } = require("./support/game");

const GLB = "/assets/models/harbour-boat-1.glb";
const OUT = process.env.MODEL_SHOTS || ""; // a folder to keep the pictures in as well (for the pull request)

// on the shore lane beside the pier, so the sun's shadow camera (which follows the player) covers the boat; traffic away
async function harbour(game) {
  await game.driveOut();
  await game.park();
  await game.eval(() => {
    const T = __T, P = T.P;
    for (const t of T.TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    P.x = T.PIER.x0 - 14; P.z = 0; P.h = Math.PI / 2; P.vx = P.vz = 0; T.driveUpdate(1 / 60);
  });
  await game.frames(3);
}
// the boat drawn once from a camera placed around it (yaw in degrees from its bow, distance, height): the canvas read
// back in the same task as the draw, so neither the HUD nor the next frame is in it; and what that draw cost
function shot(game, { yaw = 35, dist = 9, up = 3.2, tod = 13, only = false, wake = false } = {}) {
  return game.eval(async ({ yaw, dist, up, tod, only, wake }) => {
    const T = __T, B = T.BOAT, R = T.renderer, cam = T.camera;
    T.save.todMode = tod > 20 ? 4 : 2; T.save.tod = tod; T.applyDayNight();
    T.boatPlace(0);
    const a = B.h + (yaw * Math.PI) / 180;
    cam.position.set(B.x + Math.sin(a) * dist, B.y + up, B.z + Math.cos(a) * dist);
    cam.lookAt(B.x, B.y + 0.6, B.z); cam.updateProjectionMatrix();
    // "only": the boat and its wake alone (the lights stay), to count what the boat itself costs
    const hidden = [];
    if (only) for (const o of T.scene.children) if (o !== B.m && !o.isLight && o.visible) { o.visible = false; hidden.push(o); }
    const wv = B.wake.visible, wo = B.wake.material.opacity;
    if (wake) { B.wake.visible = true; B.wake.material.opacity = 0.2; }
    const sh = R.shadowMap.enabled, cost = {};
    const draw = () => { R.info.autoReset = false; R.info.reset(); R.render(T.scene, cam); const r = { calls: R.info.render.calls, triangles: R.info.render.triangles }; R.info.autoReset = true; return r; };
    cost.withShadows = draw();
    // the main pass alone: the same draw with the shadow map's pass left out (shadows are drawn from the last map)
    R.shadowMap.autoUpdate = false; cost.main = draw(); R.shadowMap.autoUpdate = true;
    const url = R.domElement.toDataURL("image/png");
    B.wake.visible = wv; B.wake.material.opacity = wo;
    for (const o of hidden) o.visible = true;
    R.shadowMap.enabled = sh;
    // brightness of the picture (a blank frame has no variation)
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const x = c.getContext("2d"); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let n = 0, s = 0, s2 = 0, red = 0;
    for (let i = 0; i < d.length; i += 4 * 7) { const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; s += l; s2 += l * l; n++; if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) red++; }
    const mean = s / n;
    return { url, size: [img.width, img.height], cost, mean, sd: Math.sqrt(Math.max(0, s2 / n - mean * mean)), red };
  }, { yaw, dist, up, tod, only, wake });
}
function keep(name, s) {
  const png = Buffer.from(s.url.split(",")[1], "base64");
  test.info().attach(name, { body: png, contentType: "image/png" });
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, name + ".png"), png); }
}
const ready = (game) => game.page.waitForFunction(() => { const f = __T.MODELS.files.get(__T.BOAT_MODEL); return f && f.state === "ready"; }, null, { timeout: 300000, polling: 100 });

test.describe("the Blender boat drawn @webgl", () => {
  test("what the boat costs to draw, built in code and from the model, from the same cameras @webgl", async ({ game }) => {
    const results = {};
    for (const mode of ["code", "model"]) {
      await game.open({ render: true, path: mode === "model" ? "/index.html?scale=1&models=glb" : "/index.html?scale=1" });
      if (mode === "model") await ready(game);
      await harbour(game);
      const boat = await shot(game, { only: true, wake: true });
      const view = await shot(game, { yaw: 180, dist: 9.5, up: 4.6 }); // where the boat's own camera sits, behind it
      results[mode] = { size: view.size, boatAlone: boat.cost, harbourView: view.cost };
      for (const [name, o] of [["front-quarter", { yaw: 35 }], ["rear-quarter", { yaw: 155 }], ["side", { yaw: 90, dist: 11, up: 1.6 }], ["chase-camera", { yaw: 180, dist: 9.5, up: 4.6 }]])
        keep(`${mode}-${name}-day`, await shot(game, o));
    }
    test.info().annotations.push({ type: "draw cost (renderer.info)", description: JSON.stringify(results) });
    // like for like: both drawn at the same size (?scale=1 holds it; AUTO had drawn one of them at three quarters)
    expect(results.model.size).toEqual(results.code.size);
    // the boat and its wake: 17 draws built in code (16 parts and the wake); 3 from the model (2 meshes and the wake)
    expect(results.code.boatAlone.main.calls).toBe(17);
    expect(results.model.boatAlone.main.calls).toBe(3);
    expect(results.model.boatAlone.main.triangles).toBeLessThanOrEqual(5001);
    expect(results.model.harbourView.main.calls).toBeLessThan(results.code.harbourView.main.calls);
  });

  test("the model uses only programs built while the game loaded, so changing the boat's look builds none @webgl", async ({ game, page }) => {
    let release;
    const held = new Promise((r) => (release = r));
    // held back on purpose while the car drives out, which takes longer than the game's 20 s limit on a software GPU
    await page.addInitScript(() => (window.__modelWait = 600000));
    await page.route((u) => u.pathname === GLB, async (r) => { await held; return r.continue().catch(() => {}); });
    await game.open({ render: true, path: "/index.html?scale=1&models=glb" });
    await harbour(game);
    // note the boat's programs the moment compile() returns, in the same task, before any frame can draw it; and
    // count how often it is drawn after that. (r128 keeps every program a material has used in "programs")
    await game.eval(() => {
      const T = __T, R = T.renderer, compile = R.compile;
      window.__programs = () => [T.BOAT.skin.hull, T.BOAT.skin.glass].map((m) => [...(R.properties.get(m.material).programs || new Map()).values()].map((p) => p.id));
      window.__drawn = [0, 0];
      // every program there is before the model arrives
      window.__known = R.info.programs.map((p) => p.id);
      R.compile = function (...a) {
        // building a program waits for the frames already queued, and a software GPU can be many seconds behind (9 s
        // once, 70 s another time, when the build itself took under 0.1 s): wait for those first, and time them apart
        const gl = R.getContext(), q0 = performance.now();
        if (T.BOAT.skin && !window.__atCompile) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        const queued = performance.now() - q0;
        const r = compile.apply(this, a);
        if (T.BOAT.skin && !window.__atCompile) {
          window.__atCompile = { programs: window.__programs(), drawn: window.__drawn.slice(), queued };
          [T.BOAT.skin.hull, T.BOAT.skin.glass].forEach((m, i) => (m.onBeforeRender = () => window.__drawn[i]++));
        }
        return r;
      };
    });
    release();
    await ready(game);
    const right = await game.eval(() => ({ ms: __T.BOAT.skin.ms, at: window.__atCompile }));
    // one program each, built before any frame drew the boat
    expect(right.at.drawn).toEqual([0, 0]);
    expect(right.at.programs.map((p) => p.length)).toEqual([1, 1]);
    // and both were there already: building the hull's took 0.4 to 0.7 s on a laptop's GPU in a browser that hadn't
    // drawn it before, a freeze if it happens while you sail. The loading screen's warm-up builds it instead
    const known = await game.eval(() => window.__known);
    expect(right.at.programs.flat().filter((id) => !known.includes(id)), "programs built by the swap").toEqual([]);
    // the swap itself, without that wait. How smooth it is on a real GPU: tools/blender/measure.cjs
    const own = Math.round(right.ms - right.at.queued);
    test.info().annotations.push({ type: "swap (SwiftShader, ms)", description: JSON.stringify({ swap: own, queuedFramesFirst: Math.round(right.at.queued) }) });
    expect(own).toBeLessThan(2000);
    // drawn for certain (from a camera beside it), and still with only the programs built ahead
    await shot(game, { yaw: 35 });
    const later = await game.eval(() => ({ drawn: window.__drawn, programs: window.__programs() }));
    expect(Math.min(...later.drawn)).toBeGreaterThan(0);
    expect(later.programs).toEqual(right.at.programs);
  });

  test("the model is drawn by day and by night (its navigation lights lit), with its shadow @webgl", async ({ game }) => {
    await game.open({ render: true, path: "/index.html?scale=1&models=glb" });
    await ready(game);
    await harbour(game);
    const day = await shot(game, { yaw: 35 }), night = await shot(game, { yaw: 35, tod: 22.5 }), sunset = await shot(game, { yaw: 35, tod: 17.75 });
    keep("model-front-quarter-night", night);
    keep("model-front-quarter-sunset", sunset);
    expect(day.sd).toBeGreaterThan(10);
    expect(night.mean).toBeLessThan(day.mean - 20);
    // the port light (red, emissive) still shows at night
    expect(night.red).toBeGreaterThan(0);
    // and the GRAPHICS settings change only the picture's sharpness, not what the boat is drawn with
    for (const gfx of [0, 1, 2]) {
      const r = await game.eval((g) => { __T.save.gfx = g; return [__T.BOAT.skin.hull.material.type, __T.BOAT.m.children.length]; }, gfx);
      expect(r).toEqual(["MeshStandardMaterial", 3]);
    }
    expect(await game.eval(() => __T.renderer.getContext().getError())).toBe(0);
  });

  test("the boat's polished steel looks like metal in daylight, not black @webgl", async ({ game }) => {
    await game.open({ render: true, path: "/index.html?scale=1&models=glb" });
    await ready(game);
    await harbour(game);
    // only the steel parts (rails, cleats, bezels: texel 4 of the 16 in the palette), drawn by the game's renderer with
    // its own lights at 13:00 over magenta, so every other pixel is steel. A full metal shows only what it reflects,
    // and the game gives this material nothing to reflect: the rails came out black, though not in Blender
    const steel = await game.eval(async () => {
      const T = __T, B = T.BOAT, R = T.renderer, cam = T.camera, hull = B.skin.hull, g = hull.geometry;
      T.save.todMode = 2; T.save.tod = 13; T.applyDayNight(); T.boatPlace(0);
      const uv = g.attributes.uv, ix = g.index, keep = [];
      for (let i = 0; i < ix.count; i += 3) if (Math.floor(uv.getX(ix.getX(i)) * 16) === 4) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2));
      const part = g.clone(); part.setIndex(keep);
      const only = new THREE.Mesh(part, hull.material), was = [];
      for (const o of [...T.scene.children, ...B.m.children]) if (o !== B.m && !o.isLight && o.visible) { o.visible = false; was.push(o); }
      B.m.add(only);
      const a = B.h + (35 * Math.PI) / 180, clear = R.getClearColor(new THREE.Color()), alpha = R.getClearAlpha(), bg = T.scene.background;
      cam.position.set(B.x + Math.sin(a) * 9, B.y + 3.2, B.z + Math.cos(a) * 9); cam.lookAt(B.x, B.y + 0.6, B.z); cam.updateProjectionMatrix();
      T.scene.background = null; R.setClearColor(new THREE.Color(1, 0, 1), 1);
      R.render(T.scene, cam);
      const url = R.domElement.toDataURL("image/png");
      B.m.remove(only); part.dispose(); for (const o of was) o.visible = true;
      T.scene.background = bg; R.setClearColor(clear, alpha);
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let n = 0, s = 0;
      for (let i = 0; i < d.length; i += 4) {
        // skip the magenta, and the edges smoothed into it
        if (Math.min(d[i], d[i + 2]) - d[i + 1] > 25) continue;
        s += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; n++;
      }
      return { triangles: keep.length / 3, pixels: n, mean: n ? s / n : 0 };
    });
    test.info().annotations.push({ type: "steel at 13:00", description: JSON.stringify(steel) });
    expect(steel.triangles).toBeGreaterThan(100);
    expect(steel.pixels).toBeGreaterThan(50);
    // at least a mid grey on average (of 255), shaded sides included
    expect(steel.mean).toBeGreaterThan(90);
  });

  test("with shadows switched off (?shadows=off) the model draws the same way, without them @webgl", async ({ game }) => {
    await game.open({ render: true, path: "/index.html?scale=1&models=glb&shadows=off" });
    await ready(game);
    await harbour(game);
    const s = await shot(game, { yaw: 35 });
    keep("model-front-quarter-day-no-shadows", s);
    expect(s.sd).toBeGreaterThan(10);
    expect(await game.eval(() => __T.renderer.shadowMap.enabled)).toBe(false);
    const n = await shot(game, { yaw: 35, tod: 22.5 });
    keep("model-front-quarter-night-no-shadows", n);
    expect(await game.eval(() => __T.renderer.getContext().getError())).toBe(0);
  });

  test("the boat built in code, by night, for comparison @webgl", async ({ game }) => {
    await game.open({ render: true, path: "/index.html?scale=1" });
    await harbour(game);
    keep("code-front-quarter-night", await shot(game, { yaw: 35, tod: 22.5 }));
  });
});
