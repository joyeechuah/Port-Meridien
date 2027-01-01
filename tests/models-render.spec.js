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
    // Apply the chosen sun direction and camera before drawing this frame.
    syncRenderView();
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
    let n = 0, s = 0, s2 = 0;
    for (let i = 0; i < d.length; i += 4 * 7) { const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; s += l; s2 += l * l; n++; }
    const mean = s / n;
    return { url, size: [img.width, img.height], cost, mean, sd: Math.sqrt(Math.max(0, s2 / n - mean * mean)) };
  }, { yaw, dist, up, tod, only, wake });
}
// one kind of surface on the boat (its texel of the 16 in the model's palette), drawn alone by the game's renderer with
// its own lights: the average colour of its pixels. The background is one the surface isn't (green behind red, magenta
// behind the rest), so every other pixel is the surface. glow: how strongly it gives off light of its own
function surface(game, texel, { yaw = 35, dist = 9, up = 3.2, tod = 13, glow = 1 } = {}) {
  return game.eval(async ({ texel, yaw, dist, up, tod, glow }) => {
    const T = __T, B = T.BOAT, R = T.renderer, cam = T.camera, hull = B.skin.hull, g = hull.geometry, onGreen = texel === 8;
    T.save.todMode = tod > 20 ? 4 : 2; T.save.tod = tod; T.applyDayNight(); T.boatPlace(0);
    const uv = g.attributes.uv, ix = g.index, keep = [];
    for (let i = 0; i < ix.count; i += 3) if (Math.floor(uv.getX(ix.getX(i)) * 16) === texel) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2));
    const part = g.clone(); part.setIndex(keep);
    const only = new THREE.Mesh(part, hull.material), was = [];
    for (const o of [...T.scene.children, ...B.m.children]) if (o !== B.m && !o.isLight && o.visible) { o.visible = false; was.push(o); }
    B.m.add(only);
    const a = B.h + (yaw * Math.PI) / 180, clear = R.getClearColor(new THREE.Color()), alpha = R.getClearAlpha(), bg = T.scene.background, glowed = hull.material.emissiveIntensity;
    cam.position.set(B.x + Math.sin(a) * dist, B.y + up, B.z + Math.cos(a) * dist); cam.lookAt(B.x, B.y + 0.6, B.z); cam.updateProjectionMatrix();
    syncRenderView();
    T.scene.background = null; R.setClearColor(onGreen ? new THREE.Color(0, 1, 0) : new THREE.Color(1, 0, 1), 1);
    hull.material.emissiveIntensity = glow;
    R.render(T.scene, cam);
    const url = R.domElement.toDataURL("image/png");
    hull.material.emissiveIntensity = glowed;
    B.m.remove(only); part.dispose(); for (const o of was) o.visible = true;
    T.scene.background = bg; R.setClearColor(clear, alpha);
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const x = c.getContext("2d"); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, rgb = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      // skip the background, and the edges smoothed into it
      if ((onGreen ? d[i + 1] - Math.max(d[i], d[i + 2]) : Math.min(d[i], d[i + 2]) - d[i + 1]) > 25) continue;
      for (let k = 0; k < 3; k++) rgb[k] += d[i + k];
      n++;
    }
    const [r, gr, b] = rgb.map((v) => (n ? v / n : 0));
    return { triangles: keep.length / 3, pixels: n, rgb: [r, gr, b].map((v) => Math.round(v)), mean: 0.3 * r + 0.59 * gr + 0.11 * b };
  }, { texel, yaw, dist, up, tod, glow });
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
    // and what each adds to the shadow map: its 16 parts, or the model's hull (its windscreen casts none)
    expect(results.code.boatAlone.withShadows.calls - results.code.boatAlone.main.calls).toBe(16);
    expect(results.model.boatAlone.withShadows.calls - results.model.boatAlone.main.calls).toBe(1);
  });

  // Building the hull's program took 0.4 to 0.7 s on a laptop's GPU in a browser that hadn't drawn it before: a freeze,
  // if it happens while you sail. The loading screen's warm-up builds it, and the windscreen's, for two stand-ins that
  // are never drawn (js/people.js boatWarm), and the model takes them over. How smooth that is: tools/blender/measure.cjs
  for (const [name, extra] of [["", ""], [", with shadows off", "&shadows=off"]])
    test(`changing the boat's look builds no shader program: loading has built the model's${name} @webgl`, async ({ game, page }) => {
      let release;
      const held = new Promise((r) => (release = r));
      // held back on purpose while the car drives out, which takes longer than the game's 20 s limit on a software GPU
      await page.addInitScript(() => (window.__modelWait = 600000));
      await page.route((u) => u.pathname === GLB, async (r) => { await held; return r.continue().catch(() => {}); });
      await game.open({ render: true, path: "/index.html?scale=1&models=glb" + extra });
      // the programs the stand-ins have: never drawn, they can only have got them from the warm-up
      const ids = (which) => game.eval((which) => {
        const T = __T, of = which === "stand-ins" ? T.BOAT.warm.children : [T.BOAT.skin.hull, T.BOAT.skin.glass];
        return of.map((m) => [...(T.renderer.properties.get(m.material).programs || new Map()).values()].map((p) => p.id));
      }, which);
      const all = () => game.eval(() => __T.renderer.info.programs.map((p) => p.id));
      const built = await ids("stand-ins");
      // (on a computer each has a second one: for its picture in the sea)
      expect(Math.min(...built.map((p) => p.length))).toBeGreaterThan(0);
      await harbour(game);
      // with nothing drawn meanwhile, any new program would be the swap's doing: there is none, of any kind
      await game.noRender();
      const before = await all();
      release();
      await ready(game);
      // (the shapes built in code may take theirs with them)
      expect((await all()).filter((id) => !before.includes(id))).toEqual([]);
      expect(await ids("model")).toEqual(built);
      const ms = await game.eval(() => __T.BOAT.skin.ms);
      test.info().annotations.push({ type: "swap (SwiftShader, ms)", description: String(ms) });
      expect(ms).toBeLessThan(500);
      // and once it is drawn for certain, those are still the programs it uses
      await game.withRender();
      await game.eval(() => { window.__drawn = [0, 0]; [__T.BOAT.skin.hull, __T.BOAT.skin.glass].forEach((m, i) => (m.onBeforeRender = () => window.__drawn[i]++)); });
      await shot(game, { yaw: 35 });
      expect(Math.min(...(await game.eval(() => window.__drawn)))).toBeGreaterThan(0);
      expect(await ids("model")).toEqual(built);
    });

  test("the model is drawn by day and by night, its navigation lights glow, and it looks the same at every GRAPHICS setting @webgl", async ({ game }) => {
    await game.open({ render: true, path: "/index.html?scale=1&models=glb" });
    await ready(game);
    await game.noRender();
    await harbour(game);
    // Hold the scene between manual captures so every preset sees the same boat pose.
    await game.eval(() => { tabIdle = true; });
    await game.withRender();
    const day = await shot(game, { yaw: 35 }), night = await shot(game, { yaw: 35, tod: 22.5 }), sunset = await shot(game, { yaw: 35, tod: 17.75 });
    keep("model-front-quarter-night", night);
    keep("model-front-quarter-sunset", sunset);
    expect(day.sd).toBeGreaterThan(10);
    expect(night.mean).toBeLessThan(day.mean - 20);
    // the red light to port (texel 8) and the green to starboard (9), up close at night. They give off light of their
    // own: without it each is at least a tenth darker (a red thing is red without it, so its colour alone proves nothing)
    const lights = {};
    for (const [name, texel, yaw, channel] of [["red", 8, 35, 0], ["green", 9, -35, 1]]) {
      const at = { yaw, dist: 3, up: 1.6, tod: 22.5 };
      const on = await surface(game, texel, { ...at, glow: 1 }), off = await surface(game, texel, { ...at, glow: 0 });
      lights[name] = { on: on.rgb, off: off.rgb, pixels: on.pixels };
      expect(on.pixels, name).toBeGreaterThan(20);
      expect(on.mean, name).toBeGreaterThan(off.mean * 1.1);
      // and it is the colour it should be
      expect(on.rgb[channel], name).toBe(Math.max(...on.rgb));
    }
    test.info().annotations.push({ type: "navigation lights at 22:30, glowing and not", description: JSON.stringify(lights) });
    // the pause menu's GRAPHICS button itself, three times round to where it started: the boat alone is drawn with the
    // same calls and triangles, and looks the same (?scale=1 keeps the picture's size, the rest of what it changes)
    const looks = [];
    for (let k = 0; k < 3; k++) {
      const gfx = await game.eval(() => { document.getElementById("pGfx").onclick(); return __T.save.gfx; });
      const s = await shot(game, { yaw: 35, only: true });
      looks.push({ gfx, mean: s.mean, main: s.cost.main });
    }
    test.info().annotations.push({ type: "the boat alone at each GRAPHICS setting", description: JSON.stringify(looks) });
    expect(looks.map((l) => l.gfx).sort()).toEqual([0, 1, 2]);
    expect(looks[0].mean).toBeGreaterThan(1);
    for (const l of looks.slice(1)) {
      expect(l.main).toEqual(looks[0].main);
      expect(Math.abs(l.mean - looks[0].mean)).toBeLessThan(0.5);
    }
    expect(await game.eval(() => __T.renderer.getContext().getError())).toBe(0);
  });

  test("the boat's polished steel looks like metal in daylight, not black @webgl", async ({ game }) => {
    await game.open({ render: true, path: "/index.html?scale=1&models=glb" });
    await ready(game);
    await harbour(game);
    // the rails, cleats and bezels (texel 4) at 13:00. A full metal shows only what it reflects, and the game gives this
    // material nothing to reflect: the rails came out black, though not in Blender
    const steel = await surface(game, 4);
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
    // nothing is drawn into a shadow map
    const alone = await shot(game, { only: true, wake: true });
    expect(alone.cost.main.calls).toBe(3);
    expect(alone.cost.withShadows).toEqual(alone.cost.main);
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
