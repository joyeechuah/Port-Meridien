// Life 2 step 2 (docs/LIFE_2_PLAN.md): the bathroom and fitness pieces, behind window.__life2Pieces. Always known to the
// catalogue, so a save keeps them whatever the switches say; sold and used only when switched on (the bathroom needs
// Hygiene's switch too).
const { test, expect } = require("./support/game");

const on = (page, pieces = true, hygiene = true) =>
  page.addInitScript(([p, h]) => { window.__life2Pieces = p; window.__life2Hygiene = h; }, [pieces, hygiene]);
const BATH = ["shower", "tub", "washbasin", "toilet", "towels"];
const FITNESS = ["treadmill", "bike", "weights", "dumbbells", "yoga-mat"];
const home = (...ids) => ({ v: 1, wall: "plaster", floor: "oak", items: ids.map((id, i) => ({ id, x: 5 + i * 5, z: 6, r: 0 })) });
const start = (...ids) => ({ v: 2, cr: 50000, owned: ["golf"], home: home(...ids) });
const needs = (game, n) => game.eval((n) => { Object.assign(NEEDS, { energy: 80, hunger: 80, fun: 50, social: 60 }, n); restSync(); }, n);
const body = (game) => game.eval(() => ({
  energy: Math.round(NEEDS.energy), hunger: Math.round(NEEDS.hunger), fun: Math.round(NEEDS.fun),
  hygiene: Math.round(NEEDS.hygiene), xp: save.skills.fitness,
}));

test("off: not sold or used, but pieces already in a save are kept, moved and sold like any other", async ({ game, page }) => {
  await game.open({ save: start("shower", "treadmill") });
  expect(await game.eval((ids) => ids.map((id) => homePlace(id, 30, 6)), [...BATH, ...FITNESS])).toEqual(Array(10).fill(false));
  await expect(page.locator("#gWash")).toBeHidden();
  await expect(page.locator("#gWorkout")).toBeHidden();
  expect(await game.eval(() => [homeBodyUse("shower"), homeBodyUse("treadmill")])).toEqual([false, false]);
  await game.eval(() => { homeMove(1, 20, 6); persist(); });
  await game.reload();
  const placed = () => game.eval(() => save.home.items.map((p) => [p.id, p.x]));
  expect(await placed()).toEqual([["shower", 5], ["treadmill", 20]]);
  expect(await game.eval(() => JSON.parse(localStorage.getItem(SAVE_KEY)).home.items.length)).toBe(2);
  const cr = await game.eval(() => save.cr);
  expect(await game.eval(() => { homeSell(0); return save.cr; })).toBe(cr + 1350);
  await page.locator("#gDesign").click();
  await expect(page.locator("#hdg_decor")).toBeVisible();
  await expect(page.locator("#hdg_bath")).toHaveCount(0);
  await expect(page.locator("#hdg_fitness")).toHaveCount(0);
  expect(game.errors).toEqual([]);
});

test("on: both tabs sell their five pieces, and say what each does", async ({ game, page }) => {
  await on(page);
  await game.open({ save: start() });
  await page.locator("#gDesign").click();
  await page.locator("#hdg_bath").click();
  for (const id of BATH) await expect(page.locator(`[data-k="i:${id}"]`)).toBeVisible();
  await expect(page.locator('[data-k="i:shower"] em')).toHaveText("WASH at home");
  await expect(page.locator('[data-k="i:washbasin"] em')).toHaveText("FRESHEN UP to 75");
  await expect(page.locator('[data-k="i:toilet"] em')).toHaveText("Comfort +2");
  await page.locator('[data-k="i:shower"]').click();
  await page.locator("#hdBuy").click();
  expect(await game.eval(() => [save.cr, save.home.items.map((p) => p.id)])).toEqual([48200, ["shower"]]);
  await page.locator("#hdg_fitness").click();
  for (const id of FITNESS) await expect(page.locator(`[data-k="i:${id}"]`)).toBeVisible();
  await expect(page.locator('[data-k="i:weights"] em')).toHaveText("WORK OUT · Fitness +12");
  expect(game.errors).toEqual([]);
});

test("fitness without Hygiene: the bathroom isn't sold, and a workout costs no Hygiene", async ({ game, page }) => {
  await on(page, true, false);
  await game.open({ save: start("treadmill", "shower") });
  expect(await game.eval(() => [homePlace("tub", 30, 6), homePlace("bike", 35, 6)])).toEqual([false, true]);
  await expect(page.locator("#gWash")).toBeHidden();
  await needs(game, {});
  expect(await game.eval(() => homeBodyUse("treadmill"))).toBe(true);
  expect((await body(game)).hygiene).toBe(80);
  await game.eval(() => persist());
  expect(await game.eval(() => JSON.parse(localStorage.getItem(SAVE_KEY)).needs)).not.toHaveProperty("hygiene");
  expect(game.errors).toEqual([]);
});

