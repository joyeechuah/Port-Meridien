// The ?models=glb car models keep everything the procedural car gives a hero car: its night and brake lights,
// number plates, exhaust tips and aero, per-car glass tint & roof-option safety, and wheels centered in their arches.
const { test, expect } = require("./support/game");

const GT = "assets/models/vehicles/sports-coupe-1.glb";
const SEDAN = "assets/models/vehicles/luxury-sedan-1.glb";
const SUV = "assets/models/vehicles/suv-1.glb";
const SUPER = "assets/models/vehicles/supercar-1.glb";

async function openGlb(game, page) {
  await game.open({ path: "/index.html?models=glb" });
  await game.waitState("GARAGE");
  await page.waitForFunction((urls) => urls.every((u) => {
    const f = __T.MODELS.files.get(u);
    return f && f.state === "ready";
  }), [GT, SEDAN, SUV, SUPER], { timeout: 25000 });
}

test.describe("GLB car models keep the hero car's parts", () => {
  test("lights, plates, tips and wing stay on the car and the old glasshouse goes", async ({ game, page }) => {
    await openGlb(game, page);
    const r = await game.eval(() => {
      const T = __T, cd = T.CARS.find((c) => c.shape === "gt");
      const car = T.buildHeroCar(cd, 0x2266aa, Object.assign({}, T.MOD_STOCK, { wing: 4, exh: 2 }));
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
      T.modsInPlace(a, Object.assign({}, T.MOD_STOCK, { roof: 2, tint: 2 }));
      const afterCol = b.glass.material.color.getHex();
      const afterOp = b.glass.material.opacity;
      const aOp = a.glass.material.opacity;
      const shared = a.glass.material === b.glass.material;
      T.disposeHeroCar(a); T.disposeHeroCar(b);
      return { beforeCol, afterCol, beforeOp, afterOp, aOp, shared };
    });
    expect(r.shared).toBe(false);
    expect(r.afterCol).toBe(r.beforeCol);
    expect(r.afterOp).toBe(r.beforeOp);
    expect(r.aOp).toBeGreaterThan(r.beforeOp);
  });

  test("sports-coupe and luxury-sedan wheel arches align over the game's wheels", async ({ game, page }) => {
    await openGlb(game, page);
    const r = await game.eval(() => {
      const T = __T;
      const checkShape = (shape) => {
        const pr = T.PROF[shape];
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
