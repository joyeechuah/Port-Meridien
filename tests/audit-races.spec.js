// Race and traffic faults from the full check of 23 Dec 2026 (its bugs 3, 5, 6, 9, 11, 18, 22, 25 and 26).
const { test, expect } = require("./support/game");

// in the page: every traffic car off the road but the ones a test puts there
const LANE = () => {
  window.clearTraffic = () => { for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; t.c.G.visible = false; } };
  // car t on road e at s, going dir, at v
  window.putCar = (t, e, s, dir, v) => {
    t.e = e; t.dir = dir; t.s = s; t.lane = 0; setLane(t); t.v = v; t.lost = false; t.stopT = t.passT = t.waitT = t.jnWait = 0; t.damage = 0;
    const p = edgePos(e, s); t.wx = p.x - p.dz * dir * t.off; t.wz = p.z + p.dx * dir * t.off; t.yaw = Math.atan2(p.dx * dir, p.dz * dir);
  };
  window.quiet = () => { window.__DTMAX = 1e-9; };
};

test.describe("races", () => {
  test("no traffic waits on the grid, and a car coming up behind it stops for the rivals", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.eval(LANE);
    const worst = await game.eval(() => {
      quiet();
      const out = {};
      for (const E of EVENTS.filter((e) => e.type === "race")) {
        // full lanes: traffic on every road the race starts on, close to its line, before you agree to race
        const nr = nearestRoad(edgePos(E.route, 8).x, edgePos(E.route, 8).z, 6), cars = TRAFFIC.filter((t) => !t.cop);
        const q = edgePos(E.route, 8), along = q.dx * nr.dx + q.dz * nr.dz > 0 ? 1 : -1;
        clearTraffic();
        cars.slice(0, 5).forEach((t, i) => putCar(t, nr.e, clamp(nr.s + along * (4 - i * 9), 1, nr.e.len - 1), along, 0));
        startEvent(E);
        const near = TRAFFIC.filter((t) => t.e && ev.ai.some((a) => { const g = edgePos(E.route, a.s); return Math.hypot(t.wx - g.x, t.wz - g.z) < 12; })).length;
        // then one arrives from behind during the countdown
        clearTraffic();
        const t = cars[0];
        putCar(t, nr.e, clamp(nr.s - along * 75, 1, nr.e.len - 1), along, 14);
        t.base = RT[nr.e.type].spd * 1.15;   // the fastest traffic there is (it's drawn at random, and only the faster ones reached a rival)
        let closest = 1e9;
        for (let k = 0; k < 170; k++) {
          driveUpdate(1 / 60);
          for (const a of ev.ai) if (t.e) closest = Math.min(closest, Math.hypot(t.wx - a.x, t.wz - a.z));
        }
        out[E.name] = { onGrid: near, touched: closest < 4, damage: Math.max(...ev.ai.map((a) => a.damage || 0), t.damage || 0) };
        endEvent();
      }
      return out;
    });
    for (const [name, r] of Object.entries(worst)) expect(r, name).toEqual({ onGrid: 0, touched: false, damage: 0 });
  });

  test("a car put back on the road is never put on a rival, nor where one couldn't brake for it", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.eval(LANE);
    const short = await game.eval(() => {
      quiet();
      const E = EVENTS.find((e) => e.id === "highway"), out = [];
      clearTraffic();
      startEvent(E);
      ev.phase = "run"; ev.t = 1; locked = false;
      const t = TRAFFIC.find((t) => !t.cop);
      // you some way behind three rivals at full speed: the cars that reappear 220 to 560 m from you land among them
      ev.ai.forEach((a, i) => { a.s = 420 + i * 60; a.v = 55; });
      { const q = edgePos(E.route, 90); P.x = q.x; P.z = q.z; P.h = Math.atan2(q.dx, q.dz); }
      driveUpdate(1 / 60);
      for (let k = 0; k < 400; k++) {
        t.e = null; t.wx = t.wz = 1e6;
        if (!spawnTraffic(t, 220, 560, false)) continue;
        const tr = trackRouteFull(E.route, t.wx, t.wz, 1e9);
        if (!tr || tr.d > 6) continue;   // not on the race's road
        for (const a of ev.ai) { const gap = tr.s - a.s, need = (55 * 55 - t.v * t.v) / 22 + 5; if (gap > -8 && gap < need) out.push([Math.round(gap), Math.round(need)]); }
      }
      endEvent();
      return out;
    });
    expect(short).toEqual([]);
  });

  test("a car doesn't turn off, to either side, while somebody overtakes it, and goes on another way instead", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.eval(LANE);
    const r = await game.eval(() => {
      quiet();
      const out = { across: [], ways: new Set() };
      // junctions with a road straight on and one off to a side: across the overtaker, or to the car's own side (it swings
      // round on the spot, its tail over the middle of the road, into a rival passing it)
      const S = SIDE(), t = TRAFFIC.find((t) => !t.cop);
      const nodes = [...new Set(EDGES.flatMap((e) => [e.a, e.b]))].filter((n) => n.adj.length > 2);
      const tried = [0, 0];
      for (const jn of nodes) for (const A of jn.adj) {
        if (A.e.type === "drive" || A.e.len < 90) continue;
        const dir = A.end === "a" ? -1 : 1, s = A.end === "a" ? 30 : A.e.len - 30, q = edgePos(A.e, s), tx = q.dx * dir, tz = q.dz * dir;
        const way = (a) => { const k = edgePos(a.e, a.end === "a" ? 6 : a.e.len - 6), d = a.end === "a" ? 1 : -1; return { on: k.dx * d * tx + k.dz * d * tz, right: k.dx * d * -tz + k.dz * d * tx }; };
        const exits = jn.adj.filter((a) => a !== A && a.e.type !== "drive").map((a) => ({ a, ...way(a) }));
        const across = exits.filter((x) => Math.abs(x.right) > 0.6), ahead = exits.filter((x) => x.on > 0.8);
        // as many junctions with a turning to its own side as with one to yours
        const own = across.some((x) => x.right * S > 0) ? 0 : 1;
        if (!across.length || !ahead.length || tried[own] >= 5) continue;
        tried[own]++;
        for (let k = 0; k < 5; k++) {
          clearTraffic();
          for (const n of nodes) n.res = null;
          putCar(t, A.e, s, dir, 11);
          // you, in the other lane, coming past it at twice its speed
          const from = edgePos(A.e, clamp(s - dir * 24, 0, A.e.len));
          let x = from.x - tz * -S * 2.4, z = from.z + tx * -S * 2.4;
          for (let i = 0; i < 150 && t.e === A.e; i++) { x += (tx * 22) / 60; z += (tz * 22) / 60; P.x = x; P.z = z; P.vx = tx * 22; P.vz = tz * 22; P.h = Math.atan2(tx, tz); updateTraffic(1 / 60); }
          const took = exits.find((x) => x.a.e === t.e);
          const past = (t.wx - P.x) * tx + (t.wz - P.z) * tz < -6;
          if (took && across.includes(took) && !past) out.across.push([nodes.indexOf(jn), Math.round(took.right * 10) / 10]);
          if (took) out.ways.add(across.includes(took) ? "across" : "other");
        }
      }
      return { across: out.across.length, tried, drove: out.ways.has("other") };
    });
    expect(r.tried, "junctions to try, to its own side and across").toEqual([5, 5]);
    expect(r).toEqual({ across: 0, tried: r.tried, drove: true });
  });

  test("a rival sees a slow car past the rival in front of it, and one about to slow for a junction", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.eval(LANE);
    const r = await game.eval(() => {
      quiet();
      const E = EVENTS.find((e) => e.id === "highway"), R = E.route, t = TRAFFIC.find((t) => !t.cop);
      const lane = (s) => { const q = edgePos(R, s), nr = nearestRoad(q.x, q.z, 6); return { e: nr.e, s: nr.s, dir: q.dx * nr.dx + q.dz * nr.dz > 0 ? 1 : -1 }; };
      // how much a rival at race speed loses in half a second with traffic car t where put() leaves it, against the same
      // drive with no traffic; you are far behind, and it has no other lane to go to
      const slows = (at, second, put) => {
        const run = (traffic) => {
          clearTraffic();
          startEvent(E);
          ev.phase = "run"; ev.t = 1; locked = false;
          { const q = edgePos(R, 20); P.x = q.x; P.z = q.z; P.h = Math.atan2(q.dx, q.dz); }
          put();
          const lat = trackRouteFull(R, t.wx, t.wz, 1e9).side, [a, b, c] = ev.ai;
          if (!traffic) clearTraffic();
          for (const o of [b, c]) { o.s = 5; o.v = 0; o.fin = 1; o.lat = o.lane = lat; }
          a.s = at; a.v = 50; a.lat = a.lane = lat; ev.lanes = [lat, lat];
          if (second) { b.s = at + second; b.v = 50; }   // (finished, so it coasts on and doesn't brake for the car itself)
          for (let i = 0; i < 30; i++) updateEvent(1 / 60);
          const v = a.v;
          t.stopT = 0; endEvent();
          return v;
        };
        return +(run(false) - run(true)).toFixed(2);
      };
      const nodes = [...new Set(EDGES.flatMap((e) => [e.a, e.b]))].filter((n) => n.adj.length > 2);
      const jn = nodes.map((n) => trackRouteFull(R, n.x, n.z, 1e9)).filter((tr) => tr && tr.d < 3 && tr.s > 500 && tr.s < R.len - 200)[0];
      return {
        // a car standing 130 m ahead, with another rival 14 m in front
        hidden: slows(900, 14, () => { const k = lane(1030); putCar(t, k.e, k.s, k.dir, 0); t.stopT = 99; }),
        // a car at the road's own speed 90 m ahead, 30 m short of a junction
        junction: slows(jn.s - 120, 0, () => { const k = lane(jn.s - 30); putCar(t, k.e, k.s, k.dir, 25); }),
      };
    });
    expect(r.hidden, "m/s lost for the car hidden by a rival").toBeGreaterThan(1);
    expect(r.junction, "m/s lost for the car about to slow").toBeGreaterThan(1);
  });

  test("driving back to a missed checkpoint isn't the wrong way; driving away from the next one still is", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    await game.eval(LANE);
    const shown = await game.eval(() => {
      quiet();
      const E = EVENTS.find((e) => e.id === "highway"), R = E.route;
      const drive = (s, dir) => {
        // two seconds along the route at 12 m/s, held on it
        let seen = false;
        for (let k = 0; k < 120; k++) {
          const at = s + dir * k * 0.2, q = edgePos(R, at);
          P.x = q.x - q.dz * 5; P.z = q.z + q.dx * 5; P.vx = q.dx * 12 * dir; P.vz = q.dz * 12 * dir; P.h = Math.atan2(q.dx * dir, q.dz * dir);
          updateEvent(1 / 60);
          seen = seen || !$("wrong").classList.contains("hide");
        }
        return seen;
      };
      clearTraffic();
      startEvent(E);
      ev.ai.length = 0; ev.phase = "run"; ev.t = 1; locked = false;
      const gate = E.cps[0], out = {};
      // well before the gate, the wrong way
      ev.px = null; ev.hint = Math.floor((gate - 60) / 4); ev.s = gate - 60;
      out.away = drive(gate - 60, -1);
      // past it without having driven through it: turned round, back towards it
      ev.wrongT = 0; ev.px = null; ev.hint = Math.floor((gate + 45) / 4); ev.s = gate;
      out.back = drive(gate + 45, -1);
      out.gate = ev.cp;
      endEvent();
      return out;
    });
    expect(shown).toEqual({ away: true, back: false, gate: 0 });
  });

  test("the full map draws the race's route, as the small one does", async ({ game }) => {
    await game.open();
    await game.driveOut();
    const drawn = await game.eval(() => {
      startEvent(EVENTS.find((e) => e.type === "race"));
      const was = window.drawRoute, routes = [];
      window.drawRoute = (c, r, ...a) => { routes.push(r === ev.R); return was(c, r, ...a); };
      try { drawMap(); } finally { window.drawRoute = was; }
      endEvent();
      return routes;
    });
    expect(drawn).toEqual([true]);
  });
});

