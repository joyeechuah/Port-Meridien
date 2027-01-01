// Life 2 step 1 (docs/LIFE_2_PLAN.md): Hygiene, the fifth need, released. It falls 3 an hour, a rest or a night's sleep at
// home washes, below 25 company lifts Social half as much, above 80 with every need good the mood is Fresh, and it
// reaches the save only through the Life 2 extension record, once it has moved off the starting 80. Switched off
// (window.__life2Hygiene=false), nothing of it shows and a save that has it keeps it.
const { test, expect, SAVE_KEY } = require("./support/game");

const off = (page) => page.addInitScript(() => { window.__life2Hygiene = false; });
const disk = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), SAVE_KEY);
const mirror = (page) => page.evaluate(() => localStorage.getItem("port-meridien-life2:guest"));
const load = (game, n) => game.eval((n) => __T.needsLoad(Object.assign({ v: 1 }, __T.NEEDS_START, n)), n);

test("switched off: no Hygiene row, mood or Social cost, and nothing new in the save", async ({ game, page }) => {
  await off(page);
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

test("starts at 80 off the disk, falls 3 an hour, then saves through the Life 2 record and survives a reload", async ({ game, page }) => {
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

test("a rest at home washes, even with full energy, and the button says so", async ({ game, page }) => {
  await game.open();
  await load(game, { energy: 100, hygiene: 40 });
  await game.eval(() => __T.restSync());
  await expect(page.locator("#gRest")).toBeEnabled();
  expect(await game.eval(() => [__T.needsRest(), Math.round(__T.NEEDS.hygiene), Math.round(__T.NEEDS.energy)])).toEqual([true, 100, 100]);
  await game.eval(() => __T.restSync());
  await expect(page.locator("#gRest")).toBeDisabled();
  expect(game.errors).toEqual([]);
});

test("grubby below 25 halves Social from company; Fresh above 80 grows skills like Content", async ({ game, page }) => {
  await game.open();
  await load(game, { energy: 90, hunger: 90, fun: 90, social: 50, hygiene: 20 });
  expect(await game.eval(() => [__T.needsMood(), __T.needsAdd("social", 8)])).toEqual(["Grubby", 4]);
  // and skills grow more slowly, as with any other low need, which the Needs screen says
  expect(await game.eval(() => [__T.moodPercent("Grubby", "fitness"), __T.moodEffect("Grubby")])).toEqual([85, "Skills grow 15% slower"]);
  await load(game, { social: 10, hygiene: 30 });
  expect(await game.eval(() => __T.needsAdd("social", 8))).toBe(8);
  await load(game, { energy: 90, hunger: 90, fun: 90, social: 90, hygiene: 90 });
  expect(await game.eval(() => [__T.needsMood(), __T.moodPercent("Fresh", "driving"), __T.moodEffect("Fresh")]))
    .toEqual(["Fresh", 115, "Skills grow 15% faster"]);
  await load(game, { energy: 90, hunger: 90, fun: 90, social: 90, hygiene: 80 });
  expect(await game.eval(() => __T.needsMood())).toBe("Content");
  expect(game.errors).toEqual([]);
});

test("switched off after it was on, a save keeps the Hygiene it has and goes on saving", async ({ game, page }) => {
  await game.open();
  await load(game, { hygiene: 40 });
  await game.eval(() => { __T.needsCommit(); __T.persist(); });
  await off(page);
  await game.reload();
  expect(await game.eval(() => [__T.LIFE2_HYGIENE, !!document.getElementById("nd_hygiene"), __T.needsMood()])).toEqual([false, false, "Okay"]);
  expect(await game.eval(() => { __T.save.cr += 7; __T.needsCommit(); __T.persist(); return [__T.SAVE.ok, __T.lifeBlocked]; })).toEqual([true, false]);
  expect((await disk(page)).needs.hygiene).toBe(40);
  expect(game.errors).toEqual([]);
});

test("a night's sleep washes as well as a rest does", async ({ game }) => {
  await game.open();
  const r = await game.eval(() => {
    save.home.items = [{ id: "single", x: 2, z: 2, r: 0 }]; save.todMode = 0; save.tod = 22;
    needsLoad({ v: 1, energy: 20, hunger: 80, fun: 60, social: 60, hygiene: 15 });
    const mood = needsMood(), why = sleepReason(), ok = needsSleep();
    return { mood, why, ok, hygiene: Math.round(NEEDS.hygiene), energy: Math.round(NEEDS.energy), after: needsMood() };
  });
  expect(r).toMatchObject({ mood: "Grubby", why: "", ok: true, hygiene: 100, energy: 100 });
  expect(r.after).not.toBe("Grubby");
  expect(game.errors).toEqual([]);
});

test("REST in the garage, and the bed when you walk up to it, name whichever it would help more", async ({ game, page }) => {
  await game.open();
  const look = (n) => game.eval((n) => {
    save.tod = 12; NS.restAt = 0; needsLoad({ v: 1, hunger: 80, fun: 60, social: 60, ...n }); restSync();
    const b = $("gRest"); return [b.textContent, b.disabled, houseUse({ id: "single" }, { effect: "rest" }).t];
  }, n);
  expect(await look({ energy: 30, hygiene: 80 })).toEqual(["REST · ENERGY 30", false, "Rest · energy 30"]);
  expect(await look({ energy: 60, hygiene: 20 })).toEqual(["REST · HYGIENE 20", false, "Rest · hygiene 20"]);
  // full energy used to read "Energy full" on the bed, and REST · ENERGY 100 in the garage, while a rest still washed you
  expect(await look({ energy: 100, hygiene: 40 })).toEqual(["REST · HYGIENE 40", false, "Rest · hygiene 40"]);
  expect(await look({ energy: 100, hygiene: 100 })).toEqual(["ENERGY FULL", true, "Energy full"]);
  await look({ energy: 60, hygiene: 20 });
  await expect(page.locator("#gRest")).toHaveAttribute("aria-label", "Rest: energy +40, and a wash. Energy 60, hygiene 20 of 100");
  expect(game.errors).toEqual([]);
});

test("a tab from before Life 2 saves plays on over a save with Hygiene: what it earned is kept, and saving goes on", async ({ game, page }) => {
  await game.open();
  await game.eval(() => { NEEDS.hygiene = 50; save.cr = 5000; persist(); });
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k)); delete s.lifeReceipt; delete s.needs.hygiene; s.cr += 900; s.gen += 2;
    const old = JSON.stringify(s); addEventListener("pagehide", () => localStorage.setItem(k, old));
  }, SAVE_KEY);
  await game.reload();
  expect(await game.eval(() => { const was = [lifeBlocked, save.cr, Math.round(NEEDS.hygiene)]; save.cr += 7; persist(); return [...was, SAVE.ok]; })).toEqual([false, 5900, 50, true]);
  await expect(page.locator("#gSave")).toBeHidden();
  const s = await disk(page);
  expect([s.cr, s.needs.hygiene]).toEqual([5907, 50]);
  expect(game.errors).toEqual([]);
});

