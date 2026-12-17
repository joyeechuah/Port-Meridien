// The saved Wardrobe 2.0 look worn in the world (js/people.js charLookTick): Enhanced World only, read from save.char2
// and never written. Saved looks come from test fixtures (the save the page opens with, or save.char2 set in memory):
// Apply stays off and nothing here goes through a production write path.
const { test, expect } = require("./support/game");

const WORLD = "/index.html?models=glb&char=glb";
const CHAR_FILES = /\/(assets\/models\/characters\/[^/?]+\.glb|tools\/character-preview\/[^?]+)(\?|$)/;
const look = (o = {}) => ({
  v: 1, body: "fem", shirt: "coral",
  outfit: { hair: "ponytail", top: "breton", outer: "overshirt", bottom: "skirt", shoes: "sneakers" },
  colors: { hair: "espresso", top: "navy", outer: "sand", bottom: "olive", shoes: "ecru" },
  ...o,
});
const MASC = look({ body: "masc", shirt: "dark",
  outfit: { hair: "crop", top: "polo", outer: "none", bottom: "chinos", shoes: "loafers" },
  colors: { hair: "default", top: "teal", outer: "default", bottom: "sand", shoes: "espresso" } });

// What a character shows: each visible mesh's name, size, colours and first vertex colours (a tinted piece has its own)
const SIG = `(root => {
  const out = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    for (let p = o; p && p !== root.parent; p = p.parent) if (!p.visible) return;
    const mats = [].concat(o.material).map(m => (m.color ? m.color.getHexString() : "-")).join("/");
    const c = o.geometry.attributes.color;
    out.push([o.name, o.geometry.attributes.position.count, mats, c ? Array.from(c.array.slice(0, 6), x => x.toFixed(3)).join(",") : ""].join("|"));
  });
  return out.sort();
})`;

// on foot beside the parked car, the saved look built and worn
async function onFootWithLook(game, page) {
  await game.driveOut();
  await game.park();
  await game.eval(() => __T.footExit());
  await page.waitForFunction(() => { const C = __T.CHAR_GLB; return !!(C.actor && C.rig && C.rig.actor === C.actor && __T.CHAR_LOOK.key); }, null, { timeout: 30000 });
}
// counts calls to the production appearance writer (Apply's), which nothing here may use
async function watchWrites(game) {
  await game.eval(() => { window.__char2Writes = 0; const f = commitChar2Appearance; window.commitChar2Appearance = (...a) => { window.__char2Writes++; return f(...a); }; });
}

