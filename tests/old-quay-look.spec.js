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
    const park = QUAY.park;
    const parkPieces = QUAY.kit.filter(k => (k.kind || "").startsWith("park"));
    const nonParkKit = QUAY.kit.filter(k => !(k.kind || "").startsWith("park"));
    const loopItems = (park && park.loop ? park.loop : []).map(p => ({ x: p.x, z: p.z, hx: 1.8, hz: 1.8, kind: "parkLoop" }));
    const loopHits = checkItems(loopItems);
    const parkOverlapHits = [];
    const overlapBox = (a, b, pad = 0) => Math.abs(a.x - b.x) < a.hx + b.hx + pad && Math.abs(a.z - b.z) < a.hz + b.hz + pad;
    const [px0, px1, pz0, pz1] = QUAY.plaza;
    const plazaBox = { x: (px0 + px1) / 2, z: (pz0 + pz1) / 2, hx: (px1 - px0) / 2, hz: (pz1 - pz0) / 2 };
    for (const item of [...parkPieces, ...loopItems]) {
      if (overlapBox(item, plazaBox, 0)) parkOverlapHits.push(["plaza", item.kind, item.x, item.z]);
      for (const o of QUAY.outskirts || []) {
        if (overlapBox(item, o, 0)) parkOverlapHits.push(["outskirt:" + (o.kind || "out"), item.kind, item.x, item.z]);
      }
      for (const k of nonParkKit) {
        if (overlapBox(item, k, 0)) parkOverlapHits.push(["quay-prop:" + (k.kind || "kit"), item.kind, item.x, item.z]);
      }
    }
    // Park lamps must not duplicate a pool in QUAY.pools (lamp() already pushes to LAMPS).
    const dupParkPools = QUAY.pools.filter(p => park && p.x >= park.bounds.x0 - 2 && p.x <= park.bounds.x1 + 2 && p.z >= park.bounds.z0 - 2 && p.z <= park.bounds.z1 + 2);
    // Verify park obstacles block walkers and the jogging loop stays unobstructed.
    for (const t of TRAFFIC) { t.e = null; t.lost = false; t.wx = t.wz = 1e6; }
    P.x = 300; P.z = 600;
    let maxLoopPush = 0;
    const lp = park ? park.loop : [];
    for (let i = 0; i < lp.length - 1; i++) {
      for (let s = 0; s <= 4; s++) {
        const x = lp[i].x + (lp[i + 1].x - lp[i].x) * s / 4;
        const z = lp[i].z + (lp[i + 1].z - lp[i].z) * s / 4;
        const c = footClear(x, z);
        maxLoopPush = Math.max(maxLoopPush, Math.hypot(c[0] - x, c[1] - z));
      }
    }
    const solidChecks = {};
    for (const kind of ["parkWall", "parkFountain", "parkPergola", "parkBench", "parkTable", "parkTree", "parkLamp"]) {
      const sample = parkPieces.find(k => k.kind === kind);
      if (sample) {
        const sx = sample.x + 0.15, sz = sample.z;
        const c = footClear(sx, sz);
        solidChecks[kind] = +(Math.hypot(c[0] - sx, c[1] - sz)).toFixed(3);
      }
    }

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
      hits: [...kitHits, ...outskirtHits, ...loopHits, ...parkOverlapHits],
      dupParkPools,
      maxLoopPush: +maxLoopPush.toFixed(4),
      solidChecks,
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
  expect(report.kinds.parkWall).toBeGreaterThanOrEqual(10);
  expect(report.kinds.parkFountain).toBe(1);
  expect(report.kinds.parkPergola).toBeGreaterThanOrEqual(6);
  expect(report.kinds.parkBench).toBeGreaterThanOrEqual(8);
  expect(report.kinds.parkTable).toBeGreaterThanOrEqual(4);
  expect(report.kinds.parkTree).toBeGreaterThanOrEqual(12);
  expect(report.kinds.parkLamp).toBeGreaterThanOrEqual(8);
  expect(report.hits).toEqual([]);
  expect(report.dupParkPools).toEqual([]);
  expect(report.maxLoopPush).toBeLessThan(0.01);
  for (const [kind, push] of Object.entries(report.solidChecks)) {
    expect(push, `${kind} blocks walker`).toBeGreaterThan(0.2);
  }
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

