// Helm seat placement: Classic procedural bench and Blender helm bucket. Asserts hip/pelvis against the seat
// top (not the figure root). The Classic root at y .22 / z −.82 left hips ~18 cm above the navy pad and
// forward of its centre; Enhanced Vehicles/World use the Blender cushion (harbour_boat.py).
const { test, expect } = require("./support/game");

// harbour_boat.py: SOLE=0.16; cushion centre y=SOLE+0.41=0.57, half-height 0.065 → top 0.635; centre z −0.18,
// depth 0.52 → spans z [−0.44, 0.08]. Wheel centre (−0.45, 0.86, 0.17), rim radius 0.17.
const CUSHION = { x: -0.45, yTop: 0.635, z: -0.18, halfZ: 0.26, halfX: 0.27 };
const WHEEL = { x: -0.45, y: 0.86, z: 0.17, r: 0.17 };
const SOLE = 0.16;
// Procedural Classic bench (js/people.js buildHarbour): navy pad centre (0, .91, −.9), half-height .05 → top .96;
// depth .56 → spans z [−1.18, −.62].
const PROC_BENCH = { x: 0, yTop: 0.96, z: -0.9, halfZ: 0.28, halfX: 0.73 };
// Sitting hips sit a little above the cushion; trousers seat within ~3 cm of the top ⇒ hip ~5–12 cm above.
const HIP_ABOVE = { min: 0.04, max: 0.14 };
// Expected Classic root after the hips-on-bench fix (bench top − 0.84).
const HELM_PROC = { x: 0, y: PROC_BENCH.yTop - 0.84, z: -0.95 };
// Fixture look for #228 Enhanced World (save.char2 only; Apply stays off).
const SAVED_LOOK = {
  v: 1,
  body: "masc",
  shirt: "dark",
  outfit: { hair: "crop", top: "polo", outer: "none", bottom: "chinos", shoes: "loafers" },
  colors: { hair: "default", top: "teal", outer: "default", bottom: "sand", shoes: "espresso" },
};

async function boardAtPier(game, page, { path, waitSkin, waitChar, waitLook, save }) {
  await game.open({ path, save });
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
  if (waitLook)
    await page.waitForFunction(
      () => {
        const C = __T.CHAR_GLB;
        return !!(C.actor && C.rig && C.rig.actor === C.actor && __T.CHAR_LOOK.key && C.ready);
      },
      null,
      { timeout: 30000 }
    );
  await game.key("e");
  await game.eval(() => {
    for (let i = 0; i < 20; i++) __T.driveUpdate(1 / 60);
  });
}

/** Boat-local hip (or Hips bone), knee/shin samples, and feet — not the figure root. */
function helmBody(game) {
  return game.eval(() => {
    const T = __T,
      B = T.BOAT,
      G = T.FOOT.m.G,
      THREE = window.THREE;
    B.m.updateMatrixWorld(true);
    G.updateWorldMatrix(true, true);
    const toLocal = (w) => {
      const p = w.clone();
      B.m.worldToLocal(p);
      return { x: p.x, y: p.y, z: p.z };
    };
    const wpos = (o) => {
      const w = new THREE.Vector3();
      o.getWorldPosition(w);
      return w;
    };
    const root = toLocal(G.position.clone());
    if (T.CHAR_GLB.ready && T.CHAR_GLB.root) {
      let hips = null,
        shins = [],
        feet = [];
      T.CHAR_GLB.root.traverse((o) => {
        if (o.name === "Hips") hips = toLocal(wpos(o));
        if (/^Shin\./.test(o.name)) shins.push(toLocal(wpos(o)));
        if (/^Foot\./.test(o.name)) feet.push(toLocal(wpos(o)));
      });
      return { root, hip: hips, shins, feet, on: B.on, skin: !!B.skin, glb: true };
    }
    const hips = T.FOOT.m.legs.map((h) => toLocal(wpos(h)));
    const knees = T.FOOT.m.knees.map((k) => toLocal(wpos(k)));
    // shoe mesh origin sits on the knee pivot; the sole is ~0.42 m down the shin in knee space
    const feet = T.FOOT.m.knees.map((k) => {
      k.updateWorldMatrix(true, false);
      const tip = new THREE.Vector3(0, -0.42, 0).applyMatrix4(k.matrixWorld);
      return toLocal(tip);
    });
    const hip = {
      x: (hips[0].x + hips[1].x) / 2,
      y: (hips[0].y + hips[1].y) / 2,
      z: (hips[0].z + hips[1].z) / 2,
    };
    return { root, hip, shins: knees, feet, on: B.on, skin: !!B.skin, glb: false };
  });
}

