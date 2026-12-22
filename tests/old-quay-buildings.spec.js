const { test, expect } = require("./support/game");

// Old Quay's houses, warehouses, clock tower and market (js/quay.js), drawn in a few big meshes that share one material.
const town = () => {
  const out = [];
  scene.traverse((m) => {
    if (!/^OldQuay/.test(m.name)) return;
    const { position, uv, normal, quayPart } = m.geometry.attributes, index = m.geometry.index, parts = {};
    let most = 0, bad = 0, flipped = 0;
    for (let i = 0; i < uv.count; i++) {
      most = Math.max(most, Math.abs(uv.getX(i)), Math.abs(uv.getY(i)));
      if (![position.getX(i), position.getY(i), position.getZ(i), uv.getX(i), uv.getY(i)].every(Number.isFinite)) bad++;
      parts[quayPart.getX(i)] = true;
    }
    // Every triangle has to face the way its normal points, or it is invisible from outside.
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < index.count; i += 3) {
      const [p, q, r] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q); c.fromBufferAttribute(position, r);
      const area = b.sub(a).cross(c.sub(a));
      if (area.length() > 1e-3 && area.normalize().dot(n.fromBufferAttribute(normal, p)) < 0) flipped++;
    }
    out.push({ name: m.name, material: m.material.uuid, triangles: index.count / 3, most, bad, flipped, parts: Object.keys(parts).map(Number) });
  });
  return out;
};

test("the town is a few meshes with one material, sound geometry and small texture coordinates", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const meshes = await game.eval(town);
  const names = meshes.map((m) => m.name);
  expect(names.filter((n) => n === "OldQuayHouses")).toHaveLength(4);
  expect(names).toContain("OldQuayWarehouses");
  expect(names).toContain("OldQuayMarket");
  expect(meshes).toHaveLength(6);
  expect(new Set(meshes.map((m) => m.material)).size).toBe(1);
  for (const m of meshes) {
    expect(m.bad, m.name).toBe(0);
    expect(m.flipped, m.name).toBe(0);
    // Coordinates in the hundreds and thousands go blocky on a phone (tests/harbour-mosaic.spec.js).
    expect(m.most, m.name).toBeLessThan(256);
    expect(m.parts.every((p) => p >= 0 && p <= 12), m.name).toBe(true);
  }
  expect(meshes.reduce((sum, m) => sum + m.triangles, 0)).toBeLessThan(330000);
});

test("the warehouses fill their old plots and the way past them stays open", async ({ game }) => {
  await game.open();
  await game.driveOut();
  const r = await game.eval(() => {
    let mesh = null;
    scene.traverse((m) => { if (m.name === "OldQuayWarehouses") mesh = m; });
    const p = mesh.geometry.attributes.position, over = [], sheds = QUAY.sheds.slice(0, 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), g = meshH(x, z);
      // Below head height nothing may stand further out than the crates in the lanes (1.8 m) or the doorsteps.
      if (y > g + 2.2) continue;
      const near = Math.min(...sheds.map(([cx, cz, w, d]) => Math.max(Math.abs(x - cx) - w / 2, z - cz - d / 2 - 1.6, cz - d / 2 - z)));
      if (near > 0.5) over.push([+x.toFixed(1), +y.toFixed(1), +z.toFixed(1)]);
    }
    return { over: over.slice(0, 5), sheds };
  });
  expect(r.sheds).toEqual([[725, -97, 48, 28], [725, -61, 48, 28], [725, -25, 48, 28]]);
  expect(r.over).toEqual([]);
});
