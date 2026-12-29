// Life 2 step 6 (docs/LIFE_2_PLAN.md): the Boatyard career and its Dock Check shifts (js/careers.js), at the boatbuilder's in
// Old Quay. Released on 29 Dec 2026; window.__life2Careers = false turns the jobs off again, as LIFE2_CAREERS would. Its record
// is the save's Life 2 `careers` field.
const { test, expect, SAVE_KEY } = require("./support/game");

// what a test wants set before the game loads
const set = (page, flags) => page.addInitScript((x) => { Object.assign(window, x); }, flags);
// on foot outside the boatyard at ten in the morning, with the page's own frames handing the game almost no time
async function yard(game, needs = {}) {
  await game.open();
  await game.driveOut();
  await game.eval((needs) => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    const Y = QUAY.boatyard;
    P.x = Y.x - 14; P.z = Y.z + 20; P.v = P.vx = P.vz = 0; P.y = surfH(P.x, P.z); pc.G.position.set(P.x, P.y, P.z); footExit();
    Object.assign(FOOT, { x: Y.x, z: Y.z, y: footGround(Y.x, Y.z), h: Math.PI / 2, v: 0 });
    save.cr = 1000; save.todMode = 0; save.tod = 10; Object.assign(NEEDS, { energy: 90, hunger: 80, fun: 60, social: 60 }, needs);
    window.__tick = (s) => { const n = Math.max(1, Math.round(s * 60)); for (let i = 0; i < n; i++) driveUpdate(1 / 60); };
    window.__go = () => { driveUpdate(1 / 60); const t = footTarget(); t?.a(); return t?.t || ""; };
    // answers the fault on show as it should be; `wrong` picks another tool instead
    window.__answer = (wrong) => {
      while (SHIFT.gap > 0) window.__tick(1 / 60);
      const f = SHIFT.list[SHIFT.i], tool = wrong ? (f.tool + 1) % 3 : f.tool;
      careerPress(tool);
      if (!wrong && f.kind === "hold") { window.__tick(1.3); careerRelease(); } else { careerRelease(); if (!wrong && f.kind === "double") careerPress(tool), careerRelease(); }
    };
    // a fresh shift, rested and with no wait, at the rank these shifts and this Handiness give
    window.__fresh = (shifts, level) => {
      careerClose(); careerOpen("boatyard"); if (shifts !== undefined) lifeExtra.careers.jobs.boatyard.shifts = shifts; if (level !== undefined) save.skills.handiness = 25 * level * (level + 1);
      SHIFT.cool.boatyard = 0; NEEDS.energy = 90; return careerStart("boatyard");
    };
    window.__shift = (mistakes = 0) => { const n = SHIFT.list.length; for (let i = 0; i < n; i++) window.__answer(i < mistakes); };
    window.__rec = () => JSON.parse(JSON.stringify(lifeExtra?.careers || null));
  }, needs);
}
const disk = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE_KEY);

test("switched off again: nothing at the boatyard, and the kitchen works as it did", async ({ game, page }) => {
  await set(page, { __life2Careers: false });
  await yard(game);
  const r = await game.eval(() => ({ prompt: footTarget()?.t || "", start: careerStart("boatyard"), extra: lifeExtra?.careers || null, kitchen: (Object.assign(FOOT, { x: QUAY.kitchen.x, z: QUAY.kitchen.z }), workOpen(), workStart()) }));
  expect(r).toEqual({ prompt: "", start: false, extra: null, kitchen: true });
  expect(game.errors).toEqual([]);
});

