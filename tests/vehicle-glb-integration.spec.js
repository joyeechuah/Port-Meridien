// The ?models=glb car models keep everything the procedural car gives a hero car: its night and brake lights,
// number plates, exhaust tips and aero, per-car glass tint & roof-option safety, and wheels centered in their arches.
const { test, expect } = require("./support/game");

const GT = "assets/models/vehicles/sports-coupe-2.glb";
const SEDAN = "assets/models/vehicles/luxury-sedan-2.glb";
const SUV = "assets/models/vehicles/suv-2.glb";
const SUPER = "assets/models/vehicles/supercar-2.glb";

async function openGlb(game, page) {
  await game.open({ path: "/index.html?models=glb" });
  await game.waitState("GARAGE");
  await page.waitForFunction((urls) => urls.every((u) => {
    const f = __T.MODELS.files.get(u);
    return f && f.state === "ready";
  }), [GT, SEDAN, SUV, SUPER], { timeout: 25000 });
}

test.describe("GLB car models keep the hero car's parts", () => {
  test("the bumpers leave the front and rear plates visible", async ({ game, page }) => {
    await openGlb(game, page);
    await page.waitForFunction(() => Object.keys(CAR_GLB_SPECS).every((k) => __T.CAR_GLB.models[k]));
    const hidden = await game.eval(() => {
      const missed = [];
      for (const key of ["gt", "sedan", "suv", "super", "hatch", "muscle", "roadster", "van"]) {
        const { bodyGeo, trimGeo, spec } = __T.CAR_GLB.models[key];
        const parts = [bodyGeo, trimGeo].map(g => new THREE.Mesh(g));
        // Sample the centre and four corners just inside each 46 x 10 cm plate.
        for (const [x, y, z] of spec.plates) {
          const sign = Math.sign(z);
          for (const [dx, dy] of [[0, 0], [-.21, -.04], [.21, -.04], [-.21, .04], [.21, .04]]) {
            const from = new THREE.Vector3(x + dx, y + dy, z + sign);
            const ray = new THREE.Raycaster(from, new THREE.Vector3(0, 0, -sign), 0, 1);
            if (ray.intersectObjects(parts).length) missed.push([key, z, dx, dy]);
          }
        }
      }
      return missed;
    });
    expect(hidden).toEqual([]);
  });

  test("lamps follow the body: nothing at the nose or the tail stands off it", async ({ game, page }) => {
    await openGlb(game, page);
    await page.waitForFunction(() => Object.keys(CAR_GLB_SPECS).every((k) => __T.CAR_GLB.models[k]));
    const off = await game.eval(() => {
      const T = __T, out = {}, V = (a, i) => new THREE.Vector3(a.getX(i), a.getY(i), a.getZ(i));
      for (const key of ["gt", "sedan", "suv", "super", "hatch", "muscle", "roadster"]) {
        const { bodyGeo, trimGeo } = T.CAR_GLB.models[key], pr = T.PROF[key], b = bodyGeo.attributes.position, ix = bodyGeo.index, tris = [];
        for (let i = 0; i < ix.count; i += 3) {
          const t = new THREE.Triangle(V(b, ix.getX(i)), V(b, ix.getX(i + 1)), V(b, ix.getX(i + 2)));
          if (Math.max(t.a.x, t.b.x, t.c.x) > 0.1 && Math.max(Math.abs(t.a.z), Math.abs(t.b.z), Math.abs(t.c.z)) > pr.wb) tris.push(t);
        }
        const body = new THREE.Mesh(bodyGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster();
        // looking in from the side and from the end, is the point in front of the body?
        const outside = (q, d) => { ray.set(q.clone().sub(d), d); const h = ray.intersectObject(body)[0]; return !h || h.distance > 1; };
        const p = trimGeo.attributes.position, seen = new Set(), near = new THREE.Vector3();
        let worst = 0, n = 0;
        for (let i = 0; i < p.count; i++) {
          const q = V(p, i), id = q.toArray().map((v) => v.toFixed(2)).join();
          // one side of the car, past the wheels, at the lamps' height
          if (q.x < 0.3 || q.y < pr.tail - 0.38 || q.y > pr.tail + 0.12 || Math.abs(q.z) < pr.wb + pr.wr + 0.12 || seen.has(id)) continue;
          seen.add(id);
          if (!outside(q, new THREE.Vector3(-1, 0, 0)) || !outside(q, new THREE.Vector3(0, 0, -Math.sign(q.z)))) continue;
          n++;
          worst = Math.max(worst, Math.min(...tris.map((t) => t.closestPointToPoint(q, near).distanceTo(q))));
        }
        out[key] = { n, worst: +worst.toFixed(3) };
      }
      return out;
    });
    console.log("LAMPS", process.env.TAG || "", JSON.stringify(off));
    for (const [key, { n, worst }] of Object.entries(off)) {
      expect(n, key).toBeGreaterThan(40);
      expect(worst, key).toBeLessThan(0.06);
    }
  });

  test("every hatchback, muscle car and roadster in the garage has its own Enhanced body", async ({ game, page }) => {
    await openGlb(game, page);
    await page.waitForFunction(() => Object.keys(CAR_GLB_SPECS).every((k) => __T.CAR_GLB.models[k]));
    const cars = await game.eval(() => {
      const T = __T, out = {};
      for (const cd of T.CARS.filter((c) => ["hatch", "muscle", "roadster"].includes(c.shape))) {
        const car = T.buildHeroCar(cd, 0x997744), model = T.CAR_GLB.models[cd.shape];
        out[cd.id] = car.glbActive && car.glass.geometry === model.glassGeo && car.shell.children.some((o) => o.geometry === model.bodyGeo) && car.wheels.length === 4;
        T.disposeHeroCar(car);
      }
      return out;
    });
    expect(cars).toEqual({ golf: true, mini: true, mx5: true, mustang: true, challenger: true, tt: true, f488: true });
  });

  test("an Enhanced patrol car drops the Classic door mirrors and keeps its wheels", async ({ game, page }) => {
    await openGlb(game, page);
    await page.waitForFunction(() => __T.CAR_GLB.models.sedan && __T.CAR_GLB.models.police);
    const r = await game.eval(() => {
      const T = __T, reach = (g) => { g.computeBoundingBox(); return g.boundingBox.max.y; };
      const t = T.buildTrafficCar(0x223344, "sedan"), before = reach(t.wheelMesh.geometry);
      trafficGlbApply({ shape: "sedan", col: 0x223344, c: t });
      return { before, after: reach(t.wheelMesh.geometry), wheel: PROF.sedan.wr * 2, active: t.glbActive };
    });
    expect(r.before).toBeGreaterThan(0.9);
    expect(r.after).toBeCloseTo(r.wheel, 1);
    expect(r.active).toBe(true);
  });

  test("lights, plates, tips and wing stay on the car and the old glasshouse goes", async ({ game, page }) => {
    await openGlb(game, page);
    const r = await game.eval(() => {
      const T = __T, cd = T.CARS.find((c) => c.shape === "gt");
      const car = T.buildHeroCar(cd, 0x2266aa, Object.assign({}, MOD_STOCK, { wing: 4, exh: 2 }));
      const inCar = (o) => { for (let p = o; p; p = p.parent) if (p === car.G) return true; return false; };
      const shown = (o) => { for (let p = o; p && p !== car.G; p = p.parent) if (!p.visible) return false; return true; };
      const meshes = []; car.G.traverse((o) => { if (o.isMesh) meshes.push(o); });
      const head = meshes.filter((m) => m.material === car.headM && shown(m));
      const tail = meshes.filter((m) => m.material === car.tailM && shown(m));
      const glbGlass = car.glass.geometry;
      const oldCabin = meshes.filter((m) => m !== car.glass && m.geometry !== glbGlass && inCar(m) && shown(m) && m.parent === car.glass);
      const out = {
        glb: car.glbActive, head: head.length, tail: tail.length,
        plates: car.refs.plates.every(inCar), tips: car.refs.tips.length > 0 && car.refs.tips.every(inCar),
        oldCabin: oldCabin.length,
        wing: meshes.some((m) => m.material === car.refs.Mt.carbon && inCar(m)),
      };
      T.disposeHeroCar(car);
      return out;
    });
    expect(r.glb).toBe(true);
    expect(r.head).toBeGreaterThan(0);
    expect(r.tail).toBeGreaterThan(0);
    expect(r.plates).toBe(true);
    expect(r.tips).toBe(true);
    expect(r.wing).toBe(true);
    expect(r.oldCabin).toBe(0);
  });

  test("roof and tint customization on one GLB coupé leaves other coupés' glass untouched", async ({ game, page }) => {
    await openGlb(game, page);
    const r = await game.eval(() => {
      const T = __T, cd = T.CARS.find((c) => c.shape === "gt");
      const a = T.buildHeroCar(cd, 0x2266aa), b = T.buildHeroCar(cd, 0x2266aa);
      const beforeCol = b.glass.material.color.getHex();
      const beforeOp = b.glass.material.opacity;
      const inPlaceTint = T.modsInPlace(a, Object.assign({}, MOD_STOCK, { tint: 2 }));
      const afterCol = b.glass.material.color.getHex();
      const afterOp = b.glass.material.opacity;
      const aOp = a.glass.material.opacity;
      const shared = a.glass.material === b.glass.material;
      // Requesting a contrast roof on a GLB car must signal rebuild rather than silently discarding roof customization
      const inPlaceRoof = T.modsInPlace(a, Object.assign({}, MOD_STOCK, { roof: 2, tint: 2 }));
      T.disposeHeroCar(a); T.disposeHeroCar(b);
      return { beforeCol, afterCol, beforeOp, afterOp, aOp, shared, inPlaceTint, inPlaceRoof };
    });
    expect(r.inPlaceTint).toBe(true);
    expect(r.inPlaceRoof).toBe(false);
    expect(r.shared).toBe(false);
    expect(r.afterCol).toBe(r.beforeCol);
    expect(r.afterOp).toBe(r.beforeOp);
    expect(r.aOp).toBeGreaterThan(r.beforeOp);
  });

  test("GLB-R04: liveries, race numbers, contrast roofs, and all supported GLB customizations are preserved visibly", async ({ game, page }) => {
    await openGlb(game, page);
    const r = await game.eval(() => {
      const T = __T, cd = T.CARS.find((c) => c.shape === "gt");
      // 1. Supported GLB customizations stay on GLB body (paint, finish, tint, rims, calipers, exhausts, wing, plate)
      const styled = T.buildHeroCar(cd, 0x2266aa, Object.assign({}, MOD_STOCK, {
        fin: 2, tint: 2, rim: 2, rimC: 1, cal: 2, wing: 3, exh: 2, exhC: 1, plate: "PM 2026"
      }));
      const styledOk = styled.glbActive && styled.mods.fin === 2 && styled.mods.plate === "PM 2026"
        && styled.refs.tips.length === 4 && styled.refs.plates.length === 2;
      T.disposeHeroCar(styled);

      // 2. Livery (liv: 1 Twin Stripes) keeps procedural body with visible livery overlay meshes (never silently stripped)
      const striped = T.buildHeroCar(cd, 0x2266aa, Object.assign({}, MOD_STOCK, { liv: 1, livC: 1 }));
      const stripedLivMeshes = [];
      striped.G.traverse((o) => { if (o.isMesh && striped.refs.livMats.includes(o.material)) stripedLivMeshes.push(o); });
      const stripedOk = !striped.glbActive && stripedLivMeshes.length > 0 && striped.mods.liv === 1;
      T.disposeHeroCar(striped);

      // 3. Race number (liv: 3, num: 42) renders livery meshes on both sides
      const racer = T.buildHeroCar(cd, 0xcc2222, Object.assign({}, MOD_STOCK, { liv: 3, livC: 0, num: 42 }));
      const racerLivMeshes = [];
      racer.G.traverse((o) => { if (o.isMesh && racer.refs.livMats.includes(o.material)) racerLivMeshes.push(o); });
      const racerOk = !racer.glbActive && racerLivMeshes.length >= 2 && racer.mods.num === 42;
      T.disposeHeroCar(racer);

      // 4. Contrast roof (roof: 2) renders distinct roof color instead of silently dropping it
      const roofed = T.buildHeroCar(cd, 0x2266aa, Object.assign({}, MOD_STOCK, { roof: 2 }));
      const roofOk = !roofed.glbActive && roofed.glass.material.color.getHex() !== roofed.bodyM.color.getHex();
      T.disposeHeroCar(roofed);

      // 5. Reverting liv/roof to stock via rebuildCar restores GLB body cleanly
      T.save.owned = Array.from(new Set([...T.save.owned, cd.id]));
      T.save.mods[cd.id] = { liv: 1, livC: 1 };
      const rebuiltLiv = T.rebuildCar(cd.id, Object.assign({}, MOD_STOCK, { liv: 1, livC: 1 }));
      const wasProcWithLiv = !rebuiltLiv.glbActive;
      delete T.save.mods[cd.id];
      const rebuiltStock = T.rebuildCar(cd.id, Object.assign({}, MOD_STOCK));
      const restoredGlb = rebuiltStock.glbActive;

      return { styledOk, stripedOk, racerOk, roofOk, wasProcWithLiv, restoredGlb };
    });
    expect(r).toEqual({
      styledOk: true, stripedOk: true, racerOk: true, roofOk: true,
      wasProcWithLiv: true, restoredGlb: true,
    });
  });

  test("GLB-R08: repeated GLB build/dispose cycles leak zero GPU geometries or textures", async ({ game, page }) => {
    await openGlb(game, page);
    const r = await game.eval(() => {
      const T = __T, cd = T.CARS.find((c) => c.shape === "gt");
      // Warm procedural cache once so steady-state GPU memory delta measures only leaks
      const warmProbe = T.buildHeroCar(cd, 0x2266aa);
      T.disposeHeroCar(warmProbe);
      const memBefore = { g: T.renderer.info.memory.geometries, t: T.renderer.info.memory.textures };

      for (let i = 0; i < 6; i++) {
        const c = T.buildHeroCar(cd, 0x114488 + i * 0x111111);
        T.disposeHeroCar(c);
      }
      const memAfter = { g: T.renderer.info.memory.geometries, t: T.renderer.info.memory.textures };
      return { memBefore, memAfter };
    });
    expect(r.memAfter.g).toBeLessThanOrEqual(r.memBefore.g);
    expect(r.memAfter.t).toBeLessThanOrEqual(r.memBefore.t);
  });

  test("GLB-R10: delayed GLB loading upgrades already-spawned multiplayer peer cars", async ({ game, page }) => {
    let releaseGlb;
    const gate = new Promise((res) => { releaseGlb = res; });
    await page.route("**/assets/models/vehicles/sports-coupe-2.glb", async (route) => {
      await gate;
      await route.continue();
    });
    await game.open({ path: "/index.html?models=glb" });
    await game.waitState("GARAGE");
    await game.driveOut();

    // Spawn a remote peer driving a GT coupe BEFORE sports-coupe-2.glb resolves
    const before = await game.eval(() => {
      const T = __T;
      const gt = T.CARS.find((c) => c.shape === "gt");
      const peer = { uid: "p-glb", buf: [], model: null, key: "", tag: null, name: "Peer", phase: 0, seen: 0, shown: true };
      T.NET.peers.set(peer.uid, peer);
      T.netModel(peer, { m: 0, c: gt.id, p: 0x336699 });
      return { hasModel: !!peer.model, hasCar: !!(peer.model && peer.model.car), glbBefore: !!(peer.model && peer.model.car && peer.model.car.glbActive) };
    });
    expect(before.hasModel).toBe(true);
    expect(before.glbBefore).toBe(false);

    // Release delayed GLB and confirm the live peer car upgrades cleanly in place
    releaseGlb();
    await page.waitForFunction((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready";
    }, GT, { timeout: 25000 });

    const after = await game.eval(() => {
      const peer = __T.NET.peers.get("p-glb");
      const ok = !!(peer && peer.model && peer.model.car && peer.model.car.glbActive);
      if (peer) { __T.netDropModel(peer); __T.NET.peers.delete("p-glb"); }
      return ok;
    });
    expect(after).toBe(true);
  });

  test("the rear valance meets the body behind the wheel openings", async ({ game, page }) => {
    await openGlb(game, page);
    await page.waitForFunction(() => !!__T.CAR_GLB.models.police);
    const gaps = await game.eval(() => {
      const missed = [];
      for (const key of ["gt", "sedan", "police", "super"]) {
        const { bodyGeo, trimGeo } = __T.CAR_GLB.models[key];
        const parts = [bodyGeo, trimGeo].map(g => new THREE.Mesh(g));
        // A side view used to show daylight between the flat diffuser and the rising boot floor.
        for (const z of [-2.22, -2.27, -2.29]) {
          for (const y of [0.343, 0.351, 0.359, 0.367]) {
            const ray = new THREE.Raycaster(new THREE.Vector3(2, y, z), new THREE.Vector3(-1, 0, 0), 0, 2);
            if (!ray.intersectObjects(parts).length) missed.push([key, z, y]);
          }
        }
      }
      return missed;
    });
    expect(gaps).toEqual([]);
  });

  test("the patrol livery has continuous navy and teal sweeps on both sides", async ({ game, page }) => {
    await openGlb(game, page);
    await page.waitForFunction(() => !!__T.CAR_GLB.models.police);
    const runs = await game.eval(() => {
      const geo = __T.CAR_GLB.models.police.trimGeo;
      const { position, uv, color } = geo.attributes;
      const index = geo.index.array;
      const spans = { left: { navy: [], teal: [] }, right: { navy: [], teal: [] } };
      // Trim slot 0 carries the side graphics. The exported colours are linear RGB bytes.
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i];
        if (Math.floor(16 * uv.getX(a)) !== 0) continue;
        const side = position.getX(a) > 0 ? spans.left : spans.right;
        // The loader exposes three channels with a padded four-byte stride.
        const rgb = [color.getX(a), color.getY(a), color.getZ(a)].join(",");
        if (rgb !== "2,8,26" && rgb !== "6,86,90") throw Error("Unexpected patrol colour " + rgb);
        const z = [a, index[i + 1], index[i + 2]].map(j => position.getZ(j));
        side[rgb === "2,8,26" ? "navy" : "teal"].push([Math.min(...z), Math.max(...z)]);
      }
      return spans;
    });
    for (const side of Object.values(runs)) {
      for (const spans of Object.values(side)) {
        // A checker pattern leaves gaps in each colour's run along the car.
        let end = -1.85;
        for (const [lo, hi] of spans.sort((a, b) => a[0] - b[0])) {
          expect(lo).toBeLessThanOrEqual(end + 0.001);
          end = Math.max(end, hi);
        }
        expect(end).toBeGreaterThan(0.94);
      }
    }
  });

  test("the front doors contain the patrol lettering and the supercar bonnet clears the screen", async ({ game, page }) => {
    await openGlb(game, page);
    await page.waitForFunction(() => !!__T.CAR_GLB.models.police);
    const result = await game.eval(() => {
      const { police, super: sport } = __T.CAR_GLB.models;
      // Slot 12 on the flanks is lettering. Exclude the central boot trim.
      const { position, uv } = police.trimGeo.attributes;
      const lettering = [[], []];
      for (let i = 0; i < position.count; i++) {
        if (Math.abs(position.getX(i)) > 0.7 && Math.floor(16 * uv.getX(i)) === 12) {
          lettering[position.getX(i) < 0 ? 0 : 1].push(position.getZ(i));
        }
      }
      // Look down either side of the bonnet/glass join. A ridge used to cut into the glass.
      const bonnet = new THREE.Mesh(sport.bodyGeo), screen = new THREE.Mesh(sport.glassGeo);
      const visible = z => [-0.54, -0.36, 0, 0.36, 0.54].map(x => {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObjects([bonnet, screen])[0];
        return hit && hit.object === screen;
      });
      return { lettering: lettering.map(a => [a.length, Math.min(...a), Math.max(...a)]),
        glass: visible(1.17), paint: visible(1.23) };
    });
    // Keep both sets of letters inside the front seams at -0.36 and 0.58 m.
    for (const [count, rear, front] of result.lettering) {
      expect(count).toBeGreaterThan(0);
      expect(rear).toBeGreaterThan(-0.36);
      expect(front).toBeLessThan(0.58);
    }
    expect(result.glass).toEqual(Array(5).fill(true));
    expect(result.paint).toEqual(Array(5).fill(false));
  });

  test("hero mirrors fit each side of the collision footprint", async ({ game, page }) => {
    await openGlb(game, page);
    const sides = await game.eval(() => ["gt", "sedan", "suv", "super"].map(shape => {
      const { bodyGeo, trimGeo } = __T.CAR_GLB.models[shape];
      // A painted cap belongs to Body while its stalk belongs to Trim.
      bodyGeo.computeBoundingBox();
      trimGeo.computeBoundingBox();
      const a = bodyGeo.boundingBox, b = trimGeo.boundingBox;
      const half = __T.PROF[shape].w / 2;
      return { shape, left: -Math.min(a.min.x, b.min.x) - half, right: Math.max(a.max.x, b.max.x) - half };
    }));
    // Split the existing 0.25 m total width tolerance equally across the two sides.
    for (const { shape, left, right } of sides) {
      expect(left, shape + " left overhang").toBeLessThan(0.125);
      expect(right, shape + " right overhang").toBeLessThan(0.125);
    }
  });

  test("sports-coupe and luxury-sedan wheel arches align over the game's wheels", async ({ game, page }) => {
    await openGlb(game, page);
    const r = await game.eval(() => {
      const T = __T;
      const checkShape = (shape) => {
        const pr = PROF[shape];
        const geo = T.CAR_GLB.models[shape].bodyGeo;
        const p = geo.attributes.position;
        const archTop = (zw) => {
          let lo = 9;
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
            if (Math.abs(z - zw) < 0.035 && Math.abs(x) > 0.58 && y > 0.3) lo = Math.min(lo, y);
          }
          return lo;
        };
        return { wr: pr.wr, front: archTop(pr.wb), rear: archTop(-pr.wb) };
      };
      return { gt: checkShape("gt"), sedan: checkShape("sedan"), suv: checkShape("suv"), super: checkShape("super") };
    });
    for (const s of [r.gt, r.sedan, r.suv, r.super]) {
      for (const y of [s.front, s.rear]) {
        expect(y).toBeGreaterThan(2 * s.wr + 0.02);
        expect(y).toBeLessThan(2 * s.wr + 0.14);
      }
    }
  });
});
