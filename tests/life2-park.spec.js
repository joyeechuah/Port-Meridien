// Life 2 step 5 (docs/LIFE_2_PLAN.md): what there is to do in Olive Terrace Park: a timed jog round the gravel loop,
// picnics, alone or with a friend, and the benches, with two small surprises (js/park.js). Nothing of it is saved.
// window.__life2Park = false turns it off, as LIFE2_PARK in js/park.js would for everyone.
const { test, expect } = require("./support/game");

// on foot in the park, with the page's own frames handing the game almost no time: only the test's steps count
async function inside(game, needs = {}, opts = {}) {
  await game.open(opts);
  await game.driveOut();
  await game.eval((needs) => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    P.x = 850; P.z = 26; P.v = P.vx = P.vz = 0; P.y = surfH(850, 26); pc.G.position.set(P.x, P.y, P.z);
    footExit(); save.todMode = 1; save.tod = 11;
    // none of them full or low: an "Okay" mood, which leaves XP at its usual rate
    save.cr = 1000; Object.assign(NEEDS, { energy: 60, hunger: 50, fun: 40, social: 50 }, needs);
    window.__at = (x, z, h = 0) => { Object.assign(FOOT, { x, z, y: footGround(x, z), h, cy: 0, v: 0 }); driveUpdate(1 / 60); return footTarget()?.t || ""; };
    window.__play = (secs) => { for (let i = 0; i < Math.round(secs * 60); i++) driveUpdate(1 / 60); };
    window.__me = () => ({ cr: save.cr, xp: save.skills.fitness, charm: save.skills.charisma, energy: NEEDS.energy, hunger: NEEDS.hunger, fun: NEEDS.fun, social: NEEDS.social });
    // what one frame changed, so the needs' own slow fall doesn't count
    window.__step = (go) => { const a = window.__me(); go(); const b = window.__me(); return Object.fromEntries(Object.keys(a).map((k) => [k, Math.round(b[k] - a[k]) + 0])); };
    window.__loop = (s) => { const L = QUAY.park.loop, len = []; let t = 0; for (let i = 1; i < L.length; i++) { len.push(Math.hypot(L[i].x - L[i - 1].x, L[i].z - L[i - 1].z)); t += len[i - 1]; }
      s = ((s % t) + t) % t; let i = 0; while (s > len[i]) s -= len[i++]; const k = s / len[i]; return { x: L[i].x + (L[i + 1].x - L[i].x) * k, z: L[i].z + (L[i + 1].z - L[i].z) * k, total: t }; };
    // round the loop from the start at v metres a second, in either direction; returns what the last frame gave
    window.__lap = (v, dir = 1, metres = 1e9) => {
      const from = JOG_AT, total = window.__loop(0).total; let gave = null;
      for (let s = 0; s < Math.min(metres, total + 8) && JOG.on; s += v / 60) {
        const p = window.__loop(from + dir * s); Object.assign(FOOT, { x: p.x, z: p.z, y: footGround(p.x, p.z), v: 0 });
        gave = window.__step(() => driveUpdate(1 / 60));
      }
      return gave;
    };
    window.__start = () => { const p = window.__loop(JOG_AT), t = window.__at(p.x, p.z); footTarget()?.a(); window.__play(3.05); return t; };
    window.__table = (i = 0) => { const t = QUAY.park.picnic[i]; return window.__at(t.x, t.z + 2); };
    window.__said = () => { const t = [...document.querySelectorAll("#toasts > *")].map((e) => e.textContent).join(" | "); $("toasts").replaceChildren(); return t; };
  }, needs);
}

test("switched off: the park is only a place to walk round, and not on the map", async ({ game, page }) => {
  await page.addInitScript(() => { window.__life2Park = false; });
  await inside(game);
  const r = await game.eval(() => {
    const s = window.__loop(7), b = QUAY.park.benches[4];
    return { prompts: [window.__at(s.x, s.z), window.__table(), window.__at(b.x + 1, b.z)], marks: mapMarkers().filter((x) => x.kind === "park").length, key: !$("lgPark").classList.contains("hide") };
  });
  expect(r).toEqual({ prompts: ["", "", ""], marks: 0, key: false });
  expect(game.errors).toEqual([]);
});