test("open to everyone: both jobs on the map and in its key, TRAVEL THERE leaves you close by, and the skills list names them", async ({ game, page }) => {
  await yard(game);
  const r = await game.eval(() => {
    const marks = mapMarkers().filter((m) => m.kind === "job"), out = { names: marks.map((m) => m.name), key: !$("lgJobs").classList.contains("hide"), text: [SKILL_TEXT.handiness[0], SKILL_TEXT.fitness[0]], prompts: [] };
    for (const id of ["boatyard", "lifeguard"]) {
      const at = QUAY[id]; Object.assign(FOOT, { x: at.x, z: at.z, y: footGround(at.x, at.z), v: 0 }); driveUpdate(1 / 60); out.prompts.push(footTarget()?.t || "");
    }
    return out;
  });
  expect(r).toMatchObject({ names: ["Blue Keel Boatyard", "Lifeguard Tower"], key: true });
  expect(r.prompts).toEqual(["Blue Keel Boatyard · a job going", "Lifeguard Tower · a job going"]);
  expect(r.text[0]).toMatch(/boatyard/i);
  expect(r.text[1]).toMatch(/lifeguard/i);
  for (const name of r.names) expect(await game.travel(name), name).toBeLessThan(60);
  expect(game.errors).toEqual([]);
});

test("a perfect shift: the job taken, every fault fixed, the pay, the skill and the cost, and it is still there after a reload", async ({ game, page }) => {
  await set(page, { __life2Hygiene: true });
  await yard(game);
  const r = await game.eval(() => {
    const prompt = window.__go(), before = { open: SHIFT.panel, start: $("yaStart").textContent, rec: window.__rec() };
    careerTake("boatyard"); const taken = window.__rec(), ready = $("yaStart").textContent;
    const started = careerStart("boatyard"), faults = SHIFT.list.map((f) => f.kind), ready0 = $("yaCue").textContent, cue = (window.__tick(0.5), $("yaCue").textContent), asked = CAREERS.boatyard.versions.flatMap((v) => v.cues).includes(cue);
    NEEDS.hygiene = 80; window.__shift();
    const done = { cr: save.cr, xp: save.skills.handiness, energy: Math.round(NEEDS.energy), hunger: Math.round(NEEDS.hunger), fun: Math.round(NEEDS.fun), hygiene: Math.round(NEEDS.hygiene), rec: window.__rec(), on: SHIFT.on, text: $("yaStatus").textContent };
    return { prompt, before, taken, ready, started, ready0, faults, asked, done, again: careerStart("boatyard"), why: $("yaStart").textContent };
  });
  expect(r.prompt).toContain("Boatyard");
  expect(r.before).toMatchObject({ open: true, rec: null });
  expect(r.before.start).toMatch(/take the job/i);
  expect(r.taken).toEqual({ v: 1, active: "boatyard", jobs: { boatyard: { shifts: 0, cool: 0, lastDay: -1 } } });
  expect(r.ready).toContain("270 CR");
  expect(r.started).toBe(true);
  expect(r.faults).toEqual(["tap", "tap", "tap", "tap"]);
  expect(r.ready0).toBe("Ready");
  expect(r.asked).toBe(true);
  expect(r.done.cr).toBe(1000 + 297);   // 270, and a tenth more for no mistakes
  expect(r.done).toMatchObject({ xp: 25, on: false, rec: { active: "boatyard", jobs: { boatyard: { shifts: 1, cool: 80 } } } });
  for (const [k, v] of [["energy", 72], ["hunger", 72], ["fun", 56], ["hygiene", 66]]) expect(Math.abs(r.done[k] - v), k).toBeLessThanOrEqual(2);
  expect(r.done.text).toContain("297 CR");
  expect(r.again).toBe(false);
  expect(r.why).toMatch(/Next shift in 80 s/i);
  expect((await disk(page)).careers).toMatchObject({ v: 1, active: "boatyard", jobs: { boatyard: { shifts: 1 } } });
  await game.reload();
  expect(await game.eval(() => [lifeExtra.careers.active, lifeExtra.careers.jobs.boatyard.shifts, careerRank("boatyard"), SHIFT.cool.boatyard > 60])).toEqual(["boatyard", 1, 0, true]);
  expect(game.errors).toEqual([]);
});

