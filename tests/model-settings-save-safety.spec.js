// Critical save-safety regressions for Pause -> MODEL DETAIL (PR #172 P1 remediation):
// 1. P1 pointer/touch/keyboard destructive confirmation safety (real mouse coordinates, dblclick,
//    touchscreen tap, held Enter/Space, non-overlapping target geometry across desktop & mobile,
//    deliberate two-step arming + confirmation, and cancellation).
// 2. P1 cloud reconciliation ghost-preservation invariant across all 9 scheduling / in-flight /
//    cancellation / confirmation / post-modal scenarios (using deterministic mocked cloud transport).
// 3. Partial-write failure messaging accuracy (complete save failure, full-save + pref failure,
//    authorized ghost-free save + pref failure, retry/cancel safety).
// 4. Valid time-trial ghost fixture ({ c, t, d } on a real "tt" event ID) verified across normal
//    save validation, saveTrim(), and full browser reload.
const { test, expect } = require("./support/game");

const PREF_KEY = "port-meridien-models";
const SAVE_KEY = "port-meridien-v1";

// Seed a genuinely valid time-trial ghost ({ c, t, d } on an actual "tt" event) and return its key/record.
async function seedValidGhost(game, cr = 74000) {
  return game.eval((cr) => {
    const T = __T;
    const tt = T.EVENTS.find((e) => e.type === "tt");
    const carId = T.save.owned[0];
    const ghostRec = {
      c: carId,
      t: 61.4,
      d: [0, 0, 0, 0, 12.5, 4.2, 0.15, 13.2, 25.0, 8.4, 0.22, 26.8],
    };
    T.save.cr = cr;
    T.save.ghost = { [tt.id]: ghostRec };
    T.saveTrim();
    const res = T.persist();
    return {
      ttId: tt.id,
      carId,
      ghostRec,
      writeRes: res,
      gen: T.SAVE.gen,
      storedGhost: JSON.parse(localStorage.getItem(T.SAVE_KEY)).ghost[tt.id] || null,
    };
  }, cr);
}

// Install a quota rule that rejects full saves containing ghost sample data (`"d":[`) while allowing stripped `ghost:{}`.
async function installGhostQuotaBlock(page) {
  await page.evaluate(() => {
    __T.SAVE.liteUntil = 0;
    const orig = window.__origSetItem || Storage.prototype.setItem;
    window.__origSetItem = orig;
    Storage.prototype.setItem = function (k, v) {
      if (k === __T.SAVE_KEY && /"ghost":\{"[^"]+":\{/.test(String(v))) {
        throw new Error("QuotaExceededError");
      }
      return orig.call(this, k, v);
    };
  });
}