test("washing: a rest to 50, the basin to 75, a shower or bath all the way, and never downwards", async ({ game, page }) => {
  await on(page);
  await game.open({ save: start("washbasin") });
  await needs(game, { hygiene: 20, energy: 60 });
  expect(await game.eval(() => needsRest())).toBe(true);
  expect((await body(game)).hygiene).toBe(50);
  await expect(page.locator("#gWash")).toHaveText("WASH · HYGIENE 50");
  await page.locator("#gWash").click();
  expect((await body(game)).hygiene).toBe(75);
  await expect(page.locator("#gWash")).toBeDisabled();
  await expect(page.locator("#gWash")).toHaveAttribute("aria-label", "A shower would do more");
  // a shower in the room as well: the button takes the better of the two
  await game.eval(() => homePlace("shower", 20, 6));
  await expect(page.locator("#gWash")).toBeEnabled();
  await page.locator("#gWash").click();
  expect((await body(game)).hygiene).toBe(100);
  await expect(page.locator("#gWash")).toHaveAttribute("aria-label", "Already clean");
  expect(await game.eval(() => homeBodyUse("washbasin"))).toBe(false);
  // resting when cleaner than a rest would leave you takes nothing away
  await game.eval(() => { NEEDS.hygiene = 90; NEEDS.energy = 40; NS.t += 60; needsRest(); });
  expect((await body(game)).hygiene).toBe(90);
  // it's the save's: kept over a reload
  await game.eval(() => persist());
  await game.reload();
  expect((await body(game)).hygiene).toBe(90);
  expect(game.errors).toEqual([]);
});

test("a workout gives Fitness for energy, hunger and Hygiene, once a minute, and not when tired", async ({ game, page }) => {
  await on(page);
  await game.open({ save: start("yoga-mat", "weights") });
  await needs(game, { energy: 60, hygiene: 90 });
  const was = await body(game);
  // the button takes the piece that trains you most
  await page.locator("#gWorkout").click();
  let now = await body(game);
  expect(now).toMatchObject({ energy: was.energy - 18, hunger: was.hunger - 6, hygiene: was.hygiene - 12, fun: was.fun });
  expect(now.xp).toBeGreaterThan(was.xp);
  await expect(page.locator("#gWorkout")).toBeDisabled();
  await expect(page.locator("#gWorkout")).toHaveAttribute("aria-label", "Catch your breath first");
  expect(await game.eval(() => homeBodyUse("yoga-mat"))).toBe(false);
  // a minute on, with too little energy for the weights: it offers the mat instead, which is a little fun too
  await needs(game, { energy: 10, fun: 50 });
  await game.eval(() => { NS.t += 60; restSync(); });
  await expect(page.locator("#gWorkout")).toBeEnabled();
  await page.locator("#gWorkout").click();
  now = await body(game);
  expect(now).toMatchObject({ energy: 4, fun: 55 });
  await game.eval(() => { NS.t += 60; restSync(); });
  await expect(page.locator("#gWorkout")).toHaveAttribute("aria-label", "Too tired to work out");
  expect(game.errors).toEqual([]);
});

test("on foot: walk up to a piece for its own action", async ({ game, page }) => {
  await on(page);
  await game.open({ save: start("shower", "bike", "toilet") });
  await game.driveOut();
  await game.eval(() => { P.vx = P.vz = 0; P.thr = 0; driveUpdate(1 / 60); });
  await game.key("f");
  await game.eval(() => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    // stand half a metre in front of a piece, in the room upstairs
    window.__near = (i) => {
      const it = save.home.items[i], p = gW(HOME_ORIGIN.x + (it.x + .5) * HOME_CELL, HOME_ORIGIN.z + (it.z - 1) * HOME_CELL);
      Object.assign(FOOT, { x: p.x, z: p.z, y: gY + 5.25, h: Math.PI, cy: Math.PI, v: 0 }); driveUpdate(1 / 60);
      return document.getElementById("prompt").classList.contains("hide") ? null : document.getElementById("promptTxt").textContent;
    };
  });
  await needs(game, { hygiene: 30, energy: 80 });
  expect(await game.eval(() => __near(0))).toBe("Shower · hygiene 30");
  await game.key("e");
  expect((await body(game)).hygiene).toBe(100);
  expect(await game.eval(() => __near(0))).toBe("Already clean");
  expect(await game.eval(() => __near(1))).toBe("Ride · energy 80");
  await game.key("e");
  expect((await body(game)).energy).toBe(67);
  // with the police after you, it says why it won't
  expect(await game.eval(() => { WANTED.lvl = 1; NEEDS.hygiene = 30; const t = __near(0); WANTED.lvl = 0; return t; })).toBe("Lose the police first");
  // a toilet has nothing to do: only the room's own prompt
  expect(await game.eval(() => __near(2))).toBe("Garage · your cars and your home");
  expect(game.errors).toEqual([]);
});
