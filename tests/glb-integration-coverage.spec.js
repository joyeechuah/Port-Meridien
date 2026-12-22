// Task 6 / GLB-R10 focused integration coverage:
// - GLB collision & footprint parity across all 6 vehicle archetypes (gt, sedan, suv, super, police, van)
// - Repeated GPU disposal across ALL hero vehicle shapes (gt, sedan, suv, super, van) — not just GT
// - Police beacon flashing & chase behaviour on GLB police cruisers
// - Local save & mocked cloud save payload round-trips under ?models=glb&char=glb
// - Desktop & mobile (portrait + landscape) compatibility
const { test, expect } = require("./support/game");

const ALL_MODELS = [
  "assets/models/vehicles/sports-coupe-2.glb",
  "assets/models/vehicles/luxury-sedan-2.glb",
  "assets/models/vehicles/suv-2.glb",
  "assets/models/vehicles/supercar-2.glb",
  "assets/models/vehicles/hatchback-1.glb",
  "assets/models/vehicles/muscle-coupe-1.glb",
  "assets/models/vehicles/roadster-1.glb",
  "assets/models/vehicles/police-cruiser-2.glb",
  "assets/models/vehicles/delivery-van-2.glb",
  "assets/models/harbour-boat-1.glb",
  "assets/models/characters/humanoid-proto-1.glb",
];

