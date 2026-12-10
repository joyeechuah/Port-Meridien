// Regressions for traffic and police defects found in Antigravity's audit of 10 Dec 2026 (PM-S3-02, PM-S3-04,
// PM-S4-03, PM-S4-10). Each test sets up the case directly through the game's globals and steps it by hand.
const { test, expect } = require("./support/game");

test.beforeEach(async ({ game }) => {
  await game.open();
  await game.driveOut();
  await game.eval(() => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.chase = false; t.free = false; t.stopT = 0; }
    // a traffic car on edge e, heading towards its end (dir 1) or its start (dir -1), s metres along it
    window.__put = (t, e, s, dir, v) => {
      Object.assign(t, { e, s, dir, v, lane: 0, stopT: 0, passT: 0, waitT: 0, hitT: 0, damage: 0, damageT: 0 });
      setLane(t); t.offCur = t.off;
      const q = edgePos(e, s), ux = q.dx * dir, uz = q.dz * dir;
      t.wx = q.x - uz * t.offCur; t.wz = q.z + ux * t.offCur; t.yaw = Math.atan2(ux, uz);
    };
  });
});

test("highway traffic stops behind your parked car instead of running into it (PM-S3-02)", async ({ game }) => {
  const r = await game.eval(() => {
    const e = EDGES.filter(e => e.type === "highway").sort((a, b) => b.len - a.len)[0];
    const t = TRAFFIC.find(t => !t.cop);
    __put(t, e, 60, 1, 27);
    // you, stopped in the same lane 35 m ahead of it
    const q = edgePos(e, 95);
    P.x = q.x - q.dz * t.off; P.z = q.z + q.dx * t.off; P.h = Math.atan2(q.dx, q.dz);
    P.vx = P.vz = 0; P.damage = 0; P.damageT = 0;
    let gap = 1e9;const log=[];
    for (let i = 0; i < 240; i++) {
      updateTraffic(1 / 60); collidePlayer();
      gap = Math.min(gap, Math.hypot(t.wx - P.x, t.wz - P.z));
      if (i % 20 === 0) log.push([+gap.toFixed(1), +t.v.toFixed(1), t.e === e, +P.damage.toFixed(1)]);
    }
    return { damage: P.damage, gap: +gap.toFixed(2), log, off: t.off };
  });
  expect(r.damage, "your car's damage: " + JSON.stringify(r)).toBe(0);
  expect(r.gap, "closest distance between the two cars' centres, m").toBeGreaterThan(5);
});

test("a car stopped while holding a junction lets the others cross (PM-S3-04)", async ({ game }) => {
  const r = await game.eval(() => {
    const node = NODES.find(n => n.adj.filter(a => a.e.type !== "drive").length >= 3);
    const [armA, armB] = node.adj.filter(a => a.e.type !== "drive");
    // towards the node: a node that is the edge's start is reached going backwards
    const towards = (t, arm, d, v) => arm.end === "a" ? __put(t, arm.e, d, -1, v) : __put(t, arm.e, arm.e.len - d, 1, v);
    const [h, t] = TRAFFIC.filter(t => !t.cop);
    towards(h, armA, 8, 0); h.stopT = 1e6;
    node.res = h;
    towards(t, armB, 16, 12);
    // you, out of everyone's way (past 720 m, traffic is moved elsewhere)
    P.x = node.x + 200; P.z = node.z + 200; P.vx = P.vz = 0;
    const first = t.e;
    let crossedAt = null, minV = 99;
    const dEnd0 = t.dir > 0 ? t.e.len - t.s : t.s, jn0 = t.dir > 0 ? t.e.b : t.e.a;
    for (let i = 0; i < 600; i++) {
      updateTraffic(1 / 60);
      if (t.e === first) minV = Math.min(minV, t.v);
      if (crossedAt === null && t.e && t.e !== first) crossedAt = i / 60;
    }
    return { crossedAt, held: node.res === h, lost: !t.e, minV, dEnd0, sameNode: jn0 === node, adj: node.adj.length };
  });
  expect(r.crossedAt, "seconds until the waiting car crossed: " + JSON.stringify(r)).not.toBeNull();
  expect(r.crossedAt).toBeLessThan(6);
  expect(r.held, "the stopped car still holds the junction").toBe(false);
});

test("a police car off the road stays where it is when the chase ends (PM-S4-03)", async ({ game }) => {
  const r = await game.eval(() => {
    const cop = TRAFFIC.find(t => t.cop);
    // somewhere at least 40 m from any road, and within 400 m of you (further out and out of view, a stood-down police
    // car is taken away on purpose)
    let spot = null;
    for (let r = 60; r <= 300 && !spot; r += 20) {
      for (let k = 0; k < 24 && !spot; k++) {
        const a = k / 24 * Math.PI * 2, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
        if (!nearestRoad(x, z, 40)) spot = { x, z };
      }
    }
    Object.assign(cop, { e: EDGES[0], s: 5, dir: 1, chase: true, free: true, wx: spot.x, wz: spot.z, yaw: 0, v: 0 });
    copClear();
    const before = [cop.wx, cop.wz], st = { free: cop.free, chase: cop.chase, e: !!cop.e };
    updateTraffic(1 / 60);
    return { found: !!spot, st, after: { free: cop.free, e: !!cop.e }, moved: +Math.hypot(cop.wx - before[0], cop.wz - before[1]).toFixed(2) };
  });
  expect(r.found, "an off-road spot to test from").toBe(true);
  expect(r.moved, "metres the police car moved in one frame: " + JSON.stringify(r)).toBeLessThan(2);
});

test("the officer's car takes damage from repeated hits (PM-S4-10)", async ({ game }) => {
  const r = await game.eval(() => {
    const cop = TRAFFIC.find(t => t.cop);
    __put(cop, EDGES[0], 5, 1, 0);
    cop.chase = true;
    const was = OFFICER.car;
    OFFICER.car = cop;
    try {
      damageVehicle(cop, 12);
      const first = cop.damage;
      copDrive(cop, .5);
      damageVehicle(cop, 12);
      return { first, second: cop.damage };
    } finally { OFFICER.car = was; }
  });
  expect(r.first).toBeGreaterThan(0);
  expect(r.second, "damage after a second hit half a second later").toBeGreaterThan(r.first);
});
