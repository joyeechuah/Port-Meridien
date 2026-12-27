const { test, expect } = require("./support/game");

// Trees and bushes stand in 640 m squares, each square one instanced mesh for each kind. A square out of view is skipped
// (js/world.js buildVegetation). three.js has that switched off for instanced meshes, so until December 2026 every plant
// within range was drawn whichever way you looked.
const count = async (game, views) => game.eval((views) => {
  window.__DTMAX = 1e-9; pc.G.visible = false;
  const out = [], F = new THREE.Frustum(), M = new THREE.Matrix4(), ball = new THREE.Sphere(), key = (a, o) => a[o + 12].toFixed(2) + "," + a[o + 13].toFixed(2) + "," + a[o + 14].toFixed(2);
  const kinds = ["trunk", "crown", "crownFar", "shrub"];
  if (!window.__PLANTS) window.__PLANTS = new Map(scene.children.filter((m) => m.isInstancedMesh && kinds.includes(m.userData.layer)).map((m) => [m, m.instanceMatrix.array.slice(0, m.count * 16)]));
  for (const [x, z, h, up = 0, fov = 60] of views) {
    camera.fov = fov; camera.aspect = 960 / 540; camera.updateProjectionMatrix(); camera.position.set(x, meshH(x, z) + 2.4, z); camera.lookAt(x + Math.sin(h) * 30, meshH(x, z) + 2.4 + up, z + Math.cos(h) * 30); camera.updateMatrixWorld();
    for (let i = 0; i < 6; i++) updateVegetation(0); syncRenderView();
    const seen = [], real = renderer.renderBufferDirect;
    renderer.renderBufferDirect = function (cam, f, g, mat, o) { if (cam === camera && window.__PLANTS.has(o)) seen.push([o, o.count, o.instanceMatrix.array.slice(0, o.count * 16)]); return real.apply(this, arguments); };
    renderer.__draw(scene, camera); renderer.renderBufferDirect = real;
    F.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const r = { drawn: 0, away: 0, inView: 0, missing: 0 }, drawn = new Map(seen.map(([o, n, a]) => { const s = new Set(); for (let i = 0; i < n; i++) s.add(key(a, i * 16)); r.drawn += n; return [o, s]; }));
    for (const [m, a] of window.__PLANTS) { if (!m.visible) continue; if (!F.intersectsSphere(m.geometry.boundingSphere) && drawn.has(m)) r.away++;
      for (let o = 0; o < a.length; o += 16) { ball.center.set(a[o + 12], a[o + 13], a[o + 14]); ball.radius = 1.2 * Math.max(Math.hypot(a[o], a[o + 1], a[o + 2]), Math.hypot(a[o + 4], a[o + 5], a[o + 6]), Math.hypot(a[o + 8], a[o + 9], a[o + 10])); if (!F.intersectsSphere(ball)) continue; r.inView++; if (!(drawn.get(m) || new Set()).has(key(a, o))) r.missing++; } }
    out.push(r);
  }
  return out;
}, views);

test("every plant in view is drawn, through small turns, jumps, looking up and down, and zoom @webgl", async ({ game, page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await game.open({ path: "/index.html?scale=1" }); await game.driveOut();
  const views = [[548, 39, 1.57], [549, 39, 1.65], [552, 39, 1.8], [555, 40, 1.95], [556, 40, 2.1], [556, 40, 5.2], [655, 20, 3.14], [655, 20, 3.14, 12], [655, 20, 3.14, -12], [655, 20, 3.2, 0, 14], [655, 20, 3.2, 0, 85], [0, -500, 0], [3, -500, .1], [-600, 300, 4], [-600, 306, 4]];
  const r = await count(game, views);
  for (const [i, v] of r.entries()) expect(v.missing, `plants missing from view ${i} (${views[i]})`).toBe(0);
  expect(r.reduce((s, v) => s + v.inView, 0)).toBeGreaterThan(5000);
});

test("squares of plants out of view are not drawn @webgl", async ({ game, page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await game.open({ path: "/index.html?scale=1" }); await game.driveOut();
  for (const v of await count(game, [[548, 39, 1.57], [655, 20, 3.14], [0, -500, 1.57]])) { expect(v.away, "squares out of view but drawn").toBe(0); expect(v.drawn).toBeLessThan(24000); }
});
