const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

// Runtime hardening of the Character Studio appearance cache (#178 review, item 7). Each case drives the real cache and
// the shipped models through a loader that can hold, fail, delay or alter one request.
const rules = JSON.parse(fs.readFileSync(path.join(__dirname, "../tools/blender/wardrobe_validation_rules.json"), "utf8"));

test("the appearance cache survives requests that never settle, fail, arrive late or overlap @webgl", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/character-preview/preview.js", r => r.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/tools/character-preview/");
  const r = await page.evaluate(async () => {
    const { createAppearanceCache, LOAD_TIMEOUT_MS } = await import("/tools/character-preview/appearance.js");
    const loader = new THREE.GLTFLoader();
    const wait = ms => new Promise(done => setTimeout(done, ms));
    // plan: url fragment -> "hang" | "reject" | "empty" | a delay in ms, used once each
    const plan = [], calls = [], late = { scenes: 0, disposed: 0 };
    const load = url => {
      calls.push(url);
      const i = plan.findIndex(([part]) => url.includes(part));
      const step = i < 0 ? null : plan.splice(i, 1)[0][1];
      if (step === "hang") return new Promise(() => {});
      if (step === "reject") return Promise.reject(new Error("offline"));
      if (step === "empty") return Promise.resolve({ scene: new THREE.Scene(), animations: [] });
      if (typeof step === "number") return wait(step).then(() => loader.loadAsync(url)).then(gltf => {
        late.scenes++;
        gltf.scene.traverse(o => o.geometry?.addEventListener("dispose", () => late.disposed++));
        return gltf;
      });
      return loader.loadAsync(url);
    };
    const packCalls = () => calls.filter(u => u.includes("/packs/")).length;
    const out = { defaultTimeout: LOAD_TIMEOUT_MS };
    const outfit = { outer: "overshirt", bottom: "shorts" };

    // a pack request that never settles: the outfit gives up, and the cache can still be disposed
    let cache = createAppearanceCache(load, { timeoutMs: 400 });
    let actor = await cache.create({ body: "masc" });
    plan.push(["/packs/", "hang"]);
    let t0 = performance.now();
    out.hungOutfit = await actor.setOutfit(outfit);
    out.hungMs = Math.round(performance.now() - t0);
    out.hungOverlays = !!actor.root.getObjectByName("Outer_Overshirt");
    // the next use asks again, and works
    out.retried = await actor.setOutfit(outfit);
    out.packCallsAfterRetry = packCalls();
    actor.dispose();
    try { cache.dispose(); out.disposedAfterHang = true; } catch (e) { out.disposedAfterHang = e.message; }

    // a body request that never settles falls back to the prototype; disposing while one is outstanding works, and a
    // model that arrives afterwards is released
    cache = createAppearanceCache(load, { timeoutMs: 400 });
    plan.push(["body-fem", "hang"]);
    actor = await cache.create({ body: "fem" });
    out.hungBody = actor?.body;
    actor?.dispose();
    plan.push(["body-masc", 900]);
    const creating = cache.create({ body: "masc" });
    await wait(50);
    try { cache.dispose(); out.disposedWhileLoading = true; } catch (e) { out.disposedWhileLoading = e.message; }
    out.createdAfterDispose = await creating;
    for (let t = 0; t < 100 && !(late.scenes && late.disposed); t++) await wait(100);
    out.lateArrival = { ...late };

    // a pack that arrives after its timeout is released, not kept
    cache = createAppearanceCache(load, { timeoutMs: 300 });
    actor = await cache.create({ body: "masc" });
    late.scenes = late.disposed = 0;
    plan.push(["/packs/", 800]);
    out.slowOutfit = await actor.setOutfit(outfit);
    // the late pack arrives 800 ms after the request plus its load time, which varies with machine load
    for (let t = 0; t < 100 && !(late.scenes && late.disposed); t++) await wait(100);
    out.slowPack = { ...late };
    out.afterSlow = await actor.setOutfit(outfit);

    // rejected and corrupt packs fall back to the foundation and are retried
    plan.push(["/packs/", "reject"]);
    const fresh = createAppearanceCache(load);
    const other = await fresh.create({ body: "masc" });
    out.rejected = await other.setOutfit(outfit);
    out.rejectedRetry = await other.setOutfit(outfit);
    other.dispose();
    fresh.dispose();
    const corrupt = createAppearanceCache(load);
    const third = await corrupt.create({ body: "fem" });
    plan.push(["/packs/", "empty"]);
    out.corrupt = await third.setOutfit(outfit);
    out.corruptShowsFoundation = third.root.getObjectByName("TopGarment").visible && !third.root.getObjectByName("Outer_Overshirt");
    out.corruptRetry = await third.setOutfit(outfit);
    third.dispose();
    corrupt.dispose();

    // overlapping outfits: only the last one is worn; disposing during a load leaves nothing behind
    const a = actor.setOutfit({ hair: "crop" }), b = actor.setOutfit({ hair: "ponytail" });
    out.overlap = [await a, await b, !!actor.root.getObjectByName("Hair_Crop"), !!actor.root.getObjectByName("Hair_Ponytail")];
    const cache2 = createAppearanceCache(load);
    const doomed = await cache2.create({ body: "fem" });
    plan.push(["/packs/", 300]);
    const loading = doomed.setOutfit(outfit);
    doomed.dispose();
    out.disposedDuringLoad = [await loading, !!doomed.root.getObjectByName("Outer_Overshirt")];
    try { cache2.dispose(); out.cache2Disposed = true; } catch (e) { out.cache2Disposed = e.message; }
    actor.dispose();
    cache.dispose();
    return out;
  });
  expect(r.defaultTimeout).toBe(30000);
  expect(r.hungOutfit).toBe(false);
  expect(r.hungMs).toBeGreaterThanOrEqual(380);
  expect(r.hungMs).toBeLessThan(3000);
  expect(r.hungOverlays).toBe(false);
  expect(r.retried).toBe(true);
  expect(r.packCallsAfterRetry).toBe(2);
  expect(r.disposedAfterHang).toBe(true);
  expect(r.hungBody).toBe("prototype");
  expect(r.disposedWhileLoading).toBe(true);
  expect(r.createdAfterDispose).toBeNull();
  expect(r.lateArrival.scenes).toBe(1);
  expect(r.lateArrival.disposed).toBeGreaterThan(0);
  expect(r.slowOutfit).toBe(false);
  expect(r.slowPack.scenes).toBe(1);
  expect(r.slowPack.disposed).toBeGreaterThan(0);
  expect(r.afterSlow).toBe(true);
  expect([r.rejected, r.rejectedRetry]).toEqual([false, true]);
  expect([r.corrupt, r.corruptShowsFoundation, r.corruptRetry]).toEqual([false, true, true]);
  expect(r.overlap).toEqual([false, true, false, true]);
  expect(r.disposedDuringLoad).toEqual([false, false]);
  expect(r.cache2Disposed).toBe(true);
});

