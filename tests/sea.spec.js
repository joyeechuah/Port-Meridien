// Things to do at sea, step 1 (js/sea.js): two buoy runs from the pier, and a friend who comes aboard. Nothing of it is
// saved. window.__life2Sea = false turns it off, as LIFE2_SEA in js/sea.js would for everyone.
const { test, expect } = require("./support/game");

// aboard, off the end of the pier, with the page's own frames handing the game almost no time: only the test's steps count
async function aboard(game, opts = {}) {
  await game.open(opts);
  await game.driveOut();
  await game.eval(() => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    P.x = PIER.x0 - 14; P.z = 0; P.h = Math.PI / 2; P.v = P.vx = P.vz = 0; P.y = surfH(P.x, 0); pc.G.position.set(P.x, P.y, P.z);
    save.todMode = 1; save.tod = 11; save.cr = 1000;
    Object.assign(NEEDS, { energy: 60, hunger: 50, fun: 40, social: 50 });
    window.__play = (secs) => { for (let i = 0; i < Math.round(secs * 60); i++) driveUpdate(1 / 60); };
    window.__said = () => { const t = [...document.querySelectorAll("#toasts > *")].map((e) => e.textContent).join(" | "); $("toasts").replaceChildren(); return t; };
    window.__prompt = () => ($("prompt").classList.contains("hide") ? "" : $("promptTxt").textContent);
    window.__deck = () => { Object.assign(FOOT, { x: BOAT.x, z: PIER.z0 + 0.8, y: PIER.y, h: Math.PI, v: 0 }); driveUpdate(1 / 60); return __prompt(); };
    window.__put = (x, z, h = BOAT.h) => { Object.assign(BOAT, { x, z, h, v: 0, steer: 0 }); driveUpdate(1 / 60); return __prompt(); };
    window.__toStart = (i) => { const s = SEA_RUNS[i].gates[0]; return __put(s.x - s.dx * 4, s.z - s.dz * 4, Math.atan2(s.dx, s.dz)); };
    // the buoys being passed: every one the run has still to come, steering straight at each in turn
    window.__pilot = (gas = 1, secs = 400, until = () => false) => {
      let t = 0;
      for (; RUN.on && t < secs && !until(); t += 1 / 60) {
        const g = RUN.run.gates[RUN.next], err = wrapA(Math.atan2(g.x + g.dx * 3 - BOAT.x, g.z + g.dz * 3 - BOAT.z) - BOAT.h);
        GP.gas = gas; keys.a = err > 0.04; keys.d = err < -0.04; driveUpdate(1 / 60);
      }
      GP.gas = 0; keys.a = keys.d = false; return t;
    };
    footExit(); window.__deck(); boatBoard(); __said();
  });
}

test("switched off: no buoys, no runs, not on the map, and a friend stays ashore as before", async ({ game, page }) => {
  await page.addInitScript(() => { window.__life2Sea = false; });
  await aboard(game);
  const r = await game.eval(() => {
    const p = PEDS.find((p) => personOf(p).trait === "cheerful") || PEDS[0], who = personOf(p); relSet(who.id, 90, 3);
    const starts = [0, 1].map((i) => __toStart(i)); BOAT.x = BOAT.home[0]; BOAT.z = BOAT.home[1]; boatLand(); Object.assign(FOOT, { x: PIER.x0 + 4, z: 0 }); driveUpdate(1 / 60);
    Object.assign(p, { x: FOOT.x + 1, z: FOOT.z, st: "walk", v: 0 }); p.m.G.visible = true; talkOpen(p); TALK.busy = 0; talkRide(); __play(0.1);
    __deck(); boatBoard(); __play(0.1);
    return { starts, marks: mapMarkers().filter((m) => m.kind === "run").length, buoys: !!SEA.can, friend: RIDE.st };
  });
  expect(r).toEqual({ starts: ["", ""], marks: 0, buoys: false, friend: "" });
  expect(game.errors).toEqual([]);
});

