// 5B Apply and Reset in the Wardrobe 2.0 preview (docs/CHARACTER_5B_PLAN.md, "Apply, Reset, and the first-drive
// Wardrobe"): off unless switched on, and when on, the guest note, a saved look, Reset, failed writes, untouched IDs
// this build can't render, and a record from a newer version.
const { test, expect } = require("./support/game");

const MIRROR = "port-meridien-char2:guest";

async function wardrobe(game, page, { apply = true, save } = {}) {
  if (apply) await page.addInitScript(() => { window.__char2Apply = true; });
  await game.open({ autostart: false, save });
  await page.locator("#lstart").click({ timeout: 180000 });
  await page.waitForFunction(() => ["ARRIVAL", "WARDROBE"].includes(__T.state));
  await game.eval(() => { if (__T.state === "ARRIVAL") { finishArrival(); leaveHowTo(); } });
  await game.noRender();
  await page.getByRole("button", { name: "Preview Wardrobe 2.0" }).click();
  const panel = page.locator("#wardDraft");
  await expect(panel.getByRole("status")).toHaveText("Preview ready");
  return panel;
}

const stored = game => game.eval(() => ({
  live: __T.save.char2 ?? null,
  disk: JSON.parse(localStorage.getItem(__T.SAVE_KEY) || "{}").char2 ?? null,
}));

test("Apply and Reset stay hidden and nothing saves while the switch is off", async ({ game, page }) => {
  const panel = await wardrobe(game, page, { apply: false });
  await expect(panel.getByRole("button", { name: "Apply look" })).toBeHidden();
  await expect(panel.getByRole("button", { name: "Reset" })).toBeHidden();
  await expect(page.locator("#wardGuestNote")).toBeHidden();
  await panel.getByLabel("Hair", { exact: true }).selectOption("crop");
  expect(await stored(game)).toEqual({ live: null, disk: null });
  expect(await game.eval(() => localStorage.getItem("port-meridien-char2:guest"))).toBeNull();
});

test("a guest sees the device-only note, Apply saves the look locally, and the same look again needs no write", async ({ game, page }) => {
  const panel = await wardrobe(game, page);
  await expect(page.locator("#wardGuestNote")).toBeVisible();
  await expect(page.locator("#wardGuestNote")).toContainText("saved on this device only");
  await panel.getByLabel("Hair", { exact: true }).selectOption("crop");
  await panel.getByRole("button", { name: "Apply look" }).click();
  await expect(page.locator("#wardApplyResult")).toHaveText("Look saved on this device.");
  const after = await stored(game);
  expect(after.live.outfit.hair).toBe("crop");
  expect(after.disk).toEqual(after.live);
  const mirror = await game.eval(key => JSON.parse(localStorage.getItem(key)), MIRROR);
  expect(mirror).toMatchObject({ v: 1, owner: "guest", rev: 1, pending: null });
  expect(mirror.char2).toEqual(after.live);
  const gen = await game.eval(() => __T.save.gen);
  await panel.getByRole("button", { name: "Apply look" }).click();
  await expect(page.locator("#wardApplyResult")).toHaveText("This look is already saved.");
  expect(await game.eval(() => __T.save.gen)).toBe(gen);
});

test("Reset stages the outfit's foundation defaults and saves only on Apply", async ({ game, page }) => {
  const panel = await wardrobe(game, page);
  await panel.getByLabel("Hair", { exact: true }).selectOption("crop");
  await panel.getByLabel("Body", { exact: true }).selectOption("fem");
  await panel.getByRole("button", { name: "Apply look" }).click();
  await expect(page.locator("#wardApplyResult")).toHaveText("Look saved on this device.");
  await panel.getByRole("button", { name: "Reset" }).click();
  await expect(panel.getByLabel("Hair", { exact: true })).toHaveValue("default");
  await expect(panel.getByLabel("Body", { exact: true })).toHaveValue("masc");
  await expect(panel.getByLabel("Outerwear", { exact: true })).toHaveValue("none");
  await expect(panel.getByLabel("Outerwear color", { exact: true })).toBeDisabled();
  expect((await stored(game)).live).toMatchObject({ body: "fem", outfit: { hair: "crop" } });
  await panel.getByRole("button", { name: "Apply look" }).click();
  await expect(page.locator("#wardApplyResult")).toHaveText("Look saved on this device.");
  expect((await stored(game)).live).toMatchObject({ body: "masc", outfit: { hair: "default", outer: "none" } });
});

test("a denied write says the look couldn't be saved and keeps the draft and the previous look", async ({ game, page }) => {
  const panel = await wardrobe(game, page);
  await panel.getByLabel("Hair", { exact: true }).selectOption("crop");
  await game.eval(() => {
    Storage.prototype.setItem = function () { throw new DOMException("quota", "QuotaExceededError"); };
  });
  await panel.getByRole("button", { name: "Apply look" }).click();
  await expect(page.locator("#wardApplyResult")).toContainText("couldn't be saved");
  expect((await stored(game)).live).toBeNull();
  await expect(panel.getByLabel("Hair", { exact: true })).toHaveValue("crop");
});

test("Apply keeps a stored style this build can't render when that slot wasn't changed", async ({ game, page }) => {
  const look = { v: 1, body: "masc", shirt: "default", outfit: { hair: "sailor_knot", top: "default", outer: "none", bottom: "default", shoes: "default" },
    colors: { hair: "default", top: "default", outer: "default", bottom: "default", shoes: "default" }, extra: { keep: 1 } };
  const panel = await wardrobe(game, page, { save: { char2: look } });
  await panel.getByLabel("Top", { exact: true }).selectOption("polo");
  await panel.getByRole("button", { name: "Apply look" }).click();
  await expect(page.locator("#wardApplyResult")).toHaveText("Look saved on this device.");
  const { live } = await stored(game);
  expect(live.outfit).toMatchObject({ hair: "sailor_knot", top: "polo" });
  expect(live.extra).toEqual({ keep: 1 });
});

test("a look saved by a newer version blocks Apply and Reset and is left as it was", async ({ game, page }) => {
  const future = { v: 2, look: "from a later build" };
  const panel = await wardrobe(game, page, { save: { char2: future } });
  await expect(panel.getByRole("button", { name: "Apply look" })).toBeDisabled();
  await expect(panel.getByRole("button", { name: "Reset" })).toBeDisabled();
  await expect(page.locator("#wardApplyResult")).toContainText("newer version");
  expect((await stored(game)).live).toEqual(future);
});
