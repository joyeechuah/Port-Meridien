// Life 2 step 3 (docs/LIFE_2_PLAN.md): building walls, doors and archways in DESIGN HOME (js/homeview.js), on a phone and with a
// mouse, keys or a controller; how they're saved, drawn and walked round. It stays off (window.__life2Rooms) until it's
// released. The rules themselves are in tests/life2-rooms-rules.spec.js.
const { test, expect, SAVE_KEY } = require("./support/game");

const on = (page) => page.addInitScript(() => { window.__life2Rooms = true; });
const wall = (dir, x, z, len, kind = "wall") => ({ kind, dir, x, z, len });
const walls = (game) => game.eval(() => save.home.walls || null);
const disk = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), SAVE_KEY);
const say = (page) => page.locator("#hdMsg");
async function design(game, page, tab = "walls") {
  await game.eval(() => hvOpen());
  await expect.poll(() => game.eval(() => camera.position.distanceTo(hvCam().pos)), { timeout: 15000 }).toBeLessThan(0.05);
  if (tab) await page.locator("#hdg_" + tab).click();
}
// a grid point on the screen, and a finger there
const at = (game, x, z) => game.eval(([x, z]) => { camera.updateMatrixWorld(); const p = gW(HOME_ORIGIN.x + x * HOME_CELL, HOME_ORIGIN.z + z * HOME_CELL, HOME_ORIGIN.y).project(camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; }, [x, z]);
const finger = (game, type, p, id = 1) => game.eval(([type, x, y, id]) => { document.getElementById("c").dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, [type, p.x, p.y, id]);
// (the view glides whenever the panel changes height, by up to most of a grid square: a tap waits for it to stop)
const still = (game) => expect.poll(() => game.eval(() => camera.position.distanceTo(hvCam().pos)), { timeout: 15000 }).toBeLessThan(0.02);
async function tap(game, x, z, dx = 0, dy = 0) { await still(game); const p = await at(game, x, z); p.x += dx; p.y += dy; await finger(game, "pointerdown", p); await finger(game, "pointerup", p); }
const tool = (page, k) => page.locator(`#hdList [data-k="w:${k}"]`).click();

test("off: no WALLS tab, and a home saved with walls is kept whole, not opened or changed", async ({ game, page }) => {
  const home = { v: 1, wall: "sage", floor: "tile", items: [{ id: "sofa", x: 10, z: 10, r: 0 }], walls: [wall("x", 6, 8, 12)] };
  await game.open({ save: { v: 3, cr: 5000, owned: ["golf"], home } });
  await design(game, page, null);
  await expect(page.locator("#hdg_walls")).toHaveCount(0);
  await expect(say(page)).toContainText("saved by a newer version");
  await game.eval(() => { save.cr += 1; persist(); });
  expect((await disk(page)).home).toEqual(home);
  expect(game.errors).toEqual([]);
});

test("on a phone held upright: a room in four taps, a door, UNDO, and all of it still there after a reload", async ({ game, page }) => {
  await on(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await game.open();
  await game.eval(() => persist());
  // a home that has never had a wall doesn't gain the field, or a Life 2 record
  let s = await disk(page);
  expect(s.home).not.toHaveProperty("walls");
  expect(s).not.toHaveProperty("lifeReceipt");
  await design(game, page);
  const panel = await page.locator("#hd").boundingBox();
  expect(panel.x >= 0 && panel.x + panel.width <= 390 && panel.y + panel.height <= 844).toBe(true);
  // the tab stays in view once it's chosen (the row went back to its start), and all four tools fit
  for (const b of [page.locator("#hdg_walls"), ...["wall", "door", "arch", "remove"].map((k) => page.locator(`#hdList [data-k="w:${k}"]`))]) {
    const q = await b.boundingBox();
    expect(q.x).toBeGreaterThanOrEqual(panel.x);
    expect(q.x + q.width).toBeLessThanOrEqual(panel.x + panel.width);
  }
  // taps a few pixels off the grid points: the finger takes the line of the room's back and of the wall before
  await tap(game, 12, 21, 2, 3);
  await expect(say(page)).toContainText("where it ends");
  expect(await walls(game)).toBe(null);
  await tap(game, 12, 10, 3, 1);
  expect(await walls(game)).toEqual([wall("z", 12, 10, 11)]);
  await tap(game, 26, 10, -2, 3);
  await tap(game, 26, 21, 2, -3);
  expect(await walls(game)).toEqual([wall("z", 12, 10, 11), wall("x", 12, 10, 14), wall("z", 26, 10, 11)]);
  await expect(say(page)).toContainText("no way in");
  // STOP ends the run; the door goes into the wall tapped
  await page.locator("#hdSell").click();
  await tool(page, "door");
  await tap(game, 19, 10, 2, 4);
  expect((await walls(game)).filter((w) => w.kind === "door")).toEqual([wall("x", 18, 10, 2, "door")]);
  await expect(say(page)).toHaveText("Door put in");
  // UNDO takes back the last change, and the one before
  await expect(page.locator("#hdTurn")).toHaveText("UNDO");
  await page.locator("#hdTurn").click();
  expect((await walls(game)).some((w) => w.kind === "door")).toBe(false);
  await tap(game, 19, 10);
  const built = await walls(game);
  await page.locator("#hdDone").click();
  s = await disk(page);
  expect(s.home.walls).toEqual(built);
  expect(s.lifeReceipt?.owner).toBe("guest");
  await game.reload();
  expect(await walls(game)).toEqual(built);
  expect(await game.eval(() => [homeEditable(), SAVE.ok, HV.walls.visible])).toEqual([true, true, true]);
  expect(game.errors).toEqual([]);
});

test("a finger draws a wall in one drag; a second finger calls it off", async ({ game, page }) => {
  await on(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await game.open();
  await design(game, page);
  const a = await at(game, 8, 6), b = await at(game, 8, 14), c = await at(game, 20, 14);
  await finger(game, "pointerdown", a);
  await finger(game, "pointermove", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  await finger(game, "pointermove", b);
  await expect(say(page)).toHaveText("4.0 m");
  expect(await game.eval(() => HV.line.visible)).toBe(true);
  await finger(game, "pointerup", b);
  expect(await walls(game)).toEqual([wall("z", 8, 6, 8)]);
  await finger(game, "pointerdown", b);
  await finger(game, "pointermove", c);
  await finger(game, "pointerdown", a, 2);
  await finger(game, "pointerup", c);
  await finger(game, "pointerup", a, 2);
  expect(await walls(game)).toEqual([wall("z", 8, 6, 8)]);
  expect(await game.eval(() => HV.from)).toBe(null);
  expect(game.errors).toEqual([]);
});

test("a mouse previews the wall, red where it can't go; the keys alone build, stop and undo", async ({ game, page }) => {
  await on(page);
  await game.open();
  await game.eval(() => homePlace("sofa", 20, 9, 0));
  await design(game, page);
  let p = await at(game, 14, 10);
  await page.mouse.click(p.x, p.y);
  p = await at(game, 18, 10); await page.mouse.move(p.x, p.y);
  const line = () => game.eval(() => !HV.line.visible ? "none" : HV.line.material.color.g > HV.line.material.color.r ? "green" : "red");
  expect(await line()).toBe("green");
  p = await at(game, 28, 10); await page.mouse.move(p.x, p.y);
  expect(await line()).toBe("red");
  await page.mouse.click(p.x, p.y);
  await expect(say(page)).toHaveText("The harbour sofa is in the way");
  expect(await walls(game)).toBe(null);
  // Escape lets go of the start and stays in the design view
  await page.keyboard.press("Escape");
  expect(await game.eval(() => [HV.on, HV.from])).toEqual([true, null]);
  await tool(page, "wall");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
  await page.locator("#hdBuy").focus();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#hdBuy")).toHaveText("BUILD TO HERE");
  await page.keyboard.press("Enter");
  expect(await walls(game)).toHaveLength(1);
  expect((await walls(game))[0]).toMatchObject({ kind: "wall", len: 6 });
  await page.keyboard.press("z");
  expect(await walls(game)).toEqual([]);
  // the other tabs get their own buttons back
  await page.locator("#hdg_seating").click();
  await expect(page.locator("#hdTurn")).toHaveText("TURN");
  await expect(page.locator("#hdSell")).toHaveText("SELL");
  expect(game.errors).toEqual([]);
});

test("REMOVE takes out a wall, and walls take the colour chosen for the room", async ({ game, page }) => {
  await on(page);
  await game.open();
  await game.eval(() => homeWallsSet([{ kind: "wall", dir: "x", x: 10, z: 8, len: 12 }, { kind: "wall", dir: "z", x: 16, z: 8, len: 13 }]));
  await design(game, page);
  // one mesh for every wall, so any layout is one draw and its shadow; cut low while designing, full height after
  const mesh = () => game.eval(() => { const b = new THREE.Box3().setFromObject(HV.walls); return { n: HV.root.children.filter((m) => m === HV.walls).length, h: +(b.max.y - b.min.y).toFixed(1), one: !Array.isArray(HV.walls.material) }; });
  expect(await mesh()).toEqual({ n: 1, h: 0.5, one: true });
  const paint = () => game.eval(() => Array.from(HV.walls.geometry.attributes.color.array.slice(0, 3)).map((v) => +v.toFixed(3)).join());
  const plaster = await paint();
  await page.locator("#hdg_room").click();
  await page.locator("#hdList .hdf", { hasText: "SLATE" }).click();
  expect(await paint()).not.toBe(plaster);
  await page.locator("#hdg_walls").click();
  await tool(page, "remove");
  await tap(game, 12, 8);
  expect(await walls(game)).toEqual(expect.arrayContaining([wall("x", 16, 8, 6), wall("z", 16, 8, 13)]));
  await page.locator("#hdDone").click();
  expect((await mesh()).h).toBe(2.7);
  expect(game.errors).toEqual([]);
});

test("on foot a wall stops you, a door lets you through, and a bed can't be used from the room next door", async ({ game, page }) => {
  await on(page);
  await game.open();
  await game.eval(() => { homePlace("double", 13, 9, 0); homeWallsSet([{ kind: "wall", dir: "x", x: 0, z: 8, len: 20 }, { kind: "door", dir: "x", x: 20, z: 8, len: 2 }, { kind: "wall", dir: "x", x: 22, z: 8, len: 20 }]); homeBuild(); });
  await game.driveOut();
  await game.eval(() => { P.vx = P.vz = 0; P.thr = 0; driveUpdate(1 / 60); });
  await game.key("f");
  const r = await game.eval(() => {
    window.__DTMAX = 1e-9;
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    const IN = Math.PI / 2, OUT = -IN, put = (x, z, h) => { const p = gW(x, z); Object.assign(FOOT, { x: p.x, z: p.z, y: gY + 5.25, h, cy: h, v: 0 }); driveUpdate(1 / 60); };
    const walk = (h, n) => { FOOT.h = FOOT.cy = h; keys.w = true; for (let i = 0; i < n; i++) driveUpdate(1 / 60); keys.w = false; for (let i = 0; i < 20; i++) driveUpdate(1 / 60); return +houseLocal(FOOT.x, FOOT.z).z.toFixed(2); };
    const X = (c) => HOME_ORIGIN.x + c * HOME_CELL, WALL = HOME_ORIGIN.z + 8 * HOME_CELL, NEEDS0 = NEEDS.energy; NEEDS.energy = 40;
    put(X(8), WALL - 1.5, IN); const stopped = walk(IN, 200) - WALL;
    // the camera stays on your side of the wall behind you, too
    put(X(8), WALL + 0.6, IN); for (let i = 0; i < 90; i++) { driveUpdate(1 / 60); footCam(1 / 60); }
    const lens = houseLocal(camera.position.x, camera.position.z).z - WALL, over = camera.position.y - gY - 5.25;
    put(X(14), WALL - 0.45, IN); const next = footTarget()?.t || "";
    put(X(14), WALL + 0.45, IN); put(X(12.2), WALL + 1, IN); const same = footTarget()?.t || "";
    put(X(21), WALL - 1.5, IN); const through = walk(IN, 200) - WALL;
    put(X(20.7), WALL + 2, OUT); const back = walk(OUT, 200) - WALL;
    NEEDS.energy = NEEDS0;
    return { stopped, lens, over, next, same, through, back };
  });
  expect(r.stopped).toBeLessThan(-0.35);
  expect(r.stopped).toBeGreaterThan(-0.6);
  expect(r.lens > 0 || r.over > 2.7, `the camera is ${r.lens.toFixed(2)} m past the wall, ${r.over.toFixed(2)} m up`).toBe(true);
  expect(r.next).not.toContain("Rest");
  expect(r.next).not.toContain("Sleep");
  expect(r.same).toMatch(/Rest|Sleep/);
  expect(r.through).toBeGreaterThan(1.5);
  expect(r.back).toBeLessThan(-1);
  expect(game.errors).toEqual([]);
});

// Codex's review of #293: with the Life 2 record full, the sofa's price was saved and the sofa wasn't
test("with no room left in the save nothing is half done: no piece bought, moved or turned, no colour changed, and a sale still goes through", async ({ game, page }) => {
  await on(page);
  await game.open();
  const read = () => game.eval(() => ({ cr: save.cr, home: JSON.parse(JSON.stringify(save.home)) }));
  const built = await game.eval(() => {
    save.cr = 50000;
    homePlace("stool", 9, 9, 0);
    // everything the record can hold but for these walls, which fill it to the last byte
    const walls = wallAdd(save.home, 6, 8, 18, 8).walls, size = (x) => new TextEncoder().encode(JSON.stringify(x)).length;
    lifeExtra = lifeCheck({ future: "x".repeat(LIFE_LIMIT - size({ future: "", home: { ...save.home, walls } })) });
    return homeWallsSet(walls);
  });
  expect(built).toBe(true);
  const before = await read();
  expect(before.home.items).toHaveLength(1);
  const tries = await game.eval(() => ({ buy: homePlace("sofa", 10, 10, 0), move: homeMove(0, 20, 12), paint: homeFinish("plaster", "tile"), wall: homeWallsSet(wallAdd(save.home, 6, 12, 18, 12).walls) }));
  expect(tries).toEqual({ buy: false, move: false, paint: false, wall: false });
  expect(await read()).toEqual(before);
  // the player is told, by the button they pressed
  await design(game, page, "seating");
  await game.eval(() => { HV.sel = "sofa"; HV.r = 0; HV.at = { x: 10, z: 10 }; hvCommit(); });
  await expect(say(page)).toContainText("no room");
  await page.locator("#hdDone").click();
  expect(await read()).toEqual(before);
  // nothing is waiting to be saved, and a reload gives back the same credits and the same home
  expect(await game.eval(() => { persist(); return [SAVE.ok, homeUnsaved]; })).toEqual([true, false]);
  await game.reload();
  expect(await read()).toEqual(before);
  // a sale makes room, so it goes through whole
  const sold = await game.eval(() => { const ok = homeSell(0); persist(); return ok; });
  expect(sold).toBe(true);
  const after = await read();
  expect(after.home.items).toEqual([]);
  expect(after.cr).toBeGreaterThan(before.cr);
  await game.reload();
  expect(await read()).toEqual(after);
  expect(game.errors).toEqual([]);
});

test("a first wall there's no room to save is refused, and leaves no NOT SAVED warning behind", async ({ game, page }) => {
  await on(page);
  await game.open();
  const r = await game.eval(() => {
    lifeExtra = lifeCheck({ future: "x".repeat(LIFE_LIMIT - 8 - JSON.stringify({ future: "" }).length) });
    persist();
    const ok = homeWallsSet(wallAdd(save.home, 6, 8, 18, 8).walls);
    persist();
    return { ok, walls: "walls" in save.home, saved: SAVE.ok, unsaved: homeUnsaved };
  });
  expect(r).toEqual({ ok: false, walls: false, saved: true, unsaved: false });
  expect(game.errors).toEqual([]);
});
