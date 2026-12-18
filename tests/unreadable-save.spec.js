const { test, expect, SAVE_KEY } = require("./support/game");

test("an unreadable save survives gameplay and warns that progress cannot be saved", async ({ game, page }) => {
  for (const raw of ['{"v":3,"cr":543210,', "[]", "null", ""]) {
    await game.open({ save: raw });
    const warned = await page.locator("#gSave").isVisible();
    await game.eval(() => {
      __T.earn(500);
      __T.persist();
      __T.saveWriteFull();
    });
    expect(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY)).toBe(raw);
    expect(warned).toBe(true);
    await expect(page.locator("#gSave")).toHaveText("NOT SAVED");
  }
  expect(game.errors).toEqual([]);
});