test.describe("the saved Wardrobe look in the world (Enhanced World)", () => {
  test("the look the fitting room's preview shows is the one the player wears after Wear & drive", async ({ game, page }) => {
    await game.open({ path: WORLD, save: { char2: look() } });
    await game.waitState("GARAGE");
    await watchWrites(game);
    // out in the car, then into the fitting room as the first drive's Wardrobe is (Wear & drive needs the car)
    await game.driveOut();
    await game.eval(() => { setState("WARDROBE"); show("wardrobe", true); openFitting(); });
    await page.getByRole("button", { name: "Preview Wardrobe 2.0" }).click();
    const panel = page.locator("#wardDraft");
    await expect(panel.getByRole("status")).toHaveText("Preview ready", { timeout: 30000 });
    // Apply stays off: the preview offers no way to keep a look
    await expect(panel.getByRole("button", { name: /apply/i })).toHaveCount(0);
    const preview = await game.eval(`(${SIG})(wardDraft.actor.root)`);
    const previewBody = await game.eval(() => wardDraft.actor.body);
    await page.locator("#wardDraftClose").click();
    await page.locator("#wardWear").click();
    await game.waitState("DRIVE", 30000);
    await game.park();
    await game.eval(() => __T.footExit());
    await page.waitForFunction(() => { const C = __T.CHAR_GLB; return !!(C.actor && __T.CHAR_LOOK.key); }, null, { timeout: 30000 });
    const world = await game.eval(`(${SIG})(__T.CHAR_GLB.actor.root)`);
    const r = await game.eval(() => ({ body: __T.CHAR_GLB.actor.body, complete: __T.CHAR_LOOK.complete, writes: window.__char2Writes,
      inFigure: __T.CHAR_GLB.root.parent === __T.FOOT.m.G, figureShown: __T.FOOT.m.G.visible }));
    expect(previewBody).toBe("fem");
    expect(r).toEqual({ body: "fem", complete: true, writes: 0, inFigure: true, figureShown: true });
    expect(world.length).toBeGreaterThan(4);
    expect(world).toEqual(preview);
    // only the character shows in the figure: the fitting room's outfit list used to dress the procedural figure's
    // collars and belt back on round it
    expect(await game.eval(() => __T.FOOT.m.G.children.filter(o => o.visible).map(o => o === __T.CHAR_GLB.root))).toEqual([true]);
    await game.eval(() => __T.FOOT.m.dress(__T.OUTFITS[0]));
    expect(await game.eval(() => __T.FOOT.m.G.children.filter(o => o.visible).map(o => o === __T.CHAR_GLB.root))).toEqual([true]);
  });

  test("after a reload the player wears the saved look again, and building it writes nothing", async ({ game, page }) => {
    await game.open({ path: WORLD, save: { char2: MASC } });
    await game.waitState("GARAGE");
    await onFootWithLook(game, page);
    const first = await game.eval(`(${SIG})(__T.CHAR_GLB.actor.root)`);
    const stored = () => game.eval(() => {
      const main = JSON.parse(localStorage.getItem(__T.SAVE_KEY));
      return { char2: main.char2, receipt: main.char2Receipt || null,
        mirrors: Object.keys(localStorage).filter(k => k.startsWith("port-meridien-char2:")) };
    });
    expect(await stored()).toEqual({ char2: MASC, receipt: null, mirrors: [] });
    await page.reload();
    await game.waitState("GARAGE");
    await watchWrites(game);
    await onFootWithLook(game, page);
    const again = await game.eval(`(${SIG})(__T.CHAR_GLB.actor.root)`);
    expect(again).toEqual(first);
    expect(await game.eval(() => [__T.CHAR_GLB.actor.body, __T.CHAR_LOOK.complete, window.__char2Writes])).toEqual(["masc", true, 0]);
    expect(await stored()).toEqual({ char2: MASC, receipt: null, mirrors: [] });
  });

  test("standing, walking, running, sitting and the helm play the look's own clips, and its eyes blink", async ({ game, page }) => {
    await game.open({ path: WORLD, save: { char2: look() } });
    await game.waitState("GARAGE");
    await onFootWithLook(game, page);
    const r = await game.eval(() => {
      const T = __T, C = T.CHAR_GLB, at = s => { T.charGlbUpdate(0.05, s); return C.active; };
      const clips = [at(0), at(2), at(4.5)];
      T.SIT.on = true; clips.push(at(0)); T.SIT.on = false; clips.push(at(0));
      // ten seconds standing: the look's actor steps the mixer and the Blink morph
      let blink = 0;
      for (let i = 0; i < 200; i++) {
        T.charGlbUpdate(0.05, 0);
        C.actor.root.traverse(o => { const k = o.morphTargetDictionary?.Blink; if (o.isMesh && k !== undefined) blink = Math.max(blink, o.morphTargetInfluences[k]); });
      }
      // the boat: board from the pier, seated at the helm
      T.FOOT.x = T.PIER.x0 + 3; T.FOOT.z = T.PIER.z0 + 1; T.FOOT.y = T.PIER.y;
      T.BOAT.x = T.FOOT.x; T.BOAT.z = T.PIER.z0 - 1.5;
      const target = T.footTarget();
      if (target) target.a();
      for (let i = 0; i < 6; i++) T.driveUpdate(1 / 60);
      const helm = { on: T.BOAT.on, clip: C.active, actor: C.actor === C.rig.actor, shown: T.FOOT.m.G.visible };
      return { clips, blink, helm, own: Object.keys(C.actions).sort() };
    });
    expect(r.clips).toEqual(["Idle", "Walk", "Run", "Sit", "Idle"]);
    expect(r.own).toEqual(["Idle", "Run", "Sit", "Walk"]);
    expect(r.blink).toBeGreaterThan(0.5);
    expect(r.helm).toEqual({ on: true, clip: "Sit", actor: true, shown: true });
  });

  test("getting back in, out again and armed keeps one character in the figure, with the pistol in its hand", async ({ game, page }) => {
    await game.open({ path: WORLD, save: { char2: look(), armed: true } });
    await game.waitState("GARAGE");
    await onFootWithLook(game, page);
    const r = await game.eval(() => {
      const T = __T, C = T.CHAR_GLB, m = T.FOOT.m, root = C.root;
      const rigs = () => m.G.children.filter(o => o === root || o.type === "Group" && o.getObjectByProperty?.("isSkinnedMesh", true)).length;
      const shownOut = m.G.visible;
      T.footEnter();
      for (let i = 0; i < 4; i++) T.driveUpdate(1 / 60);
      const inCar = { foot: T.FOOT.on, shown: m.G.visible };
      T.footExit();
      for (let i = 0; i < 4; i++) T.driveUpdate(1 / 60);
      const hand = new THREE.Vector3(), gun = new THREE.Vector3();
      m.G.updateMatrixWorld(true);
      C.handSocket.getWorldPosition(hand);
      T.gunSyncTransform();
      gun.copy(T.GUN.m.position);
      return { shownOut, inCar, outAgain: m.G.visible, same: C.root === root, rigs: rigs(), gunVisible: T.GUN.m.visible, gap: hand.distanceTo(gun) };
    });
    expect(r.shownOut).toBe(true);
    expect(r.inCar).toEqual({ foot: false, shown: false });
    expect(r.outAgain).toBe(true);
    expect(r.same).toBe(true);
    expect(r.rigs).toBe(1);
    expect(r.gunVisible).toBe(true);
    expect(r.gap).toBeLessThan(0.01);
  });

  test("keyboard and controller walking move the look's legs", async ({ game, page }) => {
    await game.open({ path: WORLD, save: { char2: look() } });
    await game.waitState("GARAGE");
    await onFootWithLook(game, page);
    const step = n => game.eval(n => { for (let i = 0; i < n; i++) { __T.pollPad(); __T.driveUpdate(1 / 60); } return [__T.FOOT.v, __T.CHAR_GLB.active]; }, n);
    await page.keyboard.down("w");
    const keyboard = await step(30);
    await page.keyboard.up("w");
    await step(60);
    const still = await step(1);
    await game.eval(() => {
      // on foot the right trigger walks you forward, as it drives the car (js/people.js footUpdate: gasIn)
      const pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 7, value: i === 7 ? 1 : 0 })) };
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
    });
    const controller = await step(30);
    expect(keyboard[0]).toBeGreaterThan(0.35);
    expect(["Walk", "Run"]).toContain(keyboard[1]);
    expect(still[1]).toBe("Idle");
    expect(controller[0]).toBeGreaterThan(0.35);
    expect(["Walk", "Run"]).toContain(controller[1]);
  });

  test("a newer saved look replaces one still loading, and every replaced character is disposed", async ({ game, page }) => {
    let release;
    const held = new Promise(r => { release = r; });
    await page.route("**/assets/models/characters/body-masc-1.glb*", async route => { await held; await route.continue(); });
    await game.open({ path: WORLD, save: { char2: MASC } });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.footExit());
    // how many characters the figure holds: skinned meshes counted by the root bone of their skeleton
    await game.eval(() => { window.__characters = () => { const roots = new Set(); __T.FOOT.m.G.traverse(o => { if (o.isSkinnedMesh) roots.add(o.skeleton.bones[0]); }); return roots.size; }; });
    // the masc look is still loading: the fem look replaces it before it arrives
    await game.eval(f => { __T.save.char2 = f; __T.charLookTick(); }, look());
    await page.waitForFunction(() => __T.CHAR_GLB.actor?.body === "fem", null, { timeout: 30000 });
    release();
    await page.waitForTimeout(1500);
    const r = await game.eval(() => ({ body: __T.CHAR_GLB.actor.body, key: __T.CHAR_LOOK.key === __T.charLookKey(),
      skinned: window.__characters() }));
    expect(r).toEqual({ body: "fem", key: true, skinned: 1 });

    // eight swaps between the two looks: each replaced character's materials are disposed, one character stays
    const swaps = await game.eval(async ([a, b]) => {
      const T = __T, out = [];
      for (let i = 0; i < 8; i++) {
        const old = T.CHAR_GLB.rig, mats = new Set();
        old.root.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) mats.add(m); });
        let disposed = 0;
        for (const m of mats) m.addEventListener("dispose", () => disposed++);
        T.save.char2 = JSON.parse(JSON.stringify(i % 2 ? a : b));
        T.charLookTick();
        const want = T.charLookKey();
        for (let w = 0; w < 300 && T.CHAR_LOOK.key !== want; w++) await new Promise(r => setTimeout(r, 20));
        out.push({ shown: T.CHAR_LOOK.key === want, oldGone: old.root.parent === null, disposed: disposed === mats.size && mats.size > 0, bodies: window.__characters() });
      }
      return out;
    }, [look(), MASC]);
    for (const s of swaps) expect(s).toEqual({ shown: true, oldGone: true, disposed: true, bodies: 1 });
  });
});

