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

// two files that parse but can't be used: one with no scene at all, one with something else in it
const NO_SCENE = Buffer.from(JSON.stringify({ asset: { version: "2.0" } }));
const RAFT = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: "Raft" }] }));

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

  test("a late answer with no scene in it does no harm", async ({ game, page }) => {
    await page.addInitScript(() => (window.__modelWait = 400));
    const release = await holdModel(page, { status: 200, contentType: "model/gltf-binary", body: NO_SCENE });
    await game.open({ path: "/index.html?models=glb" });
    await waitModel(game, "timeout");
    release();
    await game.page.waitForFunction(() => __T.MODELS.files.get(__T.BOAT_MODEL).late === true, null, { timeout: 60000 });
    await game.frames(5); // (an unhandled error in the page fails the test: support/game.js)
    expect(await modelState(game)).toBe("timeout");
    expect((await boatLook(game)).parts.length).toBe(16);
  });

  test("a model already given up on is not downloaded when its loader turns up", async ({ game, page }) => {
    await page.addInitScript(() => (window.__modelWait = 400));
    let release;
    const held = new Promise((r) => (release = r));
    await page.route((u) => u.pathname === LOADER, async (r) => { await held; return r.continue(); });
    const asked = watch(page);
    await game.open({ path: "/index.html?models=glb" });
    await waitModel(game, "timeout");
    release();
    await game.page.waitForFunction(() => typeof THREE.GLTFLoader === "function", null, { timeout: 60000 });
    await game.frames(10);
    expect(asked).toEqual([LOADER]);
  });

  // Loading adds lights after the harbour (js/screens.js carLights), and the number of lights is part of every lit
  // program: preparing the whole scene before that built them all twice, and kept the first set
  test("a model that arrives while the game is loading waits for the end of it, and the scene is prepared once", async ({ game, page }) => {
    await page.addInitScript(() => {
      // hold each of boot()'s steps after the harbour until the model has arrived, and count the scene's preparations
      const later = window.setTimeout;
      window.__held = 0;
      window.__builds = [];
      window.setTimeout = function (fn, ms, ...rest) {
        if (typeof fn !== "function" || !String(fn).includes("stepI++")) return later.call(window, fn, ms, ...rest);
        const step = () => {
          if (!renderer.__counted) {
            const compile = renderer.compile;
            renderer.__counted = true;
            // (the game's scene: three.js prepares small scenes of its own for the cars' reflections)
            // The warm-up goes over it twice, once to start the programs and once to read them (js/main.js buildPrograms):
            // what counts is how many of those built any, and with how many lights
            renderer.compile = function (...a) {
              const had = renderer.info.programs.length, out = compile.apply(this, a);
              if (a[0] === scene && renderer.info.programs.length > had) { let n = 0; scene.traverse((o) => { if (o.isLight) n++; }); window.__builds.push(n); }
              return out;
            };
          }
          const f = MODELS.files.get(BOAT_MODEL);
          if (f && f.state === "loading") { window.__held++; return later.call(window, step, 20); }
          fn();
        };
        return later.call(window, step, ms);
      };
    });
    await game.open({ path: "/index.html?models=glb" });
    await waitModel(game, "ready");
    const r = await game.eval(() => {
      const f = __T.MODELS.files.get(__T.BOAT_MODEL);
      let lights = 0;
      __T.scene.traverse((o) => { if (o.isLight) lights++; });
      return { held: window.__held, arrived: f.at, loaded: __T.MODELS.startedAt, changed: __T.BOAT.skin.at, builds: window.__builds, lights };
    });
    expect(r.held).toBeGreaterThan(0);
    expect(r.arrived).toBeLessThan(r.loaded);
    expect(r.builds, "the programs are built once, with every light there").toEqual([r.lights]);
    expect(r.changed).toBeGreaterThanOrEqual(r.loaded);
    expect(await boatLook(game)).toMatchObject({ skin: true, wake: true });
    expect(await warmLeft(game)).toEqual([null, 0]);
  });

  for (const [name, answer, block, why] of [
    ["the network fails (offline)", null, "glb", /couldn't be fetched/],
    ["the model file is broken", { status: 200, contentType: "model/gltf-binary", body: Buffer.from("glTF this is not a model") }, null, /\w/],
    ["the model file is missing", { status: 404, contentType: "text/html", body: "<h1>404</h1>" }, null, /404/],
    ["the model file has no scene in it", { status: 200, contentType: "model/gltf-binary", body: NO_SCENE }, null, /no scene/],
    ["the model file has other meshes in it", { status: 200, contentType: "model/gltf-binary", body: RAFT }, null, /no Boat and Windscreen/],
    ["the loader is missing", null, "loader", /GLTFLoader/],
  ]) {
    test(`when ${name}, the boat stays as built in code and the game carries on`, async ({ game, page }) => {
      game.allowErrors.push(/Failed to load resource/);
      const warned = [];
      page.on("console", (m) => m.type() === "warning" && /^Model assets\/models\/harbour-boat-1\.glb not used/.test(m.text()) && warned.push(m.text()));
      if (block === "glb") await page.route((u) => u.pathname === GLB, (r) => r.abort("internetdisconnected"));
      else if (block === "loader") await page.route((u) => u.pathname === LOADER, (r) => r.fulfill({ status: 404, body: "" }));
      else await page.route((u) => u.pathname === GLB, (r) => r.fulfill(answer));
      await game.open({ path: "/index.html?models=glb" });
      await waitModel(game, "failed");
      // said once, with a reason someone can use (not "[object ProgressEvent]")
      const error = await game.eval(() => __T.MODELS.files.get(__T.BOAT_MODEL).error);
      expect(error).toMatch(why);
      expect(error).not.toContain("[object");
      expect(warned.length).toBe(1);
      expect(warned[0]).toContain(error);
      const look = await boatLook(game);
      expect(look.skin).toBe(false);
      expect(look.parts.length).toBe(16);
      expect(look.wake).toBe(true);
      await expect.poll(() => warmLeft(game)).toEqual([null, 0]);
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

  // With the switch the model starts to load before anyone can join a room, so a friend is first seen while it loads
  // (the new boat not in yet) or after. One who is away when the look changes is there, hidden, with the old one
  test("friends' boats follow the new look at once, even hidden ones, and only what nothing uses any more is freed", async ({ game, page }) => {
    // held back on purpose, for longer than the game would wait on a slow machine
    await page.addInitScript(() => (window.__modelWait = 600000));
    const release = await holdModel(page);
    await game.open({ path: "/index.html?models=glb" });
    // a friend sailing near the harbour (as their messages would say); netTick builds what they need
    const addFriend = (uid, x) =>
      game.eval(([uid, x]) => {
        const T = __T, now = performance.now() / 1000, d = { m: 2, x, y: 0.12, z: 40, h: 1, v: 3 };
        T.NET.room = "TEST";
        T.NET.peers.set(uid, { uid, buf: [{ t: now - 1, d }, { t: now - 0.5, d }, { t: now + 600, d }], model: null, key: "", tag: null, name: uid, phase: 0, seen: now + 600, shown: false, lost: false });
        T.netTick(1 / 60);
      }, [uid, x]);
    // the friend's copy as it is, without a netTick, which might make it again
    const friend = (uid) =>
      game.eval((uid) => {
        const T = __T, G = T.NET.peers.get(uid).model.G;
        return {
          uuid: G.uuid, inScene: G.parent === T.scene, visible: G.visible, x: G.position.x, notLocal: G !== T.BOAT.m,
          glb: G.children.some((c) => c.name === "Boat"),
          // the friend's copy never shows the local wake
          wakes: G.children.filter((c) => c.material === T.BOAT.wake.material && c.visible).length,
          // a copy shares the boat's shapes and materials
          shared: G.children.every((c) => T.BOAT.m.children.some((b) => b.geometry === c.geometry && b.material === c.material)),
        };
      }, uid);
    await addFriend("loading", 1300);
    await addFriend("away", 1320);
    await game.eval(() => {
      const T = __T, p = T.NET.peers.get("away");
      for (const b of p.buf) b.d = { ...b.d, m: 3 };
      T.netTick(1 / 60);
    });
    const seen0 = await friend("loading"), away0 = await friend("away");
    expect(seen0).toMatchObject({ inScene: true, visible: true, x: 1300, glb: false, wakes: 0, shared: true, notLocal: true });
    expect(away0).toMatchObject({ inScene: true, visible: false, x: 1320, glb: false });
    // watch everything the boat is drawn with now; the wood and the metal are the pier's too
    const own = await game.eval(() => {
      const T = __T, parts = T.BOAT.m.children.filter((c) => c !== T.BOAT.wake);
      const shapes = new Set(parts.map((c) => c.geometry)), mats = new Set(parts.map((c) => c.material)), elsewhere = new Set();
      const boats = [T.BOAT.m, ...[...T.NET.peers.values()].map((p) => p.model.G)];
      T.scene.traverse((o) => { for (let q = o; q; q = q.parent) if (boats.includes(q)) return; for (const m of [].concat(o.material || [])) elsewhere.add(m); });
      window.__freed = { shapes: new Set(), mats: new Set(), pier: 0, inUse: 0 };
      const watch = (r, kind) => r.addEventListener("dispose", () => {
        window.__freed[kind].add(r);
        if (elsewhere.has(r)) window.__freed.pier++;
        T.scene.traverse((o) => { if (o.geometry === r || [].concat(o.material || []).includes(r)) window.__freed.inUse++; });
      });
      for (const g of shapes) watch(g, "shapes");
      for (const m of mats) watch(m, "mats");
      watch(T.BOAT.wake.geometry, "shapes");
      watch(T.BOAT.wake.material, "mats");
      return { shapes: shapes.size, mats: mats.size, pier: [...mats].filter((m) => elsewhere.has(m)).length };
    });
    expect(own).toEqual({ shapes: 16, mats: 7, pier: 2 });
    release();
    await waitModel(game, "ready");
    // both have the new look already, in the same place and as visible as they were; the old copies are gone
    const seen1 = await friend("loading"), away1 = await friend("away");
    expect(seen1).toMatchObject({ inScene: true, visible: true, x: 1300, glb: true, wakes: 0, shared: true, notLocal: true });
    expect(away1).toMatchObject({ inScene: true, visible: false, x: 1320, glb: true, wakes: 0, shared: true });
    expect(await game.eval((old) => { let n = 0; __T.scene.traverse((o) => { if (old.includes(o.uuid)) n++; }); return n; }, [seen0.uuid, away0.uuid])).toBe(0);
    // what only the old boat used is freed (its 16 shapes and 5 materials), when nothing draws it any more; what the
    // pier uses too, and the wake, are not
    expect(await game.eval(() => { const f = window.__freed; return { shapes: f.shapes.size, mats: f.mats.size, pier: f.pier, inUse: f.inUse }; })).toEqual({ shapes: 16, mats: 5, pier: 0, inUse: 0 });
    await addFriend("after", 1340);
    expect(await friend("after")).toMatchObject({ inScene: true, visible: true, x: 1340, glb: true, wakes: 0, shared: true, notLocal: true });
    // friends leaving takes their copies and nothing of the model, which the boat and the other copies share
    const left = await game.eval(() => {
      const T = __T, all = new Set();
      let freed = 0;
      for (const m of [T.BOAT.skin.hull, T.BOAT.skin.glass]) {
        all.add(m.geometry).add(m.material);
        for (const k in m.material) if (m.material[k] && m.material[k].isTexture) all.add(m.material[k]);
      }
      for (const r of all) r.addEventListener("dispose", () => freed++);
      for (const p of T.NET.peers.values()) T.netDropModel(p);
      return { watched: all.size, freed, inScene: T.BOAT.m.parent === T.scene };
    });
    // two shapes, two materials and two pictures (the first is both the roughness and the metalness)
    expect(left).toEqual({ watched: 6, freed: 0, inScene: true });
    expect(await boatLook(game)).toMatchObject({ skin: true, wake: true });
  });
});
