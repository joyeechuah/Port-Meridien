// Helm seat placement: Classic keeps the procedural centre-line bench; with the Blender boat the character
// sits in the starboard helm bucket (tools/blender/harbour_boat.py seat(-0.45)), not in the aisle between seats.
const { test, expect } = require("./support/game");

// Cushion centre from harbour_boat.py: seat(x) cushion at (x, SOLE+0.41, -0.18) with SOLE=0.16 → y 0.57.
const HELM_SKIN = { x: -0.45, y: 0.57, z: -0.18 };
// Procedural bench the Classic boat builds in buildHarbour (js/people.js): character root at (0, 0.22, -0.82).
const HELM_PROC = { x: 0, y: 0.22, z: -0.82 };
// Half a bucket (~0.27 m wide): hips must be over that seat, not in the 0.9 m aisle between the two.
const TOL = { xz: 0.12, yGlb: 0.12, yProc: 0.05 };

async function boardAtPier(game, page, { path, waitSkin, waitChar }) {
  await game.open({ path });
  await game.waitState("GARAGE");
  await game.driveOut();
  await game.park();
  await game.eval(() => {
    const T = __T;
    for (const t of T.TRAFFIC) {
      t.e = null;
      t.lost = false;
      t.wx = t.wz = 1e6;
    }
    T.P.x = T.PIER.x0 - 14;
    T.P.z = 0;
    T.P.h = Math.PI / 2;
    T.P.vx = T.P.vz = 0;
    T.driveUpdate(1 / 60);
  });
  await game.key("f");
  await game.eval(() => {
    const T = __T,
      F = T.FOOT;
    F.x = T.BOAT.x;
    F.z = T.PIER.z0 + 0.8;
    F.y = T.PIER.y;
    F.h = Math.PI;
    T.driveUpdate(1 / 60);
  });
  if (waitSkin) await page.waitForFunction(() => !!__T.BOAT.skin, null, { timeout: 30000 });
  if (waitChar) await page.waitForFunction(() => __T.CHAR_GLB.ready, null, { timeout: 30000 });
  await game.key("e");
  await game.eval(() => {
    for (let i = 0; i < 12; i++) __T.driveUpdate(1 / 60);
  });
}

function helmLocal(game) {
  return game.eval(() => {
    const T = __T,
      G = T.FOOT.m.G,
      B = T.BOAT;
    B.m.updateMatrixWorld(true);
    const p = G.position.clone();
    B.m.worldToLocal(p);
    return { x: p.x, y: p.y, z: p.z, on: B.on, skin: !!B.skin, glb: !!T.CHAR_GLB.ready };
  });
}

test.describe("boat helm seat", () => {
  test("Classic keeps the procedural centre-line helm", async ({ game, page }) => {
    await boardAtPier(game, page, { path: "/index.html" });
    const r = await helmLocal(game);
    expect(r.on).toBe(true);
    expect(r.skin).toBe(false);
    expect(r.x).toBeCloseTo(HELM_PROC.x, 3);
    expect(r.y).toBeCloseTo(HELM_PROC.y, 3);
    expect(r.z).toBeCloseTo(HELM_PROC.z, 3);
  });

  test("Enhanced Vehicles: procedural figure sits in the Blender helm seat, not the aisle", async ({ game, page }) => {
    await boardAtPier(game, page, { path: "/index.html?models=glb", waitSkin: true });
    const r = await helmLocal(game);
    expect(r.on).toBe(true);
    expect(r.skin).toBe(true);
    expect(r.glb).toBe(false);
    expect(Math.abs(r.x - HELM_SKIN.x), `x ${r.x}`).toBeLessThan(TOL.xz);
    expect(Math.abs(r.z - HELM_SKIN.z), `z ${r.z}`).toBeLessThan(TOL.xz);
    expect(Math.abs(r.y - HELM_PROC.y), `y ${r.y}`).toBeLessThan(TOL.yProc);
    expect(Math.abs(r.x), "still on the centre line").toBeGreaterThan(0.25);
  });

  test("Enhanced World: rigged character sits in the Blender helm seat, hips near the cushion", async ({ game, page }) => {
    await boardAtPier(game, page, { path: "/index.html?models=glb&char=glb", waitSkin: true, waitChar: true });
    const r = await helmLocal(game);
    expect(r.on).toBe(true);
    expect(r.skin).toBe(true);
    expect(r.glb).toBe(true);
    expect(Math.abs(r.x - HELM_SKIN.x), `x ${r.x}`).toBeLessThan(TOL.xz);
    expect(Math.abs(r.z - HELM_SKIN.z), `z ${r.z}`).toBeLessThan(TOL.xz);
    expect(Math.abs(r.y - HELM_SKIN.y), `y ${r.y}`).toBeLessThan(TOL.yGlb);
    expect(Math.abs(r.x), "still on the centre line").toBeGreaterThan(0.25);
  });
});