test("open to everyone: on the map and in its key, and TRAVEL THERE leaves you at the park", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => ({ marks: mapMarkers().filter((x) => x.kind === "park").map((x) => x.name), key: !$("lgPark").classList.contains("hide") }));
  expect(r).toEqual({ marks: ["Olive Terrace Park"], key: true });
  expect(await game.travel("Olive Terrace Park")).toBeLessThan(30);
  expect(game.errors).toEqual([]);
});

test("a jog: three seconds to get set, then a brisk lap trains Fitness for a little energy", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    const p = window.__loop(JOG_AT), prompt = window.__at(p.x, p.z), before = window.__me();
    footTarget().a(); keys.w = true; window.__play(2.9);
    const set = { label: $("jogL").textContent, moved: Math.hypot(FOOT.x - p.x, FOOT.z - p.z), t: JOG.t, hud: !$("jogHud").classList.contains("hide") };
    keys.w = false; window.__play(.2);
    const gave = window.__lap(5.4);
    return { prompt, set, free: window.__me().cr === before.cr, gave, on: JOG.on, best: JOG.best, said: window.__said(), hud: !$("jogHud").classList.contains("hide"), saved: JSON.stringify(save).includes("jog") };
  });
  expect(r.prompt).toContain("Jog a lap");
  expect(r.set.moved).toBeLessThan(.05);
  expect(r.set.t).toBe(0);
  expect(r.set).toMatchObject({ hud: true, label: "GET SET" });
  expect(r.gave).toMatchObject({ xp: 10, energy: -8, fun: 10 });
  expect(r.best).toBeGreaterThan(48);
  expect(r.best).toBeLessThan(55);
  expect(r.said).toMatch(/brisk/i);
  expect(r).toMatchObject({ free: true, on: false, hud: false, saved: false });
  expect(game.errors).toEqual([]);
});

test("a slower lap counts, either way round; two a day train you, and the rest are for the time", async ({ game }) => {
  await inside(game, { energy: 90 });
  const r = await game.eval(() => {
    const out = [];
    for (const [v, dir] of [[3, -1], [5.4, 1], [5.2, -1]]) { Object.assign(NEEDS, { energy: 60, hunger: 50, fun: 40, social: 50 }); window.__start(); out.push({ ...window.__lap(v, dir), said: window.__said() }); }
    // washed for the next day too: three laps leave you close to grubby, and then a skill grows more slowly
    const best = JOG.best; NS.t += 721; Object.assign(NEEDS, { energy: 60, hunger: 50, fun: 40, social: 50, hygiene: 80 });
    window.__start(); const nextDay = window.__lap(5.4); return { out, best, nextDay };
  });
  expect(r.out.map((o) => o.xp)).toEqual([6, 10, 0]);
  expect(r.out.map((o) => o.energy)).toEqual([-8, -8, -8]);
  expect(r.out.map((o) => o.fun)).toEqual([10, 10, 10]);
  expect(r.best).toBeLessThan(55);
  expect(r.nextDay.xp).toBe(10);
  expect(game.errors).toEqual([]);
});

test("no lap for a short cut, a drive, leaving the park, the police or three minutes; and it costs nothing", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    const out = {}, fresh = () => Object.assign(NEEDS, { energy: 60, hunger: 50, fun: 40, social: 50 }), total = window.__loop(0).total;
    const end = (k, go) => { fresh(); window.__start(); const on = JOG.on, xp = save.skills.fitness; go(); out[k] = { on, after: JOG.on, xp: save.skills.fitness - xp }; if (JOG.on) { jogStop(); } window.__said(); };
    // a third of the way round, then straight back to the start across the grass
    end("cut", () => { window.__lap(5.4, 1, total / 3); const s = window.__loop(JOG_AT); for (let k = 0; k < 400; k++) { FOOT.x += (s.x - FOOT.x) * .02; FOOT.z += (s.z - FOOT.z) * .02; driveUpdate(1 / 60); } });
    end("left", () => { window.__lap(5.4, 1, 40); window.__at(852, 10); });
    end("police", () => { window.__lap(5.4, 1, 40); WANTED.lvl = 1; driveUpdate(1 / 60); WANTED.lvl = 0; });
    end("slow", () => { const p = window.__loop(JOG_AT + 20); for (let i = 0; i < 1830; i++) { NEEDS.energy = 60; Object.assign(FOOT, { x: p.x, z: p.z }); driveUpdate(.1); } });
    end("drive", () => { window.__lap(5.4, 1, 40); P.x = FOOT.x + 1; P.z = FOOT.z; footEnter(); driveUpdate(1 / 60); });
    return out;
  });
  expect(r.cut).toMatchObject({ on: true, after: true, xp: 0 });
  for (const k of ["left", "police", "slow", "drive"]) expect(r[k], k).toMatchObject({ on: true, after: false, xp: 0 });
  expect(game.errors).toEqual([]);
});

