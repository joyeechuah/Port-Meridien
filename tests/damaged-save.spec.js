const { test, expect, SAVE_KEY } = require("./support/game");

const damaged = '{"v":3,"cr":543210,"owned":["mini","golf"],"rec":';
const read = page => page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
async function warning(page) {
  await page.locator("#gSave").click();
  await expect(page.locator("#cloudPick")).toBeVisible({ timeout: 4000 });
}

test("damaged save can be deferred and explicitly replaced with a fresh start on a phone", async ({ game, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await game.open({ save: good });
  const before = await copy(page);
  expect(before?.data.cr).toBe(good.cr);
  await game.open({ save: damaged });
  await warning(page);
  await expect(page.getByRole("button", { name: "Use the cloud copy" })).toBeHidden();
  await page.getByRole("button", { name: /decide later/i }).click();
  expect(await read(page)).toBe(damaged);
  await warning(page);
  // One tap, or a double tap, only asks; Decide later takes it back
  const fresh = page.getByRole("button", { name: "Start fresh", exact: true });
  const erase = page.getByRole("button", { name: "Erase and start", exact: true });
  await fresh.dblclick();
  await expect(erase).toBeVisible();
  await expect(page.locator("#recoveryMessage")).toContainText("erases the save");
  expect(await read(page)).toBe(damaged);
  for (const [width, height] of [[1280, 720], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await erase.scrollIntoViewIfNeeded();
    const fits = await erase.evaluate(b => {
      const r = b.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && b.scrollWidth <= b.clientWidth;
    });
    expect(fits, `${width}x${height}`).toBe(true);
  }
  await page.getByRole("button", { name: /decide later/i }).click();
  await warning(page);
  await expect(fresh).toBeVisible();
  expect(await read(page)).toBe(damaged);
  await fresh.click();
  await page.waitForTimeout(700);
  await Promise.all([page.waitForEvent("load"), erase.click()]);
  await game.boot();
  expect(await game.eval(() => [__T.save.cr, __T.SAVE.ok])).toEqual([120000, true]);
  await game.eval(() => __T.persist());
  expect(await copy(page)).toEqual(before);
  expect(game.errors).toEqual([]);
});

test("damaged save requires an explicit, rechecked cloud choice and never uploads defaults", async ({ game, page }) => {
  await page.addInitScript(() => {
    const user = { uid: "u1" };
    localStorage.setItem("port-meridien-cloud", JSON.stringify({ uid: user.uid, owner: user.uid }));
    window.__cloudNoReload = true;
    window.reads = window.puts = 0;
    window.__cloudAdapter = {
      init: async () => user,
      get: async () => {
        window.reads++;
        const rev = window.reads === 1 ? 5 : 6;
        return { rev, at: 100, save: JSON.stringify({ v: 3, cr: rev * 100000, owned: ["golf"], outfit: "palms" }) };
      },
      put: async () => { window.puts++; throw Error("Unexpected upload"); }
    };
  });
  await game.open({ save: damaged });
  await warning(page);
  const cloud = page.getByRole("button", { name: "Use the cloud copy" });
  await expect(cloud).toBeVisible();
  await expect(page.locator("#cloudPick")).toContainText(/500,?000 CR/);
  expect(await read(page)).toBe(damaged);
  await cloud.click();
  await expect(page.locator("#cloudPick")).toContainText(/600,?000 CR/);
  expect(await read(page)).toBe(damaged);
  await cloud.click();
  await page.waitForFunction(() => !!window.__cloudApplied, null, { timeout: 5000 });
  expect(JSON.parse(await read(page)).cr).toBe(600000);
  expect(await page.evaluate(() => [window.reads, window.puts])).toEqual([3, 0]);
  expect(game.errors).toEqual([]);
});

const key = SAVE_KEY + "-last-good";
const good = { v: 3, gen: 8, cr: 345678, owned: ["golf", "mini"], cur: "golf", rec: { south: 60 },
  needs: { v: 1, hygiene: 81 }, future: { label: "海" }, ghost: { south: { c: "golf", t: 60, d: [1,2,3,4,5,6,7,8] } } };
const copy = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const restore = page => page.getByRole("button", { name: "Restore the last good save" });

test("last good copy keeps progress and extensions and restores only after consent", async ({ game, page }) => {
  await game.open({ save: good });
  const saved = await copy(page);
  expect(saved?.owner).toBe("guest");
  expect(saved.data).toMatchObject({ cr: good.cr, owned: good.owned, rec: good.rec, future: good.future, needs: { hygiene: 81 } });
  expect(saved.data).not.toHaveProperty("ghost");
  await game.open({ save: damaged });
  await warning(page);
  await expect(page.locator("#cloudPick")).toContainText(/345,?678 CR/);
  await expect(page.locator("#cloudPick")).toContainText("2 cars");
  await expect(page.locator("#cloudPick")).toContainText(await page.evaluate(t => new Date(t).toLocaleDateString(), saved.at));
  await expect(page.locator("#cloudPick")).toContainText(/ghost laps/i);
  expect(await read(page)).toBe(damaged);
  await game.eval(() => __T.persist());
  expect(await copy(page)).toEqual(saved);
  await Promise.all([page.waitForEvent("load"), restore(page).click()]);
  await game.boot();
  expect(await game.eval(() => [__T.SAVE.ok, __T.save.cr, __T.save.ghost])).toEqual([true, good.cr, {}]);
  expect(JSON.parse(await read(page))).toMatchObject({ future: good.future, needs: { hygiene: 81 } });
  expect(game.errors).toEqual([]);
});

test("the last good copy is made at most every five minutes, and a clock put back doesn't stop it", async ({ game, page }) => {
  await game.open({ save: good });
  expect((await copy(page)).data.cr).toBe(good.cr);
  await game.eval(() => { save.cr += 1000; lastGoodRefresh(); });
  expect((await copy(page)).data.cr).toBe(good.cr);
  await game.eval(() => {
    const now = Date.now;
    Date.now = () => now() - 3600000;
    try { lastGoodRefresh(); } finally { Date.now = now; }
  });
  expect((await copy(page)).data.cr).toBe(good.cr + 1000);
});

test("recovery revalidates the choice, refuses foreign copies and protects damaged bytes on failure", async ({ game, page }) => {
  await game.open({ save: damaged });
  const seed = (owner, data) => page.evaluate(([k, o, d]) => localStorage.setItem(k, JSON.stringify({ owner: o, at: Date.now(), data: d })), [key, owner, data]);
  const data = { v: 3, cr: 345678, owned: ["golf"] };
  await seed("other", data);
  await warning(page);
  await expect(restore(page)).toBeHidden();
  await expect(page.locator("#cloudPick")).not.toContainText(/345,?678/);
  await expect(page.locator("#cloudPick")).toContainText(/owner|account/i);
  await page.keyboard.press("Escape");
  await seed("guest", data);
  await warning(page);
  await expect(restore(page)).toBeVisible();
  await seed("guest", { ...data, needs: { v: 1, hygiene: -5 } });
  await restore(page).click();
  await expect(restore(page)).toBeHidden();
  expect(await read(page)).toBe(damaged);
  await page.keyboard.press("Escape");
  await seed("guest", data);
  await warning(page);
  await page.evaluate(k => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === k) throw new DOMException("Full", "QuotaExceededError");
      return write.call(this, name, value);
    };
  }, SAVE_KEY);
  await restore(page).click();
  await expect(page.locator("#cloudPick")).toContainText(/could not|unable|failed/i);
  expect(await read(page)).toBe(damaged);
});