// a fifth bar pushed CLOSE off the bottom of a small phone, upright and sideways
for (const [name, width, height] of [["a small phone", 360, 640], ["a phone held sideways", 844, 390], ["a small phone held sideways", 640, 360], ["the smallest phone", 320, 568]])
  test.describe(name, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true });
    test(`all five needs, the longest suggestion and CLOSE fit at once on ${name}`, async ({ game, page }) => {
      await game.open({ realFonts: true });
      await page.evaluate(() => document.fonts.ready);
      await game.driveOut();
      await load(game, { energy: 60, hunger: 80, fun: 60, social: 60, hygiene: 20 });
      await game.eval(() => pauseOn());
      await page.locator("#pNeeds").tap();
      const r = await game.eval(() => {
        const c = document.querySelector("#needs .card"), b = (e) => e.getBoundingClientRect();
        return { mood: $("ndMood").textContent, over: c.scrollHeight - c.clientHeight, wide: c.scrollWidth - c.clientWidth, close: b($("ndClose")).bottom <= innerHeight, tall: b($("ndClose")).height,
          bars: Math.min(...[...document.querySelectorAll("#ndList .ndb")].map((e) => b(e).width)),
          cut: [...document.querySelectorAll("#ndList .ndl, #ndList em")].filter((e) => e.scrollWidth > e.clientWidth + 1).length };
      });
      expect(r).toMatchObject({ mood: "Grubby", close: true, cut: 0 });
      expect(r.over).toBeLessThanOrEqual(1);
      expect(r.wide).toBeLessThanOrEqual(1);
      expect(r.tall).toBeGreaterThanOrEqual(44);
      expect(r.bars).toBeGreaterThan(55);
      expect(game.errors).toEqual([]);
    });
  });

