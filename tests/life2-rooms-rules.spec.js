// Life 2 step 3 (docs/LIFE_2_PLAN.md): the rules for walls, doors and archways in the room upstairs (js/home.js), without
// the page. Walls stand on the half-metre grid's lines; tests/life2-rooms.spec.js covers building, drawing and saving them.
const { test, expect } = require("@playwright/test");
const vm = require("node:vm"), fs = require("node:fs"), path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "../js", file + ".js"), "utf8");
function section(text, start, end) {
  const a = text.indexOf(start), b = text.indexOf(end, a);
  if (a < 0 || b < 0) throw Error("Missing " + start);
  return text.slice(a, b);
}
function rules(home, on = true) {
  const ctx = vm.createContext({
    window: {}, LIFE2_ROOMS: on, LIFE2_PIECES: true, LIFE2_HYGIENE: true, state: "GARAGE", tabIdle: false, CL: null, lifeExtra: null,
    save: { cr: 100000, home }, wantEvent() {}, saves: 0, lifeCheck: (x) => x,
  });
  vm.runInContext("function homeChanged(){homeStore();saves++}", ctx);
  vm.runInContext(section(read("core"), "const clamp=", "\n"), ctx);
  vm.runInContext(section(read("screens"), "function clCanon(", "\n") + "\n" + read("home"), ctx);
  const run = (code) => { const r = vm.runInContext(code, ctx); return r === undefined ? r : JSON.parse(JSON.stringify(r)); };
  return { ctx, run, walls: () => run("save.home.walls||[]"),
    add: (...p) => run(`{const r=wallAdd(save.home,${p});if(!r.why)homeWallsSet(r.walls);r.why}`),
    open: (kind, x, z) => run(`{const r=wallOpen(save.home,"${kind}",${x},${z});if(!r.why)homeWallsSet(r.walls);r.why}`),
    remove: (x, z) => run(`{const r=wallRemove(save.home,${x},${z});if(!r.why)homeWallsSet(r.walls);r.why}`) };
}
const wall = (dir, x, z, len, kind = "wall") => ({ kind, dir, x, z, len });

test("switched off, no wall can be built and a saved one is left to the save's own protection", () => {
  const g = rules({ v: 1, wall: "sage", floor: "oak", items: [], walls: [wall("x", 10, 8, 6)] }, false);
  expect(g.run("save.home")).toEqual({ v: 1, wall: "sage", floor: "oak", items: [] });
  expect(g.run('homeWallsSet([{kind:"wall",dir:"x",x:10,z:8,len:6}])')).toBe(false);
  expect(g.run("save.home")).not.toHaveProperty("walls");
});

test("two points make a straight wall, drawn either way; more of it joins on", () => {
  const g = rules();
  expect(g.run("save.home")).not.toHaveProperty("walls");
  expect(g.add(16, 8, 10, 8)).toBe("");
  expect(g.walls()).toEqual([wall("x", 10, 8, 6)]);
  expect(g.add(14, 8, 20, 8)).toBe("");
  expect(g.walls()).toEqual([wall("x", 10, 8, 10)]);
  expect(g.add(20, 8, 20, 21)).toBe("");
  expect(g.walls()).toContainEqual(wall("z", 20, 8, 13));
  expect(g.run("saves")).toBe(3);
  // there already, no length, or not straight: refused, with a reason
  for (const p of [[12, 8, 15, 8], [5, 5, 5, 5], [4, 4, 8, 9]]) expect(g.add(...p)).not.toBe("");
  expect(g.run("saves")).toBe(3);
});

test("walls keep off the room's edges, the way along the railing and the top of the stairs", () => {
  const g = rules();
  for (const p of [[0, 5, 0, 12], [42, 5, 42, 12], [5, 21, 12, 21], [5, 2, 12, 2], [20, 0, 20, 10], [0, 17, 4, 17], [2, 14, 2, 20], [40, 8, 43, 8]])
    expect(g.add(...p), p.join()).not.toBe("");
  // right up to each of them is fine
  for (const p of [[0, 3, 42, 3], [4, 15, 4, 19], [0, 15, 4, 15], [41, 3, 41, 21]]) expect(g.add(...p), p.join()).toBe("");
});

test("a wall can't cut through furniture, nor furniture be put through a wall; side by side is fine", () => {
  const g = rules();
  expect(g.run('homePlace("sofa",10,8,0)')).toBe(true); // 4 by 2 cells
  for (const p of [[12, 6, 12, 12], [8, 9, 16, 9]]) expect(g.add(...p)).toContain("sofa");
  for (const p of [[8, 8, 18, 8], [14, 8, 14, 14], [8, 10, 14, 10]]) expect(g.add(...p)).toBe("");
  expect(g.run('homeFits(save.home,"sofa",13,11,0)')).toBe(false);
  expect(g.run('homeFits(save.home,"sofa",10,10,0)')).toBe(true);
  expect(g.run("homeMove(0,16,9,0)")).toBe(true);
});

