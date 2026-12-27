const { test, expect } = require("./support/game");

// The Blender cars' lamps are laid on the bodywork (tools/blender/vehicle_kit.py add_fascia_band). They used to stand 20 to
// 70 mm off it, with edges cut straight back, so round a corner of the car they showed as a ledge sticking out of the side.
const lamps = (game) => game.eval(() => {
  const out = {}, a = new V3(), b = new V3(), p = new V3(), q = new V3(), n = new V3(), tri = new THREE.Triangle();
  for (const [shape, model] of Object.entries(CAR_GLB.models)) {
    const faces = (g) => { const P = g.attributes.position, I = g.index, uv = g.attributes.uv, T = []; for (let i = 0; i < I.count; i += 3) { const k = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; T.push({ slot: uv ? Math.floor(uv.getX(k[0]) * 16) : -1, v: k.map((j) => new V3().fromBufferAttribute(P, j)) }); } return T; };
    const body = faces(model.bodyGeo).map((t) => { const s = new THREE.Sphere(); s.setFromPoints(t.v); return { ...t, s }; });
    // how far a point stands off the body (below 0: under the paint). On a fold two panels are equally near: the one it faces decides
    const off = (p) => { let best = 9, face = 0; for (const t of body) { if (p.distanceTo(t.s.center) - t.s.radius > best + 1e-5) continue; tri.set(t.v[0], t.v[1], t.v[2]); tri.closestPointToPoint(p, q); const d = p.distanceTo(q); if (d > best + 1e-5) continue; tri.getNormal(n); const f = a.copy(p).sub(q).dot(n) / (d || 1); if (d < best - 1e-5 || Math.abs(f) > Math.abs(face)) face = f; best = Math.min(best, d); } return best * (Math.sign(face) || 1); };
    // the lamps on the nose and the tail: not the bumper's reflectors, a brake light on the roof, or the police car's roof and door lamps
    const r = { proud: 0, at: "", sunk: 0, faces: 0 };
    for (const t of faces(model.trimGeo)) {
      if (t.slot < 5 || t.slot > 9) continue; p.copy(t.v[0]).add(t.v[1]).add(t.v[2]).multiplyScalar(1 / 3);
      if (Math.abs(p.z) < 1.55 || p.z < 0 && p.y < .62 || p.y > 1.2 && Math.abs(p.x) < .6) continue;
      const mid = p.clone(), at = [mid, ...t.v].map(off), most = Math.max(...at); r.faces++;
      if (most > r.proud) { r.proud = most; r.at = mid.toArray().map((k) => k.toFixed(2)).join(" "); }
      new THREE.Triangle(...t.v).getNormal(b); if (t.slot > 5 && b.z * Math.sign(mid.z) > .5 && at[0] < .0005) r.sunk++;
    }
    // looking straight at the nose and the tail: paint with lamp on all four sides of it is a hole in the lamp
    const ray = new THREE.Raycaster(), mat = new THREE.MeshBasicMaterial(), B = new THREE.Mesh(model.bodyGeo, mat), T = new THREE.Mesh(model.trimGeo, mat), uv = model.trimGeo.attributes.uv; B.updateMatrixWorld(); T.updateMatrixWorld(); r.holes = [];
    for (const s of [1, -1]) {
      const X = 70, Y = 60, y0 = .5, lit = []; for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { ray.set(p.set(.3 + i * .01, y0 + j * .015, s * 4), q.set(0, 0, -s)); const h = ray.intersectObjects([B, T])[0], slot = h && h.object === T ? Math.floor(uv.getX(h.face.a) * 16) : -1; lit.push(!h ? 0 : h.object === B ? 1 : slot > 4 && slot < 10 ? 2 : 0); }
      const near = (i, j, di, dj) => { for (let k = 1; k < 6; k++) { const a = i + di * k, b = j + dj * k; if (a < 0 || b < 0 || a >= X || b >= Y) return false; if (lit[b * X + a] === 2) return true; } return false; };
      for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) if (lit[j * X + i] === 1 && near(i, j, 1, 0) && near(i, j, -1, 0) && near(i, j, 0, 1) && near(i, j, 0, -1)) r.holes.push(`${(.3 + i * .01).toFixed(2)} ${(y0 + j * .015).toFixed(2)} ${s > 0 ? "front" : "rear"}`);
    }
    mat.dispose(); out[shape] = { ...r, proud: +(r.proud * 1000).toFixed(1) };
  }
  return out;
});

test("every Enhanced car's lamps lie on the bodywork, front and back", async ({ game, page }) => {
  await game.open({ path: "/index.html?models=glb" });
  await page.waitForFunction(() => Object.keys(CAR_GLB.models).length === Object.keys(CAR_GLB_SPECS).length, null, { timeout: 60000 });
  const cars = await lamps(game);
  console.log("LAMPS " + JSON.stringify(cars));
  expect(Object.keys(cars)).toHaveLength(9);
  for (const [shape, r] of Object.entries(cars)) {
    expect(r.faces, `${shape} has lamps`).toBeGreaterThan(40);
    expect.soft(r.proud, `${shape}: mm the lamp at ${r.at} stands off the body`).toBeLessThan(12);
    expect.soft(r.holes, `${shape}: paint showing through a lamp`).toEqual([]);
    expect.soft(r.sunk, `${shape}: lit faces hidden under the paint`).toBe(0);
  }
});