test("the cloud's needs key keeps its old form until hygiene moves off 80", async ({ game, page }) => {
  await game.open();
  const key = (needs) => game.eval((needs) => __T.needsKey({ needs, homeWait: {} }), needs);
  const base = { v: 1, energy: 80, hunger: 75, fun: 65, social: 65 };
  expect(await key(base)).toBe("80,75,65,65");
  expect(await key({ ...base, hygiene: 80 })).toBe("80,75,65,65");
  expect(await key({ ...base, hygiene: 50 })).toBe("80,75,65,65/hy50");
  expect(await key({ ...base, hygiene: "x" })).toBe("80,75,65,65");
  expect(game.errors).toEqual([]);
});

// ---- Codex's review of #264: sign-in, reconcile and a full extension record ----
// the fake Google account and cloud from tests/cloud.spec.js, kept in this browser's storage
const FAKE_CLOUD = () => {
  const K = "__fakeCloud",
    st = () => JSON.parse(localStorage.getItem(K) || "null") || { docs: {}, user: null, puts: 0, acct: { uid: "u1", name: "Jo", email: "jo@example.com" } },
    keep = (s) => localStorage.setItem(K, JSON.stringify(s));
  window.__cloudGap = 0;
  window.__cloudAdapter = {
    init: () => Promise.resolve(st().user),
    signIn() { const s = st(); s.user = s.acct; keep(s); return Promise.resolve(s.user); },
    signOut() { const s = st(); s.user = null; keep(s); return Promise.resolve(); },
    get: (uid) => Promise.resolve(st().docs[uid] || null),
    put(uid, data, rev) {
      const s = st(), cur = s.docs[uid] || null;
      if (((cur && cur.rev) || 0) !== rev) return Promise.resolve({ ok: false, doc: cur });
      s.docs[uid] = Object.assign({}, data, { rev: rev + 1, at: Date.now() });
      s.puts++; keep(s);
      return Promise.resolve({ ok: true, rev: rev + 1, doc: s.docs[uid] });
    },
  };
};
const cloudDoc = (game) => game.eval(() => (JSON.parse(localStorage.getItem("__fakeCloud") || "null") || { docs: {} }).docs.u1 || null);
const cloudSave = async (game) => { const d = await cloudDoc(game); return d && JSON.parse(d.save); };
const synced = (game) => expect.poll(() => game.eval(() => __T.CL.st), { timeout: 20000 }).toBe("synced");
async function signIn(page, game) {
  const options = page.locator("#gMore");
  if (await options.isVisible() && await options.getAttribute("aria-expanded") !== "true") await options.click();
  await page.locator("#gCloud").click();
  await page.locator("#clIn").click();
  await synced(game);
  await game.eval(() => { if (!document.getElementById("cloud").classList.contains("hide")) document.getElementById("clClose")?.click(); });
}

test("a guest who signs in can change Hygiene straight away: saved, bound to the account, guarded upstream", async ({ game, page }) => {
  await page.addInitScript(FAKE_CLOUD);
  await game.open({ save: { v: 3, cr: 333333, owned: ["golf"] } });
  await signIn(page, game);
  expect(await cloudSave(game)).toMatchObject({ cr: 333333 });
  await load(game, { hygiene: 79 });
  await game.eval(() => { __T.save.cr += 5; __T.persist(); });
  expect(await game.eval(() => [__T.SAVE.ok, __T.lifeDiskOwner, __T.lifeBlocked])).toEqual([true, "u1", false]);
  const s = await disk(page);
  expect([s.cr, s.needs.hygiene, s.lifeReceipt?.owner]).toEqual([333338, 79, "u1"]);
  await game.reload();
  expect(await game.eval(() => [Math.round(__T.NEEDS.hygiene), __T.SAVE.ok, __T.save.cr])).toEqual([79, true, 333338]);
  await synced(game);
  await game.eval(() => __T.clSync());
  await expect.poll(async () => (await cloudSave(game))?.needs?.hygiene, { timeout: 20000 }).toBe(79);
  const d = await cloudDoc(game);
  expect([d.life2Guard, d.life2WriterRev]).toEqual([1, d.rev]);
  expect(game.errors).toEqual([]);
});