test("Olive Terrace Park jogging loop is closed, on the path, and supports the walker in Classic", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const res = await game.eval(() => {
    const T = __T, park = QUAY.park, lp = park.loop, b = park.bounds;
    const paving = T.scene.getObjectByName("OliveTerracePaving");
    if (!paving) return { missingPaving: true };
    paving.updateMatrixWorld(true);
    let len = 0;
    const offBounds = [], offPath = [];
    const rc = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    for (let i = 0; i < lp.length; i++) {
      const p = lp[i];
      if (p.x < b.x0 || p.x > b.x1 || p.z < b.z0 || p.z > b.z1) offBounds.push(p);
      if (i > 0) len += Math.hypot(p.x - lp[i - 1].x, p.z - lp[i - 1].z);
      rc.set(new THREE.Vector3(p.x, meshH(p.x, p.z) + 3, p.z), down);
      const hits = rc.intersectObject(paving, false);
      // the ground is one mesh, lawns and all: the loop has to run on its gravel or paving, clear of the edge
      if (!hits.length || paving.userData.firm(p.x, p.z) < 1) offPath.push(p);
    }
    // Check walker standing on the loop surface across straights, corners, courtyard and north entrance walk.
    P.x = 845; P.z = 26; P.v = 0; P.vx = 0; P.vz = 0; P.y = surfH(845, 26);
    pc.G.position.set(P.x, P.y, P.z);
    footExit();
    const sampleIdx = [0, 6, 11, 17, 23, 30, 39, 46, 52, 58, 64].filter(i => i < lp.length);
    const samplePts = [...sampleIdx.map(i => lp[i]), { x: 852, z: 38 }, { x: 852, z: 45 }, { x: 852, z: 65 }];
    const v = new THREE.Vector3();
    const sunk = [];
    let minClearance = Infinity;
    for (const pt of samplePts) {
      rc.set(new THREE.Vector3(pt.x, meshH(pt.x, pt.z) + 3, pt.z), down);
      const hits = rc.intersectObject(paving, false);
      if (!hits.length) { sunk.push({ ...pt, reason: "no-paving-hit" }); continue; }
      const surfY = hits[0].point.y;
      FOOT.x = pt.x; FOOT.z = pt.z; FOOT.v = 0;
      FOOT.y = footGround(pt.x, pt.z);
      for (let i = 0; i < 6; i++) footUpdate(0.016);
      FOOT.m.G.updateMatrixWorld(true);
      let minMeshY = Infinity;
      FOOT.m.G.traverse((o) => {
        if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes.position) return;
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          if (v.y < minMeshY) minMeshY = v.y;
        }
      });
      const clearance = minMeshY - surfY;
      if (clearance < minClearance) minClearance = clearance;
      if (FOOT.y < surfY - 0.005 || clearance < -0.01) {
        sunk.push({ x: pt.x, z: pt.z, footY: +FOOT.y.toFixed(4), surfY: +surfY.toFixed(4), minMeshY: +minMeshY.toFixed(4) });
      }
    }
    // Step from Old Quay's south avenue pavement straight into the north park gate onto the loop.
    FOOT.x = 852; FOOT.z = 32.5; FOOT.y = footGround(852, 32.5);
    let entered = true;
    for (let z = 33; z <= 50.5; z += 0.5) {
      const c = footClear(852, z, FOOT.y);
      if (Math.hypot(c[0] - 852, c[1] - z) > 0.05) { entered = false; break; }
      const g = footGround(852, z, FOOT.y);
      if (g - FOOT.y >= 0.6) { entered = false; break; }
      FOOT.z = z; FOOT.y = g;
    }
    return {
      closed: lp.length >= 20 && lp[0].x === lp[lp.length - 1].x && lp[0].z === lp[lp.length - 1].z,
      len: +len.toFixed(1),
      benches: park.benches.length,
      picnic: park.picnic.length,
      offBounds,
      offPath,
      sunk,
      minClearance: +minClearance.toFixed(4),
      entered,
    };
  });
  expect(res.missingPaving).toBeUndefined();
  expect(res.closed).toBe(true);
  expect(res.len).toBeGreaterThanOrEqual(250);
  expect(res.len).toBeLessThanOrEqual(400);
  expect(res.benches).toBeGreaterThanOrEqual(8);
  expect(res.picnic).toBeGreaterThanOrEqual(4);
  expect(res.offBounds).toEqual([]);
  expect(res.offPath).toEqual([]);
  expect(res.sunk).toEqual([]);
  expect(res.minClearance).toBeGreaterThanOrEqual(-0.01);
  expect(res.entered).toBe(true);
});

test("Olive Terrace Park jogging loop supports Enhanced World foot bones", async ({ game }) => {
  await game.open({ path: "/index.html?models=glb&char=glb" });
  await game.driveOut();
  const res = await game.eval(async () => {
    const m = __T.MODELS;
    if (m && m.files) {
      const t0 = performance.now();
      while (performance.now() - t0 < 30000) {
        let busy = false;
        for (const [, f] of m.files) if (f.state === "loading" || f.state === "pending") busy = true;
        if (!busy) break;
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    const T = __T, lp = QUAY.park.loop;
    const paving = T.scene.getObjectByName("OliveTerracePaving");
    paving.updateMatrixWorld(true);
    P.x = 845; P.z = 26; P.v = 0; P.vx = 0; P.vz = 0; P.y = surfH(845, 26);
    pc.G.position.set(P.x, P.y, P.z);
    footExit();
    const rc = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const v = new THREE.Vector3();
    const spots = [0, 11, 23, 39, 52, 64].filter(i => i < lp.length).map(i => lp[i]);
    const bad = [];
    let foundBones = 0;
    for (const pt of spots) {
      rc.set(new THREE.Vector3(pt.x, meshH(pt.x, pt.z) + 3, pt.z), down);
      const hits = rc.intersectObject(paving, false);
      const surfY = hits.length ? hits[0].point.y : meshH(pt.x, pt.z) + 0.16;
      FOOT.x = pt.x; FOOT.z = pt.z; FOOT.v = 0;
      FOOT.y = footGround(pt.x, pt.z);
      for (let i = 0; i < 6; i++) footUpdate(0.016);
      FOOT.m.G.updateMatrixWorld(true);
      FOOT.m.G.traverse((o) => {
        if (o.isBone && /^(FootL|FootR)$/i.test(o.name)) {
          foundBones++;
          o.getWorldPosition(v);
          if (v.y < surfY + 0.04) bad.push({ x: pt.x, z: pt.z, bone: o.name, y: +v.y.toFixed(4), surfY: +surfY.toFixed(4) });
        }
      });
    }
    return { spots: spots.length, foundBones, bad };
  });
  expect(res.foundBones).toBe(res.spots * 2);
  expect(res.bad).toEqual([]);
});
