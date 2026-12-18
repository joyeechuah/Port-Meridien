// The stock number plate is Port Meridien's own. It read "WID 2026", White Isle Drive's plate, carried over with the
// code: a save made then gets today's stock plate when it loads, and a plate the player typed is kept.
const { test, expect } = require("./support/game");

test("an old save's stock plate becomes Port Meridien's, and a typed plate stays", async ({ game }) => {
  await game.open({ save: { v: 3, mods: { golf: { plate: "WID 2026", wing: 2 }, mini: { plate: "JO 1" } } } });
  // the MX-5 has no customisation in this save, so its plate is the stock plate
  const r = await game.eval(() => ({ stock: __T.modsOf("mx5").plate, golf: __T.modsOf("golf"), mini: __T.modsOf("mini").plate }));
  expect(r.stock).toBe("PM 2026");
  expect(r.golf.plate, "the old stock plate is replaced").toBe("PM 2026");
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
  await game.reload();
  expect(await car()).toEqual(["WID 2026", 119500]);
  await game.eval(() => __T.persist());
  await game.reload();
  expect(await car()).toEqual(["WID 2026", 119500]);
  expect(game.errors).toEqual([]);
});
