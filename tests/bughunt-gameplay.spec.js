// Codex bug hunt 2026-12-18: B06, B13, B15, B18 (B08 is in kitchen-work-logic.spec.js).
const { test, expect } = require("./support/game");

test("B06: changing cars at the Auto Gallery before going home still credits the repair", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const r = await game.eval(() => {
    const T = __T;
    window.__DTMAX = 1e-9;
    T.save.wants.active = ["repair", "walk", "friendly"];
    T.save.skills.handiness = 0;
    T.P.damage = 50;
    const damaged = T.curId;
    const other = T.save.owned.find((id) => id !== damaged);
    T.openDealer();
    T.dPick(T.CARS.findIndex((c) => c.id === other));
    document.getElementById("dDrive").click();
    T.closeDealer();
    const before = { damage: T.P.damage, stored: T.CAR_DMG.get(damaged), handiness: T.save.skills.handiness, want: T.save.wants.active.includes("repair") };
    T.goGarage(true);
    return {
      before,
      after: {
        handiness: T.save.skills.handiness,
        want: T.save.wants.active.includes("repair"),
        cleared: T.CAR_DMG.size,
        damage: T.P.damage,
      },
    };
  });
  expect(r.before).toEqual({ damage: 0, stored: 50, handiness: 0, want: true });
  expect(r.after.handiness).toBe(15);
  expect(r.after.want).toBe(false);
  expect(r.after.cleared).toBe(0);
  expect(r.after.damage).toBe(0);
});

test("B13: a friend cannot follow you and wait upstairs at the same time", async ({ game }) => {
  await game.open();
  await game.driveOut();
  await game.park();
  const r = await game.eval(() => {
    const T = __T;
    window.__DTMAX = 1e-9;
    for (const t of T.TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    T.RIDE_V.lift = 0;
    T.P.x = 600; T.P.z = 0; T.P.vx = T.P.vz = 0; T.driveUpdate(1 / 60);
    const walks = T.PED_EDGES.filter((e) => !e.cross && e.len > 40), e = walks[0], p = T.PEDS[0];
    T.PEDS.forEach((q, k) => { if (k !== 0) { q.m.G.visible = false; q.x = q.z = 1e5; } });
    p.e = e; p.from = e.a; p.s = 20; p.st = "idle"; p.t = 999; p.mad = false;
    T.save.rel[0] = { f: 99, n: 3 };
    T.driveUpdate(1 / 60);
    const nr = T.nearestRoadGlobal(p.x, p.z, true);
    T.P.x = nr.x; T.P.z = nr.z; T.P.vx = T.P.vz = 0; T.driveUpdate(1 / 60);
    T.footExit();
    const ax = e.b.x - e.a.x, az = e.b.z - e.a.z, L = Math.hypot(ax, az);
    T.FOOT.x = p.x - (ax / L) * 1.8; T.FOOT.z = p.z - (az / L) * 1.8;
    T.FOOT.h = Math.atan2(p.x - T.FOOT.x, p.z - T.FOOT.z); T.FOOT.y = T.footGround(T.FOOT.x, T.FOOT.z);
    T.driveUpdate(1 / 60);
    T.talkOpen(p);
    const invited = T.talkInvite();
    T.talkTick(0.8);
    const riding = T.talkRide();
    const loc = T.gW(1.5, 27.5);
    Object.assign(T.FOOT, { x: loc.x, z: loc.z, y: T.gY + 5.25 });
    T.rideTick(0.016); T.rideTick(0.016);
    T.guestAbout(true);
    return {
      invited, riding,
      ride: T.RIDE.who && T.RIDE.who.id,
      guest: T.GUEST.who,
      guestMesh: !!(T.GUEST.m && T.GUEST.m.G.visible),
      rideMesh: !!(T.RIDE.p && T.RIDE.p.m.G.visible),
    };
  });
  expect(r.invited).toBe(true);
  expect(r.riding).toBe(true);
  expect(r.ride).toBe(0);
  expect(r.guest).toBeNull();
  expect(r.guestMesh).toBe(false);
  expect(r.rideMesh).toBe(true);
});

test("B15: Auto Gas launches after a road reset once a time trial reaches GO", async ({ game }) => {
  await game.open();
  await game.driveOut();
  await game.park();
  const r = await game.eval(() => {
    const T = __T;
    window.__DTMAX = 1e-9;
    T.P.vx = T.P.vz = 0;
    T.save.auto = true;
    const out = [];
    for (let i = 0; i < 2; i++) {
      if (i === 0) { T.keys.w = true; T.stepPlayer(0.016); T.keys.w = false; }
      else T.resetToRoad(false);
      T.startEvent(T.EVENTS[0]);
      for (let j = 0; j < 82; j++) T.driveUpdate(0.05);
      out.push({ t: T.ev.t, phase: T.ev.phase, hold: T.autoHold, gas: T.gasAmt(), kph: T.carKph() });
      T.endEvent();
    }
    T.save.auto = false;
    return out;
  });
  expect(r[0].phase).toBe("run");
  expect(r[0].hold).toBe(false);
  expect(r[0].gas).toBe(1);
  expect(r[0].kph).toBeGreaterThan(10);
  expect(r[1].phase).toBe("run");
  expect(r[1].hold).toBe(false);
  expect(r[1].gas).toBe(1);
  expect(r[1].kph).toBeGreaterThan(10);
});

test("B18: GPS to the fountain benches keeps the last walk in the remaining distance", async ({ game }) => {
  await game.open();
  await game.driveOut();
  await game.park();
  const r = await game.eval(() => {
    const T = __T;
    window.__DTMAX = 1e-9;
    const m = T.mapMarkers().find((x) => x.kind === "rest");
    const nr = T.nearestRoadGlobal(m.x, m.z, true);
    T.placeOnRoad(nr, 1);
    T.setGPS(m.x, m.z, m.name);
    for (let i = 0; i < 30; i++) T.updateGPS(0.05);
    const direct = Math.hypot(T.P.x - m.x, T.P.z - m.z);
    return {
      direct,
      remain: T.gps.remain,
      text: document.getElementById("gpsTxt").textContent,
      active: !!T.gps.t,
      tipGap: (() => {
        const tip = T.gps.route && T.gps.route.pts.at(-1);
        return tip ? Math.hypot(tip.x - m.x, tip.z - m.z) : 0;
      })(),
    };
  });
  expect(r.active).toBe(true);
  expect(r.direct).toBeGreaterThan(28);
  expect(r.remain).toBeGreaterThanOrEqual(r.direct - 0.01);
  expect(r.remain).toBeGreaterThan(0);
  expect(r.text).not.toMatch(/GPS · 0 m/);
});