// a guest with Hygiene signs in to an account without a save, and the answer to the first backup is held back
async function firstBackupHeld(page, game, refused = false) {
  await page.addInitScript(FAKE_CLOUD);
  await game.open({ save: { v: 3, cr: 223344, owned: ["golf"] } });
  await load(game, { hygiene: 55 });
  await game.eval((refused) => {
    __T.persist();
    const ad = window.__cloudAdapter, put = ad.put;
    ad.put = (...a) => {
      const sent = refused ? null : put(...a);
      ad.put = put;
      return new Promise((resolve, reject) => { window.__answer = () => { sent ? sent.then(resolve) : reject(Object.assign(new Error("denied"), { code: "permission-denied" })); }; });
    };
    clConnect(true);
  }, refused);
  await expect.poll(() => game.eval(() => typeof window.__answer), { timeout: 20000 }).toBe("function");
}
const earn = (game) => game.eval(() => { __T.save.cr += 5; __T.persist(); return [__T.SAVE.ok, __T.lifeBlocked, JSON.parse(localStorage.getItem("port-meridien-v1")).cr]; });
// The account may hold that backup, so the progress is its from then on; the Life 2 data must go with it
for (const refused of [false, true]) test(`signing out before the first backup is ${refused ? "refused" : "confirmed"} leaves this device saving`, async ({ game, page }) => {
  await firstBackupHeld(page, game, refused);
  await game.eval(async () => { clSignOut(); await CL.signingOut; });
  expect(await earn(game)).toEqual([true, false, 223349]);
  await game.eval(async () => { window.__answer(); await new Promise((r) => setTimeout(r, 50)); });
  expect(await earn(game)).toEqual([true, false, 223354]);
  await game.reload();
  expect(await game.eval(() => [__T.save.cr, Math.round(__T.NEEDS.hygiene), CL.user, CL.meta.owner])).toEqual([223354, 55, null, "u1"]);
  expect(await earn(game)).toEqual([true, false, 223359]);
  // another account that signs in here is asked before it gets this progress
  await game.eval(() => { const s = JSON.parse(localStorage.getItem("__fakeCloud")); s.acct = { uid: "u2", name: "Al", email: "al@example.com" }; localStorage.setItem("__fakeCloud", JSON.stringify(s)); clConnect(true); });
  await expect(page.locator("#cloudPick")).toBeVisible();
  expect(game.errors).toEqual([]);
});
test("a browser that won't store whose the progress is after the first backup still saves it, then and after a reload", async ({ game, page }) => {
  await firstBackupHeld(page, game);
  await game.eval(() => {
    const store = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === "port-meridien-cloud") throw new DOMException("full", "QuotaExceededError"); return store.call(this, k, v); };
    window.__answer();
  });
  await synced(game);
  expect(await earn(game)).toEqual([true, false, 223349]);
  await game.reload();
  expect(await game.eval(() => [__T.save.cr, Math.round(__T.NEEDS.hygiene), CL.meta.owner])).toEqual([223349, 55, "u1"]);
  expect(await earn(game)).toEqual([true, false, 223354]);
  expect(game.errors).toEqual([]);
});

// a newer revision of the same account's save, with only some needs changed: a needs merge, never "choose which progress"
async function newerCloud(game, edit, guard = false) {
  await game.eval(([edit, guard]) => {
    const s = JSON.parse(localStorage.getItem("__fakeCloud")), d = s.docs.u1, sv = JSON.parse(d.save);
    new Function("sv", edit)(sv);
    d.save = JSON.stringify(sv); d.rev += 1; d.at = Date.now();
    // a real Life 2 writer adds the guard with its first extension and advances it on every write
    if (guard || "life2WriterRev" in d) { d.life2Guard = 1; d.life2WriterRev = d.rev; }
    localStorage.setItem("__fakeCloud", JSON.stringify(s));
  }, [edit, guard]);
}
for (const [name, start, local, edit, guard, want] of [
  // the first Hygiene to reach this device comes from the cloud: a need to merge, not missing data to restore
  ["a first incoming Hygiene from another device is merged as a need", null, null, "sv.needs.hygiene=42;sv.needs.fun=32", true, { hygiene: 42, fun: 32 }],
  ["Hygiene changed on both devices keeps this device's whole set, without a progress choice", 65, 63, "sv.needs.hygiene=42;sv.needs.fun=32", false, { hygiene: 63 }],
  // another device that never had Hygiene saved last; this one changed it since: its own set stays
  ["a newer cloud copy without the field keeps this device's Hygiene", null, 50, "sv.needs.fun=32", false, { hygiene: 50 }],
]) {
  test(name, async ({ game, page }) => {
    await page.addInitScript(FAKE_CLOUD);
    await game.open();
    await signIn(page, game);
    if (start !== null) {
      await load(game, { hygiene: start });
      await game.eval(() => { __T.persist(); __T.clSync(); });
      await expect.poll(async () => (await cloudSave(game))?.needs?.hygiene, { timeout: 20000 }).toBe(start);
      await synced(game);
    }
    if (local !== null) await game.eval((h) => { __T.NEEDS.hygiene = h; __T.needsCommit(); __T.persist(); }, local);
    await newerCloud(game, edit, guard);
    await game.reload();
    await synced(game);
    await expect(page.locator("#cloudPick")).toBeHidden();
    const got = await game.eval(() => ({ hygiene: Math.round(__T.NEEDS.hygiene), fun: Math.round(__T.NEEDS.fun) }));
    expect(got).toMatchObject(want);
    expect(game.errors).toEqual([]);
  });
}

