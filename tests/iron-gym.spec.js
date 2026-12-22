const { test, expect } = require("./support/game");

// The Harbour Iron Gym (js/world.js buildIronGym): you walk in through the open doors, cars can't, and the camera
// stays on your side of the walls.
const onFoot = async (game, x, z, h) => {
  await game.driveOut();
  await game.eval(([x, z, h]) => {
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    P.x = 690; P.z = 60; P.v = P.vx = P.vz = 0; P.y = surfH(690, 60); pc.G.position.set(P.x, P.y, P.z);
    footExit();
    Object.assign(FOOT, { x, z, y: footGround(x, z), h, cy: h, v: 0 });
  }, [x, z, h]);
};

test("you walk in through the doors, stand on the floor, and the walls stop you", async ({ game }) => {
  await game.open();
  await onFoot(game, 697, 11, Math.PI / 2);
  const r = await game.eval(() => {
    const g = QUAY.gym, step = .12;
    // walks a straight line the way the game does: a step, then clear of whatever is solid
    const walk = (x, z, dx, dz, n) => { for (let i = 0; i < n; i++) [x, z] = (c => Array.isArray(c) ? c : [c.x, c.z])(footClear(x + dx * step, z + dz * step)); return { x, z, y: footGround(x, z) }; };
    const inside = walk(697, 11, 1, 0, 70);
    return {
      g: { x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: g.y }, inside, ground: meshH(705, 11),
      out: walk(inside.x, 11, -1, 0, 80),
      left: walk(705, 3, 0, -1, 120), right: walk(709, 17, 0, 1, 120), back: walk(724, 16.5, 1, 0, 120),
      beside: walk(697, 15, 1, 0, 80), side: walk(720, 30, 0, -1, 80),
      spots: Object.entries(g.spots).map(([k, p]) => { const c = footClear(p.x, p.z), q = Array.isArray(c) ? { x: c[0], z: c[1] } : c; return { k, moved: Math.hypot(q.x - p.x, q.z - p.z), y: footGround(p.x, p.z) - g.y, in: p.x > g.x0 && p.x < g.x1 && p.z > g.z0 && p.z < g.z1 }; }),
    };
  });
  expect(r.inside.x).toBeGreaterThan(r.g.x0 + 1.5);
  expect(r.inside.y).toBeCloseTo(r.g.y, 3);
  expect(r.g.y - r.ground).toBeLessThan(.25);
  expect(r.out.x).toBeLessThan(r.g.x0 - 1);
  expect(r.left.z).toBeGreaterThan(r.g.z0);
  expect(r.right.z).toBeLessThan(r.g.z1);
  expect(r.back.x).toBeLessThan(r.g.x1);
  // the wall beside the door, and the long side, are still walls from outside
  expect(r.beside.x).toBeLessThan(r.g.x0);
  expect(r.side.z).toBeGreaterThan(r.g.z1);
  for (const s of r.spots) {
    expect(s.in, s.k).toBe(true);
    expect(s.moved, s.k).toBeLessThan(.01);
    expect(s.y, s.k).toBeCloseTo(0, 3);
  }
});

test("a car can't drive in", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const x = await game.eval(() => {
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    let far = -1e9;
    for (let i = 0; i < 60; i++) { P.x = 696 + i * .1; P.z = 11; P.h = Math.PI / 2; P.y = surfH(P.x, 11); P.vx = 6; P.vz = 0; collidePlayer(); far = Math.max(far, P.x); }
    return far;
  });
  // the front of the car is about 2.2 m ahead of its middle, and the wall stands at 701
  expect(x).toBeLessThan(700.2);
});

for (const stick of [false, true]) test(`the camera stays on your side of the gym's walls${stick ? " with the touch stick held" : ""}`, async ({ game }) => {
  await game.open();
  await onFoot(game, 705, 11, Math.PI / 2);
  const r = await game.eval(stick => {
    const g = QUAY.gym, bad = []; let tried = 0, close = 0;
    for (let x = g.x0 + .5; x < g.x1; x += 1.7) for (let z = g.z0 + .5; z < g.z1; z += 1.7) {
      const c = footClear(x, z), q = Array.isArray(c) ? { x: c[0], z: c[1] } : c;
      if (Math.hypot(q.x - x, q.z - z) > .01) continue;
      for (let k = 0; k < 8; k++) {
        const h = k / 8 * TAU;
        Object.assign(FOOT, { x, z, y: footGround(x, z), h, cy: h, v: 0, boom: 0 });
        FOOT_TOUCH.yaw = null; FOOT_TOUCH.stick = stick ? { angle: 0, mag: 1 } : null; FOOT_TOUCH.latch = stick ? h : null; FOOT_TOUCH.holdTime = 0;
        footCam(1 / 60, true);
        tried++;
        const p = FOOT.cp, inside = p.x > g.x0 + .2 && p.x < g.x1 - .2 && p.z > g.z0 + .2 && p.z < g.z1 - .2;
        const at = z + (p.z - z) * (g.x0 - x) / ((p.x - x) || 1e-9), door = p.x <= g.x0 + .2 && Math.abs(at - g.door.z) < g.door.half;
        if (!inside && !door) bad.push([x, z, k, p.x, p.z].map(v => +v.toFixed(2)));
        if (Math.hypot(p.x - x, p.y - FOOT.y - 1.1, p.z - z) < 1) close++;
      }
    }
    FOOT_TOUCH.stick = null; FOOT_TOUCH.latch = null;
    return { bad: bad.slice(0, 8), n: bad.length, tried, close };
  }, stick);
  expect(r.tried).toBeGreaterThan(300);
  expect(r.bad).toEqual([]);
  expect(r.close).toBe(0);
});