test("both courses keep to deep water, clear of the pier, the moored boats and the lanes the others sail", async ({ game }) => {
  await aboard(game);
  const r = await game.eval(() => SEA_RUNS.map((R) => {
    const moored = BOATS.filter((b) => !b.move), lanes = BOATS.filter((b) => b.move).map((b) => b.off), bad = []; let yacht = 1e9, lane = 1e9, sharp = 0, len = 0;
    R.gates.forEach((g, i) => {
      for (const s of [-1, 1]) if (meshH(g.x - g.dz * g.hw * s, g.z + g.dx * g.hw * s) > -1.3) bad.push("buoy " + i);
      const q = R.gates[i + 1]; if (!q) return;
      const L = Math.hypot(q.x - g.x, q.z - g.z), h = Math.atan2(q.x - g.x, q.z - g.z); len += L;
      if (i) { const p = R.gates[i - 1]; sharp = Math.max(sharp, Math.abs(wrapA(h - Math.atan2(g.x - p.x, g.z - p.z)))); }
      for (let s = 0; s <= L; s += 2) for (const w of [-10, 0, 10]) {
        const x = g.x + Math.sin(h) * s + Math.cos(h) * w, z = g.z + Math.cos(h) * s - Math.sin(h) * w, why = boatBlock(x, z, h);
        if (why && why !== "boat") bad.push(why + " after " + i);
        for (const b of moored) yacht = Math.min(yacht, Math.hypot(b.x - x, b.z - z));
        for (const off of lanes) for (let a = -0.7; a < 0.9; a += 0.005) { const [cx, cz] = cruisePos(a, off); lane = Math.min(lane, Math.hypot(cx - x, cz - z)); }
      }
    });
    return { bad: [...new Set(bad)], yacht, lane, sharp, len };
  }));
  for (const c of r) {
    expect(c.bad).toEqual([]);
    expect(c.yacht).toBeGreaterThan(13);   // the longest hull is 17 m: clear of its bow and stern
    expect(c.lane).toBeGreaterThan(20);
    expect(c.sharp).toBeLessThan(2);       // nothing tighter than about 115 degrees
  }
  expect(r[0].len).toBeGreaterThan(550);
  expect(r[1].len).toBeGreaterThan(r[0].len * 1.8);
  expect(game.errors).toEqual([]);
});

test("slow down between a run's first two buoys and you're offered it; it counts you in with the boat held still", async ({ game }) => {
  await aboard(game);
  const r = await game.eval(() => {
    const out = { pier: __put(BOAT.home[0], BOAT.home[1]), prompts: [__toStart(0), __toStart(1)] };
    BOAT.v = 12; driveUpdate(1 / 60); out.fast = __prompt();
    const s = SEA_RUNS[1].gates[0]; __put(s.x + 40, s.z); out.far = __prompt();
    __toStart(1); promptAct(); driveUpdate(1 / 60); out.on = RUN.on; out.label = $("jogL").textContent; out.hud = !$("jogHud").classList.contains("hide"); out.prompt = __prompt();
    keys.w = true; __play(2.8); out.held = Math.hypot(BOAT.x - s.x, BOAT.z - s.z) < 1 && Math.abs(BOAT.v) < 0.01; out.t0 = RUN.t;
    __play(1.2); keys.w = false; out.off = BOAT.v > 3; out.t = RUN.t; out.gate = $("jogL").textContent; return out;
  });
  expect(r.pier).toBe("Step onto the pier");
  expect(r.prompts).toEqual(["Start the North Bay Run", "Start the Cape Run"]);
  // (stopped away from the buoys, the boat offers fishing instead of a run: js/fish.js)
  expect(r).toMatchObject({ fast: "", far: "Fish here", on: true, label: "GET SET", hud: true, prompt: "", held: true, t0: 0, off: true });
  expect(r.t).toBeGreaterThan(0.9);
  expect(r.gate).toMatch(/^BUOYS 1\/\d+$/);
  expect(game.errors).toEqual([]);
});

