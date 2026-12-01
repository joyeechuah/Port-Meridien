// Experimental Model Detail settings (Pause -> MODEL DETAIL):
// default Classic mode, localStorage persistence, URL override precedence,
// invalid preference recovery, non-spamming GLB failure fallback, save/multiplayer
// isolation, keyboard accessibility, and desktop/mobile responsive touch targets.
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

  test("selecting options persists locally without auto-reloading, warns during active contract, and allows safe cancel", async ({ game, page }) => {
    await game.open();
    await game.driveOut();

    // Start an active contract so the reload caution path is exercised
    await game.eval(() => { __T.jobStart(__T.JOBS[0]); });
    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await expect(page.locator("#models")).toBeVisible();
    await expect(page.locator('#mdOpts .mdOpt[data-mode="classic"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mdReload")).toBeHidden();

    // Pick Enhanced Vehicles -> saved immediately, reload button shown, active-contract warning shown
    await page.click('#mdOpts .mdOpt[data-mode="vehicles"]');
    await expect(page.locator('#mdOpts .mdOpt[data-mode="vehicles"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mdReload")).toBeVisible();
    await expect(page.locator("#mdNote")).toContainText("contract");
    expect(await page.evaluate((k) => localStorage.getItem(k), PREF_KEY)).toBe("vehicles");

    // Pick Enhanced World
    await page.click('#mdOpts .mdOpt[data-mode="world"]');
    await expect(page.locator('#mdOpts .mdOpt[data-mode="world"]')).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate((k) => localStorage.getItem(k), PREF_KEY)).toBe("world");

    // Close without reloading -> contract remains intact, active mode remains classic
    await page.click("#mdClose");
    await expect(page.locator("#models")).toBeHidden();
    await expect(page.locator("#pModels")).toHaveText("MODEL DETAIL: WORLD (EXP)");
    const stillActive = await game.eval(() => ({
      hasJob: !!__T.job,
      activeMode: __T.MODEL_STATE.mode,
    }));
    expect(stillActive).toEqual({ hasJob: true, activeMode: "classic" });

    // Reopen and switch back to Classic -> reload button hides cleanly
    await page.click("#pModels");
    await page.click('#mdOpts .mdOpt[data-mode="classic"]');
    await expect(page.locator("#mdReload")).toBeHidden();
    expect(await page.evaluate((k) => localStorage.getItem(k), PREF_KEY)).toBe("classic");
  });

  test("persisted Enhanced Vehicles loads vehicle/boat GLBs only; Enhanced World also loads rigged humanoid; reload URL strips debug params only", async ({ game, page }) => {
    const glbUrls = [];
    page.on("request", (req) => {
      if (/\.glb(\?|$)/.test(req.url())) glbUrls.push(new URL(req.url()).pathname);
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
      cleanedUrl: __T.modelBuildReloadUrl("http://127.0.0.1:4173/?models=glb&char=glb&scale=1&shadows=off"),
    }));
    expect(vehState).toEqual({
      mode: "vehicles",
      modelsOn: true,
      charOn: false,
      cleanedUrl: "http://127.0.0.1:4173/?scale=1&shadows=off",
    });

    // Exit car on foot: in Enhanced Vehicles mode, humanoid GLB must never be requested
    await game.park();
    await game.eval(() => { __T.footExit(); });
    await page.waitForTimeout(250);
    expect(glbUrls.some((p) => p.includes("/vehicles/") || p.includes("/boats/"))).toBe(true);
    expect(glbUrls.some((p) => p.includes("humanoid-proto-1.glb"))).toBe(false);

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
  });

  test("URL switches override saved preference for current session without overwriting localStorage", async ({ game, page }) => {
    const glbRequests = [];
    page.on("request", (req) => {
      if (/\.glb(\?|$)|GLTFLoader\.js/.test(req.url())) glbRequests.push(req.url());
    });

    // Stored "world" overridden by ?models=classic
    await page.addInitScript((k) => { localStorage.setItem(k, "world"); }, PREF_KEY);
    await game.open({ path: "/index.html?models=classic" });
    await game.driveOut();

    const s1 = await game.eval(() => ({
      state: __T.MODEL_STATE,
      stored: localStorage.getItem(__T.MODEL_PREF_KEY),
      modelsOn: __T.MODELS.on,
      charOn: __T.CHAR_GLB.on,
      resolvedGlb: __T.modelModeResolve("?models=glb", "classic"),
      resolvedWorld: __T.modelModeResolve("?models=glb&char=glb", "classic"),
      resolvedClassic: __T.modelModeResolve("?models=classic", "world"),
    }));
    expect(s1.state).toEqual({ mode: "classic", source: "url" });
    expect(s1.stored).toBe("world");
    expect(s1.modelsOn).toBe(false);
    expect(s1.charOn).toBe(false);
    expect(glbRequests).toEqual([]);
    expect(s1.resolvedGlb).toEqual({ mode: "vehicles", source: "url" });
    expect(s1.resolvedWorld).toEqual({ mode: "world", source: "url" });
    expect(s1.resolvedClassic).toEqual({ mode: "classic", source: "url" });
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

  test("GLB load failures fall back cleanly with a single non-spamming notice, keep saved preference, and allow rollback to Classic", async ({ game, page }) => {
    game.allowErrors.push(/404|Not Found|\.glb|Failed to load resource/i);
    await page.route("**/*.glb", (route) => route.fulfill({ status: 404, body: "missing" }));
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
      charReady: __T.CHAR_GLB.ready,
      fallbackToasts: [...document.querySelectorAll("#toasts .toast b")].filter((b) => b.textContent === "CLASSIC FALLBACK ACTIVE").length,
    }));
    expect(info.stored).toBe("world");
    expect(info.failedCount).toBeGreaterThanOrEqual(2);
    expect(info.failureNotified).toBe(true);
    expect(info.charReady).toBe(false);
    expect(info.fallbackToasts).toBeLessThanOrEqual(1);

    // Pause -> MODEL DETAIL shows fallback status and lets player roll back to Classic
    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await expect(page.locator("#mdNote")).toContainText("procedural fallback");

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

  test("keyboard navigation (Arrow keys, Enter/Space, Tab containment, Escape restore) works cleanly", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    await game.key("Escape");
    await game.waitState("PAUSE");
    await page.click("#pModels");
    await expect(page.locator("#models")).toBeVisible();

    expect(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-mode"))).toBe("classic");
    await page.keyboard.press("ArrowDown");
    expect(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-mode"))).toBe("vehicles");
    await page.keyboard.press("Space");
    await expect(page.locator('#mdOpts .mdOpt[data-mode="vehicles"]')).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("ArrowUp");
    expect(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute("data-mode"))).toBe("classic");
    await page.keyboard.press("Enter");
    await expect(page.locator('#mdOpts .mdOpt[data-mode="classic"]')).toHaveAttribute("aria-pressed", "true");

    expect(await page.evaluate(() => document.getElementById("pause").inert)).toBe(true);
    await game.key("Escape");
    await expect(page.locator("#models")).toBeHidden();
    expect(await page.evaluate(() => document.getElementById("pause").inert)).toBe(false);
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe("pModels");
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
