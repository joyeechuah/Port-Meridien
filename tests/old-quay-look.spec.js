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

test("planters, walls, outskirts and harbour props clear lanes, zebras, walking lines, verges and the Gallery", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const report = await game.eval(() => {
    const checkItems = (items) => {
      const hits = [];
      for (const { x, z, hx, hz, kind } of items) {
        // Distance to the actual footprint, including the long, narrow orchard and garden walls.
        const distance = (px, pz) => Math.hypot(Math.max(0, Math.abs(px-x)-hx), Math.max(0, Math.abs(pz-z)-hz));
        if (Math.abs(x-722) < 23+hx && Math.abs(z-56) < 8+hz) hits.push(["forecourt", kind || "kit", x, z]);
        if (Math.abs(x-722) < 10+hx && Math.abs(z-43) < 5+hz) hits.push(["turn", kind || "kit", x, z]);
        for (const e of EDGES) {
          const isCountry = e.type === "country";
          const pad = isCountry ? e.half + 5.5 : e.half + .05;
          for (let i = 1; i < e.pts.length; i++) {
            const a = e.pts[i-1], b = e.pts[i];
            if (Math.min(a.x,b.x)-pad > x+hx || Math.max(a.x,b.x)+pad < x-hx ||
                Math.min(a.z,b.z)-pad > z+hz || Math.max(a.z,b.z)+pad < z-hz) continue;
            const steps = Math.ceil((e.cum[i]-e.cum[i-1])*10);
            for (let j = 0; j <= steps; j++) {
              const d = distance(a.x+(b.x-a.x)*j/steps, a.z+(b.z-a.z)*j/steps);
              if (d < e.half+.05) {
                hits.push(["road", e.type, e.id, kind || "kit", x, z]);
                break;
              }
              if (isCountry && d < e.half+5.5) {
                hits.push(["country-verge", e.id, kind || "kit", x, z]);
                break;
              }
            }
          }
        }
        for (const { a, b, len, cross } of PED_EDGES) {
          const steps = Math.ceil(len*5);
          for (let i = 0; i <= steps; i++) {
            if (distance(a.x+(b.x-a.x)*i/steps, a.z+(b.z-a.z)*i/steps) < (cross ? 1.5 : FOOT_V.r)+.1) {
              hits.push([cross ? "crossing" : "walker", kind || "kit", x, z]);
              break;
            }
          }
        }
        for (const v of vergeSites) {
          const steps = Math.ceil(v.len*2);
          for (let i = 0; i <= steps; i++) {
            const px = v.a.x+(v.b.x-v.a.x)*i/steps, pz = v.a.z+(v.b.z-v.a.z)*i/steps;
            if (distance(px, pz) < FOOT_V.r+.15) {
              hits.push(["verge-site", kind || "kit", x, z]);
              break;
            }
          }
        }
      }
      return hits;
    };

    const kinds = {};
    for (const k of QUAY.kit) kinds[k.kind || "kit"] = (kinds[k.kind || "kit"] || 0) + 1;
    const kitHits = checkItems(QUAY.kit);
    const outskirtHits = checkItems(QUAY.outskirts || []);

    // Verify the checker itself catches an object placed on a town lane, country lane, zebra, walker path or verge.
    const townEdge = EDGES.find(e => e.type === "town");
    const countryEdge = EDGES.find(e => e.type === "country");
    const zebraEdge = PED_EDGES.find(e => e.cross);
    const walkEdge = PED_EDGES.find(e => !e.cross);
    const vergeSite = vergeSites[0];
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    const tp = edgePos(townEdge, townEdge.len / 2);
    const cp = edgePos(countryEdge, countryEdge.len / 2);
    const zp = mid(zebraEdge.a, zebraEdge.b);
    const wp = mid(walkEdge.a, walkEdge.b);
    const vp = mid(vergeSite.a, vergeSite.b);
    const probes = {
      townLane: checkItems([{ x: tp.x, z: tp.z, hx: .5, hz: .5, kind: "probe" }]),
      countryLane: checkItems([{ x: cp.x, z: cp.z, hx: .5, hz: .5, kind: "probe" }]),
      crossing: checkItems([{ x: zp.x, z: zp.z, hx: .5, hz: .5, kind: "probe" }]),
      walker: checkItems([{ x: wp.x, z: wp.z, hx: .5, hz: .5, kind: "probe" }]),
      verge: checkItems([{ x: vp.x, z: vp.z, hx: .5, hz: .5, kind: "probe" }]),
    };

    return {
      count: QUAY.kit.length,
      outskirts: (QUAY.outskirts || []).length,
      vergeSites: vergeSites.length,
      kinds,
      hits: [...kitHits, ...outskirtHits],
      probes,
    };
  });
  expect(report.count).toBeGreaterThan(100);
  expect(report.outskirts).toBeGreaterThanOrEqual(8);
  expect(report.vergeSites).toBeGreaterThan(0);
  expect(report.kinds.villa).toBeGreaterThanOrEqual(4);
  expect(report.kinds.gardenWall).toBeGreaterThanOrEqual(16);
  expect(report.kinds.gardenShed).toBeGreaterThanOrEqual(4);
  expect(report.kinds.gardenTrough).toBeGreaterThanOrEqual(4);
  expect(report.kinds.trailerBoat).toBeGreaterThanOrEqual(2);
  expect(report.kinds.bollard).toBeGreaterThanOrEqual(15);
  expect(report.kinds.anchor).toBeGreaterThanOrEqual(2);
  expect(report.hits).toEqual([]);
  expect(report.probes.townLane.some(h => h[0] === "road")).toBe(true);
  expect(report.probes.countryLane.some(h => h[0] === "road")).toBe(true);
  expect(report.probes.crossing.some(h => h[0] === "crossing")).toBe(true);
  expect(report.probes.walker.some(h => h[0] === "walker")).toBe(true);
  expect(report.probes.verge.some(h => h[0] === "verge-site" || h[0] === "country-verge")).toBe(true);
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