test.describe("fallbacks", () => {
  for (const [name, path] of [["Classic", "/index.html"], ["Enhanced Vehicles", "/index.html?models=glb"]]) {
    test(`${name} never loads a character for a saved look and keeps the procedural figure`, async ({ game, page }) => {
      const asked = [];
      page.on("request", req => { if (CHAR_FILES.test(new URL(req.url()).pathname)) asked.push(req.url()); });
      await game.open({ path, save: { char2: look() } });
      await game.waitState("GARAGE");
      await game.driveOut();
      await game.park();
      await game.eval(() => __T.footExit());
      for (let i = 0; i < 20; i++) await game.eval(() => __T.driveUpdate(1 / 60));
      const r = await game.eval(() => ({ on: __T.CHAR_GLB.on, ready: __T.CHAR_GLB.ready, want: __T.CHAR_LOOK.want, legs: __T.FOOT.m.legs.length,
        procedural: __T.FOOT.m.G.children.some(o => o.isMesh && o.visible) }));
      expect(asked).toEqual([]);
      expect(r).toEqual({ on: false, ready: false, want: null, legs: 2, procedural: true });
    });
  }

  test("with no saved look, or one this build can't read, Enhanced World keeps the prototype", async ({ game, page }) => {
    await game.open({ path: WORLD, save: { char2: { ...look(), v: 2 } } });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.footExit());
    await page.waitForFunction(() => __T.CHAR_GLB.ready && __T.CHAR_PROTO.rig, null, { timeout: 30000 });
    expect(await game.eval(() => ({ actor: __T.CHAR_GLB.actor, proto: __T.CHAR_GLB.rig === __T.CHAR_PROTO.rig, want: __T.CHAR_LOOK.want })))
      .toEqual({ actor: null, proto: true, want: "" });
    // a saved look arrives (as a restore would bring one), then goes: the prototype comes back, the look's character disposed
    await game.eval(f => { __T.save.char2 = f; __T.charLookTick(); }, look());
    await page.waitForFunction(() => !!__T.CHAR_GLB.actor, null, { timeout: 30000 });
    const r = await game.eval(() => {
      const T = __T, old = T.CHAR_GLB.root;
      delete T.save.char2;
      T.charLookTick();
      return { proto: T.CHAR_GLB.rig === T.CHAR_PROTO.rig, actor: T.CHAR_GLB.actor, oldGone: old.parent === null, shown: T.CHAR_PROTO.rig.root.parent === T.FOOT.m.G };
    });
    expect(r).toEqual({ proto: true, actor: null, oldGone: true, shown: true });
  });

  test("unavailable look models: the prototype body, then the procedural figure, and the look is tried again", async ({ game, page }) => {
    game.allowErrors.push(/404|Not Found|Failed to load resource|\.glb/i);
    const missing = /\/(body-(masc|fem)-1|wardrobe-(masc|fem)-1|humanoid-proto-1)\.glb/;
    let blocked = /\/(body-(masc|fem)-1|wardrobe-(masc|fem)-1)\.glb/;
    await page.route(u => missing.test(u.pathname), route => (blocked.test(new URL(route.request().url()).pathname)
      ? route.fulfill({ status: 404, body: "missing" }) : route.continue()));
    await game.open({ path: WORLD, save: { char2: look() } });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.footExit());
    // the foundation bodies are missing: the look is worn on the prototype body, and noted for another try
    await page.waitForFunction(() => __T.CHAR_GLB.actor?.body === "prototype", null, { timeout: 30000 });
    expect(await game.eval(() => [__T.CHAR_LOOK.complete, !!__T.CHAR_LOOK.failed, __T.CHAR_LOOK.tries])).toEqual([false, true, 1]);

    // the models come back: the next try, after the wait, wears the look on its own body
    blocked = /^$/;
    await game.eval(() => { __T.CHAR_LOOK.failedAt -= 1e7; __T.charLookTick(); });
    await page.waitForFunction(() => __T.CHAR_GLB.actor?.body === "fem" && __T.CHAR_LOOK.complete, null, { timeout: 30000 });
    expect(await game.eval(() => [__T.CHAR_LOOK.failed, __T.CHAR_LOOK.tries])).toEqual(["", 1]);
  });

  test("with every character model missing the procedural figure stays, and tries stop after the last", async ({ game, page }) => {
    game.allowErrors.push(/404|Not Found|Failed to load resource|\.glb/i);
    await page.route(/\/assets\/models\/characters\/[^/]+\.glb|\/packs\/wardrobe-[^/]+\.glb/, route => route.fulfill({ status: 404, body: "missing" }));
    await game.open({ path: WORLD, save: { char2: look() } });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.footExit());
    await page.waitForFunction(() => __T.CHAR_LOOK.failed && !__T.CHAR_PROTO.loading && __T.MODELS.files.get(__T.CHAR_MODEL)?.state === "failed", null, { timeout: 30000 });
    const r = await game.eval(async () => {
      const T = __T, m = T.FOOT.m;
      const shown = { ready: T.CHAR_GLB.ready, legs: m.legs.length, procedural: m.G.children.some(o => o.isMesh && o.visible), visible: m.G.visible };
      // past every wait: four more tries, then none
      for (let i = 0; i < 8; i++) {
        T.CHAR_LOOK.failedAt -= 1e9;
        T.charLookTick();
        for (let w = 0; w < 100 && !T.CHAR_LOOK.failed; w++) await new Promise(r => setTimeout(r, 20));
      }
      return { shown, tries: T.CHAR_LOOK.tries };
    });
    expect(r.shown).toEqual({ ready: false, legs: 2, procedural: true, visible: true });
    expect(r.tries).toBe(5);
  });
});

