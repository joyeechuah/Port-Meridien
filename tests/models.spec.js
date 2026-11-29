// ?models=glb (experimental, off by default): the harbour boat drawn from a model file made in Blender
// (tools/blender/harbour_boat.py -> assets/models/harbour-boat-1.glb) instead of the shapes built in js/people.js.
// The switch changes only how the boat looks: BOAT.m stays the same group, so its physics, footprint, wake, camera,
// pier and the save don't change. Without the switch neither the model nor its loader is ever fetched. A model that
// fails (offline, a broken file, no loader) or arrives too late leaves the boat as built in code.
const { test, expect } = require("./support/game");

const GLB = "/assets/models/harbour-boat-1.glb";
const LOADER = "/vendor/GLTFLoader.js";

// the game's own requests for the model and its loader, by path
function watch(page) {
  const asked = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === GLB || u.pathname === LOADER) asked.push(u.pathname);
  });
  return asked;
}
// hold the model's response until release() (or answer it with a body of our own)
async function holdModel(page, answer) {
  let release;
  const held = new Promise((r) => (release = r));
  await page.route((u) => u.pathname === GLB, async (r) => {
    await held;
    if (answer) return r.fulfill(answer);
    return r.continue().catch(() => {});
  });
  return () => release();
}
const modelState = (game) => game.eval(() => { const f = __T.MODELS.files.get(__T.BOAT_MODEL); return f ? f.state : "none"; });
// waits for the model to reach state s; if it doesn't, the failure says what state it is in and why
const waitModel = async (game, s) => {
  try {
    await game.page.waitForFunction((s) => { const f = __T.MODELS.files.get(__T.BOAT_MODEL); return f && f.state === s; }, s, { timeout: 60000, polling: 50 });
  } catch (e) {
    const f = await game.eval(() => { const f = __T.MODELS.files.get(__T.BOAT_MODEL); return f && { state: f.state, error: f.error, ms: f.ms }; }).catch(() => null);
    throw new Error(`the boat model never became "${s}": ${JSON.stringify(f)}`);
  }
};
// what the boat's group holds: its meshes by name and geometry kind, and whether the wake is among them
const boatLook = (game) =>
  game.eval(() => {
    const B = __T.BOAT;
    return {
      group: B.m.uuid,
      parts: B.m.children.filter((c) => c !== B.wake).map((c) => c.name || c.geometry.type),
      wake: B.wake.parent === B.m,
      skin: !!B.skin,
    };
  });

// what is left of the stand-in that had the model's program built while the game loaded: BOAT.warm, and how many are in the scene
const warmLeft = (game) => game.eval(() => { let n = 0; __T.scene.traverse((o) => { if (o.name === "boat model warm-up") n++; }); return [__T.BOAT.warm, n]; });