test.describe("traffic and your car", () => {
  test("a car you've left near a junction, or sit waiting in, doesn't hold everybody else up for good", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.eval(LANE);
    const crossed = await game.eval(() => {
      quiet();
      const nodes = [...new Set(EDGES.flatMap((e) => [e.a, e.b]))].filter((n) => n.adj.length > 2 && n.adj.every((a) => a.e.len > 120 && a.e.type !== "drive"));
      const run = (jn, left) => {
        // your car on the verge beside the junction, and three cars that keep coming to it
        const A = jn.adj[0], e = A.e, s = A.end === "a" ? 5 : e.len - 5, q = edgePos(e, s), lat = e.half + 1.2;
        clearTraffic(); for (const n of nodes) n.res = null;
        P.x = q.x - q.dz * lat; P.z = q.z + q.dx * lat; P.vx = P.vz = 0; P.h = Math.atan2(q.dx, q.dz);
        FOOT.on = left; if (left) { FOOT.x = jn.x + 40; FOOT.z = jn.z + 40; }
        const cars = TRAFFIC.filter((t) => !t.cop).slice(0, 3), from = new Map();
        const put = (t, i) => { const a = jn.adj[i % jn.adj.length]; putCar(t, a.e, a.end === "a" ? 60 : a.e.len - 60, a.end === "a" ? -1 : 1, 10); from.set(t, a.e); };
        cars.forEach(put);
        let n = 0;
        for (let k = 0; k < 3600; k++) {
          updateTraffic(1 / 60);
          cars.forEach((t, i) => { if (!t.e) put(t, i); else if (t.e !== from.get(t) && Math.hypot(t.wx - jn.x, t.wz - jn.z) > 25) { n++; put(t, i); } });
        }
        FOOT.on = false;
        return n;
      };
      return { left: nodes.slice(0, 2).map((jn) => run(jn, true)), waiting: [run(nodes[2], false)] };
    });
    // (15 with your car nowhere near)
    for (const n of crossed.left) expect(n, "in a minute, past your empty car").toBeGreaterThanOrEqual(8);
    for (const n of crossed.waiting) expect(n, "in a minute, while you wait in it").toBeGreaterThanOrEqual(8);
  });

  test("leaving the dealer and starting a test drive put you on a clear stretch of road", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.eval(LANE);
    const r = await game.eval(() => {
      quiet();
      const out = [], t = TRAFFIC.find((t) => !t.cop);
      openDealer(); closeDealer();
      const spot = { x: P.x, z: P.z }, nr = nearestRoadGlobal(spot.x, spot.z, true);
      for (const how of ["leave", "test"]) for (const dir of [1, -1]) for (const off of [-9, -4, 0, 4, 9]) {
        openDealer();
        clearTraffic();
        putCar(t, nr.e, clamp(nr.s + off, 1, nr.e.len - 1), dir, 12);
        P.damage = 0;
        if (how === "leave") closeDealer(); else startTestDrive("chiron");
        const gap = t.e ? Math.hypot(t.wx - P.x, t.wz - P.z) : 1e6, x = P.x, z = P.z;
        let v = 0;
        for (let i = 0; i < 90; i++) { driveUpdate(1 / 60); v = Math.max(v, Math.hypot(P.vx, P.vz) * 3.6); }
        if (gap < 14 || v > 3 || P.damage > 0) out.push([how, dir, off, Math.round(gap), Math.round(v), Math.round(P.damage), Math.round(Math.hypot(P.x - x, P.z - z))]);
        if (how === "test") __T.endTestDrive();
        setState("DRIVE");
      }
      return out;
    });
    expect(r).toEqual([]);
  });
});

