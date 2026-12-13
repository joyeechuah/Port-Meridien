const { test, expect } = require("./support/game");
const fs = require("fs");
const path = require("path");
const { ROOT } = require("./support/source");

const file = "assets/models/harbour-square-1.glb";
const world = "/index.html?models=glb&char=glb";

// Check the first visible surface, including other opaque geometry in front of it.
function surfaces() {
  const T = __T, V = THREE.Vector3, y = T.meshH(655, 70);
  T.scene.updateMatrixWorld(true);
  const meshes = [];
  T.scene.traverseVisible(o => {
    if (o.isMesh && !o.isInstancedMesh && !o.material.transparent) meshes.push(o);
  });
  const first = (p, dir) => new THREE.Raycaster(p, dir, 0, 10).intersectObjects(meshes)[0];
  function hit(p, dir) {
    const h = first(p, dir);
    const c = h.object.geometry.attributes.color;
    // r128 returns the stored bytes even when the GPU normalises them.
    return [c.getX(h.face.a), c.getY(h.face.a), c.getZ(h.face.a)].map(v => c.normalized ? v / 255 : v);
  }
  const [fx, fz] = T.QUAY.fountain, [x0, x1, z0, z1] = T.QUAY.plaza;
  const py = T.meshH((x0 + x1) / 2, (z0 + z1) / 2);
  const top = radius => first(new V(fx, py + 2, fz + radius), new V(0, -1, 0)).point.y - py;
  return {
    door: hit(new V(655.7, y + 2, 87), new V(0, 0, -1)),
    // Between the eight jets, clear of the white foam at radius 3.28.
    water: hit(new V(657.5, y + 2, 135.75), new V(0, -1, 0)),
    poolTop: top(2.5),
    rimTop: top(4.6),
  };
}
function visible({ door, water }) {
  expect(door[0], "door in front of the limestone").toBeLessThan(.4);
  expect(water[2], "water in front of the cap").toBeGreaterThan(water[0] * 2);
}

test("Classic exposes the timber doors and basin water without fetching scenery", async ({ game, page }) => {
  const requests = [];
  page.on("request", r => { if (r.url().endsWith(file)) requests.push(r.url()); });
  await game.open();
  const view = await game.eval(surfaces);
  visible(view);
  expect(view.poolTop).toBeCloseTo(.87, 3);
  expect(view.rimTop - view.poolTop).toBeCloseTo(.02, 3);
  expect(requests).toEqual([]);
});

test("the Blender file stays within the square budget and uses local pivots", async () => {
  const raw = fs.readFileSync(path.join(ROOT, file));
  const { issues } = await require("gltf-validator").validateBytes(new Uint8Array(raw));
  expect([issues.numErrors, issues.numWarnings], JSON.stringify(issues.messages.slice(0, 2))).toEqual([0, 0]);
  const doc = JSON.parse(raw.toString("utf8", 20, 20 + raw.readUInt32LE(12)));
  const sha = require("crypto").createHash("sha256").update(raw).digest("hex");
  expect(fs.readFileSync(path.join(ROOT, "docs/ASSET_INVENTORY.md"), "utf8")).toContain(sha);
  expect(raw.length).toBeLessThan(400_000);
  expect(doc.extensionsRequired).toEqual(["KHR_mesh_quantization"]);
  expect(doc.images || []).toEqual([]);
  expect(doc.nodes.map(n => n.name).sort()).toEqual(["Fanlights", "Fountain", "HarbourHall", "Water"]);
  let tris = 0;
  for (const node of doc.nodes) {
    expect(Object.keys(node).sort()).toEqual(["mesh", "name"]);
    const prims = doc.meshes[node.mesh].primitives;
    expect(prims).toHaveLength(1);
    const p = prims[0], v = doc.accessors[p.attributes.POSITION];
    for (const key of ["NORMAL", "COLOR_0"]) expect(doc.accessors[p.attributes[key]].count).toBe(v.count);
    tris += doc.accessors[p.indices].count / 3;
    if (node.name === "Fountain" || node.name === "Water") {
      const start = 28 + raw.readUInt32LE(12) + (doc.bufferViews[v.bufferView].byteOffset || 0) + (v.byteOffset || 0);
      expect(v.componentType).toBe(5126);
      const stride = doc.bufferViews[v.bufferView].byteStride || 12;
      let radius = 0;
      for (let i = start; i < start + v.count * stride; i += stride)
        radius = Math.max(radius, Math.hypot(raw.readFloatLE(i), raw.readFloatLE(i + 8)));
      expect(radius).toBeLessThanOrEqual(4.85);
      if (node.name === "Fountain") expect(radius).toBeGreaterThan(4.75);
    } else {
      expect(v.min[0]).toBeGreaterThanOrEqual(-20.5);
      expect(v.max[0]).toBeLessThanOrEqual(20.5);
      expect(v.min[2]).toBeGreaterThanOrEqual(-12.5);
      expect(v.max[2]).toBeLessThanOrEqual(15.5);
    }
  }
  expect(tris).toBeLessThan(12_000);
});