// The account's save became a Life 2 one on another device. This device has no Hygiene stored of its own, and must
// still be able to back up (it used to stay "pending" for good)
for (const [name, remote, fun, sw, want] of [
  ["the starting 80", 80, null, true, 80],
  ["42, while this device keeps its own changed needs", 42, 54, true, 80],
  ["the starting 80, with Hygiene switched off here", 80, null, false, 80],
]) {
  test(`a device with no stored Hygiene still backs up to an account holding ${name}`, async ({ game, page }) => {
    if (!sw) await off(page);
    await page.addInitScript(FAKE_CLOUD);
    await game.open();
    await signIn(page, game);
    if (fun !== null) await game.eval((f) => { __T.NEEDS.fun = f; __T.needsCommit(); __T.persist(); }, fun);
    await newerCloud(game, `sv.needs.hygiene=${remote}`, true);
    await game.reload();
    await synced(game);
    const cr = await game.eval(() => { __T.save.cr += 5; __T.persist(); __T.clSync(); return __T.save.cr; });
    await expect.poll(async () => (await cloudSave(game))?.cr, { timeout: 20000 }).toBe(cr);
    await synced(game);
    const doc = await cloudDoc(game);
    expect([doc.life2Guard, doc.life2WriterRev]).toEqual([1, doc.rev]);
    expect((await cloudSave(game)).needs.hygiene).toBe(want);
    expect(game.errors).toEqual([]);
  });
}

// Step 3 has the same trap: a home that never had a wall doesn't store that it has none, so once the account's home had had one
// (even with none left) this device's uploads would have been refused for good
test("a device whose home never had a wall still backs up to an account whose home has had one", async ({ game, page }) => {
  await page.addInitScript(() => { window.__life2Rooms = true; });
  await page.addInitScript(FAKE_CLOUD);
  await game.open();
  await signIn(page, game);
  await newerCloud(game, "sv.home.walls=[]", true);
  await game.reload();
  await synced(game);
  const cr = await game.eval(() => { __T.save.cr += 5; __T.persist(); __T.clSync(); return __T.save.cr; });
  await expect.poll(async () => (await cloudSave(game))?.cr, { timeout: 20000 }).toBe(cr);
  await synced(game);
  expect((await cloudSave(game)).home).toMatchObject({ walls: [], items: [] });
  // and the next change at home goes up with it
  expect(await game.eval(() => { const ok = __T.homeWallsSet([{ kind: "wall", dir: "x", x: 10, z: 8, len: 6 }]); __T.clSync(); return ok; })).toBe(true);
  await expect.poll(async () => (await cloudSave(game))?.home.walls.length, { timeout: 20000 }).toBe(1);
  expect(game.errors).toEqual([]);
});

test("genuinely unknown data from the cloud is still protected, not merged away", async ({ game, page }) => {
  await page.addInitScript(FAKE_CLOUD);
  await game.open();
  await signIn(page, game);
  await newerCloud(game, 'sv.future="kept"');
  await game.reload();
  // wait for the outcome itself: a restore says "synced" and then reloads the page to load what it wrote, so the
  // status alone is too early, and there is no __T for a moment during the reload
  await page.waitForFunction(() => typeof __T !== "undefined" && (__T.lifeExtra?.future === "kept" || !document.getElementById("cloudPick").classList.contains("hide")), null, { timeout: 20000 });
  const r = await game.eval(() => ({ kept: __T.lifeExtra?.future === "kept", asked: !document.getElementById("cloudPick").classList.contains("hide") }));
  expect(r.kept || r.asked).toBe(true);
  expect((await cloudSave(game)).future).toBe("kept");
});