test("the start line says why you can't jog just now, and stops a jog you've only just begun", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    const p = window.__loop(JOG_AT), at = () => window.__at(p.x, p.z), out = {};
    NEEDS.energy = 7; out.tired = at(); footTarget().a(); out.tiredOn = JOG.on; NEEDS.energy = 60;
    WANTED.lvl = 1; out.police = at(); WANTED.lvl = 0;
    at(); footTarget().a(); out.stop = at(); footTarget().a(); out.on = JOG.on; out.again = at(); return out;
  });
  expect(r.tired).toMatch(/tired/i);
  expect(r.tiredOn).toBe(false);
  expect(r.police).toBe("Lose the police first");
  expect(r.stop).toContain("Stop");
  expect(r.on).toBe(false);
  expect(r.again).toContain("Jog a lap");
  expect(game.errors).toEqual([]);
});

test("a picnic alone: 45 CR for a meal, a rest and some fun, and not again straight after", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    const out = {}; out.prompt = window.__table(); const cr = save.cr; footTarget().a();
    // seen from the side: behind you, at the tables in the court, is a column
    window.__play(3); const look = wrapA(Math.atan2(FOOT.x - FOOT.cp.x, FOOT.z - FOOT.cp.z) - FOOT.h); out.side = Math.abs(look) > .7 && Math.abs(look) < 1.3;
    out.sat = SIT.on; out.faces = Math.cos(FOOT.h) < -.99; out.spread = !!picnicKit?.visible; window.__play(11); out.during = footTarget().t; out.paidEarly = save.cr !== cr;
    let last; for (let i = 0; i < 90 && SIT.on; i++) last = window.__step(() => driveUpdate(1 / 60));
    out.gave = last; out.up = !SIT.on; out.cleared = !picnicKit.visible; out.clear = Math.abs(FOOT.z - QUAY.park.picnic[0].z); out.again = window.__table(); footTarget().a(); out.sat2 = SIT.on;
    NS.t += 31; NEEDS.hunger = 100; out.full = window.__table(); NEEDS.hunger = 50; save.cr = 44; window.__table(); footTarget().a(); out.poor = { sat: SIT.on, cr: save.cr }; return out;
  });
  expect(r.prompt).toContain("Have a picnic");
  expect(r.prompt).toContain("45 CR");
  expect(r).toMatchObject({ side: true, sat: true, faces: true, spread: true, paidEarly: false, up: true, cleared: true, sat2: false });
  expect(r.during).toContain("Pack up");
  expect(r.gave).toMatchObject({ cr: -45, hunger: 45, energy: 20, fun: 15, social: 0, charm: 0 });
  expect(r.clear).toBeGreaterThan(1.1);
  expect(r.again).toMatch(/just eaten/i);
  expect(r.full).toMatch(/not hungry/i);
  expect(r.poor).toEqual({ sat: false, cr: 44 });
  expect(game.errors).toEqual([]);
});

test("packing up after five seconds keeps all of it; leaving sooner, or the police, costs nothing", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    const out = {}, go = (secs, leave) => { NS.t += 31; Object.assign(NEEDS, { energy: 60, hunger: 50, fun: 40, social: 50 }); save.cr = 1000; window.__table(); footTarget().a(); window.__play(secs); const d = window.__step(leave); window.__said(); WANTED.lvl = 0; return { ...d, sat: SIT.on }; };
    out.button = go(5.5, () => footTarget().a());
    out.walk = go(5.5, () => { keys.w = true; driveUpdate(1 / 60); keys.w = false; });
    out.soon = go(3, () => footTarget().a());
    out.police = go(8, () => { WANTED.lvl = 1; driveUpdate(1 / 60); });
    return out;
  });
  for (const k of ["button", "walk"]) expect(r[k], k).toMatchObject({ cr: -45, hunger: 45, energy: 20, fun: 15, sat: false });
  for (const k of ["soon", "police"]) expect(r[k], k).toMatchObject({ cr: 0, hunger: 0, energy: 0, fun: 0, sat: false });
  expect(game.errors).toEqual([]);
});

