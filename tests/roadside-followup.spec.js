const { test, expect } = require("./support/game");

test("country utility wires keep clearance from asphalt and tall trees", async ({ game }) => {
  await game.open();
  const result = await game.eval(() => {
    const wires = scene.children.filter(m => m.isLineSegments);
    const trunks = scene.children.filter(m => m.isInstancedMesh && m.userData.layer === "trunk");
    const matrix = new THREE.Matrix4(), root = new THREE.Vector3(), scale = new THREE.Vector3(), trees = [];
    for (const mesh of trunks) for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      scale.setFromMatrixScale(matrix);
      if (scale.y > 2.6) trees.push(root.setFromMatrixPosition(matrix).clone());
    }
    let segments = 0, roadHits = 0, treeHits = 0;
    for (const { geometry } of wires) {
      const p = geometry.attributes.position;
      for (let i = 0; i < p.count; i += 2) {
        segments++;
        const x = (p.getX(i) + p.getX(i + 1)) / 2, z = (p.getZ(i) + p.getZ(i + 1)) / 2;
        const road = nearestRoad(x, z, 12);
        if (road && road.d < road.e.half) roadHits++;
        if (trees.some(t => (x - t.x) ** 2 + (z - t.z) ** 2 < 4 ** 2)) treeHits++;
      }
    }
    return { segments, roadHits, treeHits };
  });
  expect(result.segments).toBeGreaterThan(0);
  expect(result.roadHits).toBe(0);
  expect(result.treeHits).toBe(0);
});

test("event pillars fade on approach and reappear on departure while the event ring stays visible", async ({ game }) => {
  await game.open();
  await game.driveOut();
  await game.park();
  const samples = await game.eval(() => {
    const event = EVENTS.find(e => e.id === "talaia");
    const [ring, pillar] = event.mk.children;
    return [50, 32, 20, 10, 50].map(distance => {
      Object.assign(P, { x: event.x + distance, z: event.z });
      syncRenderView();
      return { opacity: pillar.material.opacity, visible: pillar.visible, ring: ring.visible,
        height: pillar.geometry.parameters.height * pillar.scale.y };
    });
  });
  expect(samples[0].height).toBeLessThan(70);
  expect(samples[0].opacity).toBeCloseTo(.2);
  expect(samples[1].opacity).toBeLessThan(samples[0].opacity);
  expect(samples[2].opacity).toBeLessThan(samples[1].opacity);
  expect(samples[3]).toMatchObject({ opacity: 0, visible: false, ring: true });
  expect(samples[4]).toEqual(samples[0]);
});

test("rough ground sheds forward speed and holds a side slip at 65 km/h", async ({ game }) => {
  await game.open();
  const result = await game.eval(() => {
    // A nearly level dirt patch keeps gravity out of the coasting measurement.
    for (let x = -690; x <= -500; x += 5) for (let z = 45; z <= 170; z += 5) {
      if (nearestRoad(x, z, 12) || groundH(x, z) < 5 || Math.abs(surfH(x, z + 2) - surfH(x, z - 2)) > .02) continue;
      Object.assign(P, { x, z, y: surfH(x, z), h: 0, r: 0, vx: 3, vz: 18, steer: 0, steerS: 0, thr: 0, air: false });
      save.assist = false;
      const oldSideSpeed = 3 * Math.exp(-(7 + curCar().grip * 8) * .72 / 60);
      stepPlayer(1 / 60);
      return { onRoad: P.onRoad, drag: (18 - P.vz) * 60, side: P.vx, oldSideSpeed };
    }
    return null;
  });
  expect(result).not.toBeNull();
  expect(result.onRoad).toBe(false);
  expect(result.drag).toBeGreaterThan(4.05);
  expect(result.drag).toBeLessThan(5);
  expect(result.side).toBeGreaterThan(result.oldSideSpeed);
});

test.describe("portrait driving HUD", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("only the two newest fitting toasts show and a blocked feeling gives a direct action", async ({ game }) => {
    await game.open({ path: "/index.html?perf" });
    await game.driveOut();
    await game.park();
    const visible = await game.eval(() => {
      document.getElementById("toasts").replaceChildren();
      needsLoad({ v: 1, energy: 80, hunger: 15, fun: 80, social: 80 });
      toast("OLDER NOTICE", "Earlier");
      toast("STREAK BANKED", "Clean driving");
      toast("LANDMARK DISCOVERED", "Crown Ridge");
      feel("inspired", "You found a new view");
      return [...document.querySelectorAll("#toasts > .toast")]
        .filter(t => t.getClientRects().length)
        .map(t => ({ title: t.firstChild.textContent, text: t.textContent, bottom: t.getBoundingClientRect().bottom }));
    });
    expect(visible.map(t => t.title)).toEqual(["FEELING INSPIRED", "LANDMARK DISCOVERED"]);
    expect(visible[0].text).toContain("Eat to activate");
    for (const t of visible) expect(t.bottom).toBeLessThanOrEqual(844 * .36);
  });
});