// Codex's second review of #264: this device has Life 2 data of its own, so its upload carried the guard's proof, and an
// account field it had never seen was wiped. Only Hygiene may be filled in; anything else missing here stops the upload.
// Its review of #271: the same loss one level further down, inside a record both saves have. Its review of #276: an entry
// a list holds twice, and a detail on a piece of furniture while this device has one on another piece
const HOME = { v: 1, wall: "plaster", floor: "oak", items: [] };
const SHOWER = { id: "shower", x: 4, z: 6, r: 0 }, BIKE = { id: "bike", x: 12, z: 6, r: 0 };
for (const [name, sw, local, edit, kept] of [
  ["a field this device has never seen", false, { needs: { hygiene: 65 } }, 'sv.needs.hygiene=42;sv.future="must survive"', true],
  ["the same, with Hygiene switched on", true, { needs: { hygiene: 65 } }, 'sv.needs.hygiene=42;sv.future="must survive"', true],
  ["a detail this device has never seen, inside a need both have", false, { needs: { hygiene: 65, future: { shared: 1 } } },
    'sv.needs.hygiene=42;sv.needs.future={shared:1,accountOnly:"must survive"}', true],
  ["a detail this device has never seen, inside a home record both have", false, { needs: { hygiene: 65 }, home: { ...HOME, future: { shared: 1 } } },
    `sv.needs.hygiene=42;sv.home=${JSON.stringify({ ...HOME, future: { shared: 1, accountOnly: "must survive" } })}`, true],
  ["two equal entries in a list, where this device has one", false, { needs: { hygiene: 65, future: { tokens: [{ k: 1 }] } } },
    'sv.needs.hygiene=42;sv.needs.future={tokens:[{k:1},{k:1}]}', true],
  ["a detail on one piece of furniture, where this device has one on another", false,
    { needs: { hygiene: 65 }, home: { ...HOME, kit: 1, items: [{ ...SHOWER, finish: { code: 1 } }, BIKE] } },
    `sv.needs.hygiene=42;sv.home=${JSON.stringify({ ...HOME, kit: 1, items: [SHOWER, { ...BIKE, finish: { code: 2 } }] })}`, true],
  ["only a Hygiene this device doesn't store, beside a field both have", true, { future: "both" }, 'sv.needs.hygiene=42;sv.future="both"', false],
]) {
  test(`keeping this device's progress over an account that holds ${name} ${kept ? "leaves the account alone" : "fills it in and backs up"}`, async ({ game, page }) => {
    if (!sw) await off(page);
    await page.addInitScript(FAKE_CLOUD);
    await game.open();
    await signIn(page, game);
    await newerCloud(game, "sv.cr=555555;" + edit, true);
    const before = await cloudDoc(game);
    // the same browser, now a guest with progress and Life 2 data of its own
    await page.evaluate((local) => {
      const cloud = JSON.parse(localStorage.getItem("__fakeCloud")); cloud.user = null; cloud.puts = 0;
      const needs = { v: 1, energy: 80, hunger: 75, fun: 65, social: 65, ...local.needs };
      window.__guest = [JSON.stringify(cloud), JSON.stringify({ v: 3, cr: 333333, owned: ["golf"], todMode: 1, ...local, needs })];
      addEventListener("pagehide", () => { localStorage.clear(); localStorage.setItem("__fakeCloud", window.__guest[0]); localStorage.setItem("port-meridien-v1", window.__guest[1]); });
    }, local);
    await game.reload();
    await game.eval(() => { __T.save.cr += 1; __T.persist(); });
    expect(await game.eval(() => [__T.SAVE.ok, __T.save.cr, !!__T.lifeExtra])).toEqual([true, 333334, true]);
    const options = page.locator("#gMore");
    if (await options.isVisible() && await options.getAttribute("aria-expanded") !== "true") await options.click();
    await page.locator("#gCloud").click();
    await page.locator("#clIn").click();
    await page.locator("#cpkKeepDev").click({ timeout: 20000 });
    if (kept) {
      await expect.poll(() => game.eval(() => __T.CL.st), { timeout: 20000 }).toBe("pending");
      await game.eval(() => __T.clSync());
      expect(await cloudDoc(game)).toEqual(before);
      expect(await game.eval(() => [__T.save.cr, __T.SAVE.ok])).toEqual([333334, true]);
    } else {
      await expect.poll(async () => (await cloudSave(game))?.cr, { timeout: 20000 }).toBe(333334);
      await synced(game);
      expect(await cloudSave(game)).toMatchObject({ future: "both", needs: { hygiene: 80 } });
      // and the next edit goes up too
      await game.eval(() => { __T.save.cr += 5; __T.persist(); __T.clSync(); });
      await expect.poll(async () => (await cloudSave(game))?.cr, { timeout: 20000 }).toBe(333339);
    }
    expect(game.errors).toEqual([]);
  });
}