test("mistakes only take from the bonus: a wrong tool or a fault left too long never ends the shift", async ({ game, page }) => {
  await yard(game);
  const r = await game.eval(() => {
    careerOpen("boatyard"); careerTake("boatyard"); const out = [];
    for (const wrong of [1, 2, 4]) {
      window.__fresh(0, 0); const cr = save.cr; window.__shift(wrong); out.push(save.cr - cr);
    }
    window.__fresh(0, 0); const cr = save.cr;
    window.__tick(5.5); const late = { i: SHIFT.i, miss: SHIFT.miss, on: SHIFT.on }; while (SHIFT.on) window.__answer();
    return { out, late, slow: save.cr - cr };
  });
  expect(r.out).toEqual([Math.round(270 * 1.05), 270, 270]);
  expect(r.late).toEqual({ i: 1, miss: 1, on: true });
  expect(r.slow).toBe(Math.round(270 * 1.05));
  expect(game.errors).toEqual([]);
});

test("the five ranks: what each needs, asks of you and pays, with Handiness adding 3% a level", async ({ game, page }) => {
  await yard(game);
  const r = await game.eval(() => {
    careerOpen("boatyard"); careerTake("boatyard"); const out = [];
    for (const [shifts, level] of [[0, 0], [3, 0], [8, 2], [15, 4], [25, 6], [25, 0], [7, 10]]) {
      const began = window.__fresh(shifts, level), rank = CAREERS.boatyard.ranks[careerRank("boatyard")], pay = careerPay("boatyard", 2); if (!began) out.push("not started");
      out.push([rank.name, pay, SHIFT.list.length, SHIFT.secs, [...new Set(SHIFT.list.map((f) => f.kind))].sort().join()]);
    }
    // the eighth shift, at Handiness 2, is a promotion
    window.__fresh(7, 2); const cr = save.cr; window.__shift();
    return { out, paid: save.cr - cr, rank: careerRank("boatyard"), text: $("yaDone").textContent };
  });
  expect(r.out).toEqual([
    ["Dock Hand", 270, 4, 5, "tap"], ["Rigger", 330, 5, 4.5, "tap"], ["Hull Tech", Math.round(410 * 1.06), 5, 4, "hold,tap"],
    ["Slipway Lead", Math.round(500 * 1.12), 6, 3.5, "double,hold,tap"], ["Yard Foreman", Math.round(610 * 1.18), 6, 3, "double,hold,tap"],
    ["Rigger", 330, 5, 4.5, "tap"], ["Rigger", Math.round(330 * 1.3), 5, 4.5, "tap"]]);
  expect(r.paid).toBe(Math.round(330 * 1.06 * 1.1));   // at the rank it was worked at
  expect(r.rank).toBe(2);
  expect(r.text).toContain("Hull Tech");
  expect(game.errors).toEqual([]);
});

test("open from 07:00 to 16:00; a shift begun before closing can be finished, and a stopped clock is explained", async ({ game, page }) => {
  await yard(game);
  const r = await game.eval(() => {
    careerOpen("boatyard"); careerTake("boatyard");
    const at = (tod, mode = 0) => { save.tod = tod; save.todMode = mode; SHIFT.cool.boatyard = 0; NEEDS.energy = 90; const ok = careerStart("boatyard"), text = $("yaStatus").textContent; if (ok) { careerClose(); careerOpen("boatyard"); } return [ok, text]; };
    const early = at(6.9), open = at(7), last = at(15.98), shut = at(16), night = at(22.5, 4);
    save.tod = 15.98; save.todMode = 0; careerStart("boatyard"); const cr = save.cr; save.tod = 16.2; window.__shift(); const late = save.cr - cr;
    // with the clock stopped by day it stays open, at the kitchen's longer wait
    save.todMode = 2; save.tod = 13; SHIFT.cool.boatyard = 0; NEEDS.energy = 90; careerStart("boatyard"); window.__shift();
    return { early, open: open[0], last: last[0], shut, night, late, wait: SHIFT.cool.boatyard };
  });
  expect(r.early[0]).toBe(false); expect(r.shut[0]).toBe(false); expect(r.night[0]).toBe(false);
  expect(r.shut[1]).toContain("07:00"); expect(r.night[1]).toMatch(/clock/i);
  expect(r).toMatchObject({ open: true, last: true, late: 297 });
  expect(r.wait).toBeGreaterThan(119);
  expect(game.errors).toEqual([]);
});