test("through every pair of buoys in order: the time, a medal, its credits and some fun, and nothing new in the save", async ({ game }) => {
  test.setTimeout(90000);
  await aboard(game);
  const r = await game.eval(() => [0, 1].map((i) => {
    const R = SEA_RUNS[i], keysBefore = Object.keys(save).sort().join(), out = { len: R.len, pay: R.pay, gold: R.gold, silver: R.silver, bronze: R.bronze };
    const go = (gas) => { __toStart(i); promptAct(); __play(3.05); NEEDS.fun = 40; const cr = save.cr, t = RUN.t; __pilot(gas); return { secs: RUN.last, medal: RUN.medal, paid: save.cr - cr, fun: NEEDS.fun - 40, on: RUN.on, hud: !$("jogHud").classList.contains("hide"), said: __said() }; };
    out.full = go(1); out.most = go(0.85); out.easy = go(0.78); out.slow = go(0.45); out.again = go(1);
    out.same = Object.keys(save).sort().join() === keysBefore; out.best = RUN.best[R.id]; return out;
  }));
  for (const c of r) {
    for (const k of ["full", "most", "easy", "slow"]) { expect(c[k].on, k).toBe(false); expect(c[k].hud, k).toBe(false); expect(c[k].fun, k).toBeGreaterThan(8); }
    // full power with a steady hand just earns gold; a little less silver, easing off bronze, dawdling nothing
    expect([c.full, c.most, c.easy, c.slow].map((x) => [x.medal, x.paid])).toEqual([[0, c.pay[0]], [1, c.pay[1]], [2, c.pay[2]], [3, 0]]);
    expect(c.gold - c.full.secs).toBeLessThan(4);
    expect(c.full.said).toContain("GOLD");
    expect(c.slow.said).toContain("NO MEDAL");
    expect(c.best).toBeCloseTo(Math.min(c.full.secs, c.again.secs), 5);
    expect(c.again.said).toMatch(/best/i);
    expect(c.same).toBe(true);
    // about half what a road time trial pays a metre (16, 9 and 5)
    expect(c.pay[0] / c.len).toBeGreaterThan(6.5); expect(c.pay[0] / c.len).toBeLessThan(9.5);
    expect(c.pay[1] / c.len).toBeLessThan(5.5); expect(c.pay[2] / c.len).toBeLessThan(3);
    expect(c.gold).toBeLessThan(c.silver); expect(c.silver).toBeLessThan(c.bronze);
  }
  expect(r[0].gold).toBeGreaterThan(38); expect(r[0].gold).toBeLessThan(70);
  expect(r[1].gold).toBeGreaterThan(85); expect(r[1].gold).toBeLessThan(140);
  expect(game.errors).toEqual([]);
});

test("past a pair on the wrong side it doesn't count: you're told, and can go back for it", async ({ game }) => {
  await aboard(game);
  const r = await game.eval(() => {
    const out = {}, R = SEA_RUNS[0]; __toStart(0); promptAct(); __play(3.05); __said();
    const g = R.gates[1], by = (side, along) => [g.x + g.dx * along - g.dz * side, g.z + g.dz * along + g.dx * side], h = Math.atan2(g.dx, g.dz);
    const drive = (side) => { const [x, z] = by(side, -12); Object.assign(BOAT, { x, z, h, v: 14, steer: 0 }); RUN.px = null; GP.gas = 1; __play(1.6); GP.gas = 0; return RUN.next; };
    out.wide = drive(g.hw + 6); out.told = __said();
    { const [x, z] = by(0, 12); Object.assign(BOAT, { x, z, h: h + Math.PI, v: 14, steer: 0 }); RUN.px = null; GP.gas = 1; __play(1.6); GP.gas = 0; } out.backwards = RUN.next;
    out.through = drive(0); return out;
  });
  expect(r.wide).toBe(1);
  expect(r.told).toContain("MISSED");
  expect(r.backwards).toBe(1);
  expect(r.through).toBe(2);
  expect(game.errors).toEqual([]);
});

test("a run that isn't finished pays nothing: stepping off, going home, the police, wandering away or taking for ever", async ({ game }) => {
  await aboard(game);
  const r = await game.eval(() => {
    const out = {}, go = (end) => { if (!BOAT.on) { __deck(); boatBoard(); } WANTED.lvl = 0; __toStart(0); promptAct(); __play(4); const was = RUN.on, cr = save.cr; end(); return { was, on: RUN.on, hud: !$("jogHud").classList.contains("hide"), paid: save.cr - cr }; };
    out.away = go(() => { __put(1330, 420); __play(0.2); });
    out.long = go(() => { RUN.t = SEA_RUNS[0].bronze * 3; __play(0.2); });
    out.police = go(() => { WANTED.lvl = 1; __play(0.2); WANTED.lvl = 0; });
    out.ashore = go(() => { __put(BOAT.home[0], BOAT.home[1]); promptAct(); __play(0.2); });
    out.home = go(() => { boatEnd(); __play(0.2); }); return out;
  });
  for (const k of Object.keys(r)) expect(r[k], k).toEqual({ was: true, on: false, hud: false, paid: 0 });
  expect(game.errors).toEqual([]);
});