test("what an account holds and this device doesn't is found at any depth; what the player may choose between is not", async ({ game }) => {
  await game.open();
  const lamp = { id: "lamp", x: 3, z: 4, r: 0 }, sofa = { id: "sofa", x: 9, z: 9, r: 1 };
  const wall = { kind: "wall", dir: "x", x: 2, z: 5, len: 4 }, door = { kind: "door", dir: "z", x: 8, z: 1, len: 2 };
  const home = (more) => ({ home: { ...HOME, future: 1, ...more } });
  const missing = await game.eval((cases) => {
    const was = lifeExtra;
    try { return cases.map(([, mine, theirs]) => { lifeExtra = lifeRead(mine); return clLifeMissing({ life2Guard: 1, save: JSON.stringify(theirs) }); }); } finally { lifeExtra = was; }
  }, CASES(home, lamp, sofa, wall, door));
  expect(Object.fromEntries(CASES(home, lamp, sofa, wall, door).map(([name], i) => [name, missing[i]])))
    .toEqual(Object.fromEntries(CASES(home, lamp, sofa, wall, door).map(([name, , , want]) => [name, want])));
  expect(game.errors).toEqual([]);
});
// name, this device's save, the account's, what is missing here
const CASES = (home, lamp, sofa, wall, door) => [
  ["the same data", { future: { a: { b: 1 } } }, { future: { a: { b: 1 } } }, []],
  ["another value", { future: { a: { b: 1 } } }, { future: { a: { b: 2 } } }, []],
  ["less than here", { future: { a: { b: 1, c: 1 } } }, { future: { a: { b: 1 } } }, []],
  ["a deeper child", { future: { a: { b: 1 } } }, { future: { a: { b: 1, c: { d: 2 } } } }, ["future.a.c.d"]],
  ["a record where this device has a value", { future: 5 }, { future: { a: 1 } }, ["future.a"]],
  ["an empty record", { future: { a: 1 } }, { future: {} }, []],
  ["a name with a dot in it", { future: { a: { b: 1 } } }, { future: { "a.b": 1 } }, ["future.a\\.b"]],
  ["another entry in an unknown list", { future: ["x"] }, { future: ["x", { k: 1 }] }, ['future[]={"k":1}']],
  ["the same entries in another order", { future: ["y", "x"] }, { future: ["x", "y"] }, []],
  ["other furniture", home({ items: [lamp] }), home({ items: [sofa] }), []],
  ["other walls and more in storage", home({ walls: [wall], stored: [] }), home({ walls: [wall, door], stored: [{ id: "sofa" }] }), []],
  ["walls, where this device knows of none", home({}), home({ walls: [wall] }), ["home.walls"]],
  ["furniture with a detail this build doesn't know", home({ items: [lamp] }), home({ items: [{ ...lamp, tint: "red" }] }), ["home.items[].tint"]],
  // each of theirs needs one here with its details, whichever way round the two lists are
  ["two lamps in storage, the one with more details last", home({ stored: [{ id: "lamp", tint: 1, glow: 1 }, { id: "lamp", tint: 2 }] }),
    home({ stored: [{ id: "lamp", tint: 3 }, { id: "lamp", tint: 4, glow: 4 }] }), []],
  ["three lamps whose details overlap", home({ stored: [{ id: "lamp", tint: 1, glow: 1 }, { id: "lamp", tint: 2 }, { id: "lamp", glow: 3 }] }),
    home({ stored: [{ id: "lamp", tint: 4 }, { id: "lamp", glow: 5 }, { id: "lamp", tint: 6, glow: 6 }] }), []],
  ["two lamps in storage, neither here with both details", home({ stored: [{ id: "lamp", tint: 1 }, { id: "lamp", glow: 2 }] }),
    home({ stored: [{ id: "lamp", tint: 3 }, { id: "lamp", tint: 4, glow: 4 }] }), ["home.stored[].tint", "home.stored[].glow"]],
  // an entry here stands for one entry there, so equal ones are counted
  ["an entry twice in an unknown list, once here", { future: [{ k: 1 }] }, { future: [{ k: 1 }, { k: 1 }] }, ['future[]={"k":1}']],
  ["an entry twice in both", { future: [{ k: 1 }, { k: 1 }] }, { future: [{ k: 1 }, { k: 1 }] }, []],
  // a detail belongs to its own piece
  ["a detail on one piece, where this device has it on another", home({ items: [{ ...lamp, tint: "red" }, sofa] }), home({ items: [lamp, { ...sofa, tint: "red" }] }), ["home.items[].tint"]],
  ["a detail on the other of two lamps", home({ items: [{ ...lamp, tint: "red" }, { ...lamp, x: 12 }] }), home({ items: [lamp, { ...lamp, x: 12, tint: "red" }] }), ["home.items[].tint"]],
  ["a detail on two lamps, on one here", home({ items: [{ ...lamp, tint: "red" }] }), home({ items: [{ ...lamp, tint: "red" }, { ...lamp, x: 12, tint: "red" }] }), ["home.items[].tint"]],
  ["a detail on the other of two walls", home({ walls: [{ ...wall, tint: 1 }, { ...wall, z: 9 }] }), home({ walls: [wall, { ...wall, z: 9, tint: 1 }] }), ["home.walls[].tint"]],
  ["a detail on two stored lamps, on one here", home({ stored: [{ id: "lamp" }, { id: "lamp", tint: 1 }] }), home({ stored: [{ id: "lamp", tint: 1 }, { id: "lamp", tint: 1 }] }), ["home.stored[].tint"]],
  // and only what this build knows differs: the player's to choose between
  ["another value of a detail on the same piece", home({ items: [{ ...lamp, tint: "red" }] }), home({ items: [{ ...lamp, tint: "blue" }] }), []],
  ["a piece with its detail, moved", home({ items: [{ ...lamp, tint: "red" }] }), home({ items: [{ ...lamp, x: 12, tint: "red" }] }), []],
  ["stored lamps in another order", home({ stored: [{ id: "lamp" }, { id: "lamp", tint: 1 }] }), home({ stored: [{ id: "lamp", tint: 1 }, { id: "lamp" }] }), []],
  ["stored lamps with different details, in another order", home({ stored: [{ id: "lamp", tint: 1 }, { id: "lamp", tint: 1, worn: 2 }] }), home({ stored: [{ id: "lamp", tint: 1, worn: 2 }, { id: "lamp", tint: 1 }] }), []],
  ["a stored lamp with fewer details, beside one that is the same here", home({ stored: [{ id: "lamp", tint: 1, worn: 2 }, { id: "lamp", tint: 1, glow: 3 }] }), home({ stored: [{ id: "lamp", tint: 1 }, { id: "lamp", tint: 1, worn: 2 }] }), []],
];

