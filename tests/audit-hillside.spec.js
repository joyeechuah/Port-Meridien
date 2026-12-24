// The hillside houses, from the full check of 23 Dec 2026: rooms you could walk through, plants growing inside, and
// terraces half under the slope or hanging in the air.
const { test, expect } = require("./support/game");

// in the page: a point of a house's own axes in the world, and what's drawn there (the first thing met going along a line)
const TOOLS = () => {
  window.at = (v, lx, lz) => ({ x: v.x + lx * v.cs + lz * v.sn, z: v.z - lx * v.sn + lz * v.cs });
  const built = scene.children.filter((m) => m.isMesh && m.castShadow && m.receiveShadow && m.material.vertexColors && !m.isInstancedMesh);
  for (const m of built) { m.updateMatrixWorld(); if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); }
  const ray = new THREE.Raycaster();
  window.meet = (x, y, z, dx, dy, dz, far) => {
    ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz)); ray.far = far;
    const near = built.filter((m) => m.geometry.boundingSphere.center.distanceTo(ray.ray.origin) < m.geometry.boundingSphere.radius + far);
    const hit = ray.intersectObjects(near, false)[0];
    return hit ? hit.distance : Infinity;
  };
};

test("a side room is solid where you see it, and nowhere else", async ({ game }) => {
  await game.open();
  await game.eval(TOOLS);
  const r = await game.eval(() => {
    const rows = [];
    for (const v of VILLAS.filter((v) => v.parts.length > 2).slice(0, 10)) {
      const [x0, x1] = v.parts[2], [, , , front] = v.parts[0], mid = (x0 + x1) / 2;
      // from the room's front wall to behind it, along the middle of the room: what's drawn, and what stops you
      for (let lz = front - 1; lz > front - 9; lz -= 0.5) {
        const p = at(v, mid, lz), drawn = meet(p.x, v.floor + 9, p.z, 0, -1, 0, 8) < 8, c = footClear(p.x, p.z, 0);
        const solid = Math.hypot(c[0] - p.x, c[1] - p.z) > 0.05;
        // (not right at a wall, where the feet's own width counts)
        const edge = Math.min(Math.abs(lz - v.parts[2][2]), Math.abs(lz - v.parts[2][3])) < 0.6;
        if (!edge && drawn !== solid) rows.push([Math.round(v.x), Math.round(v.z), Math.round((front - lz) * 10) / 10, drawn ? "walk through" : "invisible wall"]);
      }
    }
    return { houses: VILLAS.filter((v) => v.parts.length > 2).length, wrong: rows };
  });
  expect(r.houses).toBeGreaterThan(20);
  expect(r.wrong).toEqual([]);
});

test("no plant grows inside a hillside house or through its terrace", async ({ game }) => {
  await game.open();
  const r = await game.eval(() => {
    const inside = (x, z) => VILLAS.some((v) => { const dx = x - v.x, dz = z - v.z, lx = dx * v.cs - dz * v.sn, lz = dx * v.sn + dz * v.cs; return v.parts.some(([a, b, c, d]) => lx > a && lx < b && lz > c && lz < d); });
    // the trees that stand in the world: their trunks are solid
    const trunks = new Set(); for (const cell of OGRID.values()) for (const o of cell) if (o.c && inside(o.x, o.z)) trunks.add(o);
    // and the shrubs, which aren't: where the planting puts them
    const put = []; const was = {}; for (const n of ["vegShrub", "vegAlmond", "vegRock"]) { was[n] = window[n]; window[n] = (x, z) => { if (inside(x, z)) put.push(n); }; }
    // (only the planting: the verge grass after it isn't on the hills)
    const edges = EDGES.splice(0); try { buildVegetation(); } catch (e) { /* the grass, with no roads */ } EDGES.push(...edges); Object.assign(window, was);
    return { houses: VILLAS.length, trunks: trunks.size, planted: put.length };
  });
  expect(r).toEqual({ houses: 100, trunks: 0, planted: 0 });
});

test("on a slope, no earth comes up through a house's floor or terrace, and neither hangs in the air", async ({ game }) => {
  await game.open();
  await game.eval(TOOLS);
  const r = await game.eval(() => {
    const buried = [], floating = [];
    for (const v of VILLAS) {
      const name = Math.round(v.x) + "," + Math.round(v.z), [x0, x1, z0, z1] = v.parts[1];
      let up = -9, gap = 0;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) {
        const p = at(v, x0 + 0.3 + ((x1 - x0 - 0.6) * i) / 4, z0 + 0.3 + ((z1 - z0 - 0.6) * j) / 3), top = v.floor + 0.16;
        up = Math.max(up, meshH(p.x, p.z) - top);
      }
      // from outside, half way between the ground and the terrace: is there a wall under its edge?
      for (const [lx, lz, nx, nz] of [[x0, (z0 + z1) / 2, 1, 0], [x1, (z0 + z1) / 2, -1, 0], [x0 + 1, z1, 0, -1], [0, z1, 0, -1], [x1 - 1, z1, 0, -1]]) {
        const p = at(v, lx - nx * 0.5, lz - nz * 0.5), q = at(v, lx, lz), low = meshH(q.x, q.z), room = v.floor - low;
        if (room < 0.4) continue;
        const d = at(v, lx + nx, lz + nz);
        if (meet(p.x, low + room / 2, p.z, d.x - q.x, 0, d.z - q.z, 3) > 0.8) gap = Math.max(gap, room);
      }
      if (up > 0.1) buried.push([name, Math.round(up * 10) / 10]);
      if (gap) floating.push([name, Math.round(gap * 10) / 10]);
    }
    return { houses: VILLAS.length, buried: buried.length, floating: floating.length };
  });
  expect(r).toEqual({ houses: 100, buried: 0, floating: 0 });
});

test("the pool on a terrace shows", async ({ game }) => {
  await game.open();
  await game.eval(TOOLS);
  const r = await game.eval(() => {
    const built = scene.children.filter((m) => m.isMesh && m.castShadow && m.receiveShadow && m.material.vertexColors && !m.isInstancedMesh), ray = new THREE.Raycaster();
    const water = (v) => {
      const [x0, x1, z0, z1] = v.parts[1];
      for (let lx = x0 + 1; lx < x1; lx += 1.5) {
        const p = at(v, lx, (z0 + z1) / 2 + 0.8); ray.set(new THREE.Vector3(p.x, v.floor + 1, p.z), new THREE.Vector3(0, -1, 0)); ray.far = 2;
        const hit = ray.intersectObjects(built.filter((m) => m.geometry.boundingSphere.center.distanceTo(ray.ray.origin) < m.geometry.boundingSphere.radius + 2), false)[0]; if (!hit) continue;
        const c = hit.object.geometry.attributes.color, i = hit.face.a; if (c.getZ(i) > 2 * c.getX(i)) return true;      // blue
      }
      return false;
    };
    return VILLAS.slice(0, 8).map(water);
  });
  expect(r).toEqual(Array(8).fill(true));
});
