// Smaller town and life bugs from the full check of 23 Dec 2026.
const { test, expect } = require("./support/game");

test("the wish to reach Friendly isn't offered once everybody is", async ({ game }) => {
  await game.open();
  const r = await game.eval(() => {
    const drawn = (n) => { let k = 0; for (let i = 0; i < n; i++) { save.wants.active = ["walk", "photo", "race"]; if (wantDraw(save.wants.active) === "friendly") k++; } return k; };
    for (const p of PEOPLE) save.rel[p.id] = { f: 40, n: 4 };
    const all = drawn(300);
    // one already on the list gives way to another
    save.wants.active = ["friendly", "walk", "photo"]; wantsTidy();
    const kept = save.wants.active.includes("friendly");
    // with one person still to win over, it's back
    save.rel[PEOPLE[3].id] = { f: 14, n: 4 };
    return { all, kept, one: drawn(300) > 0 };
  });
  expect(r).toEqual({ all: 0, kept: false, one: true });
});

test("stop lines and speed limits are on the side you drive on, and change with it", async ({ game }) => {
  await game.open();
  const look = () => game.eval(() => {
    const out = { side: save.side, lines: 0, wrongLines: 0, limits: 0, wrongLimits: 0 };
    // what's painted white on the road, straight down
    const white = scene.children.filter((m) => m.isMesh && m.material.isMeshBasicMaterial && !m.material.map && m.material.polygonOffsetUnits === -24);
    const ray = new THREE.Raycaster(), painted = (x, y, z) => { ray.set(new THREE.Vector3(x, y + 5, z), new THREE.Vector3(0, -1, 0)); return ray.intersectObjects(white, false).length > 0; };
    for (const e of EDGES) if (e.type === "town") for (const end of ["a", "b"]) {
      const nd = e[end]; if (!nd.r) continue;
      const s0 = end === "a" ? nd.r + 0.8 : e.len - nd.r - 0.8 - 3; if (s0 < 0 || s0 + 3 > e.len) continue;
      const s = end === "a" ? s0 + 3.6 + 0.17 : s0 - 0.95 + 0.17, p = edgePos(e, s), y = edgeY(e, s), dir = end === "a" ? -1 : 1;
      // the right of somebody coming up to this junction
      const rx = -p.dz * dir, rz = p.dx * dir, half = e.half / 2, at = (k) => painted(p.x + rx * half * k, y, p.z + rz * half * k);
      const mine = save.side === "R" ? 1 : -1;
      out.lines++; if (!at(mine) || at(-mine)) out.wrongLines++;
    }
    // every speed limit's face: the drivers who see it have its post on their own side of the road
    for (const m of scene.children) {
      // (the road signs' own picture; the shops' signs have others)
      if (!m.isMesh || !m.material.map || m.material.alphaTest !== 0.5 || m.material.map.image.width !== 1024) continue;
      const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, U = m.geometry.attributes.uv;
      for (let i = 0; i < P.count; i += 4) {
        let u = 0, v = 0, x = 0, z = 0; for (let k = 0; k < 4; k++) { u += U.getX(i + k) / 4; v += U.getY(i + k) / 4; x += P.getX(i + k) / 4; z += P.getZ(i + k) / 4; }
        if (v < 0.5 || u < 0.25) continue;      // the limits are the 2nd to 4th pictures of the top row
        const near = nearestRoad(x, z, 30); if (!near) continue;
        const tx = -N.getX(i), tz = -N.getZ(i), right = (x - near.x) * -tz + (z - near.z) * tx;
        out.limits++; if (Math.sign(right) !== (save.side === "R" ? 1 : -1)) out.wrongLimits++;
      }
    }
    return out;
  });
  const left = await look();
  expect(left).toMatchObject({ side: "L", wrongLines: 0, wrongLimits: 0 });
  expect(left.lines).toBeGreaterThan(20); expect(left.limits).toBeGreaterThan(10);
  await game.eval(() => $("pSide").onclick());
  expect(await look()).toEqual({ ...left, side: "R" });
  await game.eval(() => $("pSide").onclick());
  expect(await look()).toEqual(left);
});

test("with the kitchen open, the browser keeps its own keys, and the kitchen its", async ({ game }) => {
  await game.open();
  const r = await game.eval(() => {
    const press = (key, o = {}) => { const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...o }); document.body.dispatchEvent(e); return e.defaultPrevented; };
    WORK.panel = true;
    const browser = [press("F5"), press("F11"), press("F12"), press("r", { ctrlKey: true }), press("ArrowLeft", { altKey: true }), press("l", { metaKey: true })], open = WORK.panel;
    const kitchen = [press("1"), press("Tab"), press("w")];
    WORK.panel = false;
    return { browser, open, kitchen };
  });
  expect(r).toEqual({ browser: [false, false, false, false, false, false], open: true, kitchen: [true, true, true] });
});

test("your own marker on the map comes back after a friend's lift", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const r = await game.eval(() => {
    const lift = (during) => {
      const mine = nearestRoadGlobal(P.x + 300, P.z + 200, true); setGPS(mine.x, mine.z, "Waypoint");
      const p = PEDS[0]; Object.assign(RIDE, { p, who: PEOPLE[0], st: "follow", dest: null, car: null }); RIDE_V.lift = 1; rideBoard();
      const asked = !!RIDE.dest && gps.label === RIDE.dest.name; if (during) during(); rideEnd("done");
      const now = gps.t && { label: gps.label, mine: Math.hypot(gps.t.x - mine.x, gps.t.z - mine.z) < 1 }; clearGPS(); return { asked, now };
    };
    return { back: lift(), other: lift(() => setGPS(P.x + 50, P.z, "Elsewhere")).now.label, off: lift(() => clearGPS()).now };
  });
  expect(r).toEqual({ back: { asked: true, now: { label: "Waypoint", mine: true } }, other: "Elsewhere", off: null });
});

test("a home saved by a newer version says so, instead of showing an empty room", async ({ game, page }) => {
  await game.open();
  await game.eval(() => { const s = JSON.parse(localStorage.getItem(SAVE_KEY)) || save; s.home = Object.assign({}, save.home, { stored: [], items: [{ id: "future-chair", x: 5, z: 5, r: 0 }] }); persist(); const d = JSON.parse(localStorage.getItem(SAVE_KEY)); d.home = s.home; localStorage.setItem(SAVE_KEY, JSON.stringify(d)); });
  await game.reload();
  expect(await game.eval(() => !!lifeExtra?.home)).toBe(true);
  await game.eval(() => hvOpen());
  await expect(page.locator("#hdMsg")).toContainText("newer version");
  // choosing a piece doesn't hide it, and nothing can be bought into a room that can't be seen
  await page.locator("#hdList button").first().click();
  await expect(page.locator("#hdMsg")).toContainText("newer version");
  await expect(page.locator("#hdBuy")).toBeDisabled();
});