test.describe("GLB-R10 / Task 6 cumulative integration coverage", () => {
  test("collision footprint parity, multi-archetype GPU disposal, and police beacon chase behaviour under ?models=glb&char=glb", async ({ game, page }) => {
    await game.open({ path: "/index.html?models=glb&char=glb", police: true });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.footExit());

    await page.waitForFunction((urls) => urls.every((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready";
    }) && __T.CHAR_GLB.ready, ALL_MODELS, { timeout: 30000 });

    const r = await game.eval(() => {
      const T = __T;
      // 1. Collision & geometry envelope parity for all 6 GLB vehicle archetypes
      const parity = {};
      for (const [key, profKey] of [["gt", "gt"], ["sedan", "sedan"], ["suv", "suv"], ["super", "super"], ["police", "sedan"], ["van", "sedan"]]) {
        const pr = T.PROF[profKey];
        const geo = T.CAR_GLB.models[key].bodyGeo;
        geo.computeBoundingBox();
        const bb = geo.boundingBox;
        const w = bb.max.x - bb.min.x;
        const len = bb.max.z - bb.min.z;
        parity[key] = {
          wOk: Math.abs(w - pr.w) < 0.25,
          lenOk: Math.abs(len - (pr.front - pr.rear)) < 0.30,
          groundOk: bb.min.y > 0.10 && bb.min.y < 0.55,
        };
      }

      // 2. Repeated GPU disposal across ALL hero GLB archetypes (gt, sedan, suv, super, van)
      const baseCd = T.CARS.find((c) => c.shape === "sedan") || T.CARS[0];
      const shapes = [
        T.CARS.find((c) => c.shape === "gt"),
        Object.assign({}, baseCd, { id: "sedan-disposal", shape: "sedan" }),
        T.CARS.find((c) => c.shape === "suv"),
        T.CARS.find((c) => c.shape === "super"),
        Object.assign({}, baseCd, { id: "van-disposal", shape: "sedan", glbShape: "van" }),
      ].filter(Boolean);
      // Warm procedural shape cache once per shape before steady-state measurement
      for (const cd of shapes) { const w = T.buildHeroCar(cd, 0x336699); T.disposeHeroCar(w); }
      const memBefore = { g: T.renderer.info.memory.geometries, t: T.renderer.info.memory.textures };
      let allGlb = true;
      for (let round = 0; round < 3; round++) {
        for (const cd of shapes) {
          const c = T.buildHeroCar(cd, 0x224466 + round * 0x111111);
          if (!c.glbActive) allGlb = false;
          T.disposeHeroCar(c);
        }
      }
      const memAfter = { g: T.renderer.info.memory.geometries, t: T.renderer.info.memory.textures };
      // Confirm shared GLB buffers survive disposal on every archetype
      let allSurvived = true;
      for (const cd of shapes) {
        const c = T.buildHeroCar(cd, 0x557799);
        const body = c.shell.children.find((o) => o.isMesh && o.userData.glbPart === "Body");
        if (!c.glbActive || !body || body.geometry.attributes.position.count < 100) allSurvived = false;
        T.disposeHeroCar(c);
      }

      // 3. Police beacon flashing behaviour on GLB police cruisers during active chase
      T.footEnd();
      const cop = T.TRAFFIC.find((t) => t.cop);
      if (cop) { cop.e = T.EDGES[0]; cop.wx = T.P.x + 10; cop.wz = T.P.z; cop.c.G.visible = true; }
      T.crime("speed", T.P.x, T.P.z);
      const beaconStates = new Set();
      for (let i = 0; i < 30; i++) {
        T.driveUpdate(1 / 30);
        if (cop && cop.c && cop.c.copBeacons && cop.c.copBeacons.length === 2) {
          beaconStates.add(cop.c.copBeacons[0].material.color.getHex() + ":" + cop.c.copBeacons[1].material.color.getHex());
        }
      }
      const copOk = !!(cop && cop.c && cop.c.glbActive && cop.c.glbKind === "police" && cop.lights.length === 2 && cop.c.copBeacons.length === 2);
      T.copClear();

      return { parity, allGlb, allSurvived, memBefore, memAfter, copOk, beaconTransitions: beaconStates.size };
    });

    for (const [k, p] of Object.entries(r.parity)) {
      expect(p, k + " collision parity").toEqual({ wOk: true, lenOk: true, groundOk: true });
    }
    expect(r.allGlb).toBe(true);
    expect(r.allSurvived).toBe(true);
    expect(r.memAfter.g).toBeLessThanOrEqual(r.memBefore.g);
    expect(r.memAfter.t).toBeLessThanOrEqual(r.memBefore.t);
    expect(r.copOk).toBe(true);
    expect(r.beaconTransitions).toBeGreaterThanOrEqual(2);
  });

  test("local save and mocked cloud save round-trips preserve player progression and customization under ?models=glb&char=glb", async ({ game, page }) => {
    await game.open({ path: "/index.html?models=glb&char=glb" });
    await game.waitState("GARAGE");
    await page.waitForFunction((urls) => urls.every((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready";
    }), ALL_MODELS.slice(0, 10), { timeout: 25000 });

    const saved = await game.eval(() => {
      const T = __T;
      const gt = T.CARS.find((c) => c.shape === "gt");
      if (!T.save.owned.includes(gt.id)) T.save.owned.push(gt.id);
      T.save.cur = gt.id;
      T.save.cr = 424242;
      T.save.paint[gt.id] = 0x1d4aa8;
      T.save.mods[gt.id] = { fin: 2, tint: 2, liv: 1, livC: 1, plate: "GLB 77" };
      T.save.outfit = (T.OUTFITS[1] || T.OUTFITS[0]).id;
      const writeStatus = T.saveWrite();
      // Mocked cloud progress fingerprint & JSON round-trip check
      const rawLocal = localStorage.getItem(T.SAVE_KEY);
      const parsed = JSON.parse(rawLocal || "{}");
      const progBefore = T.clProg(T.save);
      const progParsed = T.clProg(parsed);
      return { writeStatus, gtId: gt.id, outfit: T.save.outfit, progBefore, progParsed, plate: parsed.mods?.[gt.id]?.plate };
    });

    expect(saved.writeStatus).toBe(2);
    expect(saved.progParsed).toBe(saved.progBefore);
    expect(saved.plate).toBe("GLB 77");

    // Reload under ?models=glb&char=glb and verify local save restoration + livery fallback preservation
    await page.reload();
    await game.waitState("GARAGE");
    await page.waitForFunction((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready";
    }, ALL_MODELS[0], { timeout: 25000 });

    const reloaded = await game.eval((gtId) => {
      const T = __T;
      const car = T.getCar(gtId);
      const livMeshes = [];
      car.G.traverse((o) => { if (o.isMesh && car.refs && car.refs.livMats.includes(o.material)) livMeshes.push(o); });
      return {
        cur: T.save.cur,
        cr: T.save.cr,
        paint: T.save.paint[gtId],
        plate: T.save.mods[gtId]?.plate,
        liv: T.save.mods[gtId]?.liv,
        outfit: T.save.outfit,
        glbActiveWithLiv: car.glbActive,
        livMeshCount: livMeshes.length,
      };
    }, saved.gtId);

    expect(reloaded.cur).toBe(saved.gtId);
    expect(reloaded.cr).toBe(424242);
    expect(reloaded.paint).toBe(0x1d4aa8);
    expect(reloaded.plate).toBe("GLB 77");
    expect(reloaded.liv).toBe(1);
    expect(reloaded.outfit).toBe(saved.outfit);
    expect(reloaded.glbActiveWithLiv).toBe(false);
    expect(reloaded.livMeshCount).toBeGreaterThan(0);
  });

  test("desktop and mobile (portrait & landscape) viewports remain overflow-free under ?models=glb&char=glb", async ({ game, page }) => {
    for (const vp of [
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(vp);
      await game.open({ path: "/index.html?models=glb&char=glb" });
      await game.waitState("GARAGE");
      await game.driveOut();
      const layout = await page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        canvasW: document.querySelector("canvas")?.clientWidth || 0,
        canvasH: document.querySelector("canvas")?.clientHeight || 0,
      }));
      expect(layout.overflowX, `${vp.width}x${vp.height} horizontal overflow`).toBeLessThanOrEqual(1);
      expect(layout.canvasW).toBeGreaterThan(0);
      expect(layout.canvasH).toBeGreaterThan(0);
    }
  });
});