// a friend from the streets of Old Quay, asked along in the usual way
const bringFriend = (game) => game.eval(() => {
  const p = PEDS.find((p) => personOf(p).trait === "cheerful") || PEDS[0], who = personOf(p); relSet(who.id, 90, 3);
  window.__at(852, 28); p.x = FOOT.x + 1; p.z = FOOT.z; p.st = "walk"; p.v = 0; p.m.G.visible = true;
  talkOpen(p); TALK.busy = 0; const ok = talkRide(); window.__said(); return ok && RIDE.st;
});

test("a friend who's walking with you joins the picnic, and the company is worth the price", async ({ game }) => {
  await inside(game);
  expect(await bringFriend(game)).toBe("follow");
  const r = await game.eval(() => {
    const out = {}, lunch = () => { window.__table(1); window.__play(4); const t = window.__at(QUAY.park.picnic[1].x, QUAY.park.picnic[1].z + 2); Object.assign(NEEDS, { energy: 60, hunger: 50, fun: 40, social: 20 }); footTarget().a(); window.__play(2); const q = QUAY.park.picnic[1];
      const seat = { opposite: (RIDE.p.z - q.z) * (FOOT.z - q.z) < 0, near: Math.abs(RIDE.p.x - q.x) < 1, facing: Math.cos(RIDE.p.h - FOOT.h) < -.99, drop: RIDE.p.m.G.position.y - footGround(q.x, q.z + 2), reach: -Math.sin(RIDE.p.m.legs[0].rotation.x) * .9 };
      window.__play(12); let last; for (let i = 0; i < 90 && SIT.on; i++) last = window.__step(() => driveUpdate(1 / 60)); return { t, seat, last }; };
    out.first = lunch(); window.__play(1); out.after = { st: RIDE.st, clear: Math.abs(RIDE.p.z - QUAY.park.picnic[1].z), legs: Math.abs(RIDE.p.m.legs[0].rotation.x) };
    NS.t += 31; out.second = lunch().last; NS.t += 721; out.nextDay = lunch().last; return out;
  });
  expect(r.first.t).toContain("Picnic with");
  expect(r.first.t).toContain("80 CR");
  expect(r.first.seat).toMatchObject({ opposite: true, near: true, facing: true });
  expect(r.first.seat.drop).toBeLessThan(-.2);
  expect(r.first.seat.reach).toBeLessThan(.8);   // their feet stop short of yours, under the table
  expect(r.first.last).toMatchObject({ cr: -80, hunger: 45, energy: 20, fun: 20, social: 35 });
  expect(r.first.last.charm).toBeGreaterThan(10);
  expect(r.after.st).toBe("follow");
  expect(r.after.clear).toBeGreaterThan(1);
  expect(r.after.legs).toBeLessThan(.9);
  expect(r.second).toMatchObject({ cr: -80, social: 35, charm: 0 });
  expect(r.nextDay.charm).toBeGreaterThan(10);
  expect(game.errors).toEqual([]);
});

test("a friend in the car comes along when you get out by the park, stays as long as you do, and goes on with you", async ({ game }) => {
  await inside(game);
  expect(await bringFriend(game)).toBe("follow");
  const r = await game.eval(() => {
    const out = {}; Math.random = () => .99;   // no lift wanted
    window.__at(P.x + 1.5, P.z); footEnter(); window.__play(8); out.rides = RIDE.st;
    P.v = P.vx = P.vz = 0; RIDE.dest = { name: "the harbour pier", x: 1000, z: 0 };
    footExit(); window.__play(1); out.out = RIDE.st; out.scene = RIDE.p?.m.G.parent === scene;
    window.__table(0); for (let i = 0; i < 100; i++) { window.__play(1); } out.stays = RIDE.st;
    window.__at(P.x + 1.5, P.z); window.__play(1); footEnter(); window.__play(12); out.back = RIDE.st; out.dest = RIDE.dest?.name;
    P.v = P.vx = P.vz = 0; P.x = 640; P.z = 26; P.y = surfH(640, 26); footExit(); window.__play(1); out.elsewhere = RIDE.st; return out;
  });
  expect(r).toEqual({ rides: "ride", out: "follow", scene: true, stays: "follow", back: "ride", dest: "the harbour pier", elsewhere: "" });
  expect(game.errors).toEqual([]);
});