test.describe("messages, phone held upright", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("several that arrive together are each shown long enough to read", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const seen = await game.eval(async () => {
      $("toasts").innerHTML = "";
      const ms = {}, names = ["ONE", "TWO", "THREE", "FOUR"];
      names.forEach((n) => toast(n, "A message with a line under it that has to be read as well"));
      let last = performance.now();
      const end = last + 14000;
      while (performance.now() < end && $("toasts").children.length) {
        await new Promise((done) => setTimeout(done, 50));
        const now = performance.now();
        for (const c of $("toasts").children) if (c.style.display !== "none" && !c.classList.contains("out")) { const n = c.querySelector("b").textContent; ms[n] = (ms[n] || 0) + now - last; }
        last = now;
      }
      return names.map((n) => Math.round((ms[n] || 0) / 100) / 10);
    });
    for (const s of seen) expect(s, "seconds on screen, of " + seen).toBeGreaterThanOrEqual(2.4);
  });
});

test("the passport opened from the map scrolls as fast at 30 frames a second as at 120", async ({ game }) => {
  await game.open({ save: { v: 3, cr: 5000 } });
  await game.driveOut();
  const px = await game.eval(() => {
    const now = performance.now;
    let t = 1000;
    performance.now = () => t;
    navigator.getGamepads = () => [pad0];
    const pad0 = { connected: true, index: 0, axes: [0, 1, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
    // a quarter of a second of the stick held down
    const run = (fps) => { openMap(); passportOpen(); const l = $("pzList"); l.scrollTop = 0; for (let i = 0; i <= fps / 4; i++) { t += 1000 / fps; pollPad(); } const y = l.scrollTop; passportClose(); closeMap(); return y; };
    try { return [run(30), run(120)]; } finally { performance.now = now; navigator.getGamepads = () => []; }
  });
  expect(px[0]).toBeGreaterThan(20);
  expect(px[1] / px[0]).toBeGreaterThan(0.8);
  expect(px[1] / px[0]).toBeLessThan(1.25);
});

test("a car customised in the garage keeps the garage's headlamp colour", async ({ game }) => {
  await game.open();
  const colours = await game.eval(() => {
    const before = getCar(curId).headM.color.getHex();
    rebuildCar(curId, { wing: 1 });
    return [before, getCar(curId).headM.color.getHex()];
  });
  expect(colours[1]).toBe(colours[0]);
});

test("ASSIST: SLOWING goes with the car when you get out", async ({ game, page }) => {
  await game.open();
  await game.driveOut();
  await game.park();
  await game.eval(() => { window.__DTMAX = 1e-9; P.aCut = true; updateHUD(1 / 60); P.aCut = false; });
  await expect(page.locator("#assistCue")).toBeVisible();
  await game.eval(() => { footExit(); for (let i = 0; i < 120; i++) driveUpdate(1 / 60); });
  expect(await game.eval(() => FOOT.on)).toBe(true);
  await expect(page.locator("#assistCue")).toBeHidden();
  expect(await game.eval(() => $("bG").classList.contains("held"))).toBe(false);
});
