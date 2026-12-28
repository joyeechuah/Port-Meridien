// How built rooms look and how their editor fits a phone: the faults Antigravity found on 28 December 2026. Doors lie open flat
// against the wall, walls reach the back wall and take its light, and DESIGN HOME leaves room for a finger both ways up.
const { test, expect } = require("./support/game");

const on = (page) => page.addInitScript(() => { window.__life2Rooms = true; });
const wall = (dir, x, z, len, kind = "wall") => ({ kind, dir, x, z, len });
// the drawn walls' corners in metres from the room's corner, [x, y, z, colour], for a set of walls
const corners = (game, walls, items = []) => game.eval(([walls, items]) => {
  save.home.items = items; save.home.walls = walls; HV.on = false; homeBuild();
  const g = HV.walls.geometry, p = g.attributes.position.array, c = g.attributes.color.array, out = [];
  for (let i = 0; i < p.length; i += 3) out.push([p[i], p[i + 1], p[i + 2], new THREE.Color(c[i], c[i + 1], c[i + 2]).getHex()]);
  return out;
}, [walls, items]);
const range = (list, k) => [Math.min(...list.map((v) => v[k])), Math.max(...list.map((v) => v[k]))];

test("a door stands open flat against the wall beside it, never across the room, with its handle showing", async ({ game, page }) => {
  await on(page);
  await game.open();
  // a door in the middle of a wall (its opening from 9 to 10 m), and in a wall the other way
  for (const [walls, line, along, across] of [
    [[wall("x", 12, 10, 6), wall("x", 18, 10, 2, "door"), wall("x", 20, 10, 6)], 5, 0, 2],
    [[wall("z", 20, 4, 6), wall("z", 20, 10, 2, "door"), wall("z", 20, 12, 6)], 10, 2, 0],
  ]) {
    const all = await corners(game, walls), start = Math.min(...walls.filter((w) => w.kind === "door").map((w) => (w.dir === "x" ? w.x : w.z))) / 2;
    // nothing reaches more than 15 cm from the wall's line: it stood a metre out into the room, and you walked through it
    expect(range(all, across)[0]).toBeGreaterThan(line - 0.15);
    expect(range(all, across)[1]).toBeLessThan(line + 0.15);
    // the leaf: outside the wall's face, over a wide enough stretch beside the opening, and none of it in the way through
    const leaf = all.filter((v) => Math.abs(v[across] - line) > 0.072 && v[1] > 0.02 && v[1] < 2.09), [from, to] = range(leaf, along);
    expect(leaf.length, "a leaf").toBeGreaterThan(0);
    expect(to - from).toBeGreaterThan(0.8);
    expect(to <= start + 0.08 || from >= start + 0.92, "beside the doorway, from " + from + " to " + to).toBe(true);
    // its handle stands proud of it, at hand height
    const far = Math.max(...leaf.map((v) => Math.abs(v[across] - line))), handle = leaf.filter((v) => Math.abs(v[across] - line) > far - 0.001);
    expect(range(handle, 1)[0]).toBeGreaterThan(0.9);
    expect(range(handle, 1)[1]).toBeLessThan(1.15);
  }
});

test("a door opens to the side with room for it, away from a corner and from furniture; in a nook it slides into the wall", async ({ game, page }) => {
  await on(page);
  await game.open();
  const door = wall("x", 18, 10, 2, "door"), side = (all) => { const leaf = all.filter((v) => Math.abs(v[2] - 5) > 0.072 && Math.abs(v[2] - 5) < 0.15 && v[1] > 0.3 && v[1] < 2 && v[0] > 7.9 && v[0] < 11.1); return leaf.length ? [range(leaf, 0)[1] <= 9.1 ? "before" : "after", range(leaf, 2)[1] > 5 ? "back" : "front"] : null; };
  const plain = [wall("x", 12, 10, 6), door, wall("x", 20, 10, 6)];
  expect(side(await corners(game, plain))).toEqual(["before", "back"]);
  // a wall meeting it half a metre before the door, on the back: the leaf keeps clear of it
  const corner = await corners(game, [wall("x", 12, 10, 6), door, wall("x", 20, 10, 6), wall("z", 17, 10, 6)]);
  expect(side(corner.filter((v) => !(v[0] > 8.4 && v[0] < 8.6)))).not.toEqual(["before", "back"]);
  // a bookcase where the leaf would lie: it goes elsewhere
  expect(side(await corners(game, plain, [{ id: "pantry", x: 15, z: 10, r: 0 }]))).not.toEqual(["before", "back"]);
  // no wall long enough on either hand: no leaf, and still a way through
  expect(side(await corners(game, [wall("x", 17, 10, 1), door, wall("x", 20, 10, 1), wall("z", 17, 4, 12), wall("z", 21, 4, 12)]))).toBe(null);
});

