// Regression tests for Port Meridien UI/UX modernization (design system, 2-column desktop Pause Hub,
// Map HUD hiding, DESIGN HOME portrait grid, #keys readability, and multi-viewport layout hygiene).
const { test, expect } = require("./support/game");

const overlap = (a, b) =>
  a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

test("opening the map hides the HUD and closing restores it cleanly", async ({ game, page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await game.open();
  await game.driveOut();
  await expect(page.locator("#hud")).toBeVisible();
  await page.keyboard.press("KeyM");
  await game.waitState("MAP");
  await expect(page.locator("#map")).toBeVisible();
  await expect(page.locator("#hud")).toBeHidden();
  await expect(page.locator("#chips")).toBeHidden();
  await page.keyboard.press("Escape");
  await game.waitState("DRIVE");
  await expect(page.locator("#hud")).toBeVisible();
  await expect(page.locator("#chips")).toBeVisible();
});

test("Desktop Pause Hub uses a 2-column grid and fits inside 1366x768", async ({ game, page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await game.open();
  await game.driveOut();
  await page.keyboard.press("Escape");
  await game.waitState("PAUSE");
  const m = await page.evaluate(() => {
    const card = document.querySelector("#pause .card");
    const st = getComputedStyle(card);
    return {
      display: st.display,
      cols: st.gridTemplateColumns.split(" ").length,
      fits: card.getBoundingClientRect().height <= window.innerHeight,
    };
  });
  expect(m.display).toBe("grid");
  expect(m.cols).toBe(2);
  expect(m.fits).toBe(true);
});

test.describe("390x844 mobile portrait DESIGN HOME", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("DESIGN HOME action bar keeps BUY/TURN/SELL/DONE fully inside the viewport", async ({ game, page }) => {
    await game.open();
    await game.waitState("GARAGE");
    await page.locator("#gDesign").click();
    await expect(page.locator("#hd")).toBeVisible();
    for (const id of ["#hdBuy", "#hdTurn", "#hdSell", "#hdDone"]) {
      const box = await page.locator(id).boundingBox();
      expect(box).toBeTruthy();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
  });
});

for (const [name, w, h, mobile] of [
  ["320x568", 320, 568, true],
  ["390x844", 390, 844, true],
  ["844x390", 844, 390, true],
  ["768x1024", 768, 1024, true],
  ["1366x768", 1366, 768, false],
  ["1920x1080", 1920, 1080, false],
]) {
  test.describe(`viewport ${name}`, () => {
    test.use({ viewport: { width: w, height: h }, isMobile: mobile && w < 700, hasTouch: mobile });
    test(`${name}: garage has zero horizontal overflow and no #gbar/#gpick overlap`, async ({ game, page }) => {
      await game.open();
      await game.waitState("GARAGE");
      const r = await page.evaluate(() => {
        const box = (sel) => {
          const e = document.querySelector(sel);
          if (!e) return null;
          const st = getComputedStyle(e);
          if (st.display === "none" || st.visibility === "hidden") return null;
          const b = e.getBoundingClientRect();
          return b.width && b.height ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height } : null;
        };
        return {
          hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          gbar: box("#gbar"),
          gpick: box("#gpick"),
          drive: box("#drive"),
        };
      });
      expect(r.hOverflow).toBe(false);
      expect(overlap(r.gbar, r.gpick)).toBe(false);
      expect(r.drive.height).toBeGreaterThanOrEqual(42);
    });
  });
}