test("the body skin is found by its material, and unsafe patches and arm masks are refused @webgl", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/character-preview/preview.js", r => r.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/tools/character-preview/");
  const r = await page.evaluate(async () => {
    const { createAppearanceCache } = await import("/tools/character-preview/appearance.js");
    const { ARM_MASKS, PATCHES } = await import("/tools/character-preview/wardrobe.js");
    const loader = new THREE.GLTFLoader();
    let alter = null;
    const cacheWith = fn => { alter = fn; return createAppearanceCache(url => loader.loadAsync(url).then(g => { if (alter) alter(url, g); return g; })); };
    const outfit = { outer: "overshirt", bottom: "shorts" };
    const out = { masks: ARM_MASKS, patches: PATCHES };
    const skinOf = actor => { const s = []; actor.root.traverse(o => { if (o.isSkinnedMesh && /^Body_(Masc|Fem)Surface$/.test(o.material.name)) s.push(o); }); return s; };

    // the body moved after the garments: the first skinned mesh is now a garment, which used to receive the mask
    let cache = cacheWith((url, g) => {
      if (!url.includes("body-")) return;
      const body = g.scene.getObjectByName(url.includes("fem") ? "Body_Fem" : "Body_Masc");
      const parent = body.parent; parent.remove(body); parent.add(body);
    });
    for (const body of ["masc", "fem"]) {
      const actor = await cache.create({ body });
      let first = null; actor.root.traverse(o => { if (!first && o.isSkinnedMesh) first = o; });
      const [skin] = skinOf(actor), before = skin.geometry, firstBefore = first.geometry;
      out[body + "Reordered"] = { firstIsBody: first === skin, loaded: await actor.setOutfit(outfit),
        skinMasked: skin.geometry !== before, firstUntouched: first === skin || first.geometry === firstBefore };
      await actor.setOutfit({});
      out[body + "Restored"] = skin.geometry === before;
      actor.dispose();
    }
    cache.dispose();

    // a leg patch whose joint indices use a different array type than the body's
    cache = cacheWith((url, g) => {
      if (!url.includes("/packs/")) return;
      const geo = g.scene.getObjectByName("Skin_Legs").geometry, a = geo.getAttribute("skinIndex");
      geo.setAttribute("skinIndex", new THREE.BufferAttribute(Float32Array.from(a.array), a.itemSize, a.normalized));
    });
    let actor = await cache.create({ body: "masc" });
    out.badPatch = await actor.setOutfit(outfit);
    out.badPatchFoundation = actor.root.getObjectByName("BottomGarment").visible;
    actor.dispose();
    cache.dispose();

    // an overshirt whose sleeves end above the removed arm rows: the mask would open the arm, so the pack is refused
    cache = cacheWith((url, g) => {
      if (!url.includes("/packs/")) return;
      const pos = g.scene.getObjectByName("Outer_Overshirt").geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) > .15 && pos.getY(i) < 1.25) pos.setY(i, 1.25);
    });
    actor = await cache.create({ body: "fem" });
    out.shortSleeves = await actor.setOutfit(outfit);
    out.shortSleevesSkin = skinOf(actor)[0].geometry.index.count;
    actor.dispose();
    cache.dispose();

    // the shipped packs: one body skin, masked by exactly the faces the rules describe
    cache = cacheWith(null);
    for (const body of ["masc", "fem"]) {
      actor = await cache.create({ body });
      const skins = skinOf(actor), base = skins[0].geometry;
      await actor.setOutfit({ outer: "overshirt" });
      out[body + "Shipped"] = { skins: skins.length, removed: (base.index.count - skins[0].geometry.index.count) / 3 };
      actor.dispose();
    }
    cache.dispose();
    return out;
  });
  for (const body of ["masc", "fem"]) {
    expect(r[body + "Reordered"]).toEqual({ firstIsBody: false, loaded: true, skinMasked: true, firstUntouched: true });
    expect(r[body + "Restored"]).toBe(true);
    expect(r[body + "Shipped"].skins).toBe(1);
    expect(r[body + "Shipped"].removed).toBeGreaterThan(0);
  }
  expect(r.mascShipped.removed % 2).toBe(0);
  expect([r.badPatch, r.badPatchFoundation]).toEqual([false, true]);
  expect(r.shortSleeves).toBe(false);
  expect(r.shortSleevesSkin).toBeGreaterThan(0);
  // the runtime's arm regions and patch table and the offline validator's are the same
  const masks = Object.entries(rules.arm_masks).filter(([name]) => name !== "_about");
  expect(r.masks).toEqual(Object.fromEntries(masks.map(([name, m]) => [name, { absXAbove: m.abs_x_above, yFrom: m.y_from, yBelow: m.y_below }])));
  expect(r.patches).toEqual(rules.worn_with.patches);
});