test("the police after you, or a contract under way: the run waits", async ({ game }) => {
  await aboard(game);
  const r = await game.eval(() => {
    const out = {}; __toStart(0); WANTED.lvl = 1; promptAct(); out.police = [RUN.on, __said()]; WANTED.lvl = 0;
    const was = job; job = /** @type {any} */ ({ J: {}, t: 99, phase: "x" }); out.job = [runStart(SEA_RUNS[0]), __said()]; job = was; return out;
  });
  expect(r.police[0]).toBe(false); expect(r.police[1]).toContain("POLICE");
  expect(r.job[0]).toBe(false); expect(r.job[1]).toContain("contract");
  expect(game.errors).toEqual([]);
});

test("the starts are on the map and its key, and the buoys show from the pier, two pairs until a run begins", async ({ game }) => {
  await aboard(game);
  const r = await game.eval(() => {
    const out = { marks: mapMarkers().filter((m) => m.kind === "run").map((m) => m.name), key: !$("lgRun").classList.contains("hide") };
    updateSea(1e-9); const count = () => SEA.can.count + SEA.cone.count; out.idle = count(); out.seen = SEA.can.visible && SEA.cone.visible; out.next = SEA.next.visible;
    __toStart(1); promptAct(); __play(0.1); updateSea(1e-9); out.run = count(); out.marker = SEA.next.visible; out.gates = SEA_RUNS[1].gates.length;
    // red to port and green to starboard, as you come to them
    const g = RUN.run.gates[1], m = new THREE.Matrix4(), side = (mesh) => { let best = null, bd = 1e9; for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); const x = m.elements[12], z = m.elements[14], d = Math.hypot(x - g.x, z - g.z); if (d < bd) { bd = d; best = (x - g.x) * -g.dz + (z - g.z) * g.dx; } } return Math.sign(best); };
    out.sides = [side(SEA.can), side(SEA.cone)];
    runStop(); boatEnd(); camera.position.set(600, 30, 30); updateSea(1e-9); out.town = SEA.can.visible || SEA.cone.visible || SEA.next.visible; return out;
  });
  expect(r.marks).toEqual(["North Bay Run", "Cape Run"]);
  expect(r).toMatchObject({ key: true, idle: 4, seen: true, next: false, marker: true, sides: [-1, 1], town: false });
  expect(r.run).toBe(2 * r.gates + 2);
  expect(game.errors).toEqual([]);
});

// a friend from Old Quay, asked along in the usual way, waiting by you on the pier
const friendOnPier = (game) => game.eval(() => {
  if (BOAT.on) { __put(BOAT.home[0], BOAT.home[1]); boatLand(); }
  const p = PEDS.find((p) => personOf(p).trait === "cheerful") || PEDS[0], who = personOf(p); relSet(who.id, 60, 3);
  // (they'll only come if your car is near)
  Object.assign(FOOT, { x: PIER.x0 + 4, z: 0, y: PIER.y, v: 0 }); driveUpdate(1 / 60);
  Object.assign(p, { x: FOOT.x + 1, z: FOOT.z, st: "walk", v: 0 }); p.m.G.visible = true; talkOpen(p); TALK.busy = 0; const ok = talkRide(); __play(0.5); __said(); return ok && RIDE.st;
});

