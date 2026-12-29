// Life 2 step 4 (docs/LIFE_2_PLAN.md): the day pass and workouts at the Harbour Iron Gym, and the Pumped mood that makes
// you run faster (js/life.js, js/people.js). Released on 29 Dec 2026; window.__life2Gym = false turns it off again, as
// LIFE2_GYM in js/life.js would for everyone. It saves nothing new.
const { test, expect, SAVE_KEY } = require("./support/game");

const hygiene = (page) => page.addInitScript(() => { window.__life2Hygiene = true; });
const MACHINES = ["rack", "bench", "rower", "dumbbells", "bag", "ring"];
// on foot in the gym, with the page's own frames handing the game almost no time: only the test's steps count
async function inside(game, needs = {}) {
  await game.open();
  await game.driveOut();
  await game.eval((needs) => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    P.x = 690; P.z = 60; P.v = P.vx = P.vz = 0; P.y = surfH(690, 60); pc.G.position.set(P.x, P.y, P.z);
    footExit();
    save.cr = 1000; Object.assign(NEEDS, { energy: 90, hunger: 80, fun: 50, social: 60 }, needs);
    window.__stand = (k) => { const s = QUAY.gym.spots[k]; Object.assign(FOOT, { x: s.x, z: s.z, y: QUAY.gym.y, h: 0, cy: 0, v: 0 }); driveUpdate(1 / 60); return footTarget()?.t || ""; };
    window.__press = (k) => { const t = window.__stand(k); footTarget()?.a(); return t; };
    window.__play = (secs) => { for (let i = 0; i < Math.round(secs * 60); i++) driveUpdate(1 / 60); };
    window.__me = () => ({ cr: save.cr, xp: save.skills.fitness, energy: Math.round(NEEDS.energy), hunger: Math.round(NEEDS.hunger), fun: Math.round(NEEDS.fun), hygiene: Math.round(NEEDS.hygiene), mood: needsMood() });
  }, needs);
}

test("switched off: the gym is only a place to look round, and not on the map", async ({ game, page }) => {
  await page.addInitScript(() => { window.__life2Gym = false; });
  await inside(game);
  const r = await game.eval((m) => ({ prompts: ["desk", ...m].map((k) => window.__stand(k)), cr: save.cr, run: footRun() / FOOT_V.run, marks: mapMarkers().filter((x) => x.kind === "gym").length, key: !$("lgGym").classList.contains("hide") }), MACHINES);
  expect(r).toEqual({ prompts: Array(7).fill(""), cr: 1000, run: 1, marks: 0, key: false });
  expect(game.errors).toEqual([]);
});

test("open to everyone: on the map and in its key, a fast trip leaves you near the doors, and the skills list names it", async ({ game }) => {
  await inside(game);
  const r = await game.eval(async () => {
    const m = mapMarkers().filter((x) => x.kind === "gym"), d = QUAY.gym.door, out = { desk: window.__stand("desk"), marks: m.map((x) => x.name), key: !$("lgGym").classList.contains("hide"), text: SKILL_TEXT.fitness[0] };
    out.mark = Math.hypot(m[0].x - d.x, m[0].z - d.z); out.inside = inGym(m[0].x, m[0].z);
    // from across the island, by car (the trip begins after a short fade)
    P.x = -900; P.z = 0; fastTravel(m[0]); for (let i = 0; i < 40 && P.x === -900; i++) await new Promise((ok) => setTimeout(ok, 100));
    out.car = Math.hypot(P.x - d.x, P.z - d.z); return out;
  });
  expect(r.desk).toContain("Buy a day pass");
  expect(r).toMatchObject({ marks: ["Harbour Iron Gym"], key: true, inside: false });
  expect(r.mark).toBeLessThan(6);
  expect(r.car).toBeLessThan(60);
  expect(r.text).toMatch(/gym/i);
  expect(game.errors).toEqual([]);
});

test("the desk sells a day pass once; without one the machines send you there", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    const before = window.__press("rack"), none = { ...window.__me(), busy: gymBusy() };
    save.cr = 59; window.__press("desk"); const poor = save.cr;
    save.cr = 1000;
    // from the way in, a few steps through the door, the desk is the prompt you get
    Object.assign(FOOT, { x: QUAY.gym.door.x + 2.3, z: QUAY.gym.door.z, v: 0 }); driveUpdate(1 / 60);
    const door = footTarget()?.t, offer = window.__press("desk"), paid = save.cr, again = window.__press("desk");
    return { before, none, poor, offer, paid, again, twice: save.cr, door, rack: window.__stand("rack") };
  });
  expect(r.before).toContain("day pass");
  expect(r.none).toMatchObject({ cr: 1000, xp: 0, busy: false });
  expect(r.poor).toBe(59);
  expect(r.offer).toContain("60 CR");
  expect(r.paid).toBe(940);
  expect(r.again).toContain("12 min left");
  expect(r.twice).toBe(940);
  expect(r.door).toContain("day pass");
  expect(r.rack).toContain("Squat");
  expect(game.errors).toEqual([]);
});

