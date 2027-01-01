// New furniture carries a marker (home.kit, js/home.js). A build that doesn't know a piece used to drop it, and its next
// backup wiped it from the account with no refund (Codex's test on #267). With the marker the whole home is a Life 2 record
// (js/core.js), which builds since 18 Dec 2026 keep and lock. The owner chose this on 2 Jan 2027, with a wait of some weeks
// between the version that knows the marker going live and the first new piece going on sale.
const { test, expect, SAVE_KEY } = require("./support/game");

// what every build before the marker can already show
const FIRST = ["single", "double", "daybed", "canopy", "stool", "armchair", "sofa", "bench", "side", "coffee", "dining", "desk", "fridge", "icebox",
  "counter", "pantry", "tv", "computer", "records", "books", "palm", "lamp", "vase", "screen", "postcard-board"];
const sell = (page) => page.addInitScript(() => { window.__life2Pieces = window.__life2Hygiene = true; });
const rooms = (page) => page.addInitScript(() => { window.__life2Rooms = true; });
const home = (items, more) => ({ v: 1, wall: "plaster", floor: "oak", items, ...more });
const piece = (id, x = 5) => ({ id, x, z: 6, r: 0 });
const disk = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE_KEY);
const mirror = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("port-meridien-life2:guest"))?.committed?.extra || null);

test("every piece a build before the marker can't show needs it, and none of the others", async ({ game }) => {
  await game.open();
  expect(await game.eval(() => HOME_ITEMS.filter((i) => !homeMarked({ items: [{ id: i.id }] }).kit).map((i) => i.id))).toEqual(FIRST);
});

test("the first new piece marks the home; ordinary furniture doesn't, and keeps its bytes", async ({ game, page }) => {
  await sell(page);
  await game.open({ save: { v: 3, cr: 50000, owned: ["golf"] } });
  expect(await game.eval(() => homePlace("sofa", 20, 6))).toBe(true);
  let s = await disk(page);
  expect(s.home).toEqual(home([piece("sofa", 20)]));
  expect(s).not.toHaveProperty("lifeReceipt");
  expect(await mirror(page)).toBe(null);
  expect(await game.eval(() => homePlace("shower", 5, 6))).toBe(true);
  s = await disk(page);
  expect(s.home).toEqual(home([piece("sofa", 20), piece("shower")], { kit: 1 }));
  expect(s.lifeReceipt?.owner).toBe("guest");
  expect((await mirror(page)).home).toEqual(s.home);
  await game.reload();
  expect(await game.eval(() => [homeLocked(), save.home.items.length, SAVE.ok])).toEqual([false, 2, true]);
  expect(game.errors).toEqual([]);
});

test("the marker stays when the last new piece is sold, and the home goes on working", async ({ game, page }) => {
  await sell(page);
  await game.open({ save: { v: 3, cr: 50000, owned: ["golf"] } });
  await game.eval(() => { homePlace("bike", 5, 6); homeSell(0); });
  expect((await disk(page)).home).toEqual(home([], { kit: 1 }));
  await game.reload();
  expect(await game.eval(() => [homeLocked(), homePlace("sofa", 20, 6), SAVE.ok])).toEqual([false, true, true]);
  expect((await disk(page)).home).toEqual(home([piece("sofa", 20)], { kit: 1 }));
  expect(game.errors).toEqual([]);
});

// the version that goes live first: it knows the marker, and sells nothing new
test("with nothing new on sale, a marked home opens, and can be changed like any other", async ({ game, page }) => {
  await game.open({ save: { v: 3, cr: 50000, owned: ["golf"], home: home([piece("shower"), piece("treadmill", 12)], { kit: 1 }) } });
  expect(await game.eval(() => [homeLocked(), save.home.items.map((p) => p.id), homePlace("tub", 30, 6), homePlace("sofa", 22, 12), homeMove(1, 16, 6), homeSell(0), save.cr]))
    .toEqual([false, ["shower", "treadmill"], false, true, true, true, 50000 - (await game.eval(() => homeById.get("sofa").price)) + 1350]);
  await game.reload();
  expect(await game.eval(() => [homeLocked(), save.home.items.map((p) => [p.id, p.x])])).toEqual([false, [["treadmill", 16], ["sofa", 22]]]);
  expect((await disk(page)).home.kit).toBe(1);
  expect(game.errors).toEqual([]);
});

for (const [name, was] of [["a piece this version doesn't know", home([piece("easel"), piece("sofa", 20)], { kit: 1 })], ["a later marker", home([piece("sofa", 20)], { kit: 2 })]])
  test(`a home with ${name} is locked and kept, whatever else is played`, async ({ game, page }) => {
    await game.open({ save: { v: 3, cr: 50000, owned: ["golf"], home: was } });
    expect(await game.eval(() => { const r = [homeLocked(), homePlace("lamp", 30, 6)]; save.cr += 100; persist(); return [...r, SAVE.ok]; })).toEqual([true, false, true]);
    const s = await disk(page);
    expect([s.cr, s.home]).toEqual([50100, was]);
    await game.reload();
    expect(await game.eval(() => { save.cr += 1; persist(); return homeLocked(); })).toBe(true);
    expect((await disk(page)).home).toEqual(was);
    expect(game.errors).toEqual([]);
  });

