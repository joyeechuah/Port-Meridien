// Customise charged for a number plate while its total still said NO CHANGES (Codex's audit of 24 Dec 2026, its A12).
const { test, expect } = require("./support/game");

for (const [name, viewport, isMobile] of [["a desktop", { width: 1280, height: 720 }, false], ["a phone", { width: 390, height: 844 }, true]])
  test.describe(name, () => {
    test.use({ viewport, isMobile, hasTouch: isMobile });

    test("the price of a number plate shows while you type it, before you press the button", async ({ game, page }) => {
      await game.open({ save: { v: 3, cr: 30000, owned: ["golf"], cur: "golf" } });
      await game.eval(() => custOpen());
      const field = page.locator("#cuPlate"), total = page.locator("#cuTotal"), done = page.locator("#cuApply");
      await expect(total).toHaveText("NO CHANGES");
      await field.fill("");
      await field.pressSequentially("abc 123");
      // still typing: the field keeps the focus, the text and the place in it
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("abc 123");
      await expect(total).toHaveText("500 CR");
      await expect(done).toHaveText("APPLY");
      // back to the plate it had: nothing to pay
      await field.fill("");
      await expect(total).toHaveText("NO CHANGES");
      await expect(done).toHaveText("DONE");
      // more than you have
      await game.eval(() => { save.cr = 400; });
      await field.pressSequentially("abc");
      await expect(done).toBeDisabled();
      await expect(page.locator("#cuMsg")).toContainText("Not enough credits");
      // and what you pay is what it said, once
      await game.eval(() => { save.cr = 30000; });
      await field.pressSequentially(" 123");
      await expect(total).toHaveText("500 CR");
      await done.click();
      expect(await game.eval(() => [save.cr, save.mods.golf.plate])).toEqual([29500, "ABC 123"]);
    });
  });