test("full main write reclaims the copy before dropping any laps", async ({ game, page }) => {
  await game.open();
  const r = await page.evaluate(([main, backup]) => {
    const write = Storage.prototype.setItem, attempts = [];
    localStorage.setItem(backup, "occupied");
    Storage.prototype.setItem = function (k, v) {
      if (k === main) {
        attempts.push(!!JSON.parse(v).ghost.south);
        if (localStorage.getItem(backup)) throw new DOMException("Full", "QuotaExceededError");
      }
      return write.call(this, k, v);
    };
    __T.save.ghost.south = { c: "golf", t: 60, d: [1,2,3,4,5,6,7,8] };
    const result = __T.persist();
    Storage.prototype.setItem = write;
    return { result, attempts, left: localStorage.getItem(backup), lite: __T.SAVE.liteUntil };
  }, [SAVE_KEY, key]);
  expect(r).toEqual({ result: 2, attempts: [true, true], left: null, lite: 0 });
});

test("copy writes are infrequent, skip unsafe states and cannot break a main write", async ({ game, page }) => {
  await game.open({ save: good });
  const r = await page.evaluate(k => {
    const write = Storage.prototype.setItem, now = Date.now;
    let attempts = 0;
    Storage.prototype.setItem = function (name, value) {
      if (name === k) { attempts++; throw new DOMException("Full", "QuotaExceededError"); }
      return write.call(this, name, value);
    };
    const T = __T;
    T.persist(); T.persist();
    const soon = attempts;
    Date.now = () => now() + 310000;
    for (const prop of ["applying", "transferBlocked", "other"]) {
      T.CL[prop] = true;
      T.persist();
      T.CL[prop] = false;
    }
    const unsafe = attempts;
    T.save.cr = 555555;
    const result = T.persist();
    T.persist();
    Date.now = () => now() + 620000;
    T.tabStop();
    T.persist();
    Storage.prototype.setItem = write;
    Date.now = now;
    return { result, soon, unsafe, attempts };
  }, key);
  expect(r).toEqual({ result: 2, soon: 0, unsafe: 0, attempts: 1 });
  expect(JSON.parse(await read(page)).cr).toBe(555555);
});

test("restoring an account copy compares with the server even when its revision matches stale metadata", async ({ game, page }) => {
  await page.addInitScript(k => {
    const user = { uid: "u1" };
    window.puts = 0;
    window.__cloudAdapter = {
      init: async () => user,
      get: async () => ({ rev: 7, at: 100, save: JSON.stringify({ v: 3, cr: 987654, owned: ["golf"] }) }),
      put: async () => { window.puts++; throw Error("Unexpected upload"); }
    };
    if (!localStorage.getItem(k)) {
      localStorage.setItem(k, JSON.stringify({ owner: user.uid, at: Date.now(), data: { v: 3, cr: 123456, owned: ["mini"] } }));
      localStorage.setItem("port-meridien-cloud", JSON.stringify({ ...user, owner: user.uid, rev: 7, prog: "previous", diskGen: 1 }));
    }
  }, key);
  await game.open({ save: damaged });
  await warning(page);
  await expect(page.getByRole("button", { name: "Use the cloud copy" })).toBeVisible();
  for (const [width, height] of [[1280, 720], [390, 844], [844, 390]]) {
    await page.setViewportSize({ width, height });
    expect(await page.locator("#cloudPick .card").evaluate(el =>
      el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), width + "px").toBe(true);
  }
  await Promise.all([page.waitForEvent("load"), restore(page).click()]);
  await game.boot();
  await expect(page.locator("#cpkKeepAcc")).toBeVisible();
  expect(await game.eval(() => [__T.save.cr, window.puts])).toEqual([123456, 0]);
});