test("walls and the floor reach the back wall: no slit in the corner, no dark strip", async ({ game, page }) => {
  await on(page);
  await game.open();
  // the back wall's painted face is 10.7 m from the room's front edge
  for (const walls of [[wall("z", 20, 3, 18)], [wall("z", 20, 3, 14), wall("z", 20, 17, 2, "door"), wall("z", 20, 19, 2)], [wall("z", 20, 3, 15), wall("z", 20, 18, 3, "arch")]]) {
    const all = await corners(game, walls), at = all.filter((v) => v[2] > 10.6);
    expect(range(all, 2)[1], JSON.stringify(walls)).toBeGreaterThanOrEqual(10.7);
    // from the floor to the top of the wall
    expect(range(at, 1)[0]).toBeLessThanOrEqual(0.02);
    expect(range(at, 1)[1]).toBeGreaterThanOrEqual(2.7);
  }
  const floor = await game.eval(() => { const b = new THREE.Box3().setFromObject(HV.floor), a = houseLocal(b.min.x, b.min.z), c = houseLocal(b.max.x, b.max.z); return [Math.min(a.z, c.z), Math.max(a.z, c.z)].map((v) => +(v - HOME_ORIGIN.z).toFixed(3)); });
  expect(floor[0]).toBeCloseTo(0, 2);
  expect(floor[1]).toBeGreaterThanOrEqual(10.7);
});

// a finger's worth of room: the size of a grid square on the screen, and every corner of the room in the clear
const fit = (game) => game.eval(() => {
  camera.updateMatrixWorld();
  const at = (x, z) => { const p = gW(HOME_ORIGIN.x + x * HOME_CELL, HOME_ORIGIN.z + z * HOME_CELL, HOME_ORIGIN.y).project(camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; };
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), box = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
  const ends = [[0, 0], [42, 0], [0, 21], [42, 21]].map(([x, z]) => at(x, z)), inside = (p, b) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3];
  const hd = box("hd"), credits = box("gcr"), tall = [...document.querySelectorAll("#hd .hdt, #hd .hdc, #hd .hda .btn")].map((b) => b.getBoundingClientRect().height);
  return { x: gap(at(21, 10), at(22, 10)), z: gap(at(21, 10), at(21, 11)), hd, W: innerWidth, H: innerHeight, least: Math.min(...tall), offscreen: ends.filter((p) => p[0] < 0 || p[0] > innerWidth || p[1] < 0 || p[1] > innerHeight).length, covered: ends.filter((p) => inside(p, hd) || inside(p, credits)).length };
});
const settled = (game) => expect.poll(() => game.eval(() => camera.position.distanceTo(hvCam().pos)), { timeout: 15000 }).toBeLessThan(0.02);

for (const [W, H, cell] of [[844, 390, 9], [667, 375, 7], [568, 320, 5.5]]) test(`on a phone held sideways (${W}x${H}) the panel stands beside the room, and a finger can hit a square`, async ({ game, page }) => {
  await on(page);
  await page.setViewportSize({ width: W, height: H });
  await game.open();
  await game.eval(() => hvOpen());
  for (const tab of ["beds", "walls", "room"]) {
    await page.locator("#hdg_" + tab).click();
    await settled(game);
    const f = await fit(game);
    expect(f.x, tab + " along").toBeGreaterThanOrEqual(cell);
    expect(f.z, tab + " across").toBeGreaterThanOrEqual(cell);
    expect([f.offscreen, f.covered], tab).toEqual([0, 0]);
    expect(f.hd[0] >= 0 && f.hd[1] >= 0 && f.hd[2] <= W && f.hd[3] <= H, tab + " " + f.hd).toBe(true);
    expect(f.least, tab + " buttons").toBeGreaterThanOrEqual(43.5);
    // DONE and the rest are on the screen, not scrolled away
    for (const id of ["hdBuy", "hdTurn", "hdSell", "hdDone"]) { const b = await page.locator("#" + id).boundingBox(); expect(b.y + b.height, id).toBeLessThanOrEqual(H); }
  }
});