test("a delayed Enhanced World swap keeps the same obstacles, floor and seats", async ({ game, page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route("**/" + file, async r => { await held; await r.continue(); });
  await game.open({ path: world });
  const layout = () => {
    const t = __T, obstacles = [];
    t.obstaclesNear(655, 115, 70, o => { const { st, ...shape } = o; obstacles.push(shape); });
    return { obstacles, floors: t.QUAY.floors, benches: t.QUAY.benches };
  };
  const before = await game.eval(layout);
  expect(before.benches).toHaveLength(6);
  expect(await game.eval(() => !!__T.scene.getObjectByName("ClassicSquare"))).toBe(true);
  release();
  await page.waitForFunction(url => __T.MODELS.files.get(url)?.state === "ready", file);
  expect(await game.eval(layout)).toEqual(before);
  expect(await game.eval(() => {
    const t = __T, s = t.scene, glass = s.getObjectByName("Fanlights");
    t.save.tod = 13; t.applyDayNight();
    const day = glass.material.emissiveIntensity;
    t.save.tod = 22.5; t.applyDayNight();
    return [!!s.getObjectByName("ClassicSquare"), s.getObjectByName("HarbourHall").position.x,
      s.getObjectByName("Fountain").position.z, glass.material.emissiveIntensity > day];
  })).toEqual([false, 655, 135, true]);
  visible(await game.eval(surfaces));
});

test("Enhanced World retains both wall lights and the flag above the hall after the swap", async ({ game, page }) => {
  await game.open({ path: world });
  await page.waitForFunction(url => __T.MODELS.files.get(url)?.state === "ready", file);
  const result = await game.eval(() => {
    const t = __T, [x, z, , depth] = t.QUAY.hall, y = t.meshH(x, z);
    t.scene.updateMatrixWorld(true);
    const meshes = [];
    t.scene.traverseVisible(o => { if (o.isMesh && !o.isInstancedMesh) meshes.push(o); });
    function at(dx, dy, dz) {
      return new THREE.Raycaster(new THREE.Vector3(x + dx, y + dy, z + dz + 5),
        new THREE.Vector3(0, 0, -1), 0, 5).intersectObjects(meshes)[0];
    }
    // From outside the colonnade, neither pier should hide a wall lantern.
    const lights = [-2.6, 2.6].map(dx => at(dx, 3.2, depth)?.object.material);
    t.save.tod = 13; t.applyDayNight();
    const day = lights.map(m => m?.color.r);
    t.save.tod = 22.5; t.applyDayNight();
    const flag = at(1.1, 19.8, 0);
    return {
      swapped: !!t.scene.getObjectByName("HarbourHall") && !t.scene.getObjectByName("ClassicSquare"),
      brighter: lights.map((m, i) => m === lampMat && m.color.r > day[i]),
      pole: !!at(0, 18.5, 0),
      flag: !!flag && flag.object.geometry.attributes.color.getY(flag.face.a) > .1,
    };
  });
  expect(result).toEqual({ swapped: true, brighter: [true, true], pole: true, flag: true });
});

test("a valid but unrelated model cannot displace the fallback", async ({ game, page }) => {
  await page.route("**/" + file, r => r.fulfill({ path: path.join(ROOT, "assets/models/harbour-boat-1.glb") }));
  await game.open({ path: world });
  await page.waitForFunction(url => __T.MODELS.files.get(url)?.state === "failed", file);
  expect(await game.eval(() => !!__T.scene.getObjectByName("ClassicSquare"))).toBe(true);
  visible(await game.eval(surfaces));
});
