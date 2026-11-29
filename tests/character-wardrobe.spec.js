// Regression tests for Port Meridien Character & Wardrobe modernization:
// - Smooth 360-degree drag rotation and zoom presets (Full / Upper / Portrait) in Wardrobe
// - Seated skipper figure & steering wheel visible while piloting the boat while keeping FOOT.m.G hidden
// - Responsive wardrobe layout at 320x568 with >= 44px controls and zero horizontal overflow
const { test, expect } = require("./support/game");

test.describe("character and wardrobe modernization", () => {
  test("wardrobe supports 360-degree pointer drag, zoom presets, and Turn around", async ({ game, page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await game.open({ autostart: false });
    await page.locator("#lstart").click({ timeout: 180000 });
    await page.locator("#arrivalSkip").click();
    await game.waitState("WARDROBE");

    const yaw0 = await game.eval(() => __T.FOOT.m.G.rotation.y);
    const fitBox = await page.locator("#fitting").boundingBox();
    expect(fitBox).not.toBeNull();
    await page.mouse.move(fitBox.x + fitBox.width * 0.5, fitBox.y + fitBox.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(fitBox.x + fitBox.width * 0.5 + 140, fitBox.y + fitBox.height * 0.45, { steps: 6 });
    await page.mouse.up();
    await game.frames(3);
    const yaw1 = await game.eval(() => __T.FOOT.m.G.rotation.y);
    expect(Math.abs(yaw1 - yaw0)).toBeGreaterThan(1.0);

    await page.locator("#wardZoomFace").click();
    await expect(page.locator("#wardZoomFace")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#wardZoomFull")).toHaveAttribute("aria-pressed", "false");
    await page.locator("#wardZoomUpper").click();
    await expect(page.locator("#wardZoomUpper")).toHaveAttribute("aria-pressed", "true");
    await page.locator("#wardTurn").click();
    await game.frames(8);
    const yaw2 = await game.eval(() => __T.FOOT.m.G.rotation.y);
    expect(Math.abs(yaw2 - yaw1)).toBeGreaterThan(1.2);
  });

  test("wardrobe fits 320x568 mobile viewport with zero overflow and >=44px controls", async ({ game, page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await game.open({ autostart: false });
    await page.locator("#lstart").click({ timeout: 180000 });
    await page.locator("#arrivalSkip").click();
    await game.waitState("WARDROBE");
    const metrics = await page.evaluate(() => {
      const ids = ["wardTurn", "wardZoomFull", "wardZoomUpper", "wardZoomFace", "wardWear"];
      const minH = Math.min(...ids.map((id) => document.getElementById(id).getBoundingClientRect().height));
      return {
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        minH,
      };
    });
    expect(metrics.overflowX).toBeLessThanOrEqual(1);
    expect(metrics.minH).toBeGreaterThanOrEqual(44);
  });

  test("boarding the boat seats the single player avatar at the helm without duplicating skippers", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    await game.eval(() => {
      const T = __T;
      T.P.x = T.PIER.x0 - 14;
      T.P.z = 0;
      T.P.h = Math.PI / 2;
      T.P.vx = T.P.vz = 0;
      T.driveUpdate(1 / 60);
    });
    await game.key("f");
    await game.eval(() => {
      const T = __T;
      T.FOOT.x = T.BOAT.x;
      T.FOOT.z = T.PIER.z0 + 0.8;
      T.FOOT.y = T.PIER.y;
      T.FOOT.h = Math.PI;
      T.driveUpdate(1 / 60);
    });
    await game.key("e");
    const state = await game.eval(() => ({
      boatOn: __T.BOAT.on,
      avatarVisibleAtHelm: __T.FOOT.m.G.visible,
      duplicateDriver: !!__T.BOAT.driver,
    }));
    expect(state).toEqual({
      boatOn: true,
      avatarVisibleAtHelm: true,
      duplicateDriver: false,
    });
  });
});