test("too tired, on a contract or wanted: no shift; and leaving, the police or getting hurt ends one unpaid", async ({ game, page }) => {
  await yard(game);
  const r = await game.eval(() => {
    careerOpen("boatyard"); careerTake("boatyard"); const cr = save.cr, out = {};
    NEEDS.energy = 15; out.tired = careerStart("boatyard"); NEEDS.energy = 90;
    WANTED.lvl = 1; out.wanted = careerStart("boatyard"); out.prompt = footTarget()?.t; WANTED.lvl = 0;
    const begin = () => { careerOpen("boatyard"); careerStart("boatyard"); window.__answer(); return SHIFT.on; };
    out.a = begin(); careerClose(); out.left = SHIFT.on || SHIFT.panel;
    out.b = begin(); WANTED.lvl = 1; window.__tick(.1); WANTED.lvl = 0; out.police = SHIFT.on || SHIFT.panel;
    out.c = begin(); hurt(5, "Test"); window.__tick(.1); out.hurt = SHIFT.on || SHIFT.panel;
    out.d = begin(); footEnd(); out.car = SHIFT.on || SHIFT.panel;
    return { ...out, cr: save.cr - cr, shifts: window.__rec().jobs.boatyard.shifts, xp: save.skills.handiness, cool: SHIFT.cool.boatyard };
  });
  expect(r).toMatchObject({ tired: false, wanted: false, a: true, left: false, b: true, police: false, c: true, hurt: false, d: true, car: false, cr: 0, shifts: 0, xp: 0, cool: 0 });
  expect(r.prompt).toContain("Lose the police");
  expect(game.errors).toEqual([]);
});

test("one career at a time: the other keeps its rank, and either can be taken back", async ({ game, page }) => {
  await yard(game);
  const r = await game.eval(() => {
    save.work.completed = 9; careerOpen("boatyard"); careerTake("boatyard"); careerStart("boatyard"); window.__shift(); careerClose();
    const K = QUAY.kitchen, Y = QUAY.boatyard; Object.assign(FOOT, { x: K.x, z: K.z, y: footGround(K.x, K.z) });
    workOpen(); const kitchen = $("wkStart").textContent; SHIFT.cool.boatyard = 0; /* (one wait for every job: life2-lifeguard.spec.js) */ const first = workStart(), active = window.__rec().active, ready = $("wkStart").textContent, second = workStart(); workCancel();
    Object.assign(FOOT, { x: Y.x, z: Y.z, y: footGround(Y.x, Y.z) }); careerOpen("boatyard"); SHIFT.cool.boatyard = 0; NEEDS.energy = 90;
    const away = careerStart("boatyard"), back = careerTake("boatyard"), then = careerStart("boatyard");
    return { kitchen, first, active, ready, second, done: save.work.completed, away, back, then, shifts: window.__rec().jobs.boatyard.shifts };
  });
  expect(r.kitchen).toMatch(/kitchen job/i);
  expect(r).toMatchObject({ first: false, active: "kitchen", second: true, done: 9, away: false, back: true, then: true, shifts: 1 });
  expect(r.ready).toContain("CR");
  expect(game.errors).toEqual([]);
});