test("every machine trains you for its cost, once a minute, and leaving early costs nothing", async ({ game, page }) => {
  await hygiene(page);
  await inside(game);
  const r = await game.eval((machines) => {
    const out = {}; window.__press("desk");
    for (const k of machines) {
      Object.assign(NEEDS, { energy: 90, hunger: 80, fun: 50, social: 60, hygiene: 80 }); save.skills.fitness = 0; skillCarry.fitness = 0; FEEL.id = null;
      const text = window.__press(k), start = window.__me(), at = QUAY.gym.spots[k];
      window.__play(3); const half = { ...window.__me(), busy: gymBusy(), off: Math.hypot(FOOT.x - at.x, FOOT.z - at.z) };
      window.__play(3.5); const done = { ...window.__me(), busy: gymBusy() };
      out[k] = { text, start, half, done, wait: window.__stand(k), set: GYM_SETS[k] };
      NS.t += 61;
    }
    // walking off half way through
    Object.assign(NEEDS, { energy: 90 }); save.skills.fitness = 0; window.__press("bag"); window.__play(2);
    const x0 = FOOT.x, z0 = FOOT.z; keys.w = true; window.__play(1); keys.w = false;
    out.left = { busy: gymBusy(), xp: save.skills.fitness, energy: Math.round(NEEDS.energy), moved: Math.hypot(FOOT.x - x0, FOOT.z - z0), text: window.__stand("bag") };
    return out;
  }, MACHINES);
  for (const k of MACHINES) {
    const m = r[k], cost = (n) => m.start[n] - m.done[n];
    expect(m.half, k).toMatchObject({ xp: 0, energy: 90, busy: true });
    expect(m.half.off, k).toBeLessThan(0.05);
    expect(m.done.busy, k).toBe(false);
    expect(m.done.xp, k).toBe(m.set.xp);
    expect(Math.abs(cost("energy") - m.set.energy), k).toBeLessThanOrEqual(1);
    expect(Math.abs(cost("hunger") - 6), k).toBeLessThanOrEqual(1);
    expect(Math.abs(cost("hygiene") - 12), k).toBeLessThanOrEqual(1);
    expect(Math.abs(-cost("fun") - (m.set.fun || 0)), k).toBeLessThanOrEqual(1);
    expect(m.done.mood, k).toBe("Pumped");
    expect(m.wait, k).toContain("Catch your breath");
    expect(m.text, k).toContain("Fitness +" + m.set.xp);
  }
  expect(r.left).toMatchObject({ busy: false, xp: 0, energy: 90 });
  expect(r.left.moved).toBeGreaterThan(0.5);
  expect(r.left.text).toContain("Fitness +");
  expect(game.errors).toEqual([]);
});

test("too tired, wanted or hurt: no workout, and one under way stops without its cost", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    window.__press("desk");
    NEEDS.energy = 15; const tired = window.__press("rack"), tiredBusy = gymBusy(); NEEDS.energy = 90;
    WANTED.lvl = 1; const wanted = window.__press("rack"), wantedBusy = gymBusy(); WANTED.lvl = 0;
    window.__press("rack"); window.__play(1); const hp = HEALTH.hp; HEALTH.hp -= 10; window.__play(0.1); const hurt = gymBusy(); HEALTH.hp = hp;
    window.__press("rack"); window.__play(1); WANTED.lvl = 1; window.__play(0.1); const chased = gymBusy(); WANTED.lvl = 0;
    return { tired, tiredBusy, wanted, wantedBusy, hurt, chased, xp: save.skills.fitness, energy: Math.round(NEEDS.energy) };
  });
  expect(r).toMatchObject({ tiredBusy: false, wantedBusy: false, hurt: false, chased: false, xp: 0, energy: 90 });
  expect(r.tired).toContain("Too tired");
  expect(r.wanted).toContain("Lose the police");
  expect(game.errors).toEqual([]);
});

