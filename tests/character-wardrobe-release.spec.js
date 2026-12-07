const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("./support/game");
const { ROOT, stampOf } = require("./support/source");
const { WARDROBE_BODIES, WARDROBE_RUNTIME, stageSite } = require("./support/stage-site");

test("the staged Wardrobe loads stamped modules, bodies and garment packs under the Pages project URL", async ({ game, page }, info) => {
  const out = info.outputPath("staged");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  stageSite(ROOT, out);

  const prefix = "/Port-Meridien/";
  const dependencies = [...WARDROBE_RUNTIME, ...WARDROBE_BODIES];
  const requests = new Set();
  await page.route(url => url.pathname.startsWith(prefix), async route => {
    const url = new URL(route.request().url());
    const relative = url.pathname.slice(prefix.length) || "index.html";
    if (dependencies.includes(relative)) requests.add(url.pathname + url.search);
    const file = path.resolve(out, relative);
    if (!file.startsWith(out + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      return route.fulfill({ status: 404 });
    await route.fulfill({ path: file });
  });
  await game.open({ instrument: false, autostart: false, path: prefix });
  await expect(page.locator("#lstart")).toBeVisible({ timeout: 180000 });
  // Enter the fitting room directly so the release check is independent of the first-drive intro.
  await page.evaluate(() => {
    renderer.render = () => {};
    show("load", false);
    setState("WARDROBE");
    show("wardrobe", true);
    openFitting();
  });
  await page.getByRole("button", { name: "Preview Wardrobe 2.0" }).click({ timeout: 15000 });
  const panel = page.locator("#wardDraft");
  await expect(panel.getByRole("status")).toHaveText("Preview ready");
  await panel.getByLabel("Hair", { exact: true }).selectOption("crop");
  const hairIsEquipped = body => wardDraft?.actor?.body === body && wardDraft.actor.root.getObjectByName("Hair_Crop")?.visible;
  await page.waitForFunction(hairIsEquipped, "masc", { timeout: 15000 });
  await panel.getByLabel("Body", { exact: true }).selectOption("fem");
  await page.waitForFunction(hairIsEquipped, "fem", { timeout: 15000 });
  await expect(panel.getByRole("status")).toHaveText("Preview ready");
  expect([...requests].sort()).toEqual(dependencies.map(file =>
    `${prefix}${file}?v=${stampOf(fs.readFileSync(path.join(out, file)))}`).sort());
});