test("every bench is a seat facing its view, and golden hour is worth sitting through, once a day", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    const out = { prompts: new Set(), facing: [], up: [] };
    for (const b of QUAY.park.benches) {
      out.prompts.add(window.__at(b.x + Math.sin(b.h) * 1.1, b.z + Math.cos(b.h) * 1.1)); footTarget().a();
      out.facing.push(+Math.cos(FOOT.h - b.h).toFixed(3)); sitEnd(); out.up.push(+((FOOT.x - b.x) * Math.sin(b.h) + (FOOT.z - b.z) * Math.cos(b.h)).toFixed(1));
    }
    const sit = (i, secs) => { const b = QUAY.park.benches[i]; window.__at(b.x + Math.sin(b.h) * 1.1, b.z + Math.cos(b.h) * 1.1); Object.assign(NEEDS, { energy: 40, hunger: 50, fun: 40, social: 50 }); footTarget().a(); window.__said(); window.__play(secs); const d = window.__me(); sitEnd(); window.__at(852, 60); return { fun: d.fun, energy: d.energy, said: window.__said() }; };
    out.day = sit(0, 11); save.tod = 18.75; out.early = sit(1, 8); out.golden = sit(1, 11); out.twice = sit(2, 11); NS.t += 721; out.tomorrow = sit(3, 11);
    return { ...out, prompts: [...out.prompts] };
  });
  expect(r.prompts).toEqual(["Sit on the bench"]);
  expect(r.facing).toEqual(Array(11).fill(1));
  for (const d of r.up) expect(d).toBeGreaterThan(.6);
  for (const k of ["day", "early", "twice"]) expect(r[k].fun, k).toBeLessThanOrEqual(40);
  for (const k of ["golden", "tomorrow"]) { expect(r[k].fun, k).toBeGreaterThan(50); expect(r[k].said, k).toMatch(/golden hour/i); }
  expect(r.golden.energy).toBeGreaterThan(r.day.energy + 12);
  expect(game.errors).toEqual([]);
});

test("on an afternoon a painted pebble waits on one of the benches", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    const look = () => QUAY.park.benches.map((b) => window.__at(b.x + Math.sin(b.h) * 1.1, b.z + Math.cos(b.h) * 1.1)), out = {};
    out.morning = look().filter((t) => /pebble/.test(t)).length; save.tod = 15; window.__play(.1);
    const t = look(), i = t.findIndex((x) => /pebble/.test(x)), b = QUAY.park.benches[i]; out.one = t.filter((x) => /pebble/.test(x)).length; out.shown = !!pebbleM?.visible;
    window.__at(b.x + Math.sin(b.h) * 1.1, b.z + Math.cos(b.h) * 1.1); window.__said(); out.gave = window.__step(() => footTarget().a()); out.said = window.__said(); out.then = footTarget().t; out.hidden = !pebbleM.visible;
    out.left = look().filter((x) => /pebble/.test(x)).length; save.tod = 17.2; NS.t += 721; window.__play(.1); out.evening = look().filter((x) => /pebble/.test(x)).length; save.tod = 14.5; window.__play(.1); out.tomorrow = look().filter((x) => /pebble/.test(x)).length; return out;
  });
  expect(r).toMatchObject({ morning: 0, one: 1, shown: true, then: "Sit on the bench", hidden: true, left: 0, evening: 0, tomorrow: 1 });
  expect(r.gave).toMatchObject({ fun: 8, cr: 0 });
  expect(r.said).toMatch(/painted pebble/i);
  expect(game.errors).toEqual([]);
});

// how far someone is from the middle of the loop's path
const offLoop = (game) => game.eval(() => { window.__off = (p) => { const L = QUAY.park.loop; let m = 1e9; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], dx = b.x - a.x, dz = b.z - a.z, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1); m = Math.min(m, Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z)); } return m; }; });

