const { test, expect } = require("./support/game");

// On foot the camera must always show you: near a post or tree it swings aside or comes in close, and a phone held upright
// shows only a narrow strip.
for (const [name, width, height] of [["a phone held upright", 390, 844], ["a phone on its side", 844, 390], ["a desktop", 1280, 720]]) test(`with a lamp post behind you, you stay on the screen of ${name}`, async ({ game, page }) => {
  await page.setViewportSize({ width, height });
  await game.open();
  await game.driveOut();
  const r = await game.eval(() => {
    const v = new THREE.Vector3(), lost = { stick: 0, keys: 0 }, eg = [], posts = LAMPS.filter((l) => l.x > 560 && l.x < 920 && l.z > -160 && l.z < 170).slice(0, 60); let tried = 0;
    P.x = 640; P.z = 60; P.vx = P.vz = 0; FOOT.on = true; FOOT.car = [P.x, P.z];
    for (const l of posts) for (let a = 0; a < 8; a++) for (const d of [0.9, 2, 3.2]) {
      const h = a / 8 * TAU, x = l.x + Math.sin(h) * d, z = l.z + Math.cos(h) * d, c = footClear(x, z), q = Array.isArray(c) ? { x: c[0], z: c[1] } : c; if (Math.hypot(q.x - x, q.z - z) > 0.01) continue;
      tried++;
      for (const by of ["stick", "keys"]) {
        Object.assign(FOOT, { x, z, y: footGround(x, z), h, cy: h, v: 0, boom: 0 });
        FOOT_TOUCH.yaw = null; FOOT_TOUCH.stick = by === "stick" ? { angle: 0, mag: 1 } : null; FOOT_TOUCH.latch = by === "stick" ? h : null; FOOT_TOUCH.holdTime = 0;
        footCam(1 / 60, true); camera.updateMatrixWorld(); v.set(x, FOOT.y + 1.45, z).project(camera);
        if (Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95 || v.z > 1) { lost[by]++; if (eg.length < 4) eg.push([by, l.x.toFixed(0), l.z.toFixed(0), a, d, v.x.toFixed(2), v.y.toFixed(2)].join(" ")); }
      }
    }
    FOOT_TOUCH.stick = null; FOOT_TOUCH.latch = null; FOOT.on = false;
    return { tried, lost, eg };
  });
  expect(r.tried).toBeGreaterThan(1000);
  expect(r.lost, r.eg.join(", ")).toEqual({ stick: 0, keys: 0 });
});

for (const stick of [false, true]) test(`wherever you stand in the gym, you can see yourself${stick ? ", with the touch stick held" : ""}`, async ({ game }) => {
  await game.open();
  await game.driveOut();
  const r = await game.eval((stick) => {
    const g = QUAY.gym, cz = g.door.z, ray = new THREE.Raycaster(), v = new THREE.Vector3(), gym = [], ring = [], off = [], hidden = []; let tried = 0;
    scene.traverse((m) => { if (m.isMesh && /gym/i.test(m.name)) gym.push(m); });
    P.x = g.x0 - 12; P.z = cz; P.vx = P.vz = 0; FOOT.on = true; FOOT.car = [P.x, P.z];
    for (let x = g.x0 + 0.5; x < g.x1; x += 1.7) for (let z = g.z0 + 0.5; z < g.z1; z += 1.7) {
      const c = footClear(x, z), q = Array.isArray(c) ? { x: c[0], z: c[1] } : c; if (Math.hypot(q.x - x, q.z - z) > 0.01) continue;
      for (let k = 0; k < 8; k++) {
        const h = k / 8 * TAU, at = [+x.toFixed(1), +z.toFixed(1), k].join(" ");
        Object.assign(FOOT, { x, z, y: footGround(x, z), h, cy: h, v: 0, boom: 0 });
        FOOT_TOUCH.yaw = null; FOOT_TOUCH.stick = stick ? { angle: 0, mag: 1 } : null; FOOT_TOUCH.latch = stick ? h : null; FOOT_TOUCH.holdTime = 0;
        footCam(1 / 60, true); camera.updateMatrixWorld(); tried++;
        const p = FOOT.cp; if (Math.abs(p.x - g.x0 - 13) < 3.3 && Math.abs(p.z - cz) < 3.3) ring.push(at);
        v.set(x, FOOT.y + 1.45, z).project(camera); if (Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95 || v.z > 1) off.push(at);
        const d = new THREE.Vector3(x, FOOT.y + 1.45, z).sub(p), L = d.length(); ray.set(p, d.normalize()); ray.far = L - 0.2; if (ray.intersectObjects(gym, false).length) hidden.push(at);
      }
    }
    FOOT_TOUCH.stick = null; FOOT_TOUCH.latch = null; FOOT.on = false;
    return { tried, ring: ring.length, off: off.length, hidden, first: [ring[0], off[0]] };
  }, stick);
  expect(r.tried).toBeGreaterThan(1000);
  expect(r.ring, "views from inside the boxing ring").toBe(0);
  expect(r.off, "views you aren't in").toBe(0);
  // a heavy bag may swing past now and then
  expect(r.hidden.length, "views with something in front of you: " + r.hidden.join(", ")).toBeLessThan(10);
});