test("with no room left in the save the job is refused before it begins, and a wait running down isn't new progress", async ({ game, page }) => {
  await yard(game);
  const r = await game.eval(() => {
    const keep = lifeExtra, full = Object.assign(Object.create(null), lifeExtra, { later: { pad: "" } });
    full.later.pad = "x".repeat(32768 - JSON.stringify(full).length - 20); lifeExtra = lifeCheck(full);
    careerOpen("boatyard"); const took = careerTake("boatyard"), text = $("yaStatus").textContent, started = careerStart("boatyard"), rec = lifeExtra.careers || null;
    lifeExtra = keep; const same = (cool) => clCanon(lifeComparison({ ...save, careers: { v: 1, active: "boatyard", jobs: { boatyard: { shifts: 2, cool, lastDay: -1 } } } }));
    return { took, text, started, rec, cool: same(80) === same(0), shifts: same(0).includes('"shifts":2') };
  });
  expect(r).toMatchObject({ took: false, started: false, rec: null, cool: true, shifts: true });
  expect(r.text).toMatch(/no room/i);
  expect(game.errors).toEqual([]);
});

test("on a phone held upright: one thumb reaches the three tools, and a held button fixes an amber fault", async ({ game, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await yard(game);
  await game.eval(() => { careerOpen("boatyard"); careerTake("boatyard"); lifeExtra.careers.jobs.boatyard.shifts = 8; save.skills.handiness = 150; careerStart("boatyard"); SHIFT.list[0] = { ...SHIFT.list[0], kind: "hold", tool: 1 }; window.__tick(0.5); });
  const card = await page.locator("#yard .card").boundingBox();
  expect(card.x).toBeGreaterThanOrEqual(0); expect(card.x + card.width).toBeLessThanOrEqual(390); expect(card.y).toBeGreaterThanOrEqual(0); expect(card.y + card.height).toBeLessThanOrEqual(844);
  for (const id of ["ya0", "ya1", "ya2"]) {
    const b = await page.locator("#" + id).boundingBox();
    expect(b.height, id).toBeGreaterThanOrEqual(56); expect(b.width, id).toBeGreaterThanOrEqual(90); expect(b.y, id).toBeGreaterThan(844 * 0.6);
    expect(await page.locator("#" + id).evaluate((e) => e.scrollWidth <= e.clientWidth), id).toBe(true);
  }
  await page.locator("#ya1").hover(); await page.mouse.down();
  await game.eval(() => window.__tick(0.6)); const half = await game.eval(() => [SHIFT.i, SHIFT.miss]);
  await game.eval(() => window.__tick(0.7)); await page.mouse.up();
  expect(half).toEqual([0, 0]);
  expect(await game.eval(() => [SHIFT.i, SHIFT.miss])).toEqual([1, 0]);
  // nothing is highlighted as though it were the answer, and held sideways the whole panel fits
  expect(await page.evaluate(() => /^ya[0-2]$/.test(document.activeElement.id))).toBe(true);   // the tool just held
  await game.eval(() => { window.__fresh(8, 2); });
  expect(await page.evaluate(() => document.activeElement.id)).toBe("yaGame");
  await page.setViewportSize({ width: 844, height: 390 });
  const leave = await page.locator("#yaClose").boundingBox(), whole = await page.locator("#yard .card").evaluate((e) => e.scrollHeight <= e.clientHeight + 1);
  expect(whole).toBe(true); expect(leave.y + leave.height).toBeLessThanOrEqual(390);
  await game.eval(() => { SHIFT.i = 1; });
  // and with the keys: 1 to 3 are the tools, Escape leaves
  await game.eval(() => { SHIFT.gap = 0; SHIFT.list[1] = { ...SHIFT.list[1], kind: "tap", tool: 2 }; });
  await page.keyboard.press("3"); expect(await game.eval(() => [SHIFT.i, SHIFT.miss])).toEqual([2, 0]);
  await page.keyboard.press("Escape"); expect(await game.eval(() => SHIFT.on || SHIFT.panel)).toBe(false);
  expect(game.errors).toEqual([]);
});