test("Pumped: you run a fifth faster for five minutes, unless a low need or the police come first", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    // how far three seconds of running takes you, along the open pavement outside
    const run = () => { Object.assign(FOOT, { x: 690, z: 64, y: footGround(690, 64), h: 0, cy: 0, v: 0 }); keys.w = keys.shift = true; window.__play(1); const z = FOOT.z; window.__play(2); keys.w = keys.shift = false; return FOOT.z - z; };
    const plain = run(); window.__press("desk"); window.__press("rack"); window.__play(6.5);
    const pumped = run(), mood = needsMood(), words = moodEffect("Pumped"), skill = ["driving", "fitness", "cooking"].map((k) => moodPercent("Pumped", k));
    NEEDS.energy = 20; const tired = footRun() / FOOT_V.run; NEEDS.energy = 80; needsMood();
    WANTED.lvl = 1; const chased = footRun() / FOOT_V.run; WANTED.lvl = 0; const back = footRun() / FOOT_V.run;
    NS.t += 300; const over = footRun() / FOOT_V.run;
    return { plain, pumped, mood, words, skill, tired, chased, back, over };
  });
  expect(r.pumped / r.plain).toBeCloseTo(1.2, 1);
  expect(r).toMatchObject({ mood: "Pumped", skill: [100, 100, 100], tired: 1, chased: 1, back: 1.2, over: 1 });
  expect(r.words).toContain("20% faster");
  expect(game.errors).toEqual([]);
});

test("the pass lasts a day of play, and neither it nor a workout adds anything new to the save", async ({ game, page }) => {
  await inside(game);
  const shape = (o) => Object.keys(o).sort().flatMap((k) => (o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) ? [k, ...shape(o[k]).map((s) => k + "." + s)] : [k]));
  const disk = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE_KEY);
  await game.eval(() => persist());
  const before = shape(await disk());
  const r = await game.eval(() => {
    window.__press("desk"); window.__press("rack"); window.__play(6.5); persist();
    const has = window.__stand("desk"); NS.t += 720;
    return { has, gone: window.__stand("desk"), rack: window.__stand("rack") };
  });
  expect(shape(await disk())).toEqual(before);
  expect(r.has).toContain("min left");
  expect(r.gone).toContain("60 CR");
  expect(r.rack).toContain("day pass");
  expect(game.errors).toEqual([]);
});

test("on a phone held upright every prompt in the gym fits the screen", async ({ game, page }) => {
  await hygiene(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await inside(game);
  const fits = async (k, what) => {
    await game.eval((k) => { window.__stand(k); footPrompt(); }, k);
    const b = await page.locator("#prompt").boundingBox();
    expect(b.x, what).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, what).toBeLessThanOrEqual(390);
    expect(b.height, what).toBeLessThan(90);
  };
  for (const k of ["desk", "rack"]) await fits(k, k + " without a pass");
  await game.eval(() => window.__press("desk"));
  for (const k of ["desk", ...MACHINES]) await fits(k, k);
  expect(game.errors).toEqual([]);
});

test("lying down on the bench, you see trousers at the waist, not the underside of the belt", async ({ game }) => {
  await inside(game);
  const r = await game.eval(() => {
    // the Classic figure standing, looked at straight up from between its knees, and from a little to each side
    const G = FOOT.m.G; G.updateMatrixWorld(true); let cloth = null; FOOT.m.legs[0].traverse((o) => { if (o.isMesh && !cloth) cloth = o.material; });
    return [-0.09, 0, 0.09].map((x) => {
      const at = G.localToWorld(new THREE.Vector3(x, 0.89, 0.06)), up = new THREE.Vector3(0, 1, 0).transformDirection(G.matrixWorld);
      const hit = new THREE.Raycaster(at, up).intersectObjects(G.children.filter((o) => o.isMesh), false)[0]; return !!hit && hit.object.material === cloth;
    });
  });
  expect(r).toEqual([true, true, true]);
  expect(game.errors).toEqual([]);
});

test("on a phone held sideways the map's key shows all of its lines at once, whatever font the phone has", async ({ game, page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await game.open();
  await game.driveOut();
  await game.key("m");
  await expect(page.locator("#lgGym")).toBeVisible();
  // as it is, then with wide letters, which wrap more of its lines; the jobs line, still switched off, has to fit too
  for (const font of ["", 'Verdana,"DejaVu Sans",sans-serif']) {
    const over = await page.locator("#mapSide").evaluate((e, f) => {
      if (f) document.documentElement.style.setProperty("--f-body", f);
      document.getElementById("lgJobs").classList.remove("hide"); return e.scrollHeight - e.clientHeight;
    }, font);
    expect(over, font || "the game's own font").toBeLessThanOrEqual(0);
  }
  expect(game.errors).toEqual([]);
});