test("the wardrobe's top colour reaches the foundation top and its plain inner top @webgl", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/character-preview/preview.js", r => r.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/tools/character-preview/");
  const r = await page.evaluate(async () => {
    const { createAppearanceCache } = await import("/tools/character-preview/appearance.js");
    const loader = new THREE.GLTFLoader(), cache = createAppearanceCache(u => loader.loadAsync(u));
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
    renderer.setSize(120, 160);
    renderer.outputEncoding = THREE.sRGBEncoding;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, .75, .01, 20);
    camera.position.set(0, 1.2, 3.6);
    camera.lookAt(0, 1.1, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const shot = actor => {
      scene.add(actor.root); renderer.render(scene, camera); scene.remove(actor.root);
      const gl = renderer.getContext(), px = new Uint8Array(120 * 160 * 4);
      gl.readPixels(0, 0, 120, 160, gl.RGBA, gl.UNSIGNED_BYTE, px); return px;
    };
    const changed = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) n++; return n; };
    const actor = await cache.create({ body: "masc" }), ref = await cache.create({ body: "masc" });
    const top = actor.root.getObjectByName("TopGarment"), baked = top.geometry;
    const hex = c => "#" + c.clone().convertLinearToSRGB().getHexString();
    const out = {};
    await actor.setOutfit({});
    const plain = shot(actor);
    await actor.setOutfit({}, { top: "teal" });
    out.foundation = { pixels: changed(plain, shot(actor)), color: hex(top.material.color), neutral: top.geometry !== baked };
    out.reference = hex(ref.root.getObjectByName("TopGarment").material.color);
    // the top colour wins over the shirt palette while it is chosen; back to "Style default", the palette shows again
    actor.setShirtPalette("coral");
    out.overPalette = hex(top.material.color);
    await actor.setOutfit({});
    out.paletteBack = hex(top.material.color);
    actor.setShirtPalette("default");
    out.bakedBack = top.geometry === baked;
    await actor.setOutfit({ outer: "overshirt" });
    const inner = actor.root.getObjectByName("Top_Default_Inner"), innerBaked = inner.geometry;
    const covered = shot(actor);
    await actor.setOutfit({ outer: "overshirt" }, { top: "teal" });
    const tealInner = actor.root.getObjectByName("Top_Default_Inner");
    out.inner = { pixels: changed(covered, shot(actor)), color: hex(tealInner.material.color), neutral: tealInner.geometry !== innerBaked };
    // a modular top takes the colour itself; the hidden foundation top keeps its own
    await actor.setOutfit({ top: "breton" }, { top: "teal" });
    out.breton = { top: hex(top.material.color), tee: hex(actor.root.getObjectByName("Top_Breton").material.color) };
    actor.dispose();
    ref.dispose();
    cache.dispose();
    renderer.dispose();
    return out;
  });
  expect(r.foundation.pixels).toBeGreaterThan(200);
  expect(r.foundation).toMatchObject({ color: "#3e7f7b", neutral: true });
  expect(r.reference).not.toBe("#3e7f7b");
  expect(r.overPalette).toBe("#3e7f7b");
  expect(r.paletteBack).toBe("#d75a49");
  expect(r.bakedBack).toBe(true);
  expect(r.inner.pixels).toBeGreaterThan(20);
  expect(r.inner).toMatchObject({ color: "#3e7f7b", neutral: true });
  expect(r.breton.tee).toBe("#3e7f7b");
  expect(r.breton.top).not.toBe("#3e7f7b");
});