test.describe("touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test("the touch stick walks the look", async ({ game, page }) => {
    await game.open({ path: WORLD, save: { char2: look() } });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.park();
    await page.locator("#chFoot").tap();
    await page.waitForFunction(() => !!(__T.CHAR_GLB.actor && __T.CHAR_LOOK.key), null, { timeout: 30000 });
    const r = await game.eval(() => {
      const T = __T, el = document.getElementById("footStick");
      const box = el.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      const point = (type, up) => el.dispatchEvent(new PointerEvent(type, { pointerType: "touch", pointerId: 41, clientX: cx, clientY: cy - up * box.height / 2, bubbles: true, cancelable: true }));
      point("pointerdown", 0); point("pointermove", 0.6);
      for (let i = 0; i < 30; i++) T.driveUpdate(1 / 60);
      const moving = [T.FOOT.v, T.CHAR_GLB.active];
      point("pointerup", 0);
      return moving;
    });
    expect(r[0]).toBeGreaterThan(0.35);
    expect(["Walk", "Run"]).toContain(r[1]);
  });
});

test("swapping saved looks keeps the graphics card's geometry and texture counts steady @webgl", async ({ game, page }) => {
  await game.open({ path: WORLD, render: true, save: { char2: look() } });
  await game.waitState("GARAGE");
  await onFootWithLook(game, page);
  // every model the world asked for has arrived or failed (on CI the cars' models were still landing between swaps)
  await page.waitForFunction(() => [...__T.MODELS.files.values()].every(f => f.state !== "loading"), null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  const counts = await game.eval(async ([a, b]) => {
    // the world held still (traffic, streaming and the clock stop with the frames' time step), so only the character
    // changes what the graphics card holds; each swap is then drawn once
    window.__DTMAX = 1e-9;
    await new Promise(r => setTimeout(r, 500));
    const T = __T, frames = async () => { renderer.render(scene, T.camera); await new Promise(r => requestAnimationFrame(() => r())); };
    const swap = async f => {
      T.save.char2 = JSON.parse(JSON.stringify(f));
      T.charLookTick();
      const want = T.charLookKey();
      for (let w = 0; w < 400 && T.CHAR_LOOK.key !== want; w++) await new Promise(r => setTimeout(r, 20));
      await frames();
      return { g: renderer.info.memory.geometries, t: renderer.info.memory.textures, ok: T.CHAR_LOOK.key === want };
    };
    // two round trips first: each look's tinted pieces and garment pack are made and uploaded once, and on CI the
    // first swaps drew more of the shared pack (counts settled by the third); then six more swaps between them
    for (let i = 0; i < 4; i++) await swap(i % 2 ? a : b);
    const out = [];
    for (let i = 0; i < 6; i++) out.push(await swap(i % 2 ? a : b));
    return out;
  }, [look(), MASC]);
  for (const c of counts) expect(c.ok).toBe(true);
  // after that each look is drawn with the same counts as the last time it was shown: nothing grows with each swap
  for (let i = 2; i < counts.length; i++) {
    expect(counts[i].g, `swap ${i + 1} geometries ${JSON.stringify(counts)}`).toBe(counts[i - 2].g);
    expect(counts[i].t, `swap ${i + 1} textures ${JSON.stringify(counts)}`).toBe(counts[i - 2].t);
  }
});