test("a friend who's walking with you comes aboard, sits beside you, is good company, and steps off with you", async ({ game }) => {
  for (const models of [false, true]) await test.step(models ? "Enhanced Vehicles" : "Classic", async () => {
    await aboard(game, models ? { path: "/?models=glb" } : {});
    if (models) await game.page.waitForFunction(() => !!BOAT.skin);
    expect(await friendOnPier(game)).toBe("follow");
    const r = await game.eval(() => {
      const out = {}; __deck(); __said(); boatBoard(); __play(0.1); out.st = RIDE.st; out.hud = $("rideTo").textContent; out.said = __said();
      __put(1320, 40); __play(0.1); BOAT.m.updateMatrixWorld();
      const at = (G) => BOAT.m.worldToLocal(G.getWorldPosition(new THREE.Vector3())), me = at(FOOT.m.G), you = at(RIDE.p.m.G);
      out.seat = { apart: Math.abs(you.x - me.x), fore: Math.abs(you.z - me.z), side: Math.abs(you.x), up: you.y + 0.84 * RIDE.p.m.G.scale.y, facing: Math.cos(RIDE.p.h - BOAT.h), legs: RIDE.p.m.legs[0].rotation.x, shown: RIDE.p.m.G.visible, scene: RIDE.p.m.G.parent === scene };
      const f0 = rel(RIDE.who.id).f; NEEDS.social = 20; __play(61); out.social = NEEDS.social - 20; out.friend = rel(RIDE.who.id).f - f0; out.chat = __said();
      __play(600); out.most = rel(RIDE.who.id).f - f0;
      __put(BOAT.home[0], BOAT.home[1]); boatLand(); __play(0.1);
      out.ashore = { st: RIDE.st, y: RIDE.p.y, near: Math.hypot(RIDE.p.x - FOOT.x, RIDE.p.z - FOOT.z), legs: RIDE.p.m.legs[0].rotation.x, tilt: Math.abs(RIDE.p.m.G.rotation.z) };
      for (let i = 0; i < 20; i++) __play(8); out.stays = RIDE.st; return out;
    });
    expect(r.st).toBe("boat");
    expect(r.hud).toBe("· aboard");
    expect(r.said).not.toContain("dry land");
    expect(r.seat.apart).toBeGreaterThan(0.42); expect(r.seat.side).toBeLessThan(0.75); expect(r.seat.fore).toBeLessThan(0.3);
    expect(r.seat.up).toBeGreaterThan(models ? 0.55 : 0.88); expect(r.seat.up).toBeLessThan(models ? 0.75 : 1.08);
    expect(r.seat).toMatchObject({ shown: true, scene: true }); expect(r.seat.facing).toBeGreaterThan(0.99); expect(r.seat.legs).toBeLessThan(-0.7);
    expect(r.social).toBeGreaterThan(4);   // ten, less what a minute takes off anyway
    expect(r.friend).toBe(3); expect(r.chat).not.toBe(""); expect(r.most).toBe(10);
    expect(r.ashore).toMatchObject({ st: "follow", tilt: 0 }); expect(r.ashore.y).toBeCloseTo(1.95, 1); expect(r.ashore.near).toBeLessThan(3); expect(Math.abs(r.ashore.legs)).toBeLessThan(0.9);
    expect(r.stays).toBe("follow");
  });
  expect(game.errors).toEqual([]);
});

test("a friend aboard notices things: another boat close by at speed, the sunset, and a quiet drift", async ({ game }) => {
  await aboard(game);
  expect(await friendOnPier(game)).toBe("follow");
  const r = await game.eval(() => {
    // what the friend said, not the game's own messages
    const out = {}, b = BOATS.find((b) => !b.move && b.x > 1300 && b.z > 0), me = RIDE.who.name.toUpperCase(), theirs = () => { const t = [...document.querySelectorAll("#toasts > *")].map((e) => e.textContent).filter((t) => t.includes(me)).join(" | "); __said(); return t; };
    const sail = (x, z, v, secs) => { __said(); for (let i = 0; i < secs * 60; i++) { Object.assign(BOAT, { x, z, v, steer: 0 }); RIDE.chat = 30; driveUpdate(1 / 60); } return theirs(); };
    __deck(); boatBoard(); __play(0.1); __said();
    out.open = sail(1330, 40, 12, 3);
    out.close = sail(b.x + 12, b.z, 12, 1); out.again = sail(b.x + 12, b.z, 12, 3); out.slowBy = (RIDE.t += 60, sail(b.x + 12, b.z, 2, 3));
    out.drift = sail(1330, 40, 0, 12); out.still = sail(1330, 40, 0, 20); out.pier = (sail(1330, 40, 6, 1), sail(BOAT.home[0], BOAT.home[1], 0, 14));
    save.tod = 18.8; out.sunset = sail(1330, 40, 6, 2); out.twice = sail(1330, 40, 6, 20); return out;
  });
  for (const k of ["open", "again", "slowBy", "still", "pier", "twice"]) expect(r[k], k).toBe("");
  for (const k of ["close", "drift", "sunset"]) expect(r[k], k).not.toBe("");
  expect(new Set([r.close, r.drift, r.sunset]).size).toBe(3);
  expect(game.errors).toEqual([]);
});