// Review of #179: with the 4.5 m setback, two thirds of the walkers' paths ran behind a roadside wall and a sixth through a
// utility pole. Measured here with its own geometry, not the game's check.
test("country walkers keep to open ground: nothing solid on the path or between it and the road", async ({ game }) => {
  await game.open();
  const r = await game.eval(() => {
    const inBox = (x, z, o, pad) => { const dx = x - o.x, dz = z - o.z, lx = dx * o.cs - dz * o.sn, lz = dx * o.sn + dz * o.cs; return Math.abs(lx) < o.hx + pad && Math.abs(lz) < o.hz + pad };
    const solid = (x, z, pad) => { let hit = null; obstaclesNear(x, z, pad + 1, o => { if (!hit && (o.c ? Math.hypot(x - o.x, z - o.z) < o.r + pad : inBox(x, z, o, pad))) hit = o }); return hit };
    // what stands on a path a-b (within a walker's radius) or between it and its road, sampled every half metre
    const blocked = (a, b, e) => {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2), found = { path: 0, between: 0, road: 0, setback: [] };
      for (let j = 0; j <= n; j++) {
        const x = a.x + (b.x - a.x) * j / n, z = a.z + (b.z - a.z) * j / n, road = nearestRoad(x, z, 40);
        if (!road || road.e !== e || junctionAt(x, z)) { found.road++; continue }
        found.setback.push(road.d - e.half);
        if (solid(x, z, FOOT_V.r)) found.path++;
        for (let k = 1; k < 20; k++) { const f = k / 20, qx = x + (road.x - x) * f, qz = z + (road.z - z) * f; if (Math.hypot(qx - road.x, qz - road.z) > e.half && solid(qx, qz, 0)) { found.between++; break } }
      }
      return found;
    };
    const edgeOf = s => nearestRoad((s.a.x + s.b.x) / 2, (s.a.z + s.b.z) / 2, 40).e;
    let path = 0, between = 0, road = 0, lo = 1e9, hi = -1e9;
    const edges = new Set();
    for (const s of vergeSites) {
      const e = edgeOf(s), f = blocked(s.a, s.b, e);
      edges.add(e); path += f.path; between += f.between; road += f.road;
      for (const d of f.setback) { lo = Math.min(lo, d); hi = Math.max(hi, d) }
    }
    // the detector itself: a path laid through a pole, and one laid behind a roadside wall, must both be caught
    const pole = utilityPoles[0], pe = nearestRoad(pole.x, pole.z, 40).e;
    const throughPole = blocked({ x: pole.x - pole.rz * 3, z: pole.z + pole.rx * 3 }, { x: pole.x + pole.rz * 3, z: pole.z - pole.rx * 3 }, pe).path;
    let behindWall = 0;
    for (const e of EDGES) if (e.type === "country" && !behindWall) for (let s = 30; s < e.len - 30 && !behindWall; s += 4) {
      const p = edgePos(e, s);
      for (const side of [-1, 1]) {
        const nx = -p.dz * side, nz = p.dx * side, w = solid(p.x + nx * (e.half + 3.2), p.z + nz * (e.half + 3.2), 0);
        if (w && !w.c) { behindWall = blocked({ x: p.x + nx * (e.half + 5), z: p.z + nz * (e.half + 5) }, { x: p.x + nx * (e.half + 5) + p.dx, z: p.z + nz * (e.half + 5) + p.dz }, e).between; break }
      }
    }
    return { sites: vergeSites.length, country: EDGES.filter(e => e.type === "country").length, edges: edges.size, path, between, road, lo, hi, throughPole, behindWall };
  });
  expect(r.throughPole).toBeGreaterThan(0);
  expect(r.behindWall).toBeGreaterThan(0);
  expect(r.sites).toBeGreaterThanOrEqual(100);
  expect(r.edges).toBe(r.country);
  expect(r.road).toBe(0);
  expect(r.path).toBe(0);
  expect(r.between).toBe(0);
  // set back 4.5 to 5.5 m from the carriageway's edge (the path is 5 m out, and the road bends a little under it)
  expect(r.lo).toBeGreaterThanOrEqual(4.5);
  expect(r.hi).toBeLessThanOrEqual(5.5);
});