test.describe("the harbour boat drawn from a Blender model (?models=glb)", () => {
  test("without the switch the game never asks for the model or its loader, and the boat is built in code", async ({ game, page }) => {
    const asked = watch(page);
    await game.open();
    await game.frames(10);
    expect(asked).toEqual([]);
    const look = await boatLook(game);
    expect(look.skin).toBe(false);
    expect(look.wake).toBe(true);
    expect(look.parts.length).toBe(16);
    expect(await game.eval(() => [__T.MODELS.on, __T.MODELS.files.size, typeof THREE.GLTFLoader])).toEqual([false, 0, "undefined"]);
  });

  test("with the switch the boat's look comes from the model: same group, the wake kept, inside its footprint", async ({ game, page }) => {
    const asked = watch(page);
    await game.open({ path: "/index.html?models=glb" });
    await waitModel(game, "ready");
    // one request each, from the game's own site
    expect(asked.sort()).toEqual([GLB, LOADER].sort());
    expect(game.external).toEqual([]);
    const r = await game.eval(() => {
      const T = __T, B = T.BOAT, out = {};
      out.parts = B.m.children.filter((c) => c !== B.wake).map((c) => c.name);
      out.wake = B.wake.parent === B.m;
      // the model's size in the boat's own frame: within the footprint that physics uses (people.js boatFoot)
      const box = new THREE.Box3();
      for (const c of B.m.children) if (c !== B.wake) { c.geometry.computeBoundingBox(); box.union(c.geometry.boundingBox.clone().applyMatrix4(c.matrix)); }
      out.box = { x0: box.min.x, x1: box.max.x, y0: box.min.y, y1: box.max.y, z0: box.min.z, z1: box.max.z };
      // the narrow end (the bow) is towards +z: compare the hull's width near each end
      const hull = B.m.getObjectByName("Boat"), p = hull.geometry.attributes.position;
      let ahead = 0, behind = 0;
      for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i), y = p.getY(i), w = Math.abs(p.getX(i));
        if (y > 0.2 && y < 0.5) { if (z > 2.6) ahead = Math.max(ahead, w); if (z < -2.6 && z > -3.0) behind = Math.max(behind, w); }
      }
      out.ends = { ahead, behind };
      const glass = B.m.getObjectByName("Windscreen");
      out.mats = { hull: hull.material.type, vc: hull.material.vertexColors, mr: !!hull.material.metalnessMap, em: !!hull.material.emissiveMap, glass: glass.material.transparent };
      out.shadow = { hull: hull.castShadow, glass: glass.castShadow };
      out.tris = (hull.geometry.index.count + glass.geometry.index.count) / 3;
      // the procedural parts are kept aside, not destroyed: a friend's copy may still use them
      out.kept = B.proc ? B.proc.children.length : 0;
      return out;
    });
    expect(r.parts.sort()).toEqual(["Boat", "Windscreen"]);
    expect(r.wake).toBe(true);
    expect(r.box.x0).toBeGreaterThan(-1.18);
    expect(r.box.x1).toBeLessThan(1.18);
    expect(r.box.z0).toBeGreaterThan(-3.61);
    expect(r.box.z1).toBeLessThan(3.23);
    expect(r.box.z1 - r.box.z0).toBeGreaterThan(6.2);
    expect(r.ends.ahead).toBeLessThan(r.ends.behind * 0.75);
    expect(r.mats).toEqual({ hull: "MeshStandardMaterial", vc: true, mr: true, em: true, glass: true });
    expect(r.shadow).toEqual({ hull: true, glass: false });
    expect(r.tris).toBeLessThanOrEqual(5000);
    expect(r.kept).toBe(16);
    // the stand-in that had its program built with the rest (people.js boatWarm) is gone
    expect(await warmLeft(game)).toEqual([null, 0]);
  });

  test("a model that is too slow is given up, and its late arrival changes nothing", async ({ game, page }) => {
    await page.addInitScript(() => (window.__modelWait = 400));
    const release = await holdModel(page);
    const asked = watch(page);
    await game.open({ path: "/index.html?models=glb" });
    await waitModel(game, "timeout");
    const before = await boatLook(game);
    expect(before.skin).toBe(false);
    // the stand-in that had its program built with the rest (people.js boatWarm) is gone
    expect(await warmLeft(game)).toEqual([null, 0]);
    // the time limit ran from the end of loading, though the download began while the island was still being built
    // (a clock started then gave up on a model that had already arrived, on a busy machine)
    const clock = await game.eval(() => { const f = __T.MODELS.files.get(__T.BOAT_MODEL); return { began: f.t0, started: __T.MODELS.startedAt, gaveUp: f.at }; });
    expect(clock.began).toBeLessThan(clock.started);
    expect(clock.gaveUp - clock.started).toBeGreaterThanOrEqual(395);
    release();
    await game.page.waitForFunction(() => __T.MODELS.files.get(__T.BOAT_MODEL).late === true, null, { timeout: 60000 });
    await game.frames(5);
    expect(await boatLook(game)).toEqual(before);
    expect(await modelState(game)).toBe("timeout");
    // what the late answer parsed was freed, not left on the graphics card
    expect(await game.eval(() => __T.MODELS.files.get(__T.BOAT_MODEL).freed)).toBeGreaterThan(0);
    expect(asked.filter((p) => p === GLB).length).toBe(1);
  });

  for (const [name, answer, block] of [
    ["the network fails (offline)", null, "glb"],
    ["the model file is broken", { status: 200, contentType: "model/gltf-binary", body: Buffer.from("glTF this is not a model") }, null],
    ["the model file is missing", { status: 404, contentType: "text/html", body: "<h1>404</h1>" }, null],
    ["the loader is missing", null, "loader"],
  ]) {
    test(`when ${name}, the boat stays as built in code and the game carries on`, async ({ game, page }) => {
      game.allowErrors.push(/Failed to load resource/);
      if (block === "glb") await page.route((u) => u.pathname === GLB, (r) => r.abort("internetdisconnected"));
      else if (block === "loader") await page.route((u) => u.pathname === LOADER, (r) => r.fulfill({ status: 404, body: "" }));
      else await page.route((u) => u.pathname === GLB, (r) => r.fulfill(answer));
      await game.open({ path: "/index.html?models=glb" });
      await waitModel(game, "failed");
      const look = await boatLook(game);
      expect(look.skin).toBe(false);
      expect(look.parts.length).toBe(16);
      expect(look.wake).toBe(true);
      expect(await warmLeft(game)).toEqual([null, 0]);
      // and the game still plays: out of the garage and onto the road
      await game.driveOut();
      expect(await game.state()).toBe("DRIVE");
    });
  }

  test("asking for the model again loads it once and swaps the look once", async ({ game, page }) => {
    const asked = watch(page);
    await game.open({ path: "/index.html?models=glb" });
    await waitModel(game, "ready");
    const first = await game.eval(() => __T.BOAT.m.getObjectByName("Boat").uuid);
    await game.eval(async () => { await Promise.all([__T.boatModel(), __T.boatModel(), __T.loadModel(__T.BOAT_MODEL)]); });
    expect(await game.eval(() => __T.BOAT.m.getObjectByName("Boat").uuid)).toBe(first);
    expect(await game.eval(() => __T.BOAT.m.children.filter((c) => c.name === "Boat").length)).toBe(1);
    expect(asked.filter((p) => p === GLB).length).toBe(1);
    expect(asked.filter((p) => p === LOADER).length).toBe(1);
  });

  test("the look changes while you are sailing it, and the boat sails on as before", async ({ game, page }) => {
    // held back on purpose, for longer than the game would wait on a slow machine
    await page.addInitScript(() => (window.__modelWait = 600000));
    const release = await holdModel(page);
    await game.open({ path: "/index.html?models=glb" });
    await game.driveOut();
    await game.park();
    // aboard at the mooring, as the pier's prompt does it
    await game.eval(() => {
      const T = __T, P = T.P;
      for (const t of T.TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
      P.x = T.PIER.x0 - 14; P.z = 0; P.h = Math.PI / 2; P.vx = P.vz = 0; T.driveUpdate(1 / 60);
    });
    await game.key("f");
    await game.eval(() => { const T = __T, F = T.FOOT; F.x = T.BOAT.x; F.z = T.PIER.z0 + 0.8; F.y = T.PIER.y; F.h = Math.PI; T.driveUpdate(1 / 60); });
    await game.key("e");
    expect(await game.eval(() => __T.BOAT.on)).toBe(true);
    const a = await game.steps(240, { w: true });
    const mid = await game.eval(() => ({ x: __T.BOAT.x, v: __T.BOAT.v, group: __T.BOAT.m.uuid, skin: !!__T.BOAT.skin }));
    expect(mid.skin).toBe(false);
    expect(mid.v).toBeGreaterThan(8);
    release();
    await waitModel(game, "ready");
    // the same group, where the boat is, carrying on at speed
    const b = await game.eval(() => {
      const T = __T, B = T.BOAT;
      for (let i = 0; i < 120; i++) { T.keys.w = true; T.driveUpdate(1 / 60); }
      T.keys.w = false;
      return { on: B.on, x: B.x, v: B.v, group: B.m.uuid, skin: !!B.skin, at: B.m.position.distanceTo(new THREE.Vector3(B.x, B.y, B.z)), wake: B.wake.parent === B.m && B.wake.visible, cam: T.camera.position.distanceTo(B.m.position) };
    });
    expect(b.on).toBe(true);
    expect(b.skin).toBe(true);
    expect(b.group).toBe(mid.group);
    expect(b.x).toBeGreaterThan(mid.x + 20);
    expect(b.v).toBeGreaterThan(mid.v);
    expect(b.at).toBeLessThan(1e-6);
    expect(b.wake).toBe(true);
    expect(b.cam).toBeGreaterThan(5);
    expect(b.cam).toBeLessThan(16);
    expect(a.kph).toBeDefined();
  });

  test("a friend's boat is drawn whether it appears before, during or after the model loads, and follows the new look", async ({ game, page }) => {
    // held back on purpose, for longer than the game would wait on a slow machine
    await page.addInitScript(() => (window.__modelWait = 600000));
    const release = await holdModel(page);
    await game.open({ path: "/index.html?models=glb" });
    // a friend sailing near the harbour (as their messages would say); netTick builds what they need
    const addFriend = (uid) =>
      game.eval((uid) => {
        const T = __T, now = performance.now() / 1000, d = { m: 2, x: 1300, y: 0.12, z: 40, h: 1, v: 3 };
        T.NET.room = "TEST";
        T.NET.peers.set(uid, { uid, buf: [{ t: now - 1, d }, { t: now - 0.5, d }, { t: now + 5, d }], model: null, key: "", tag: null, name: uid, phase: 0, seen: now + 30, shown: false, lost: false });
        T.netTick(1 / 60);
      }, uid);
    const friend = (uid) =>
      game.eval((uid) => {
        const T = __T, p = T.NET.peers.get(uid);
        T.netTick(1 / 60);
        const G = p.model && p.model.G;
        if (!G) return null;
        let inScene = false;
        for (let o = G; o; o = o.parent) if (o === T.scene) inScene = true;
        const names = G.children.map((c) => c.name).filter(Boolean);
        // the friend's copy never shows the local wake
        const wakes = G.children.filter((c) => c.material === T.BOAT.wake.material && c.visible).length;
        // a copy shares the boat's shapes and materials (it isn't the boat itself)
        const shared = G.children.every((c) => !c.geometry || T.BOAT.m.children.some((b) => b.geometry === c.geometry) || (T.BOAT.proc && T.BOAT.proc.children.some((b) => b.geometry === c.geometry)));
        return { uuid: G.uuid, inScene, glb: names.includes("Boat"), parts: G.children.length, wakes, shared, notLocal: G !== T.BOAT.m };
      }, uid);
    await addFriend("before");
    const b0 = await friend("before");
    expect(b0).toMatchObject({ inScene: true, glb: false, wakes: 0, shared: true, notLocal: true });
    // a geometry or material disposed while a copy still draws it would vanish from the friend's boat: none is
    await game.eval(() => {
      window.__freed = [];
      __T.BOAT.m.traverse((o) => { if (o.geometry) o.geometry.addEventListener("dispose", () => window.__freed.push(o.name || o.geometry.type)); if (o.material) o.material.addEventListener("dispose", () => window.__freed.push("material")); });
    });
    release();
    await waitModel(game, "ready");
    await addFriend("after");
    // the friend from before gets a new copy, in the new look; the old copy leaves the scene
    const b1 = await friend("before"), a1 = await friend("after");
    expect(b1).toMatchObject({ inScene: true, glb: true, wakes: 0, shared: true, notLocal: true });
    expect(b1.uuid).not.toBe(b0.uuid);
    expect(a1).toMatchObject({ inScene: true, glb: true, wakes: 0, shared: true, notLocal: true });
    expect(await game.eval((u) => { let n = 0; __T.scene.traverse((o) => { if (o.uuid === u) n++; }); return n; }, b0.uuid)).toBe(0);
    expect(await game.eval(() => window.__freed)).toEqual([]);
    // leaving the room drops the copies without destroying the boat's own shapes
    await game.eval(() => { for (const p of __T.NET.peers.values()) __T.netDropModel(p); });
    expect(await game.eval(() => window.__freed)).toEqual([]);
    expect(await boatLook(game)).toMatchObject({ skin: true, wake: true });
  });
});
