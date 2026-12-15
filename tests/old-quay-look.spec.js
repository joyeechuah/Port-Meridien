const { test, expect } = require("./support/game");
const { createHash } = require("node:crypto");

// Captured on 13357b1 after driving out. Adjacency contains circular references
// back to the same edges. Include the actual gates, not only the design waypoints.
const baseline = {
  EDGES: "0cbe5a83fd6b5f75ac8bdec17d12062e57de28167b165ba06b1f89bfb809ce35",
  EVENTS: "b63d4a7cc53c8f208ae4869b4b5daf0bfd3bf43585e0a7394eac58eddf3c7a22",
  LANDMARKS: "0f12186b409985cb23608f4bf4ff81b3ff802825afbfe20356e20ba5e0eb2c62",
  JOB_PTS: "effe91dd6d75bb41a4d469104fb20416974789610c3b40f603b94ecaa437dfa3",
  PED_EDGES: "e9acafb9eb2e56255afa6896902d90b35337fcc142e336a480d056e5a3a51d52",
};

test("Old Quay scenery preserves the road, checkpoint, landmark, job and walker exports", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const data = await game.eval(() => JSON.stringify({
    EDGES, EVENTS: EVENTS.map(e => [e.id, e.wp(), e.cps, e.cps.map(s => gateOf(e.route, s))]),
    LANDMARKS, JOB_PTS, PED_EDGES,
  }, (key, value) => key === "adj" ? undefined : value));
  for (const [key, value] of Object.entries(JSON.parse(data))) {
    expect(createHash("sha256").update(JSON.stringify(value)).digest("hex"), key).toBe(baseline[key]);
  }
});

test("planters, walls and street furniture clear lanes, zebras, walking lines and the Gallery", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const report = await game.eval(() => {
    const hits = [];
    for (const { x, z, hx, hz } of QUAY.kit) {
      // Distance to the actual footprint, including the long, narrow orchard walls.
      const distance = (px, pz) => Math.hypot(Math.max(0, Math.abs(px-x)-hx), Math.max(0, Math.abs(pz-z)-hz));
      if (Math.abs(x-722) < 23+hx && Math.abs(z-56) < 8+hz) hits.push(["forecourt", x, z]);
      if (Math.abs(x-722) < 10+hx && Math.abs(z-43) < 5+hz) hits.push(["turn", x, z]);
      for (const e of EDGES) {
        if (e.type !== "town" && e.type !== "highway") continue;
        for (let i = 1; i < e.pts.length; i++) {
          const a = e.pts[i-1], b = e.pts[i], r = e.half;
          if (Math.min(a.x,b.x)-r > x+hx || Math.max(a.x,b.x)+r < x-hx ||
              Math.min(a.z,b.z)-r > z+hz || Math.max(a.z,b.z)+r < z-hz) continue;
          const steps = Math.ceil((e.cum[i]-e.cum[i-1])*10);
          for (let j = 0; j <= steps; j++) {
            if (distance(a.x+(b.x-a.x)*j/steps, a.z+(b.z-a.z)*j/steps) < r+.05) {
              hits.push(["road", e.id, x, z]);
              break;
            }
          }
        }
      }
      for (const { a, b, len, cross } of PED_EDGES) {
        const steps = Math.ceil(len*5);
        for (let i = 0; i <= steps; i++) {
          if (distance(a.x+(b.x-a.x)*i/steps, a.z+(b.z-a.z)*i/steps) < (cross ? 1.5 : FOOT_V.r)+.1) {
            hits.push([cross ? "crossing" : "walker", x, z]);
            break;
          }
        }
      }
    }
    return { count: QUAY.kit.length, hits };
  });
  expect(report.count).toBeGreaterThan(100);
  expect(report.hits).toEqual([]);
});

// Use the driving camera's focus for shadows and let the six-frame scenery
// cull run at each stop. Otherwise a parked car can leave the garage visible.
test("Old Quay street batches stay below the Classic draw ceiling @webgl", async ({ game, page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await game.open({ path: "/index.html?scale=1" });
  await game.driveOut();
  await game.park(620, 38);
  const calls = await game.eval(() => {
    const { renderer: r, camera, scene } = __T;
    const route = EVENTS.find(e => e.id === "oldtown").route;
    save.todMode = 2;
    save.tod = 13;
    skyClock = 5;
    applyDayNight();
    camera.fov = 68;
    camera.updateProjectionMatrix();
    pc.G.visible = false;
    for (const t of TRAFFIC) t.c.G.visible = false;
    for (const ped of PEDS) ped.m.G.visible = false;
    return [0, .23, .49, .66, .87].map(k => {
      const { x, z, dx, dz } = edgePos(route, route.len*k);
      const y = surfH(x, z);
      Object.assign(P, { x, y, z });
      pc.G.position.set(x, y, z);
      camera.position.set(x, y+1.55, z);
      camera.lookAt(x+dx*20, y+1.55, z+dz*20);
      for (let i = 0; i < 6; i++) updateVegetation(0);
      syncRenderView();
      r.info.autoReset = false;
      r.info.reset();
      r.__draw(scene, camera);
      r.info.autoReset = true;
      return r.info.render.calls;
    });
  });
  expect(Math.min(...calls)).toBeGreaterThan(0);
  // 13357b1 peaked at 347 calls at these stops. Keep the 10% limit.
  expect(Math.max(...calls)).toBeLessThanOrEqual(381);
});