test("people of Old Quay walk the loop while you're there, come and go unseen, and are back in town after", async ({ game }) => {
  await inside(game);
  await offLoop(game);
  const r = await game.eval(() => {
    const out = { all: PEDS.length, jumps: 0, far: 0 }, was = new Map(), here = () => PEDS.filter((p) => inPark(p.x, p.z));
    const play = (secs) => { for (let i = 0; i < secs * 20; i++) { const seen = new Map(PEDS.map((p) => [p, pedSeen(p, FOOT)])); driveUpdate(.05);
      for (const p of PEDS) { const w = was.get(p); if (w && Math.hypot(p.x - w[0], p.z - w[1]) > .6 && (seen.get(p) || pedSeen(p, FOOT))) { out.jumps++; (out.who ||= []).push([w, [p.x, p.z], !!p.e.park, p.st].flat().map((v) => +v.toFixed?.(1) || v)); } was.set(p, [p.x, p.z]); if (p.e.park) out.far = Math.max(out.far, window.__off(p)); } } };
    window.__at(852, 66); play(20); out.n = here().length; const at = here().map((p) => [p.x, p.z]); play(4); out.walked = here().filter((p, i) => at[i] && Math.hypot(p.x - at[i][0], p.z - at[i][1]) > 1).length;
    out.same = PEDS.length; out.town = PEDS.length - here().length;
    window.__at(630, 36); was.clear(); play(6); out.after = here().length; out.lost = PEDS.filter((p) => p.e.park).length; return out;
  });
  expect(r.n).toBe(3);
  expect(r.walked).toBeGreaterThan(1);
  expect(r).toMatchObject({ jumps: 0, after: 0, lost: 0 });
  expect(r.same).toBe(r.all);
  expect(r.town).toBeGreaterThanOrEqual(7);
  expect(r.far).toBeLessThan(1.65);
  expect(game.errors).toEqual([]);
});

test("someone you meet in the park walks along with you, however far off the car is, and carries on strolling after", async ({ game }) => {
  await inside(game);
  await offLoop(game);
  const r = await game.eval(() => {
    const out = {}; window.__at(852, 66); window.__play(12); const p = PEDS.find((p) => p.e.park); relSet(personOf(p).id, 90, 3);
    window.__at(p.x + 1, p.z + 1); out.prompt = footTarget()?.t; footTarget().a(); TALK.busy = 0; out.label = $("tkRide").textContent; out.shown = !$("tkRide").classList.contains("hide"); out.car = Math.hypot(P.x - FOOT.x, P.z - FOOT.z);
    out.ok = talkRide(); window.__at(852, 70); window.__play(18); out.follows = RIDE.st; out.beside = Math.hypot(p.x - FOOT.x, p.z - FOOT.z);
    const from = [p.x, p.z], off = window.__off(p); rideEnd("drop"); driveUpdate(1 / 60); out.jump = Math.hypot(p.x - from[0], p.z - from[1]); let step = 0, q = [p.x, p.z];
    for (let i = 0; i < 1500; i++) { driveUpdate(1 / 60); step = Math.max(step, Math.hypot(p.x - q[0], p.z - q[1])); q = [p.x, p.z]; }
    out.step = step; out.off = [off > 3, window.__off(p) < 1.65]; return out;
  });
  expect(r.prompt).toContain("Talk");
  expect(r.car).toBeGreaterThan(40);
  expect(r).toMatchObject({ shown: true, ok: true, follows: "follow", off: [true, true] });
  expect(r.label).toContain("Walk with me");
  expect(r.beside).toBeLessThan(4);
  expect(r.jump).toBeLessThan(.2);
  expect(r.step).toBeLessThan(.3);
  expect(game.errors).toEqual([]);
});

for (const [name, width, height, touch] of [["a phone held upright", 390, 844, true], ["a phone on its side", 844, 390, true], ["a computer", 1366, 680, false]]) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    test("the lap's clock is on screen and clear of the other controls", async ({ game }) => {
      await inside(game);
      const r = await game.eval(() => {
        window.__start(); window.__lap(5.4, 1, 60); $("toasts").replaceChildren();
        const box = (e) => e.getBoundingClientRect(), a = box($("jogHud"));
        const shown = [...document.querySelectorAll("#hud button,#minWrap,#tl>*,#prompt")].filter((e) => e.offsetParent && !$("jogHud").contains(e) && getComputedStyle(e).visibility !== "hidden" && box(e).width > 4);
        return { touch: isTouch, w: a.width, in: a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, text: $("jogHud").textContent, seen: shown.length,
          over: shown.filter((e) => { const b = box(e); return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1; }).map((e) => e.id || e.className) };
      });
      expect(r.w).toBeGreaterThan(60);
      expect(r.seen).toBeGreaterThan(2);
      expect(r.text).toMatch(/0:\d\d/);
      expect(r).toMatchObject({ touch, in: true, over: [] });
      expect(game.errors).toEqual([]);
    });
  });
}
