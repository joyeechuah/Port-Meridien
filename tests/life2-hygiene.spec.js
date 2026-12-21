// Life 2 step 1 (docs/LIFE_2_PLAN.md): Hygiene, the fifth need. It stays off (window.__life2Hygiene) until the cloud's
// Life 2 guard is live. Off, nothing changes. On, it falls 3 an hour, a rest at home washes, below 25 company lifts
// Social half as much, above 80 with every need good the mood is Fresh, and it reaches the save only through the
// Life 2 extension record, once it has moved off the starting 80.
const { test, expect, SAVE_KEY } = require("./support/game");

const on = (page) => page.addInitScript(() => { window.__life2Hygiene = true; });
const disk = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), SAVE_KEY);
const mirror = (page) => page.evaluate(() => localStorage.getItem("port-meridien-life2:guest"));
const load = (game, n) => game.eval((n) => __T.needsLoad(Object.assign({ v: 1 }, __T.NEEDS_START, n)), n);

test("off: no Hygiene row, mood or Social cost, and nothing new in the save", async ({ game, page }) => {
  await game.open();
  expect(await game.eval(() => [__T.LIFE2_HYGIENE, __T.NEED_ORDER.join(","), !!document.getElementById("nd_hygiene")]))
    .toEqual([false, "energy,hunger,fun,social", false]);
  await load(game, { social: 10, hygiene: 5 });
  expect(await game.eval(() => [__T.needsMood(), __T.needsAdd("social", 8)])).toEqual(["Lonely", 8]);
  await game.eval(() => { __T.needsCommit(); __T.persist(); });
  const s = await disk(page);
  expect(s.needs).not.toHaveProperty("hygiene");
  expect(s).not.toHaveProperty("lifeReceipt");
  expect(await mirror(page)).toBe(null);
  expect(await game.eval(() => __T.lifeExtra)).toBe(null);
  expect(game.errors).toEqual([]);
});

test("on: starts at 80 off the disk, falls 3 an hour, then saves through the Life 2 record and survives a reload", async ({ game, page }) => {
  await on(page);
  await game.open();
  expect(await game.eval(() => [__T.NEED_ORDER.join(","), Math.round(__T.NEEDS.hygiene), !!document.getElementById("nd_hygiene")]))
    .toEqual(["energy,hunger,fun,social,hygiene", 80, true]);
  // the starting value never reaches the disk: a save that never changed it keeps its bytes
  await game.eval(() => { __T.needsCommit(); __T.persist(); });
  let s = await disk(page);
  expect(s.needs).not.toHaveProperty("hygiene");
  expect(s).not.toHaveProperty("lifeReceipt");
  expect(await mirror(page)).toBe(null);
  await game.driveOut();
  // 300 s of play is 10 game hours: 30 points
  await game.eval(() => __T.needsTick(300));
  expect(await game.eval(() => Math.round(__T.NEEDS.hygiene))).toBe(50);
  await game.eval(() => { __T.needsCommit(); __T.persist(); });
  s = await disk(page);
  expect(s.needs.hygiene).toBe(50);
  expect(s.lifeReceipt?.owner).toBe("guest");
  expect(await mirror(page)).not.toBe(null);
  expect(await game.eval(() => __T.lifeExtra?.needs?.hygiene)).toBe(50);
  await game.reload();
  expect(await game.eval(() => [Math.round(__T.NEEDS.hygiene), __T.lifeExtra?.needs?.hygiene, __T.SAVE.ok])).toEqual([50, 50, true]);
  // once on the disk it stays there, even back at 80, so a guarded cloud copy keeps its proof
  await load(game, { hygiene: 80 });
  await game.eval(() => { __T.needsCommit(); __T.persist(); });
  expect((await disk(page)).needs.hygiene).toBe(80);
  expect(game.errors).toEqual([]);
});

test("on: a rest at home washes, even with full energy, and the button says so", async ({ game, page }) => {
  await on(page);
  await game.open();
  await load(game, { energy: 100, hygiene: 40 });
  await game.eval(() => __T.restSync());
  await expect(page.locator("#gRest")).toBeEnabled();
  expect(await game.eval(() => [__T.needsRest(), Math.round(__T.NEEDS.hygiene), Math.round(__T.NEEDS.energy)])).toEqual([true, 100, 100]);
  await game.eval(() => __T.restSync());
  await expect(page.locator("#gRest")).toBeDisabled();
  expect(game.errors).toEqual([]);
});

test("on: grubby below 25 halves Social from company; Fresh above 80 grows skills like Content", async ({ game, page }) => {
  await on(page);
  await game.open();
  await load(game, { energy: 90, hunger: 90, fun: 90, social: 50, hygiene: 20 });
  expect(await game.eval(() => [__T.needsMood(), __T.needsAdd("social", 8)])).toEqual(["Grubby", 4]);
  await load(game, { social: 10, hygiene: 30 });
  expect(await game.eval(() => __T.needsAdd("social", 8))).toBe(8);
  await load(game, { energy: 90, hunger: 90, fun: 90, social: 90, hygiene: 90 });
  expect(await game.eval(() => [__T.needsMood(), __T.moodPercent("Fresh", "driving"), __T.moodEffect("Fresh")]))
    .toEqual(["Fresh", 115, "Skills grow 15% faster"]);
  await load(game, { energy: 90, hunger: 90, fun: 90, social: 90, hygiene: 80 });
  expect(await game.eval(() => __T.needsMood())).toBe("Content");
  expect(game.errors).toEqual([]);
});

test("the cloud's needs key keeps its old form until hygiene moves off 80", async ({ game, page }) => {
  await on(page);
  await game.open();
  const key = (needs) => game.eval((needs) => __T.needsKey({ needs, homeWait: {} }), needs);
  const base = { v: 1, energy: 80, hunger: 75, fun: 65, social: 65 };
  expect(await key(base)).toBe("80,75,65,65");
  expect(await key({ ...base, hygiene: 80 })).toBe("80,75,65,65");
  expect(await key({ ...base, hygiene: 50 })).toBe("80,75,65,65/hy50");
  expect(await key({ ...base, hygiene: "x" })).toBe("80,75,65,65");
  expect(game.errors).toEqual([]);
});