// The slot colours used to reach only pack styles, and the Studio's colour menus were off while a slot showed its
// foundation piece. The foundation hair, bottom and shoes take them now; the shoes' lighter soles keep their own.
test("the wardrobe's hair, bottom and footwear colours reach the foundation pieces @webgl", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/character-preview/preview.js", r => r.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/tools/character-preview/");
  const r = await page.evaluate(async () => {
    const { createAppearanceCache } = await import("/tools/character-preview/appearance.js");
    const loader = new THREE.GLTFLoader(), cache = createAppearanceCache(u => loader.loadAsync(u));
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
    renderer.setSize(120, 160);
    renderer.outputEncoding = THREE.sRGBEncoding;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, .75, .01, 20);
    // the whole figure, shoes included
    camera.position.set(0, .9, 4.4);
    camera.lookAt(0, .9, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const shot = actor => {
      scene.add(actor.root); renderer.render(scene, camera); scene.remove(actor.root);
      const gl = renderer.getContext(), px = new Uint8Array(120 * 160 * 4);
      gl.readPixels(0, 0, 120, 160, gl.RGBA, gl.UNSIGNED_BYTE, px); return px;
    };
    const changed = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) n++; return n; };
    const linear = hex => [16, 8, 0].map(shift => { const v = ((hex >> shift) & 255) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
    const slots = { hair: "Hair", bottom: "BottomGarment", shoes: "Footwear" };
    // How a piece's vertex colours compare with its baked ones and with the colour: vertices that kept their baked
    // colour, vertices in the colour's hue, and the brightest of those as a share of the colour.
    const read = (mesh, baked, rgb) => {
      const now = mesh.geometry.getAttribute("color"), was = baked.getAttribute("color");
      let kept = 0, hue = 0, peak = 0;
      for (let i = 0; i < now.count; i++) {
        const c = [now.getX(i), now.getY(i), now.getZ(i)];
        if (c.every((v, k) => v === [was.getX(i), was.getY(i), was.getZ(i)][k])) kept++;
        const share = c[1] / rgb[1];
        if (c.every((v, k) => Math.abs(v - rgb[k] * share) < 1e-5)) { hue++; peak = Math.max(peak, share); }
      }
      return { count: now.count, kept, hue, peak: +peak.toFixed(5) };
    };
    const out = {};
    for (const body of ["masc", "fem"]) {
      const actor = await cache.create({ body }), other = await cache.create({ body });
      const meshes = Object.fromEntries(Object.entries(slots).map(([slot, name]) => [slot, actor.root.getObjectByName(name)]));
      const baked = Object.fromEntries(Object.entries(meshes).map(([slot, mesh]) => [slot, mesh.geometry]));
      const white = Object.fromEntries(Object.entries(meshes).map(([slot, mesh]) => [slot, mesh.material.color.getHex()]));
      await actor.setOutfit({});
      const plain = shot(actor);
      const row = out[body] = {};
      for (const [slot, mesh] of Object.entries(meshes)) {
        await actor.setOutfit({}, { [slot]: "terracotta" });
        row[slot] = { pixels: changed(plain, shot(actor)), ...read(mesh, baked[slot], linear(0xc2624a)), swapped: mesh.geometry !== baked[slot],
          material: mesh.material.color.getHex() === white[slot] };
      }
      // every instance of a body shares one geometry per piece and colour
      await actor.setOutfit({}, { hair: "teal", bottom: "teal", shoes: "teal" });
      await other.setOutfit({}, { hair: "teal", bottom: "teal", shoes: "teal" });
      row.shared = Object.keys(slots).every(slot => meshes[slot].geometry === other.root.getObjectByName(slots[slot]).geometry);
      // "Style default" brings the baked colours back
      await actor.setOutfit({}, { hair: "default", bottom: "default", shoes: "default" });
      row.back = Object.keys(slots).every(slot => meshes[slot].geometry === baked[slot]) && changed(plain, shot(actor)) === 0;
      // a pack style worn in the slot takes the colour itself; the hidden foundation piece keeps its own
      await actor.setOutfit({ hair: "crop", bottom: "shorts", shoes: "loafers" }, { hair: "teal", bottom: "teal", shoes: "teal" });
      row.packWorn = Object.keys(slots).map(slot => ({ visible: meshes[slot].visible, baked: meshes[slot].geometry === baked[slot] }));
      actor.dispose();
      other.dispose();
    }
    cache.dispose();
    renderer.dispose();
    return out;
  });
  for (const body of ["masc", "fem"]) {
    const row = r[body];
    for (const slot of ["hair", "bottom", "shoes"]) {
      expect(row[slot]).toMatchObject({ swapped: true, material: true, peak: 1 });
      expect(row[slot].pixels, `${body} ${slot}: ${JSON.stringify(row[slot])}`).toBeGreaterThan(slot === "bottom" ? 400 : 30);
    }
    // the hair and bottom take the colour all over; the shoes' uppers take it and their soles keep their baked colours
    for (const slot of ["hair", "bottom"]) expect(row[slot]).toMatchObject({ kept: 0, hue: row[slot].count });
    expect(row.shoes).toMatchObject({ count: 144, kept: 42, hue: 102 });
    expect(row.shared).toBe(true);
    expect(row.back).toBe(true);
    expect(row.packWorn).toEqual(Array(3).fill({ visible: false, baked: true }));
  }
});
