// Whose fault a crash is, to the police: driving into a car hard enough to do damage is a crime, being hit isn't, nor is
// scraping along another car. It went by your speed before the crash and the other car's after it: standing still and hit
// from behind was a crime, driving into a standing car at 50 km/h wasn't (source audit, 31 Dec 2026).
const { test, expect } = require("./support/game");

test("the police blame whoever drove into the other: a crash that does damage, not a nudge, a scrape or being hit", async ({ game }) => {
  await game.open({ police: true });
  await game.driveOut();
  await game.park();
  const r = await game.eval(() => {
    const e = EDGES.filter((e) => e.type === "highway").sort((a, b) => b.len - a.len)[0],
      s = e.len / 2,
      q = edgePos(e, s),
      h = Math.atan2(q.dx, q.dz),
      out = {};
    // your car at the origin of the road heading along it, turned deg, at kph; the other car ahead and side metres from it,
    // turned odeg, at okph; a patrol car standing by. Steps until they touch, then says what came of it
    const meet = (name, { kph = 0, deg = 0, ahead, side = 0, odeg = 0, okph = 0, cop = false }) => {
      for (const t of TRAFFIC) {
        Object.assign(t, { e: null, lost: false, chase: false, offDuty: false, damage: 0, damageT: 0, hitT: 0, v: 0, bumpAt: -99 });
        t.c.G.visible = false;
        t.wx = t.wz = 1e6;
      }
      Object.assign(WANTED, { lvl: 0, crimeAt: -99, evadeT: 0, caughtT: 0 });
      const place = (t, f, r, yaw, v) => {
        Object.assign(t, { e, s: s + f, dir: 1, lane: 0, lost: false, yaw, v });
        t.wx = q.x + q.dx * f - q.dz * r;
        t.wz = q.z + q.dz * f + q.dx * r;
      };
      const cops = TRAFFIC.filter((t) => t.cop),
        other = cop ? cops[0] : TRAFFIC.find((t) => !t.cop);
      place(other, ahead, side, h + (odeg * Math.PI) / 180, okph / 3.6);
      place(cops[1], 40, 12, h, 0);
      const ph = h + (deg * Math.PI) / 180;
      Object.assign(P, { x: q.x, z: q.z, h: ph, vx: (Math.sin(ph) * kph) / 3.6, vz: (Math.cos(ph) * kph) / 3.6, r: 0, damage: 0, damageT: 0, hitT: 0 });
      for (let i = 0; i < 240 && !(other.hitT > 0); i++) {
        other.wx += (Math.sin(other.yaw) * other.v) / 60;
        other.wz += (Math.cos(other.yaw) * other.v) / 60;
        P.x += P.vx / 60;
        P.z += P.vz / 60;
        collidePlayer();
      }
      out[name] = { touched: other.hitT > 0, damage: Math.round(P.damage) > 0, stars: WANTED.lvl };
    };
    // hit while standing: from behind, and from the side at a junction
    meet("standing, hit from behind", { ahead: -12, okph: 72 });
    meet("standing, hit from the side", { ahead: 0, side: -12, odeg: -90, okph: 50 });
    meet("rolling at 20 km/h, hit from behind", { kph: 20, ahead: -12, okph: 90 });
    meet("side by side, scraping past at 90 km/h", { kph: 90, deg: -0.6, ahead: 6, side: 2.0, okph: 50 });
    meet("a nudge at 10 km/h", { kph: 10, ahead: 6 });
    meet("into a standing car at 36 km/h", { kph: 36, ahead: 10 });
    meet("into a standing car at 50 km/h", { kph: 50.4, ahead: 10 });
    meet("into a slower car at 90 km/h", { kph: 90, ahead: 8, okph: 30 });
    meet("head on, both at 50 km/h", { kph: 50, ahead: 16, odeg: 180, okph: 50 });
    meet("into a police car at 36 km/h", { kph: 36, ahead: 10, cop: true });
    meet("standing, hit by a police car", { ahead: -12, okph: 72, cop: true });
    return out;
  });
  const hit = (stars, damage = true) => ({ touched: true, damage, stars });
  expect(r).toEqual({
    "standing, hit from behind": hit(0),
    "standing, hit from the side": hit(0),
    "rolling at 20 km/h, hit from behind": hit(0),
    "side by side, scraping past at 90 km/h": hit(0, false),
    "a nudge at 10 km/h": hit(0, false),
    "into a standing car at 36 km/h": hit(1),
    "into a standing car at 50 km/h": hit(1),
    "into a slower car at 90 km/h": hit(1),
    "head on, both at 50 km/h": hit(1),
    "into a police car at 36 km/h": hit(2),
    "standing, hit by a police car": hit(0),
  });
});