// the extension record holds 32 KiB (js/core.js LIFE_LIMIT): {"future":"x…","needs":{"hygiene":99}} fills it exactly
const FULL = 32768 - '{"future":"'.length - '","needs":{"hygiene":99}}'.length;
for (const [name, seed, to] of [
  ["a Hygiene change that no longer fits says NOT SAVED and keeps the stored data", { future: "x".repeat(32750) }, 79],
  ["growing from 99 to 100 at the limit says NOT SAVED and keeps 99", { future: "x".repeat(FULL), hygiene: 99 }, 100],
]) {
  test(name, async ({ game, page }) => {
    const needs = { v: 1, energy: 80, hunger: 75, fun: 65, social: 65, ...(seed.hygiene ? { hygiene: seed.hygiene } : {}) };
    await game.open({ save: { v: 3, cr: 150000, owned: ["golf"], needs, future: seed.future } });
    expect(await game.eval(() => [__T.SAVE.ok, __T.lifeBlocked])).toEqual([true, false]);
    await load(game, { hygiene: to });
    await game.eval(() => { __T.save.cr += 1; __T.persist(); });
    expect(await game.eval(() => [__T.SAVE.ok, __T.hygieneUnsaved, __T.lifeBlocked])).toEqual([false, true, false]);
    const s = await disk(page);
    expect([s.cr, s.needs.hygiene, s.future.length]).toEqual([150001, seed.hygiene, seed.future.length]);
    await expect(page.locator("#gSave")).toBeVisible();
    await expect(page.locator("#gSave")).toHaveText("NOT SAVED");
    await page.locator("#gSave").click();
    await expect(page.locator("#toasts .toast").first()).toContainText("Hygiene can't be saved");
    // back to the stored value, the warning goes
    await load(game, { hygiene: seed.hygiene ?? 80 });
    await game.eval(() => __T.persist());
    expect(await game.eval(() => [__T.SAVE.ok, __T.hygieneUnsaved])).toEqual([true, false]);
  });
}