test("a door or an archway goes into a wall near the point, and keeps a metre clear on both sides", () => {
  const g = rules();
  expect(g.open("door", 10, 8)).not.toBe(""); // no wall there
  g.add(6, 8, 18, 8);
  expect(g.open("door", 12.2, 8.6)).toBe("");
  expect(g.walls()).toEqual(expect.arrayContaining([wall("x", 11, 8, 2, "door"), wall("x", 6, 8, 5), wall("x", 13, 8, 5)]));
  // furniture can't block it, on either side, or stand in it
  for (const z of [6, 7, 8, 9]) expect(g.run(`homeFits(save.home,"stool",11,${z},0)`), "row " + z).toBe(false);
  for (const [x, z] of [[11, 5], [11, 10], [10, 8], [13, 7]]) expect(g.run(`homeFits(save.home,"stool",${x},${z},0)`)).toBe(true);
  // nor can another wall
  for (const p of [[12, 8, 12, 14], [9, 9, 15, 9]]) expect(g.add(...p)).not.toBe("");
  expect(g.add(13, 8, 13, 14)).toBe("");
  // with furniture close by, it moves along to where it's clear
  g.run('homePlace("stool",7,9,0)');
  expect(g.open("door", 8, 8)).toBe("");
  expect(g.walls()).toContainEqual(wall("x", 8, 8, 2, "door"));
  // a door becomes an archway in the same place
  g.add(24, 4, 24, 20);
  expect(g.open("door", 24, 12)).toBe("");
  expect(g.open("arch", 24, 12)).toBe("");
  expect(g.walls().filter((w) => w.x === 24 && w.kind !== "wall")).toEqual([expect.objectContaining({ kind: "arch", dir: "z", len: 3 })]);
  // too short a wall, or no way through behind it
  g.add(30, 20, 40, 20);
  expect(g.open("door", 35, 20)).not.toBe("");
});

test("REMOVE turns a door back into wall, then takes the wall out as far as the next corner", () => {
  const g = rules();
  g.add(6, 8, 30, 8); g.add(16, 8, 16, 21);
  g.open("door", 10, 8);
  expect(g.remove(10, 8)).toBe("");
  expect(g.walls()).toEqual(expect.arrayContaining([wall("x", 6, 8, 24), wall("z", 16, 8, 13)]));
  expect(g.remove(12, 8.3)).toBe("");
  expect(g.walls()).toHaveLength(2);
  expect(g.walls()).toEqual(expect.arrayContaining([wall("x", 16, 8, 14), wall("z", 16, 8, 13)]));
  g.remove(20, 8); g.remove(16, 15);
  expect(g.walls()).toEqual([]);
  expect(g.remove(16, 15)).not.toBe("");
});

test("a part with no way in is counted, until it has a door", () => {
  const g = rules();
  expect(g.run("homeClosed(save.home)")).toBe(0);
  g.add(20, 10, 20, 21);
  expect(g.run("homeClosed(save.home)")).toBe(0);
  g.add(20, 10, 30, 10); g.add(30, 10, 30, 21);
  expect(g.run("homeClosed(save.home)")).toBe(1);
  g.add(30, 10, 42, 10);
  expect(g.run("homeClosed(save.home)")).toBe(2);
  g.open("arch", 25, 10);
  expect(g.run("homeClosed(save.home)")).toBe(1);
  g.open("door", 30, 15);
  expect(g.run("homeClosed(save.home)")).toBe(0);
});

test("the agreed limits hold: 128 pieces and 512 cells", () => {
  const g = rules();
  const many = Array.from({ length: 128 }, (_, i) => wall("x", 4 + (i % 8) * 5, 3 + Math.floor(i / 8), 3));
  expect(g.run(`homeWallsSet(${JSON.stringify(many)})`)).toBe(true);
  expect(g.add(41, 10, 41, 12)).toContain("128");
  g.run("homeWallsSet([])");
  for (let z = 3; z < 15; z++) g.add(0, z, 42, z);
  expect(g.add(4, 15, 42, 15)).toContain("256 m");
});

test("a home with walls comes back from the save exactly, and one these rules can't show is not opened", () => {
  const home = { v: 1, wall: "sand", floor: "tile", items: [{ id: "sofa", x: 10, z: 10, r: 0 }], walls: [wall("x", 6, 8, 5), wall("x", 11, 8, 2, "door"), wall("x", 13, 8, 5)] };
  const g = rules(home);
  expect(g.run("save.home")).toEqual(home);
  g.ctx.saved = home;
  expect(g.run("homeKnown(saved)")).toBe(true);
  for (const [why, change] of [
    ["a wall of a kind it doesn't know", (h) => { h.walls[0].kind = "window"; }],
    ["a detail on a wall", (h) => { h.walls[0].finish = "brick"; }],
    ["furniture through a wall", (h) => { h.items[0].z = 7; }],
    ["furniture in a doorway", (h) => { h.items[0].z = 8; }],
    ["furniture it doesn't know", (h) => { h.items[0].id = "future-chair"; }],
    ["another home", (h) => { h.homeId = "loft"; }],
    ["pieces in storage", (h) => { h.stored = [{ id: "vase" }]; }],
    ["two walls in one place", (h) => { h.walls.push(wall("x", 7, 8, 2)); }],
    ["walls that aren't a list", (h) => { h.walls = {}; }],
  ]) {
    const h = JSON.parse(JSON.stringify(home)); change(h); g.ctx.saved = h;
    expect(g.run("homeKnown(saved)"), why).toBe(false);
  }
});

test("a wall stands between you and what's behind it; a doorway doesn't", () => {
  const g = rules();
  g.add(6, 8, 18, 8); g.open("door", 12, 8);
  // garage-local metres: the wall is at z = 19 + 8 x 0.5 = 23, the door from x = 6 to 7
  expect(g.run("[homeWallBetween(8.5,22.5,8.5,23.5),homeWallBetween(6.5,22.5,6.5,23.5),homeWallBetween(8.5,21,9,22.5)]")).toEqual([true, false, false]);
});
