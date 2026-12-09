const { test, expect } = require("./support/game");

// How to play (index.html #howto, js/screens.js finishArrival): after every opening flyover, before the Wardrobe room.
// A computer is shown the keys, a phone the touch controls; the page fits the screen and Continue stays in reach.
const layout = (page) => page.evaluate(() => {
  const grid = document.getElementById("howGrid"), go = document.getElementById("howGo").getBoundingClientRect();
  const panel = document.getElementById("howPanel").getBoundingClientRect();
  return { gridScroll: grid.scrollHeight - grid.clientHeight, overflowY: getComputedStyle(grid).overflowY,
    left: panel.left, right: panel.right, top: panel.top, goBottom: go.bottom, w: innerWidth, h: innerHeight };
});

test("the flyover ends on How to play, and Continue goes on into the Wardrobe room", async ({ game, page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await game.open({ autostart: false });
  await page.locator("#lstart").click({ timeout: 180000 });
  await game.waitState("ARRIVAL");
  await expect(page.locator("#arrival")).toBeVisible();
  // Space skips the flyover. Released over the newly focused Continue, it mustn't press it too
  await page.keyboard.press("Space");
  await expect(page.locator("#howto")).toBeVisible();
  await expect(page.locator("#arrival")).toBeHidden();
  await expect(page.locator("#howGo")).toBeFocused();
  await page.waitForTimeout(400);
  expect(await game.eval(() => __T.state)).toBe("ARRIVAL");
  await expect(page.locator("#howto")).toBeVisible();
  await expect(page.locator("#howNew li")).toHaveCount(4);
  await expect(page.locator("#howto .kb").first()).toBeVisible();
  await expect(page.locator("#howto .tc").first()).toBeHidden();
  // on a laptop screen it all fits, Continue included, with nothing to scroll
  const fit = await layout(page);
  expect(fit.gridScroll).toBeLessThanOrEqual(1);
  expect(fit.goBottom).toBeLessThanOrEqual(fit.h);
  await page.keyboard.press("Enter");
  await game.waitState("WARDROBE");
  await expect(page.locator("#howto")).toBeHidden();
  await expect(page.locator("#wardrobe")).toBeVisible();
});

test("How to play shows on every opening, reduced motion included", async ({ game, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (let opening = 0; opening < 2; opening++) {
    await game.open({ autostart: false });
    await page.locator("#lstart").click({ timeout: 180000 });
    await expect(page.locator("#howto")).toBeVisible();
    await page.locator("#howGo").click();
    await game.waitState("WARDROBE");
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test("How to play shows the touch controls and fits upright and sideways", async ({ game, page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await game.open({ autostart: false, realFonts: true });
    await page.locator("#lstart").tap({ timeout: 180000 });
    await expect(page.locator("#howto")).toBeVisible();
    await expect(page.locator("#howto .tc").first()).toBeVisible();
    await expect(page.locator("#howto .kb").first()).toBeHidden();
    await page.evaluate(() => document.fonts.ready);
    for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 320, height: 568 }]) {
      await page.setViewportSize(size);
      const m = await layout(page);
      expect(m.left, `${size.width}px`).toBeGreaterThanOrEqual(0);
      expect(m.right, `${size.width}px`).toBeLessThanOrEqual(m.w);
      expect(m.top, `${size.width}px`).toBeGreaterThanOrEqual(0);
      expect(m.goBottom, `Continue on screen at ${size.width}x${size.height}`).toBeLessThanOrEqual(m.h);
      expect(m.overflowY).toBe("auto");
      if (size.width === 390) expect(m.gridScroll, "all touch instructions fit at 390×844").toBeLessThanOrEqual(1);
    }
    await page.locator("#howGo").tap();
    await game.waitState("WARDROBE");
  });
});
