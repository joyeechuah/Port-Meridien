// Traffic used to look only straight ahead, so past a sharp bend it saw a stopped car when it was 9 m away and drove into it.
const { test, expect } = require("./support/game");

// in the page: at every sharp bend, a car leaves the junction before it at 14 m/s and comes on something stopped 9 m past it
const pastBends = (game, what) => game.eval((what) => {
  window.__DTMAX = 1e-9;
  const cars = TRAFFIC.filter((t) => !t.cop), t = cars[0], other = cars[1], bends = [], out = {};
  for (const e of TEDGES) for (const dir of [1, -1]) {
    const h = (s) => { const q = edgePos(e, s); return Math.atan2(q.dx * dir, q.dz * dir); };
    for (let k = 3; k < Math.min(45, e.len - 25); k++) {
      const s = dir > 0 ? k : e.len - k, d = h(s + dir * 1.5) - h(s - dir * 1.5);
      if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > .35) { bends.push({ e, dir, s }); break; }
    }
  }
  const put = (c, e, dir, s, v) => { Object.assign(c, { e, dir, s, lane: 0, lost: false, stopT: 0, damage: 0 }); setLane(c); c.base = RT[e.type].spd * 1.15; c.v = v; const p = edgePos(e, s); c.wx = p.x - p.dz * dir * c.off; c.wz = p.z + p.dx * dir * c.off; c.yaw = Math.atan2(p.dx * dir, p.dz * dir); };
  for (const { e, dir, s } of bends) {
    for (const x of TRAFFIC) { x.e = null; x.lost = false; x.wx = x.wz = 1e6; x.c.G.visible = false; }
    for (const n of NODES) n.res = null;
    put(other, e, dir, s + dir * 9, 0); const x = other.wx, z = other.wz;
    if (what === "you") { P.x = x; P.z = z; P.h = other.yaw; other.e = null; other.wx = other.wz = 1e6; }
    else { P.x = x + 60; P.z = z + 60; other.stopT = 99; }
    P.vx = P.vz = 0; P.damage = 0;
    put(t, e, dir, dir > 0 ? .5 : e.len - .5, 14);
    let gap = 1e9, k = 0;
    for (; k < 600 && t.e === e && t.passT <= 0 && t.v > .05; k++) { updateTraffic(1 / 60); gap = Math.min(gap, Math.hypot(t.wx - x, t.wz - z)); }
    out[`${Math.round(x)},${Math.round(z)}`] = { gap: +gap.toFixed(1), damage: Math.max(t.damage || 0, P.damage || 0) };
  }
  return out;
}, what);

for (const what of ["you", "another car"]) {
  test(`traffic stops for ${what} just past a sharp bend`, async ({ game }) => {
    await game.open(); await game.driveOut();
    const r = await pastBends(game, what);
    expect(Object.keys(r).length).toBeGreaterThan(2);
    for (const [at, v] of Object.entries(r)) { expect.soft(v.gap, `metres between their middles at ${at}`).toBeGreaterThan(4.2); expect.soft(v.damage, `damage at ${at}`).toBe(0); }
  });
}