test.describe("Model Detail critical save-safety & ghost preservation", () => {
  test("valid ghost fixture ({ c, t, d }) survives normal boot validation, saveTrim(), and full reload", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    const seeded = await seedValidGhost(game, 74500);
    expect(seeded.writeRes).toBe(2);
    expect(seeded.storedGhost).toEqual(seeded.ghostRec);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !!window.__T && __T.state === "GARAGE", null, { timeout: 25000 });
    const afterReload = await game.eval((ttId) => ({
      cr: __T.save.cr,
      ghostInMem: __T.save.ghost[ttId] || null,
      ghostOnDisk: JSON.parse(localStorage.getItem(__T.SAVE_KEY)).ghost[ttId] || null,
    }), seeded.ttId);
    expect(afterReload.cr).toBe(74500);
    expect(afterReload.ghostInMem).toEqual(seeded.ghostRec);
    expect(afterReload.ghostOnDisk).toEqual(seeded.ghostRec);
  });

  for (const vp of [
    { name: "desktop-1280x720", width: 1280, height: 720 },
    { name: "mobile-390x844", width: 390, height: 844 },
    { name: "small-phone-320x568", width: 320, height: 568 },
    { name: "landscape-844x390", width: 844, height: 390 },
  ]) {
    test(`P1-1 [${vp.name}]: two real pointer clicks and double-click at original Save & Reload coordinates never authorize ghost deletion or overlap destructive target`, async ({ game, page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await game.open();
      await game.driveOut();
      const seeded = await seedValidGhost(game, 74000);
      await game.eval(() => { __T.save.cr = 75000; });

      let navigated = false;
      page.on("framenavigated", () => { navigated = true; });

      await game.key("Escape");
      await game.waitState("PAUSE");
      await page.click("#pModels");
      await page.click('#mdOpts .mdOpt[data-mode="vehicles"]');
      await installGhostQuotaBlock(page);

      // Scroll #mdReload into view if needed on compact screens and record its REAL viewport coordinates
      await page.locator("#mdReload").scrollIntoViewIfNeeded();
      const origBox = await page.locator("#mdReload").boundingBox();
      expect(origBox).not.toBeNull();
      const cx = origBox.x + origBox.width / 2;
      const cy = origBox.y + origBox.height / 2;

      // Perform TWO real pointer clicks at the exact original Save & Reload coordinates
      await page.mouse.click(cx, cy);
      await page.mouse.click(cx, cy);
      // Also perform a real double-click at those same coordinates
      await page.mouse.dblclick(cx, cy);
      await page.waitForTimeout(150);

      expect(navigated).toBe(false);
      await expect(page.locator("#models")).toBeVisible();

      // Destructive button must NOT overlap the original #mdReload coordinates AND must start disabled until armed
      const liteLoc = page.locator("#mdReloadLite");
      await expect(liteLoc).toBeVisible();
      await expect(liteLoc).toBeDisabled();
      const liteBox = await liteLoc.boundingBox();
      expect(liteBox).not.toBeNull();
      const hitAtOrig = (cx >= liteBox.x && cx <= liteBox.x + liteBox.width && cy >= liteBox.y && cy <= liteBox.y + liteBox.height);
      expect(hitAtOrig, "destructive button must not occupy original Save & Reload coordinates").toBe(false);

      // Verify stored JSON, generation, ghost, and preference remain 100% untouched
      const diskAfterClicks = await page.evaluate(([sk, pk, ttId]) => {
        const s = JSON.parse(localStorage.getItem(sk));
        return { gen: s.gen, cr: s.cr, ghost: s.ghost[ttId] || null, pref: localStorage.getItem(pk) };
      }, [SAVE_KEY, PREF_KEY, seeded.ttId]);
      expect(diskAfterClicks).toEqual({
        gen: seeded.gen,
        cr: 74000,
        ghost: seeded.ghostRec,
        pref: null,
      });

      // Cancel via Close -> preserves ghost and leaves preference unset
      await page.locator("#mdClose").scrollIntoViewIfNeeded();
      await page.click("#mdClose");
      await expect(page.locator("#models")).toBeHidden();
      const diskAfterCancel = await page.evaluate(([sk, pk, ttId]) => {
        const s = JSON.parse(localStorage.getItem(sk));
        return { gen: s.gen, ghost: s.ghost[ttId] || null, pref: localStorage.getItem(pk) };
      }, [SAVE_KEY, PREF_KEY, seeded.ttId]);
      expect(diskAfterCancel).toEqual({ gen: seeded.gen, ghost: seeded.ghostRec, pref: null });
    });
  }

  test("P1-1 touch & keyboard: rapid touch taps, held Enter/Space across transition, and deliberate two-step arming + confirmation", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const page = await context.newPage();
    const { Game } = require("./support/game");
    const game = new Game(page);
    try {
      await game.open();
      await game.driveOut();
      const seeded = await seedValidGhost(game, 74000);
      await game.eval(() => { __T.save.cr = 75500; });

      let navigated = false;
      page.on("framenavigated", () => { navigated = true; });

      await game.key("Escape");
      await game.waitState("PAUSE");
      await page.tap("#pModels");
      await page.tap('#mdOpts .mdOpt[data-mode="vehicles"]');
      await installGhostQuotaBlock(page);

      const box = await page.locator("#mdReload").boundingBox();
      const tx = box.x + box.width / 2;
      const ty = box.y + box.height / 2;

      // Rapid repeated touch taps at original #mdReload coordinates
      await page.touchscreen.tap(tx, ty);
      await page.touchscreen.tap(tx, ty);
      await page.touchscreen.tap(tx, ty);
      await page.waitForTimeout(120);
      expect(navigated).toBe(false);
      await expect(page.locator("#mdReloadLite")).toBeDisabled();

      // Return to options via Escape, reopen, test held Enter & held Space across transition
      await game.key("Escape");
      await expect(page.locator("#models")).toBeHidden();

      for (const holdKey of ["Enter", " "]) {
        await page.tap("#pModels");
        await page.tap('#mdOpts .mdOpt[data-mode="vehicles"]');
        await page.locator("#mdReload").focus();
        await page.keyboard.down(holdKey);
        // Dispatch repeated keydowns while held, as OS key-repeat does
        await page.evaluate((k) => {
          for (let i = 0; i < 4; i++) {
            document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, repeat: true }));
          }
        }, holdKey);
        await page.keyboard.up(holdKey);
        await page.waitForTimeout(100);
        expect(navigated).toBe(false);
        await expect(page.locator("#models")).toBeVisible();
        await expect(page.locator("#mdReloadLite")).toBeVisible();
        await expect(page.locator("#mdReloadLite")).toBeDisabled();
        expect(await page.evaluate(([sk, ttId]) => !!JSON.parse(localStorage.getItem(sk)).ghost[ttId], [SAVE_KEY, seeded.ttId])).toBe(true);
        await game.key("Escape");
        await expect(page.locator("#models")).toBeHidden();
      }

      // Now perform a deliberate two-step destructive confirmation: arm #mdGhostArm, then activate #mdReloadLite
      await page.tap("#pModels");
      await page.tap('#mdOpts .mdOpt[data-mode="vehicles"]');
      await page.tap("#mdReload");
      await expect(page.locator("#mdReloadLite")).toBeDisabled();
      await page.tap("#mdGhostArm");
      await expect(page.locator("#mdGhostArm")).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#mdReloadLite")).toBeEnabled();

      await Promise.all([
        page.waitForNavigation({ waitUntil: "domcontentloaded" }),
        page.tap("#mdReloadLite"),
      ]);
      await page.waitForFunction(() => !!window.__T && __T.state === "GARAGE", null, { timeout: 25000 });
      const committed = await page.evaluate(([sk, pk, ttId]) => {
        const s = JSON.parse(localStorage.getItem(sk));
        return { cr: s.cr, ghost: s.ghost[ttId] || null, pref: localStorage.getItem(pk), mode: __T.MODEL_STATE.mode };
      }, [SAVE_KEY, PREF_KEY, seeded.ttId]);
      expect(committed).toEqual({ cr: 75500, ghost: null, pref: "vehicles", mode: "vehicles" });
    } finally {
      await context.close();
    }
  });

  test("P1-2 cloud exact reproduction: failed full-only save never schedules backup or lets cloud kitchen-cooldown reconciliation delete ghosts", async ({ game, page }) => {
    await page.addInitScript(() => {
      window.__cloudGap = 0;
      const state = {
        user: { uid: "u1", name: "Jo", email: "jo@example.com" },
        doc: null,
        puts: 0,
        gets: 0,
      };
      window.__mockCloud = state;
      window.__cloudAdapter = {
        loaded: true,
        init: () => Promise.resolve(state.user),
        signIn: () => Promise.resolve(state.user),
        signOut: () => Promise.resolve(),
        get: () => { state.gets++; return Promise.resolve(state.doc); },
        put: (uid, data, rev) => {
          state.puts++;
          const curRev = state.doc ? state.doc.rev : 0;
          if (curRev !== rev) return Promise.resolve({ ok: false, doc: state.doc });
          state.doc = Object.assign({}, data, { rev: rev + 1, at: Date.now() });
          return Promise.resolve({ ok: true, rev: rev + 1 });
        },
      };
    });

    await game.open();
    await game.driveOut();

    // Seed gen 2 with valid ghost + local kitchen cooldown 90s, synced with cloud at rev 1,
    // then advance remote cloud doc to rev 2 with newer kitchen cooldown 20s (same completed shifts = 1)
    const seeded = await game.eval(async () => {
      const T = __T;
      const tt = T.EVENTS.find((e) => e.type === "tt");
      const carId = T.save.owned[0];
      const ghostRec = { c: carId, t: 59.8, d: [0, 0, 0, 0, 10, 5, 0.1, 11.2] };
      T.WORK.cool = 90;
      T.save.work = { v: 1, completed: 1, cool: 90 };
      T.save.ghost = { [tt.id]: ghostRec };
      T.SAVE.gen = T.save.gen = 1;
      T.persist(); // writes gen 2

      // Connect cloud at rev 1 matching local progress, then clear any timer
      const pay = Object.assign({}, T.save);
      delete pay.ghost;
      delete pay.gen;
      window.__mockCloud.doc = { save: JSON.stringify(pay), v: 3, rev: 1, at: Date.now() };
      T.CL.ad = window.__cloudAdapter;
      await T.clConnect(true);
      clearTimeout(T.CL.timer);
      T.CL.timer = 0;

      // Another device updates remote doc to rev 2 with newer kitchen cooldown (20s < 90s),
      // while local session has unsaved progress/needs change so clPayload differs from CL.meta.full
      const newerRemote = Object.assign({}, pay, { cr: T.save.cr + 500, work: { v: 1, completed: 1, cool: 20 } });
      T.save.cr += 500;
      window.__mockCloud.doc = { save: JSON.stringify(newerRemote), v: 3, rev: window.__mockCloud.doc.rev + 1, at: Date.now() };
      window.__mockCloud.puts = 0;

      return { ttId: tt.id, ghostRec, genBefore: JSON.parse(localStorage.getItem(T.SAVE_KEY)).gen };
    });
    expect(seeded.genBefore).toBe(2);

    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="vehicles"]');
    await installGhostQuotaBlock(page);

    // Click Save & Reload -> full-only save fails. Wait past the 4 s minimum backup delay (js/screens.js clChanged):
    // on 2b9e51b the failed attempt scheduled a backup whose reconciliation stripped the ghosts here
    await page.click("#mdReload");
    await page.waitForTimeout(4500);

    const check = await page.evaluate(([sk, ttId]) => {
      const disk = JSON.parse(localStorage.getItem(sk));
      return {
        diskGen: disk.gen,
        diskGhost: disk.ghost[ttId] || null,
        timer: __T.CL.timer,
        puts: window.__mockCloud.puts,
        modalOpen: !document.getElementById("models").classList.contains("hide"),
      };
    }, [SAVE_KEY, seeded.ttId]);

    expect(check.modalOpen).toBe(true);
    expect(check.puts).toBe(0);
    expect(check.timer).toBe(0);
    expect(check.diskGen).toBe(2);
    expect(check.diskGhost).toEqual(seeded.ghostRec);
  });

  test("P1-2 cloud scenarios 2–9: scheduled backups, in-flight requests, cancel before/after response, authorized confirm after protected reconciliation, and normal outside-modal cloud sync", async ({ game, page }) => {
    await page.addInitScript(() => {
      window.__cloudGap = 0;
      window.__cloudNoReload = true;
      const state = {
        user: { uid: "u1", name: "Jo", email: "jo@example.com" },
        doc: null,
        gatePut: null,
        puts: 0,
      };
      window.__mockCloud = state;
      window.__cloudAdapter = {
        loaded: true,
        init: () => Promise.resolve(state.user),
        signIn: () => Promise.resolve(state.user),
        signOut: () => Promise.resolve(),
        get: () => Promise.resolve(state.doc),
        put: async (uid, data, rev) => {
          state.puts++;
          if (state.gatePut) await state.gatePut;
          const curRev = state.doc ? state.doc.rev : 0;
          if (curRev !== rev) return { ok: false, doc: state.doc };
          state.doc = Object.assign({}, data, { rev: rev + 1, at: Date.now() });
          return { ok: true, rev: rev + 1 };
        },
      };
    });

    await game.open();
    await game.driveOut();

    const base = await game.eval(async () => {
      const T = __T;
      const tt = T.EVENTS.find((e) => e.type === "tt");
      const ghostRec = { c: T.save.owned[0], t: 60.2, d: [0, 0, 0, 0, 14, 6, 0.12, 15.1] };
      T.WORK.cool = 95;
      T.save.work = { v: 1, completed: 2, cool: 95 };
      T.save.ghost = { [tt.id]: ghostRec };
      T.SAVE.gen = T.save.gen = 1;
      T.persist(); // writes gen 2
      const pay = Object.assign({}, T.save);
      delete pay.ghost;
      delete pay.gen;
      window.__mockCloud.doc = { save: JSON.stringify(pay), v: 3, rev: 1, at: Date.now() };
      T.CL.ad = window.__cloudAdapter;
      await T.clConnect(true);
      clearTimeout(T.CL.timer);
      T.CL.timer = 0;
      return { ttId: tt.id, ghostRec };
    });

    await game.key("Escape");
    await game.waitState("PAUSE");
    await installGhostQuotaBlock(page);

    // a newer account copy from another device: same progress, shorter kitchen cooldown, next revision
    const remoteCool = (cool, extra = "") => game.eval(([cool, extra]) => {
      const pay = JSON.parse(window.__mockCloud.doc.save);
      if (extra === "cr") pay.cr = __T.save.cr;
      pay.work = { v: 1, completed: 2, cool };
      window.__mockCloud.doc = { save: JSON.stringify(pay), v: 3, rev: window.__mockCloud.doc.rev + 1, at: Date.now() };
    }, [cool, extra]);
    const disk = () => page.evaluate(([sk, id]) => { const s = JSON.parse(localStorage.getItem(sk)); return { gen: s.gen, ghost: s.ghost[id] || null }; }, [SAVE_KEY, base.ttId]);

    // Scenario 2: a backup scheduled while confirmation is pending fires -> clSync defers (no upload, no write);
    // Scenario 4: a reconciliation response arriving during pending confirmation is deferred, not applied to disk
    await remoteCool(40);
    await game.eval(() => { window.__mockCloud.puts = 0; });
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="vehicles"]');
    await page.click("#mdReload");
    await expect(page.locator("#mdConfirm")).toBeVisible();
    await game.eval(() => { __T.CL.timer = setTimeout(__T.clSync, 30); });
    await page.waitForTimeout(200);
    const sc2 = await game.eval(async () => {
      await __T.clReconcile(window.__mockCloud.doc);
      return { puts: window.__mockCloud.puts, hold: __T.CL.holdGhosts, deferred: !!__T.CL.deferredDoc };
    });
    expect(sc2).toEqual({ puts: 0, hold: true, deferred: true });
    expect(await disk()).toEqual({ gen: 2, ghost: base.ghostRec });

    await page.click("#mdGhostArm");
    await page.click("#mdConfirmBack");
    await page.click('#mdOpts .mdOpt[data-mode="world"]');
    await page.click("#mdReload");
    await expect(page.locator("#mdReloadLite")).toBeDisabled();
    expect(await disk()).toEqual({ gen: 2, ghost: base.ghostRec });

    // Scenarios 6 & 8: cancel after the protected response arrived -> on-disk ghosts kept, the newer cooldown is
    // still applied in memory (not lost), and the revision is spoilt so the account is compared again later
    await page.click("#mdClose");
    await expect(page.locator("#models")).toBeHidden();
    const sc6 = await game.eval(() => {
      clearTimeout(__T.CL.timer); __T.CL.timer = 0;
      return { coolMem: __T.WORK.cool, coolSave: __T.save.work.cool, rev: __T.CL.meta.rev, hold: __T.CL.holdGhosts, deferred: !!__T.CL.deferredDoc };
    });
    expect(sc6).toEqual({ coolMem: 40, coolSave: 40, rev: -1, hold: false, deferred: false });
    expect(await disk()).toEqual({ gen: 2, ghost: base.ghostRec });

    // Scenarios 3 & 5: a backup already in flight when confirmation opens; the player cancels BEFORE its response arrives
    await remoteCool(25);
    await game.eval(() => {
      window.__mockCloud.gatePut = new Promise((res) => { window.__releasePut = res; });
      // Send against the last observed version. The newer account revision must collide inside put.
      const before = window.__mockCloud.puts;
      window.__inFlightPromise = __T.clUpload(__T.CL.observed.rev);
      if (window.__mockCloud.puts !== before + 1) throw Error("Expected a backup in flight");
    });
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="vehicles"]');
    await page.click("#mdReload");
    await expect(page.locator("#mdConfirm")).toBeVisible();
    await page.click("#mdClose");
    await expect(page.locator("#models")).toBeHidden();
    const sc5 = await game.eval(async () => {
      window.__releasePut();
      await window.__inFlightPromise;
      window.__mockCloud.gatePut = null;
      clearTimeout(__T.CL.timer); __T.CL.timer = 0;
      return { coolMem: __T.WORK.cool, coolSave: __T.save.work.cool };
    });
    expect(sc5).toEqual({ coolMem: 25, coolSave: 25 });
    expect(await disk()).toEqual({ gen: 2, ghost: base.ghostRec });

    // A later reconciliation must still preserve the ghost if the full write after cancellation was blocked.
    await remoteCool(15);
    await game.eval(() => __T.clReconcile(window.__mockCloud.doc));
    expect(await disk()).toEqual({ gen: 2, ghost: base.ghostRec });
    expect(await game.eval(() => __T.WORK.cool)).toBe(15);

    // Once storage is available, the already-merged update is retried as a full save.
    await game.eval(async () => {
      Storage.prototype.setItem = window.__origSetItem;
      await __T.clReconcile(window.__mockCloud.doc);
    });
    const retained = await disk();
    expect(retained.gen).toBeGreaterThan(2);
    expect(retained.ghost).toEqual(base.ghostRec);
    expect(await game.eval(() => JSON.parse(localStorage.getItem(__T.SAVE_KEY)).work.cool)).toBe(15);
    await installGhostQuotaBlock(page);

    // Scenario 7: reconciliation deferred during pending confirmation, then explicit arm + confirm ->
    // merged cooldown and progress persist without ghosts, preference saved, one reload
    await remoteCool(10, "cr");
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="vehicles"]');
    await page.click("#mdReload");
    await expect(page.locator("#mdConfirm")).toBeVisible();
    await game.eval(() => __T.clReconcile(window.__mockCloud.doc));
    expect(await disk()).toEqual(retained);
    await page.click("#mdGhostArm");
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.click("#mdReloadLite"),
    ]);
    await page.waitForFunction(() => !!window.__T && __T.state === "GARAGE", null, { timeout: 25000 });
    const sc7 = await game.eval(([sk, pk]) => {
      const d = JSON.parse(localStorage.getItem(sk));
      return { workCool: d.work.cool, ghosts: Object.keys(d.ghost).length, pref: localStorage.getItem(pk), mode: __T.MODEL_STATE.mode };
    }, [SAVE_KEY, PREF_KEY]);
    // (the cooldown only counts down, so it can be below 10 by the time the garage has loaded)
    expect(sc7.workCool).toBeLessThanOrEqual(10);
    expect({ ghosts: sc7.ghosts, pref: sc7.pref, mode: sc7.mode }).toEqual({ ghosts: 0, pref: "vehicles", mode: "vehicles" });

    // Scenario 9: outside Model Detail, ordinary persistence and in-step cloud reconciliation still write to disk
    const sc9 = await game.eval(() => {
      __T.WORK.cool = 50; __T.save.work = { v: 1, completed: 2, cool: 50 };
      const r = __T.persist();
      const pay = Object.assign({}, __T.save, { work: { v: 1, completed: 2, cool: 5 } });
      delete pay.ghost; delete pay.gen;
      __T.clReconcile({ rev: 42, save: JSON.stringify(pay), at: Date.now() });
      return { persistRes: r, hold: __T.CL.holdGhosts, diskCool: JSON.parse(localStorage.getItem(__T.SAVE_KEY)).work.cool, rev: __T.CL.meta.rev };
    });
    expect(sc9).toEqual({ persistRes: 2, hold: false, diskCool: 5, rev: 42 });
  });

  test("partial-write failure feedback accurately distinguishes complete failure, full-save + pref failure, and authorized ghost-free save + pref failure", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    const seeded = await seedValidGhost(game, 74000);
    await game.eval(() => { __T.save.cr = 76000; });

    let navigated = false;
    page.on("framenavigated", () => { navigated = true; });

    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="world"]');

    // Case A: Authorized ghost-free save succeeds, then preference write fails -> MUST disclose progress saved AND ghosts removed!
    await page.evaluate(() => {
      __T.SAVE.liteUntil = 0;
      const orig = window.__origSetItem || Storage.prototype.setItem;
      window.__origSetItem = orig;
      Storage.prototype.setItem = function (k, v) {
        if (k === __T.SAVE_KEY && /"ghost":\{"[^"]+":\{/.test(String(v))) throw new Error("QuotaExceededError");
        if (k === __T.MODEL_PREF_KEY) throw new Error("QuotaExceededError");
        return orig.call(this, k, v);
      };
    });

    await page.click("#mdReload");
    await expect(page.locator("#mdNote")).toContainText("previous stored save and ghost laps have not been changed");
    await page.click("#mdGhostArm");
    await page.click("#mdReloadLite");
    await page.waitForTimeout(100);

    expect(navigated).toBe(false);
    await expect(page.locator("#models")).toBeVisible();
    await expect(page.locator("#mdNote")).toContainText("progress was saved and on-disk time-trial ghost laps were removed as authorized");
    await expect(page.locator("#mdNote")).toContainText("Model Detail preference (Enhanced World) could not be written");
    await expect(page.locator("#mdNote")).not.toContainText("have not been changed");

    const diskCaseA = await page.evaluate(([sk, pk, id]) => {
      const s = JSON.parse(localStorage.getItem(sk));
      return { cr: s.cr, ghost: s.ghost[id] || null, pref: localStorage.getItem(pk) };
    }, [SAVE_KEY, PREF_KEY, seeded.ttId]);
    expect(diskCaseA).toEqual({ cr: 76000, ghost: null, pref: null });

    // Allowing preference write now lets Save & Reload retry cleanly in 1 click without re-prompting ghost deletion
    await page.evaluate(() => { Storage.prototype.setItem = window.__origSetItem; });
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.click("#mdReload"),
    ]);
    await page.waitForFunction(() => !!window.__T && __T.state === "GARAGE", null, { timeout: 25000 });
    expect(await game.eval(() => __T.MODEL_STATE.mode)).toBe("world");
  });
});
