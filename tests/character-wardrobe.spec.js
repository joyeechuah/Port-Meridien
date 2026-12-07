// Regression tests for Port Meridien Character & Wardrobe modernization:
// - Smooth 360-degree drag rotation and zoom presets (Full / Upper / Portrait) in Wardrobe
// - Seated skipper figure & steering wheel visible while piloting the boat while keeping FOOT.m.G hidden
// - Responsive wardrobe layout at 320x568 with >= 44px controls and zero horizontal overflow
const { test, expect } = require("./support/game");

test.describe("character and wardrobe modernization", () => {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 320, height: 568 }]) {
    const mobile = viewport.width === 320;
    test(`Wardrobe 2.0 previews a detached outfit at ${viewport.width}px${mobile ? " @webgl" : ""}`, async ({ game, page }) => {
      await page.setViewportSize(viewport);
      await game.open({ autostart: false, render: mobile });
      await page.locator("#lstart").click({ timeout: 180000 });
      await page.waitForFunction(() => ["ARRIVAL", "WARDROBE"].includes(__T.state));
      await game.eval(() => { if (__T.state === "ARRIVAL") { finishArrival(); leaveHowTo(); } });
      await game.noRender();
      await page.getByRole("button", { name: "Portrait" }).click();
      const saved = await game.eval(() => ({ live: JSON.stringify(save), disk: localStorage.getItem(__T.SAVE_KEY) }));
      const preview = page.getByRole("button", { name: "Preview Wardrobe 2.0" });
      await expect(preview).toBeInViewport({ ratio: 1 });
      await preview.click();
      const panel = page.locator("#wardDraft");
      const menu = name => panel.getByLabel(name, { exact: true });
      const status = panel.getByRole("status");
      await expect(status).toHaveText("Preview ready");
      await game.frames(2);
      expect(await game.eval(() => fittingCamera.position.y)).toBeCloseTo(1.15);
      for (const slot of ["Hair", "Top", "Bottom", "Footwear"]) await expect(menu(slot + " color")).toBeEnabled();
      await expect(menu("Outerwear color")).toBeDisabled();
      const styles = await panel.locator("select[data-slot]").evaluateAll(menus => menus.map(menu => [...menu.options].map(o => o.value)));
      expect(styles).toEqual([
        ["default", "crop", "ponytail", "swept", "parted", "bob", "curly"],
        ["default", "breton", "camp", "polo", "sleeveless"],
        ["none", "overshirt", "bomber"], ["default", "shorts", "chinos", "skirt"],
        ["default", "loafers", "sneakers", "boat"],
      ]);
      const metrics = await panel.evaluate(p => ({
        overflow: p.scrollWidth - p.clientWidth,
        sizes: [...p.querySelectorAll("button, select")].map(el => el.getBoundingClientRect().height),
      }));
      expect(metrics.overflow).toBeLessThanOrEqual(1);
      expect(Math.min(...metrics.sizes)).toBeGreaterThanOrEqual(44);
      await menu("Body").selectOption("fem");
      await menu("Hair color").selectOption("teal");
      await menu("Bottom").selectOption("skirt");
      await menu("Outerwear").selectOption("bomber");
      await menu("Outerwear color").selectOption("navy");
      await expect(status).toHaveText("Preview ready");
      expect(await game.eval(() => wardDraft.actor.root.getObjectByName("Outer_Bomber")?.visible)).toBe(true);
      await menu("Outerwear").selectOption("none");
      await expect(menu("Outerwear color")).toBeDisabled();
      await expect(menu("Outerwear color")).toHaveValue("navy");
      await menu("Shirt color").selectOption("coral");
      await menu("View").selectOption("rear");
      await menu("Animation").selectOption("Sit");
      await expect(status).toHaveText("Preview ready");
      if (mobile) {
        await game.withRender();
        await game.frames(2);
        await game.noRender();
      }
      expect(await game.eval(() => ({
        draft: wardDraft.draft, body: wardDraft.actor.body, currentView: wardDraft.actor.root.rotation.y,
        seated: wardDraft.actor.mixer.existingAction(wardDraft.actor.clips.find(clip => clip.name === "Sit"))?.isRunning(),
        skirt: wardDraft.actor.root.getObjectByName("Bottom_Skirt")?.visible,
        liveHidden: !FOOT.m.G.visible, saved: { live: JSON.stringify(save), disk: localStorage.getItem(__T.SAVE_KEY) },
      }))).toMatchObject({
        draft: { body: "fem", shirt: "coral", outfit: { bottom: "skirt", outer: "none" }, colors: { hair: "teal", outer: "navy" } },
        body: "fem", currentView: Math.PI, seated: true, skirt: true, liveHidden: true, saved,
      });
      await panel.getByRole("button", { name: "Back to outfits" }).click();
      await expect(page.getByRole("button", { name: "Wear outfit & drive" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Portrait" })).toHaveAttribute("aria-pressed", "true");
      expect(await game.eval(() => ({
        closed: wardDraft === null, visible: FOOT.m.G.visible,
        saved: { live: JSON.stringify(save), disk: localStorage.getItem(__T.SAVE_KEY) },
      }))).toEqual({
        closed: true, visible: true, saved,
      });
    });
  }
  test("wardrobe supports 360-degree pointer drag, zoom presets, and Turn around", async ({ game, page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await game.open({ autostart: false });
    await page.locator("#lstart").click({ timeout: 180000 });
    await page.locator("#arrivalSkip").click();
    await page.locator("#howGo").click();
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
    await page.locator("#howGo").click();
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
