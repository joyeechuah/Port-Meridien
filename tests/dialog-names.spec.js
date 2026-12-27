// A screen reader says a window's name as it opens, and keeps to it: every full-screen window is a dialog, has a name, and
// the ones the game waits for (paused, before a race, its result, which progress to keep) are modal.
const { test, expect } = require("./support/game");

test("every full-screen window has a name for a screen reader", async ({ game, page }) => {
  await game.open();
  const windows = await page.evaluate(() => [...document.querySelectorAll(".ov")].map((o) => {
    const roles = "[role=dialog],[role=alertdialog]", d = o.matches(roles) ? o : o.querySelector(roles), by = d?.getAttribute("aria-labelledby");
    return { id: o.id, named: !!d && !!(d.getAttribute("aria-label") || by && by.split(" ").every((i) => d.contains(document.getElementById(i)))) };
  }));
  expect(windows.length).toBeGreaterThan(15);
  expect(windows.filter((w) => !w.named).map((w) => w.id)).toEqual([]);
});
test("the pause menu, a race's intro and result, and the choice of progress are read out by name", async ({ game, page }) => {
  await game.open();
  await game.driveOut();
  await game.key("Escape");
  await expect(page.getByRole("dialog", { name: "PAUSED Free ride" })).toBeVisible();
  await game.eval(() => { pauseOff(); openIntro(EVENTS.find((e) => e.id === "highway")); });
  await expect(page.getByRole("dialog", { name: /Coastal Highway/ })).toBeVisible();
  const modal = await page.evaluate(() => ["pause", "intro", "result", "cloudPick"].map((id) => document.querySelector(`#${id} [role=dialog]`)?.getAttribute("aria-modal")));
  expect(modal).toEqual(["true", "true", "true", "true"]);
});
