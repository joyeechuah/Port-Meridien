const { test, expect } = require("./support/game");

// How to play (index.html #howto, js/screens.js finishArrival): after every opening flyover, before the Wardrobe room.
// It's written for the device: a computer is shown the keys, a phone or tablet the touch controls, and a connected
// controller its buttons. The page fits the screen and Continue stays in reach.
const PIXEL = "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const KEYS = "Keyboard controls. Connect a controller and these change to match.", PAD = "Controller buttons, by their Xbox names.";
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
  await expect(page.locator("#howto .pc").first()).toBeHidden();
  await expect(page.locator("#howFor")).toHaveText(KEYS);
  // a computer has room for all of it at once, so there are no pages to turn
  await expect(page.locator("#howTabs")).toBeHidden();
  await expect(page.locator("#howSave")).toBeVisible();
  // W A S D stands in one row, as every row's keys do
  expect(await page.locator("#howto dt:visible").evaluateAll((l) => Math.max(...l.map((e) => new Set([...e.children].map((k) => Math.round(k.getBoundingClientRect().top))).size)))).toBe(1);
  // on a laptop screen it all fits, Continue included, with nothing to scroll
  const fit = await layout(page);
  expect(fit.gridScroll).toBeLessThanOrEqual(1);
  expect(fit.goBottom).toBeLessThanOrEqual(fit.h);
  // nor in a wider font, nor under a browser's own bars, which leave about 640 px of a 768 px screen
  const over = [];
  for (const [w, h] of [[1366, 768], [1280, 720], [1366, 640]]) for (const font of ["", "Verdana,'DejaVu Sans',sans-serif"]) for (const controls of ["keys", "pad"]) {
    await page.setViewportSize({ width: w, height: h });
    const px = await page.evaluate(({ font, controls }) => {
      const root = document.documentElement, how = document.getElementById("howto"), grid = document.getElementById("howGrid"), was = how.dataset.controls;
      if (font) root.style.setProperty("--f-body", font);
      how.dataset.controls = controls;
      const o = grid.scrollHeight - grid.clientHeight;
      root.style.removeProperty("--f-body"); how.dataset.controls = was;
      return o;
    }, { font, controls });
    if (px > 1) over.push(`${w}x${h} ${controls}${font ? " wide font" : ""}: ${px} px`);
  }
  expect(over).toEqual([]);
  await page.setViewportSize({ width: 1366, height: 768 });
  // a controller connected while the page is open: its own buttons take the keys' place, and still fit; unplugged, the
  // keys come back
  await page.evaluate(() => {
    const pad = { connected: true, index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
    Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad] });
  });
  await expect(page.locator("#howFor")).toHaveText(PAD);
  await expect(page.locator("#howto .pc").first()).toBeVisible();
  await expect(page.locator("#howto .kb:visible")).toHaveCount(0);
  await expect(page.locator("#howto .tc:visible")).toHaveCount(0);
  expect((await layout(page)).gridScroll, "the controller's page fits a laptop too").toBeLessThanOrEqual(1);
  await page.evaluate(() => Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [] }));
  await expect(page.locator("#howFor")).toHaveText(KEYS);
  await expect(page.locator("#howto .kb").first()).toBeVisible();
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

test("each device is recognised, and gets the advice that's true for it", async ({ game }) => {
  await game.open();
  const r = await game.eval(([PIXEL, IPHONE, MAC, WINDOWS]) => {
    const say = (userAgent, maxTouchPoints, touch, pad = false) => {
      const h = howWords({ userAgent, maxTouchPoints }, touch, pad); return [h.head, h.controls, /7 days/.test(h.save), /Allow/.test(h.tilt)].join(" | ");
    };
    return { android: say(PIXEL, 5, true), iphone: say(IPHONE, 5, true), ipad: say(MAC, 5, true), ipadKeys: say(MAC, 5, false), mac: say(MAC, 0, false),
      macChrome: say(WINDOWS.replace("Windows NT 10.0; Win64; x64", "Macintosh; Intel Mac OS X 10_15_7"), 0, false), windows: say(WINDOWS, 0, false),
      windowsTouch: say(WINDOWS, 10, true), androidPad: say(PIXEL, 5, true, true) };
  }, [PIXEL, IPHONE, MAC, WINDOWS]);
  // head | controls shown | warned that Safari clears a save after a week away | told to allow motion for tilt steering
  expect(r).toEqual({
    android: "Touch controls for your Android device. | touch | false | false",
    iphone: "Touch controls for your iPhone. | touch | true | true",
    ipad: "Touch controls for your iPad. | touch | true | true",
    ipadKeys: KEYS + " | keys | true | true",
    mac: KEYS + " | keys | true | false",
    macChrome: KEYS + " | keys | false | false",
    windows: KEYS + " | keys | false | false",
    windowsTouch: "Touch controls for this screen. | touch | false | false",
    androidPad: PAD + " | pad | false | false",
  });
});

for (const [device, userAgent, head] of [["an Android phone", PIXEL, "Touch controls for your Android device."], ["an iPhone", IPHONE, "Touch controls for your iPhone."]]) test.describe("on " + device, () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent });
  test("How to play shows the touch controls and fits upright and sideways", async ({ game, page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await game.open({ autostart: false, realFonts: true });
    await page.locator("#lstart").tap({ timeout: 180000 });
    await expect(page.locator("#howto")).toBeVisible();
    await expect(page.locator("#howto .tc").first()).toBeVisible();
    await expect(page.locator("#howto .kb").first()).toBeHidden();
    await expect(page.locator("#howFor")).toHaveText(head);
    const ios = userAgent === IPHONE;
    await expect(page.locator("#howSave")).toHaveText(ios ? /7 days/ : "The game saves on this device by itself.");
    await expect(page.locator("#howTilt")).toContainText(ios ? "Allow" : "TILT STEERING");
    await page.evaluate(() => document.fonts.ready);
    for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 320, height: 568 }]) {
      await page.setViewportSize(size);
      const m = await layout(page);
      expect(m.left, `${size.width}px`).toBeGreaterThanOrEqual(0);
      expect(m.right, `${size.width}px`).toBeLessThanOrEqual(m.w);
      expect(m.top, `${size.width}px`).toBeGreaterThanOrEqual(0);
      expect(m.goBottom, `Continue on screen at ${size.width}x${size.height}`).toBeLessThanOrEqual(m.h);
      expect(m.overflowY).toBe("auto");
      if (size.width === 320) continue;
      // both of its pages fit, upright and sideways; only the smallest phones scroll
      expect(m.gridScroll, `all touch instructions fit at ${size.width}×${size.height}`).toBeLessThanOrEqual(1);
      await page.locator("#howTabs").getByText("What to do").tap();
      await expect(page.locator("#howSave")).toBeVisible();
      await expect(page.locator("#howSea")).toHaveText("At the pier you can fish or race the buoys.");
      await expect(page.locator("#howto .tc:visible")).toHaveCount(1);
      expect((await layout(page)).gridScroll, `What to do fits at ${size.width}×${size.height}`).toBeLessThanOrEqual(1);
      await page.locator("#howTabs").getByText("Controls").tap();
      await expect(page.locator("#howSave")).toBeHidden();
    }
    await page.locator("#howGo").tap();
    await game.waitState("WARDROBE");
  });
});
