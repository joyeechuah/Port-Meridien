// modsCompact has always omitted stock values, even when the default was WID 2026.
const { test, expect } = require("./support/game");

test("an old save keeps paid plates and cars without a plate use today's stock text", async ({ game }) => {
  await game.open({ save: { v: 3, cr: 119500, mods: { golf: { plate: "WID 2026", wing: 2 }, mini: { plate: "JO 1" }, gtr: { wing: 2 } } } });
  // the MX-5 has no customisation in this save, so its plate is the stock plate
  const r = await game.eval(() => ({ stock: __T.modsOf("mx5").plate, golf: __T.modsOf("golf"), mini: __T.modsOf("mini").plate }));
  expect(r.stock).toBe("PM 2026");
  expect(r.golf.plate).toBe("WID 2026");
  expect(await game.eval(() => __T.modsOf("gtr").plate)).toBe("PM 2026");
  await game.eval(() => __T.persist());
  const stored = await game.eval(() => JSON.parse(localStorage.getItem(__T.SAVE_KEY)));
  expect(stored.mods.golf).toEqual({ plate: "WID 2026", wing: 2 });
  expect(stored.cr).toBe(119500);
  expect(r.golf.wing, "the rest of that car's customisation is kept").toBe(2);
  expect(r.mini).toBe("JO 1");
  expect(game.errors).toEqual([]);
});

test("a paid plate matching the former stock text survives repeated reloads", async ({ game }) => {
  await game.open();
  const car = () => game.eval(() => [__T.modsOf("golf").plate, __T.save.cr]);
  await game.eval(() => {
    document.getElementById("gCust").click();
    document.getElementById("cuPlate").value = "WID 2026";
    document.getElementById("cuApply").click();
  });
  expect(await car()).toEqual(["WID 2026", 119500]);
  expect(await game.eval(() => __T.save.mods.golf)).toEqual({ plate: "WID 2026" });
  await game.reload();
  expect(await car()).toEqual(["WID 2026", 119500]);
  await game.eval(() => __T.persist());
  await game.reload();
  expect(await car()).toEqual(["WID 2026", 119500]);
  expect(game.errors).toEqual([]);
});
