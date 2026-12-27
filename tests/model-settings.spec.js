// Experimental Model Detail settings (Pause -> MODEL DETAIL):
// default Classic mode, staged selection, safe Save & Reload write verification,
// strict URLSearchParams override & conflict handling, invalid preference recovery,
// live non-spamming GLB failure fallback, save/multiplayer isolation,
// full modal keyboard focus trap (#pause + #hud inert), z-index above toasts,
// and desktop/mobile responsive touch targets.
const { test, expect } = require("./support/game");

const PREF_KEY = "port-meridien-models";

test.describe("Experimental Model Detail settings", () => {
  test("defaults to Classic with zero GLB or GLTFLoader network requests", async ({ game, page }) => {
    const assetRequests = [];
    page.on("request", (req) => {
      const u = req.url();
      if (/\.glb(\?|$)|GLTFLoader\.js/.test(u)) assetRequests.push(u);
    });

    await game.open();
    await game.driveOut();

    const state = await game.eval(() => ({
      mode: __T.MODEL_STATE.mode,
      source: __T.MODEL_STATE.source,
      modelsOn: __T.MODELS.on,
      charOn: __T.CHAR_GLB.on,
      stored: localStorage.getItem(__T.MODEL_PREF_KEY),
    }));
    expect(state).toEqual({
      mode: "classic",
      source: "pref",
      modelsOn: false,
      charOn: false,
      stored: null,
    });
    expect(assetRequests).toEqual([]);

    await game.key("Escape");
    await game.waitState("PAUSE");
    await expect(page.locator("#pModels")).toHaveText("MODEL DETAIL: CLASSIC");
  });

  test("stages selection without mutating storage until Save & Reload, warns for active contract and house party, and discards on Close", async ({ game, page }) => {
    await game.open();
    await game.driveOut();

    // Start an active contract, pause, and mark an active house party
    await game.eval(() => { __T.jobStart(__T.JOBS[0]); });
    await game.key("Escape");
    await game.waitState("PAUSE");
    await game.eval(() => { __T.PARTY.active = true; });
    await page.click("#pModels");
    await expect(page.locator("#models")).toBeVisible();
    await expect(page.locator('#mdOpts .mdOpt[data-mode="classic"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mdReload")).toBeHidden();

    // Pick Enhanced Vehicles -> staged only (storage untouched!), warning names garage return, contract, and house party
    await page.click('#mdOpts .mdOpt[data-mode="vehicles"]');
    await expect(page.locator('#mdOpts .mdOpt[data-mode="vehicles"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mdReload")).toBeVisible();
    await expect(page.locator("#mdNote")).toContainText("garage");
    await expect(page.locator("#mdNote")).toContainText("contract");
    await expect(page.locator("#mdNote")).toContainText("house party");
    expect(await page.evaluate((k) => localStorage.getItem(k), PREF_KEY)).toBeNull();

    // Close discards staged selection and preserves active contract & house party
    await page.click("#mdClose");
    await expect(page.locator("#models")).toBeHidden();
    await expect(page.locator("#pModels")).toHaveText("MODEL DETAIL: CLASSIC");
    const stillActive = await game.eval(() => ({
      hasJob: !!__T.job,
      partyActive: !!__T.PARTY.active,
      activeMode: __T.MODEL_STATE.mode,
      stored: localStorage.getItem(__T.MODEL_PREF_KEY),
    }));
    expect(stillActive).toEqual({ hasJob: true, partyActive: true, activeMode: "classic", stored: null });
  });

  test("Save & Reload preserves on-disk ghosts until distinct confirmation, rejects failed writes, and blocks duplicate activation", async ({ game, page }) => {
    await game.open();
    await game.driveOut();

    // Seed saved 74,000 CR + a genuinely valid time-trial ghost ({ c, t, d } on a real "tt" event) on disk, then raise in-memory balance to 75,000 CR
    const ttId = await game.eval(() => {
      const tt = __T.EVENTS.find((e) => e.type === "tt");
      __T.save.cr = 74000;
      __T.save.ghost = { [tt.id]: { c: __T.save.owned[0], t: 62.5, d: [0, 0, 0, 0, 10, 5, 0.1, 11.2] } };
      __T.saveTrim();
      __T.persist();
      __T.save.cr = 75000;
      return tt.id;
    });

    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="world"]');

    // 1) Progress write throws completely -> MUST NOT navigate, MUST NOT write preference, MUST preserve on-disk ghosts
    let navigated = false;
    page.on("framenavigated", () => { navigated = true; });
    await page.evaluate(() => {
      const orig = Storage.prototype.setItem;
      window.__origSetItem = orig;
      Storage.prototype.setItem = function (k, v) {
        if (k === __T.SAVE_KEY) throw new Error("QuotaExceededError");
        return orig.call(this, k, v);
      };
    });
    await page.click("#mdReload");
    await page.waitForTimeout(150);
    expect(navigated).toBe(false);
    await expect(page.locator("#models")).toBeVisible();
    await expect(page.locator("#mdReloadLite")).toBeVisible();
    await expect(page.locator("#mdReloadLite")).toBeDisabled();
    expect(await page.evaluate((k) => localStorage.getItem(k), PREF_KEY)).toBeNull();
    expect(await page.evaluate(([k, id]) => !!JSON.parse(localStorage.getItem(k)).ghost[id], ["port-meridien-v1", ttId])).toBe(true);

    // 2) Storage rejects full snapshot (with ghosts) while accepting stripped snapshot (ghost:{})
    //    Two consecutive activations of Save & Reload MUST NOT wipe on-disk ghosts or navigate!
    await page.click("#mdClose");
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="world"]');
    await page.evaluate(() => {
      __T.SAVE.liteUntil = 0;
      const orig = window.__origSetItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === __T.SAVE_KEY && /"ghost":\{"[^"]+":\{/.test(String(v))) throw new Error("QuotaExceededError");
        return orig.call(this, k, v);
      };
    });
    await page.evaluate(() => {
      document.getElementById("mdReload").click();
      document.getElementById("mdReload").click();
    });
    await page.waitForTimeout(150);
    expect(navigated).toBe(false);
    await expect(page.locator("#mdReload")).toBeDisabled();
    await expect(page.locator("#mdReloadLite")).toBeVisible();
    await expect(page.locator("#mdReloadLite")).toBeDisabled();
    await expect(page.locator("#mdNote")).toContainText("have not been changed");
    expect(await page.evaluate((k) => localStorage.getItem(k), PREF_KEY)).toBeNull();
    expect(await page.evaluate(([k, id]) => !!JSON.parse(localStorage.getItem(k)).ghost[id], ["port-meridien-v1", ttId])).toBe(true);

    // Closing after ghost-loss warning leaves on-disk ghosts 100% intact
    await page.click("#mdClose");
    expect(await page.evaluate(([k, id]) => !!JSON.parse(localStorage.getItem(k)).ghost[id], ["port-meridien-v1", ttId])).toBe(true);
    expect(await page.evaluate((k) => localStorage.getItem(k), PREF_KEY)).toBeNull();

    // 3) Preference write throws on full save -> MUST NOT navigate or falsely claim saved
    await page.evaluate(() => {
      __T.SAVE.liteUntil = 0;
      const orig = window.__origSetItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === __T.MODEL_PREF_KEY) throw new Error("SecurityError");
        return orig.call(this, k, v);
      };
    });
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="world"]');
    await page.click("#mdReload");
    await page.waitForTimeout(150);
    expect(navigated).toBe(false);
    await expect(page.locator("#models")).toBeVisible();
    await expect(page.locator("#mdNote")).toContainText("current progress and ghost laps were saved");

    // 4) Distinct two-step #mdGhostArm + #mdReloadLite confirmation under ghost-quota pressure saves 75,000 CR + world pref and reloads once
    await page.click("#mdClose");
    await page.evaluate(() => {
      __T.SAVE.liteUntil = 0;
      const orig = window.__origSetItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === __T.SAVE_KEY && /"ghost":\{"[^"]+":\{/.test(String(v))) throw new Error("QuotaExceededError");
        return orig.call(this, k, v);
      };
    });
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="world"]');
    await page.click("#mdReload");
    await expect(page.locator("#mdReloadLite")).toBeDisabled();
    await page.click("#mdGhostArm");
    await expect(page.locator("#mdReloadLite")).toBeEnabled();
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.click("#mdReloadLite"),
    ]);
    await page.waitForFunction(() => !!window.__T && __T.state === "GARAGE", { timeout: 25000 });
    const after = await game.eval(() => ({
      cr: __T.save.cr,
      mode: __T.MODEL_STATE.mode,
      stored: localStorage.getItem(__T.MODEL_PREF_KEY),
    }));
    expect(after).toEqual({ cr: 75000, mode: "world", stored: "world" });
  });

  test("persisted Enhanced Vehicles loads vehicle and boat GLBs only; Enhanced World loads humanoid too; reload URL preserves unrelated params and fragment", async ({ game, page }) => {
    const glbPaths = new Set();
    page.on("request", (req) => {
      if (/\.glb(\?|$)/.test(req.url())) glbPaths.add(new URL(req.url()).pathname);
    });

    await page.addInitScript((k) => {
      if (!localStorage.getItem(k)) localStorage.setItem(k, "vehicles");
    }, PREF_KEY);
    await game.open();
    await game.driveOut();

    const vehState = await game.eval(() => ({
      mode: __T.MODEL_STATE.mode,
      modelsOn: __T.MODELS.on,
      charOn: __T.CHAR_GLB.on,
      cleanedUrl: __T.modelBuildReloadUrl("http://127.0.0.1:4173/?models=glb&char=glb&tag=a&tag=b&scale=1#section"),
    }));
    expect(vehState).toEqual({
      mode: "vehicles",
      modelsOn: true,
      charOn: false,
      cleanedUrl: "http://127.0.0.1:4173/?tag=a&tag=b&scale=1#section",
    });

    // Exit car on foot: Enhanced Vehicles must request vehicle + boat GLBs, never humanoid-proto-1.glb
    await game.park();
    await game.eval(() => { __T.footExit(); });
    await page.waitForFunction(() => __T.MODELS.files.has("assets/models/harbour-boat-1.glb"), { timeout: 15000 });
    expect(glbPaths.has("/assets/models/harbour-boat-1.glb")).toBe(true);
    expect([...glbPaths].some((p) => p.startsWith("/assets/models/vehicles/"))).toBe(true);
    expect(glbPaths.has("/assets/models/characters/humanoid-proto-1.glb")).toBe(false);

    // Switch to Enhanced World via UI and click SAVE & RELOAD
    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="world"]');
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.click("#mdReload"),
    ]);
    await page.waitForFunction(() => !!window.__T && __T.state === "GARAGE", { timeout: 25000 });
    await game.driveOut();
    await game.park();
    await game.eval(() => { __T.footExit(); });
    await page.waitForFunction(() => __T.CHAR_GLB.ready === true, { timeout: 20000 });

    const worldState = await game.eval(() => ({
      mode: __T.MODEL_STATE.mode,
      charOn: __T.CHAR_GLB.on,
      charReady: __T.CHAR_GLB.ready,
    }));
    expect(worldState).toEqual({ mode: "world", charOn: true, charReady: true });
    expect(glbPaths.has("/assets/models/characters/humanoid-proto-1.glb")).toBe(true);
  });

  test("URL switches parse exact values strictly and reject malformed or conflicting duplicates without enabling experimental downloads", async ({ game, page }) => {
    const glbRequests = [];
    page.on("request", (req) => {
      if (/\.glb(\?|$)|GLTFLoader\.js/.test(req.url())) glbRequests.push(req.url());
    });

    // Malformed ?models=glb-disabled&char=glb/typo with no stored pref MUST stay Classic and request zero GLBs
    await game.open({ path: "/index.html?models=glb-disabled&char=glb/typo" });
    await game.driveOut();

    const s1 = await game.eval(() => ({
      state: __T.MODEL_STATE,
      modelsOn: __T.MODELS.on,
      charOn: __T.CHAR_GLB.on,
      validGlb: __T.modelModeResolve("?models=glb", "classic"),
      validWorld: __T.modelModeResolve("?models=glb&char=glb", "classic"),
      validClassic: __T.modelModeResolve("?models=classic", "world"),
      badModels: __T.modelModeResolve("?models=glb-disabled&char=glb/typo", "world"),
      badChar: __T.modelModeResolve("?models=glb&char=glb/typo", "classic"),
      conflictChar: __T.modelModeResolve("?models=glb&char=classic&char=glb", "classic"),
      conflictModels: __T.modelModeResolve("?models=glb&models=classic&char=glb", "world"),
    }));
    expect(s1.state).toEqual({ mode: "classic", source: "url" });
    expect(s1.modelsOn).toBe(false);
    expect(s1.charOn).toBe(false);
    expect(glbRequests).toEqual([]);
    expect(s1.validGlb).toEqual({ mode: "vehicles", source: "url" });
    expect(s1.validWorld).toEqual({ mode: "world", source: "url" });
    expect(s1.validClassic).toEqual({ mode: "classic", source: "url" });
    expect(s1.badModels).toEqual({ mode: "classic", source: "url" });
    expect(s1.badChar).toEqual({ mode: "vehicles", source: "url" });
    expect(s1.conflictChar).toEqual({ mode: "vehicles", source: "url" });
    expect(s1.conflictModels).toEqual({ mode: "classic", source: "url" });
  });

  test("malformed or outdated stored preference falls back safely to Classic", async ({ game, page }) => {
    const glbRequests = [];
    page.on("request", (req) => {
      if (/\.glb(\?|$)|GLTFLoader\.js/.test(req.url())) glbRequests.push(req.url());
    });

    await page.addInitScript((k) => { localStorage.setItem(k, "{corrupt-v99"); }, PREF_KEY);
    await game.open();
    await game.driveOut();

    const res = await game.eval(() => ({
      pref: __T.modelPrefGet(),
      state: __T.MODEL_STATE,
      modelsOn: __T.MODELS.on,
    }));
    expect(res).toEqual({
      pref: "classic",
      state: { mode: "classic", source: "pref" },
      modelsOn: false,
    });
    expect(glbRequests).toEqual([]);
  });

  test("GLB load failures emit exactly one fallback toast, live-refresh an already open dialog, keep saved preference, and allow rollback to Classic", async ({ game, page }) => {
    game.allowErrors.push(/404|Not Found|\.glb|Failed to load resource/i);
    let releaseDelayed;
    const gate = new Promise((res) => { releaseDelayed = res; });

    await page.route("**/*.glb", async (route) => {
      if (route.request().url().includes("delivery-van-2.glb")) {
        await gate;
      }
      return route.fulfill({ status: 404, body: "missing" });
    });
    await page.addInitScript((k) => {
      if (!localStorage.getItem(k)) localStorage.setItem(k, "world");
    }, PREF_KEY);

    await game.open();
    await game.driveOut();
    await game.park();
    await game.eval(() => { __T.footExit(); });
    await page.waitForFunction(() => __T.MODELS.failedCount >= 2 && __T.MODELS.failureNotified === true, { timeout: 15000 });

    const info = await game.eval(() => ({
      stored: localStorage.getItem(__T.MODEL_PREF_KEY),
      failedCount: __T.MODELS.failedCount,
      failureNotified: __T.MODELS.failureNotified,
      failureToastCount: __T.MODELS.failureToastCount,
      charReady: __T.CHAR_GLB.ready,
    }));
    expect(info.stored).toBe("world");
    expect(info.failedCount).toBeGreaterThanOrEqual(2);
    expect(info.failureNotified).toBe(true);
    expect(info.failureToastCount).toBe(1);
    expect(info.charReady).toBe(false);

    // Verify live refresh when a failure arrives while Model Detail is ALREADY open
    await game.key("Escape");
    await game.waitState("PAUSE");
    await game.eval(() => { __T.MODELS.failedCount = 0; });
    await page.click("#pModels");
    await expect(page.locator("#mdNote")).not.toContainText("procedural fallback");
    releaseDelayed();
    await expect(page.locator("#mdNote")).toContainText("procedural fallback", { timeout: 10000 });

    // Roll back to Classic via SAVE & RELOAD
    await page.click('#mdOpts .mdOpt[data-mode="classic"]');
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.click("#mdReload"),
    ]);
    await page.waitForFunction(() => !!window.__T && __T.state === "GARAGE", { timeout: 25000 });
    expect(await game.eval(() => __T.MODEL_STATE.mode)).toBe("classic");
  });

  test("save data and multiplayer packets remain intact and isolated across mode switches", async ({ game, page }) => {
    await game.open();
    await game.driveOut();

    await game.eval(() => {
      __T.save.cr = 77777;
      __T.save.outfit = "club";
      __T.persist();
    });

    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="world"]');
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.click("#mdReload"),
    ]);
    await page.waitForFunction(() => !!window.__T && __T.state === "GARAGE", { timeout: 25000 });
    await game.driveOut();

    const after = await game.eval(() => {
      const rawSave = JSON.parse(localStorage.getItem(__T.SAVE_KEY) || "{}");
      const pkt = __T.netState();
      return {
        cr: __T.save.cr,
        outfit: __T.save.outfit,
        mode: __T.MODEL_STATE.mode,
        saveKeys: Object.keys(rawSave),
        pktKeys: Object.keys(pkt),
      };
    });
    expect(after.cr).toBe(77777);
    expect(after.outfit).toBe("club");
    expect(after.mode).toBe("world");
    expect(after.saveKeys).not.toContain("models");
    expect(after.saveKeys).not.toContain("modelDetail");
    expect(after.pktKeys).not.toContain("models");
    expect(after.pktKeys).not.toContain("modelDetail");
  });

  test("keyboard focus trap keeps Tab and Shift+Tab inside #models, blocks background HUD/Photo Mode actions, and restores inert & focus on close", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await expect(page.locator("#models")).toBeVisible();

    const inertOpen = await page.evaluate(() => ({
      pause: document.getElementById("pause").inert,
      hud: document.getElementById("hud").inert,
      chips: document.getElementById("chips") ? document.getElementById("chips").inert : true,
      modalZ: Number(getComputedStyle(document.getElementById("models")).zIndex),
      toastZ: Number(getComputedStyle(document.getElementById("toasts")).zIndex),
    }));
    expect(inertOpen.pause).toBe(true);
    expect(inertOpen.hud).toBe(true);
    expect(inertOpen.chips).toBe(true);
    expect(inertOpen.modalZ).toBeGreaterThan(inertOpen.toastZ);

    // Shift+Tab from first option wraps to #mdClose inside #models (never escapes to #hud or #pause)
    expect(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-mode"))).toBe("classic");
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe("mdClose");
    expect(await page.evaluate(() => !!document.activeElement.closest("#models"))).toBe(true);

    // Forward Tab from #mdClose wraps back to first option inside #models
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-mode"))).toBe("classic");

    // Arrow keys + Space/Enter work; pressing V cannot enter Photo Mode while modal is open
    await page.keyboard.press("ArrowDown");
    expect(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-mode"))).toBe("vehicles");
    await page.keyboard.press("Space");
    await expect(page.locator('#mdOpts .mdOpt[data-mode="vehicles"]')).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("v");
    expect(await game.state()).toBe("PAUSE");
    await expect(page.locator("#models")).toBeVisible();

    // Escape closes modal, discards staged selection, and gives #pause and the focus on #pModels back. The driving HUD
    // behind Pause stays out of the keyboard's reach (bug hunt B09)
    await game.key("Escape");
    await expect(page.locator("#models")).toBeHidden();
    const afterClose = await page.evaluate(() => ({
      pause: document.getElementById("pause").inert,
      hud: document.getElementById("hud").inert,
      chips: document.getElementById("chips") ? document.getElementById("chips").inert : false,
      activeId: document.activeElement && document.activeElement.id,
    }));
    expect(afterClose).toEqual({ pause: false, hud: true, chips: true, activeId: "pModels" });
  });

  for (const vp of [
    { name: "desktop", width: 1280, height: 720, touchMin: 0 },
    { name: "mobile-portrait", width: 390, height: 844, touchMin: 44 },
    { name: "mobile-landscape", width: 844, height: 390, touchMin: 44 },
  ]) {
    test(`layout fits without overflow and preserves touch targets on ${vp.name} (${vp.width}x${vp.height})`, async ({ game, page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await game.open();
      await game.driveOut();
      await game.key("Escape");
      await game.waitState("PAUSE");

      const pModelsBox = await page.locator("#pModels").boundingBox();
      expect(pModelsBox).not.toBeNull();
      if (vp.touchMin) expect(pModelsBox.height).toBeGreaterThanOrEqual(vp.touchMin);

      await page.click("#pModels");
      await expect(page.locator("#models")).toBeVisible();
      await page.click('#mdOpts .mdOpt[data-mode="vehicles"]');
      await expect(page.locator("#mdReload")).toBeVisible();

      const metrics = await page.evaluate(() => {
        const card = document.querySelector("#models .card").getBoundingClientRect();
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          cardLeft: card.left,
          cardRight: card.right,
          cardHeight: card.height,
          innerW: window.innerWidth,
          innerH: window.innerHeight,
        };
      });
      expect(metrics.overflowX).toBe(false);
      expect(metrics.cardLeft).toBeGreaterThanOrEqual(0);
      expect(metrics.cardRight).toBeLessThanOrEqual(metrics.innerW + 0.5);
      expect(metrics.cardHeight).toBeLessThanOrEqual(metrics.innerH);

      for (const sel of [
        '#mdOpts .mdOpt[data-mode="classic"]',
        '#mdOpts .mdOpt[data-mode="vehicles"]',
        '#mdOpts .mdOpt[data-mode="world"]',
        "#mdReload",
        "#mdClose",
      ]) {
        const box = await page.locator(sel).boundingBox();
        expect(box, sel + " box").not.toBeNull();
        expect(box.height, sel + " height").toBeGreaterThanOrEqual(44);
        expect(box.width, sel + " width").toBeGreaterThanOrEqual(44);
      }
    });
  }
});