function expectOnSeat(hip, seat, label) {
  const above = hip.y - seat.yTop;
  expect(above, `${label} hip ${above.toFixed(3)} m above seat top`).toBeGreaterThanOrEqual(HIP_ABOVE.min);
  expect(above, `${label} hip ${above.toFixed(3)} m above seat top`).toBeLessThanOrEqual(HIP_ABOVE.max);
  expect(Math.abs(hip.x - seat.x), `${label} hip x`).toBeLessThan(seat.halfX);
  // Over the pad, not past its forward lip toward the console.
  expect(hip.z, `${label} hip z ${hip.z}`).toBeGreaterThanOrEqual(seat.z - seat.halfZ - 0.02);
  expect(hip.z, `${label} hip z ${hip.z} (front edge)`).toBeLessThan(seat.z + 0.05);
}

function expectClearOfWheel(shins, label) {
  for (const s of shins) {
    const d = Math.hypot(s.x - WHEEL.x, s.y - WHEEL.y, s.z - WHEEL.z);
    expect(d, `${label} shin/knee at (${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}) hits wheel`).toBeGreaterThan(
      WHEEL.r + 0.03
    );
  }
}

function expectFeetOnDeck(feet, label) {
  for (const f of feet) {
    expect(f.y, `${label} foot through deck at y=${f.y}`).toBeGreaterThan(SOLE - 0.02);
    expect(f.y, `${label} foot floating high at y=${f.y}`).toBeLessThan(SOLE + 0.35);
  }
}

test.describe("boat helm seat", () => {
  test("Classic: procedural hips rest on the centre-line bench", async ({ game, page }) => {
    await boardAtPier(game, page, { path: "/index.html" });
    const r = await helmBody(game);
    expect(r.on).toBe(true);
    expect(r.skin).toBe(false);
    expect(r.root.x).toBeCloseTo(HELM_PROC.x, 3);
    expect(r.root.y).toBeCloseTo(HELM_PROC.y, 3);
    expect(r.root.z).toBeCloseTo(HELM_PROC.z, 3);
    expectOnSeat(r.hip, PROC_BENCH, "Classic");
    expect(Math.abs(r.hip.x), "Classic stays on the centre line").toBeLessThan(0.2);
  });

  test("Enhanced Vehicles: procedural hips rest on the Blender cushion, knees clear the wheel", async ({ game, page }) => {
    await boardAtPier(game, page, { path: "/index.html?models=glb", waitSkin: true });
    const r = await helmBody(game);
    expect(r.on).toBe(true);
    expect(r.skin).toBe(true);
    expect(r.glb).toBe(false);
    expectOnSeat(r.hip, CUSHION, "Vehicles");
    expectClearOfWheel(r.shins, "Vehicles");
    expectFeetOnDeck(r.feet, "Vehicles");
    expect(Math.abs(r.hip.x), "still on the centre line").toBeGreaterThan(0.25);
  });

  test("Enhanced World: Hips bone rests on the Blender cushion, shins clear the wheel", async ({ game, page }) => {
    await boardAtPier(game, page, { path: "/index.html?models=glb&char=glb", waitSkin: true, waitChar: true });
    const r = await helmBody(game);
    expect(r.on).toBe(true);
    expect(r.skin).toBe(true);
    expect(r.glb).toBe(true);
    expect(r.hip, "Hips bone").toBeTruthy();
    expectOnSeat(r.hip, CUSHION, "World");
    expectClearOfWheel(r.shins, "World");
    expectFeetOnDeck(r.feet, "World");
    expect(Math.abs(r.hip.x), "still on the centre line").toBeGreaterThan(0.25);
  });

  test("Enhanced World with a saved Wardrobe look: Hips rest on the Blender cushion", async ({ game, page }) => {
    await boardAtPier(game, page, {
      path: "/index.html?models=glb&char=glb",
      waitSkin: true,
      waitLook: true,
      save: { char2: SAVED_LOOK },
    });
    const meta = await game.eval(() => {
      const C = __T.CHAR_GLB;
      return { body: C.actor && C.actor.body, look: !!__T.CHAR_LOOK.key, own: C.actor === C.rig.actor };
    });
    expect(meta).toEqual({ body: "masc", look: true, own: true });
    const r = await helmBody(game);
    expect(r.on).toBe(true);
    expect(r.skin).toBe(true);
    expect(r.glb).toBe(true);
    expect(r.hip, "saved-look Hips").toBeTruthy();
    expectOnSeat(r.hip, CUSHION, "saved look");
    expectClearOfWheel(r.shins, "saved look");
    expectFeetOnDeck(r.feet, "saved look");
    expect(Math.abs(r.hip.x), "still on the centre line").toBeGreaterThan(0.25);
  });
});