test("on a phone held upright a message never moves the panel, or the room under your finger; the tabs show there are more", async ({ game, page }) => {
  await on(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await game.open();
  await game.eval(() => hvOpen());
  await settled(game);
  const more = () => page.locator("#hdGroups").evaluate((e) => ({ left: e.classList.contains("lessL"), right: e.classList.contains("lessR"), mask: getComputedStyle(e).maskImage !== "none" }));
  expect(await more()).toEqual({ left: false, right: true, mask: true });
  await page.locator("#hdg_walls").click();
  await page.locator("#hdGroups").evaluate((e) => { e.scrollLeft = e.scrollWidth; });
  await expect.poll(more).toEqual({ left: true, right: false, mask: true });
  await settled(game);
  const tops = await game.eval(() => ["", "Door put in", "Tap where the wall starts, then where it ends", "Wall built · 7.0 m · One part has no way in: add a door", "Tap the floor to put it there, then BUY · TURN to turn it", HV_FULL].map((t) => { hvMsg(t); return $("hd").offsetHeight; }));
  expect(new Set(tops).size, "panel heights " + tops).toBe(1);
  const f = await fit(game);
  expect([f.offscreen, f.covered]).toEqual([0, 0]);
  expect(f.x).toBeGreaterThanOrEqual(9);
  expect(f.z).toBeGreaterThanOrEqual(9);
  expect(f.least).toBeGreaterThanOrEqual(43.5);
});

test("every side of a built wall takes the light the back wall does, and none comes up through the floor", async ({ game, page }) => {
  await on(page);
  await game.open();
  const r = await game.eval(() => {
    save.home.walls = [{ kind: "wall", dir: "x", x: 6, z: 10, len: 8 }, { kind: "wall", dir: "z", x: 20, z: 3, len: 18 }]; homeBuild();
    const n = HV.walls.geometry.attributes.normal.array, seen = new Set(); for (let i = 0; i < n.length; i += 3) seen.add([n[i], n[i + 1], n[i + 2]].map((v) => Math.round(v) || 0).join());
    const { vertexShader, fragmentShader } = THREE.ShaderLib.lambert, sh = { vertexShader, fragmentShader }; hvUpstairs(sh);
    return { seen: [...seen].sort(), same: [HV.walls, HV.wall, HV.floor].every((m) => m.material.onBeforeCompile === hvUpstairs), floor: sh.vertexShader.includes("dotNL = step(" + (gY + HOME_ORIGIN.y).toFixed(3)), split: sh.vertexShader.includes("vLamps=vLightFront;"), lamps: [sh.vertexShader, sh.fragmentShader].map((t) => t.split("varying vec3 vLamps;").length - 1), shadow: sh.fragmentShader.includes("getShadowMask()+vLamps") };
  });
  // up, down, and one way for every upright face: the back wall's
  expect(r.seen).toEqual(["0,-1,0", "0,0,-1", "0,1,0"]);
  // (three.js's own lighting is edited as it's compiled: this fails if a newer copy words it differently)
  expect([r.same, r.floor, r.split, r.lamps, r.shadow]).toEqual([true, true, true, [1, 1], true]);
});

test("a built wall is the back wall's colour from every side, by day and by night @webgl", async ({ game, page }) => {
  await on(page);
  await game.open({ render: true });
  const r = await game.eval(() => {
    save.home.walls = [{ kind: "wall", dir: "x", x: 6, z: 12, len: 8 }, { kind: "wall", dir: "z", x: 24, z: 6, len: 10 }]; homeBuild();
    const gl = renderer.getContext(), px = new Uint8Array(4), X = HOME_ORIGIN.x, Z = HOME_ORIGIN.z, y = HOME_ORIGIN.y + 1.7;
    // stand 1.5 m off a spot and look straight at it
    const look = (x, z, dx, dz) => { camera.position.copy(gW(x + dx * 1.5, z + dz * 1.5, y)); camera.lookAt(gW(x, z, y)); camera.updateMatrixWorld(); renderer.render(scene, camera); gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [...px].slice(0, 3); };
    const out = {};
    for (const tod of [12, 21]) { save.todMode = 0; save.tod = tod; applyDayNight();
      out[tod] = { back: look(X + 8, 29.7, 0, -1), front: look(X + 5, Z + 6, 0, -1), behind: look(X + 5, Z + 6, 0, 1), left: look(X + 12, Z + 5.5, -1, 0), right: look(X + 12, Z + 5.5, 1, 0) };
      camera.position.copy(gW(X + 8, Z + 3, HOME_ORIGIN.y + 2)); camera.lookAt(gW(X + 8, Z + 4.4, HOME_ORIGIN.y)); camera.updateMatrixWorld(); renderer.render(scene, camera); gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); out[tod].floor = [...px].slice(0, 3); }
    return out;
  });
  for (const [tod, s] of Object.entries(r)) for (const side of ["front", "behind", "left", "right"]) for (const k of [0, 1, 2])
    expect(Math.abs(s[side][k] - s.back[k]), `${tod}:00 ${side} ${s[side]} beside ${s.back}`).toBeLessThanOrEqual(16);
  // the oak floor is still brown at night, not black
  expect(r[21].floor[0], "floor " + r[21].floor).toBeGreaterThan(55);
});