test("the marker alone is no progress to choose between; a new piece is", async ({ game }) => {
  await game.open();
  const r = await game.eval(([plain, marked, more, later]) => {
    const p = (h) => clCanon(clProg({ v: 3, cr: 5, owned: ["golf"], home: h }));
    return [p(plain) === p(marked), p(marked) === p(more), p(marked) === p(later), p({ v: 1, wall: "plaster", floor: "oak", items: [] }) === p({ v: 1, wall: "plaster", floor: "oak", items: [], kit: 1 })];
  }, [home([piece("sofa")]), home([piece("sofa")], { kit: 1 }), home([piece("sofa"), piece("shower", 20)], { kit: 1 }), home([piece("sofa")], { kit: 2 })]);
  expect(r).toEqual([true, false, false, true]);
});

// ---- the account ----
const FAKE_CLOUD = () => {
  const K = "__fakeCloud", st = () => JSON.parse(localStorage.getItem(K) || "null") || { docs: {}, user: null }, keep = (s) => localStorage.setItem(K, JSON.stringify(s));
  window.__cloudGap = 0;
  window.__cloudAdapter = {
    init: () => Promise.resolve(st().user),
    signIn() { const s = st(); s.user = { uid: "u1", name: "Jo", email: "jo@example.com" }; keep(s); return Promise.resolve(s.user); },
    signOut() { const s = st(); s.user = null; keep(s); return Promise.resolve(); },
    get: (uid) => Promise.resolve(st().docs[uid] || null),
    put(uid, data, rev) {
      const s = st(), cur = s.docs[uid] || null;
      if ((cur?.rev || 0) !== rev) return Promise.resolve({ ok: false, doc: cur });
      s.docs[uid] = { ...data, rev: rev + 1, at: Date.now() }; keep(s);
      return Promise.resolve({ ok: true, rev: rev + 1, doc: s.docs[uid] });
    },
  };
};
const doc = (game) => game.eval(() => JSON.parse(localStorage.getItem("__fakeCloud")).docs.u1);
const synced = (game) => expect.poll(() => game.eval(() => __T.CL.st), { timeout: 20000 }).toBe("synced");
async function signIn(page) {
  const options = page.locator("#gMore");
  if (await options.isVisible() && await options.getAttribute("aria-expanded") !== "true") await options.click();
  await page.locator("#gCloud").click();
  await page.locator("#clIn").click();
}
// an account whose save another device made
const account = (page, save) => page.addInitScript((save) => {
  if (!localStorage.getItem("__fakeCloud")) localStorage.setItem("__fakeCloud", JSON.stringify({ user: null, docs: { u1: { save: JSON.stringify(save), rev: 4, at: Date.now() - 3600000, life2Guard: 1, life2WriterRev: 4 } } }));
}, save);

// the trap that Hygiene and the walls each had: the account takes only a save with the fields it has, so a device without
// the marker could never back up again
for (const [name, mine, theirs, on] of [
  ["has no Life 2 home", home([piece("sofa", 20)]), home([piece("shower")], { kit: 1 }), false],
  ["has walls and no marker", home([piece("sofa", 20)], { walls: [] }), home([piece("shower")], { kit: 1 }), true],
  ["has the marker and no walls", home([piece("bike", 20)], { kit: 1 }), home([], { walls: [] }), true],
  ["has neither, and the account both", home([]), home([piece("shower")], { kit: 1, walls: [] }), true],
]) test(`a device that ${name} can still back up once it's chosen`, async ({ game, page }) => {
  if (on) await rooms(page);
  await page.addInitScript(FAKE_CLOUD);
  const base = { v: 3, owned: ["golf"], needs: { v: 1, energy: 80, hunger: 75, fun: 65, social: 65 } };
  await account(page, { ...base, cr: 400000, home: theirs });
  await game.open({ save: { ...base, cr: 300000, home: mine } });
  await signIn(page);
  await page.locator("#cpkKeepDev").click();
  await synced(game);
  const d = await doc(game), up = JSON.parse(d.save);
  expect([up.cr, up.home.items, d.life2Guard, d.life2WriterRev]).toEqual([300000, mine.items, 1, d.rev]);
  for (const k of ["kit", "walls"]) expect(k in up.home, k).toBe(k in theirs || k in mine);
  await game.eval(() => { __T.save.cr += 5; __T.persist(); __T.clSync(); });
  await expect.poll(async () => JSON.parse((await doc(game)).save).cr, { timeout: 20000 }).toBe(300005);
  expect(game.errors).toEqual([]);
});

test("choosing between two saves, you see how much furniture each home has", async ({ game, page }) => {
  await page.addInitScript(FAKE_CLOUD);
  await account(page, { v: 3, cr: 400000, owned: ["golf"], home: home([piece("shower"), piece("sofa", 20), piece("easel", 30)], { kit: 1 }) });
  await game.open({ save: { v: 3, cr: 300000, owned: ["golf"], home: home([piece("sofa", 20)]) } });
  await signIn(page);
  // beside the cars, so the choice is no taller than it was: on a phone held sideways its buttons are low as it is
  await expect(page.locator("#cpkDev li").nth(1)).toHaveText("1 car · 1 piece of furniture");
  await expect(page.locator("#cpkAcc li").nth(1)).toHaveText("1 car · 3 pieces of furniture");
  await page.locator("#cpkLater").click();
  expect(game.errors).toEqual([]);
});

test("a locked home's furniture is counted too, and two empty homes say nothing about it", async ({ game }) => {
  await game.open({ save: { v: 3, cr: 50000, owned: ["golf"], home: home([piece("easel"), piece("sofa", 20)], { kit: 1 }) } });
  const r = await game.eval(() => [clRow(save, 0, { home: { items: [] } }), clRow({ home: { items: [] } }, 0, save), clRow({}, 0, {})]);
  expect(r[0]).toContain("2 pieces of furniture");
  expect(r[1]).toContain("no furniture");
  expect(r[2]).not.toContain("urniture");
});