test("a friend in the car comes along when you park by the pier; a lift they wanted waits for the car", async ({ game }) => {
  await aboard(game);
  expect(await friendOnPier(game)).toBe("follow");
  const r = await game.eval(() => {
    const out = {}; Math.random = () => 0.99;
    Object.assign(FOOT, { x: P.x + 1.5, z: P.z + 2, v: 0 }); FOOT.y = footGround(FOOT.x, FOOT.z); driveUpdate(1 / 60); RIDE.p.x = FOOT.x; RIDE.p.z = FOOT.z + 1; footEnter(); __play(8); out.rides = RIDE.st;
    P.v = P.vx = P.vz = 0; RIDE.dest = { name: "the Auto Gallery", x: 600, z: 0 }; footExit(); __play(1); out.out = RIDE.st;
    __deck(); boatBoard(); __play(1); out.sea = RIDE.st; __put(BOAT.home[0], BOAT.home[1]); boatLand(); __play(1);
    Object.assign(FOOT, { x: P.x + 1.5, z: P.z + 2, v: 0 }); driveUpdate(1 / 60); footEnter(); __play(15); out.back = RIDE.st; out.dest = RIDE.dest?.name; return out;
  });
  expect(r).toEqual({ rides: "ride", out: "follow", sea: "boat", back: "ride", dest: "the Auto Gallery" });
  expect(game.errors).toEqual([]);
});

test("going home from the boat, a friend aboard is put back on the pier and goes on their way", async ({ game }) => {
  await aboard(game);
  expect(await friendOnPier(game)).toBe("follow");
  const was = await game.eval(() => { window.__friend = RIDE.p; __deck(); boatBoard(); __play(0.1); __put(1320, 40); const st = RIDE.st; goGarage(false); return st; });
  await game.waitState("GARAGE");
  const r = await game.eval((was) => {
    const p = window.__friend, G = p.m.G;
    return { was, st: RIDE.st, on: BOAT.on, state, legs: p.m.legs[0].rotation.x, tilt: Math.abs(G.rotation.x) + Math.abs(G.rotation.z), dry: p.x > PIER.x0 && p.x < PIER.x1 && Math.abs(p.z) < 4 };
  }, was);
  expect(r).toEqual({ was: "boat", st: "", on: false, state: "GARAGE", legs: 0, tilt: 0, dry: true });
  expect(game.errors).toEqual([]);
});

test("the car moved from under you: back in it, with your friend left on the pier", async ({ game }) => {
  await aboard(game);
  expect(await friendOnPier(game)).toBe("follow");
  const r = await game.eval(() => {
    const p = RIDE.p; __deck(); boatBoard(); __play(0.1); __put(1320, 40); const was = RIDE.st; P.x -= 4; __play(0.1);
    return { was, st: RIDE.st, on: BOAT.on, legs: p.m.legs[0].rotation.x, dry: p.x > PIER.x0 && p.x < PIER.x1 && Math.abs(p.z) < 4, y: Math.round(p.y * 10) / 10 };
  });
  expect(r).toMatchObject({ was: "boat", st: "", on: false, legs: 0, dry: true });
  expect(r.y).toBeGreaterThan(1.8);
  expect(game.errors).toEqual([]);
});

test("the buoys and the next pair's marker add no more than three draw calls @webgl", async ({ game }) => {
  await aboard(game, { render: true });
  const r = await game.eval(() => {
    __toStart(0); promptAct(); __play(3.2); updateSea(1e-9);
    const calls = (on) => { for (const m of [SEA.can, SEA.cone, SEA.next]) m.layers.mask = on ? 1 : 0; const s = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.render(scene, camera); const n = renderer.info.render.calls; renderer.shadowMap.autoUpdate = s; return n; };
    return { off: calls(false), on: calls(true) };
  });
  expect(r.on - r.off).toBeGreaterThan(0);
  expect(r.on - r.off).toBeLessThanOrEqual(3);
  expect(game.errors).toEqual([]);
});
