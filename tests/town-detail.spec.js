const { test, expect } = require("./support/game");

// Old Quay is a quarter of a million triangles, most of them mouldings, glazing bars and shutter edges a few centimetres
// across. Far off they are thinner than a pixel, and in the shadow map thinner than one of its squares (js/quay.js
// quayDetail). Every town mesh is made of flat four-cornered pieces, two triangles each, in one index.
const look = async (game, spots) => game.eval(async (spots) => {
  window.__DTMAX = 1e-9; for (const t of TRAFFIC) { t.wx = t.wz = 1e6; t.c.G.visible = false; }
  save.todMode = 1; save.tod = 13;
  const out = [];
  for (const [x, z, dx, dz, fov] of spots) {
    P.x = x; P.z = z; P.y = meshH(x, z); P.vx = P.vz = 0; pc.G.visible = false; pc.G.position.set(x, P.y, z);
    const y = meshH(x, z);
    camera.fov = fov || 60; camera.updateProjectionMatrix(); camera.position.set(x, y + 2.4, z); camera.lookAt(x + dx * 30, y + 2.6, z + dz * 30); camera.updateMatrixWorld();
    applyDayNight(); syncRenderView();
    const seen = [], real = renderer.renderBufferDirect;
    renderer.renderBufferDirect = function (cam, fog, g, mat, o) {
      if (/^OldQuay/.test(o.name)) seen.push({ main: cam === camera, front: o.userData.fronts || [], g, idx: g.index.array.slice(g.drawRange.start, Math.min(g.index.count, g.drawRange.start + g.drawRange.count)) });
      return real.apply(this, arguments);
    };
    renderer.__draw(scene, camera); renderer.renderBufferDirect = real;
    const px = renderer.domElement.height / 2 * camera.projectionMatrix.elements[5], c = camera.position, r = { main: 0, shadow: 0, all: 0, worst: 0, bars: 0, coarse: 0, twice: 0, order: 0 };
    for (const s of seen) {
      const p = s.g.attributes.position.array, n = p.length / 12, has = new Uint8Array(n), d = (a, b) => Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]);
      for (let i = 0; i < s.idx.length; i += 6) { const q = s.idx[i] >> 2, k = q * 4; if (has[q]) r.twice++; has[q] = 1; if (s.idx[i + 1] !== k + 1 || s.idx[i + 2] !== k + 2 || s.idx[i + 3] !== k || s.idx[i + 4] !== k + 2 || s.idx[i + 5] !== k + 3) r.order++; }
      r[s.main ? "main" : "shadow"] += s.idx.length / 3; if (s.main) r.all += n * 2;
      for (let q = 0; q < n; q++) if (!has[q]) {
        const i = q * 12, short = Math.min(Math.max(d(i, i + 3), d(i + 9, i + 6)), Math.max(d(i, i + 9), d(i + 3, i + 6)));
        if (!s.main) { if (short > .16) r.coarse++; continue; }
        const near = Math.min(...[0, 3, 6, 9].map((k) => Math.hypot(p[i + k] - c.x, p[i + k + 1] - c.y, p[i + k + 2] - c.z)));
        const k = s.front[q] ? "bars" : "worst"; r[k] = Math.max(r[k], short * px / near);
      }
    }
    out.push(r);
  }
  return out;
}, spots);

test("far mouldings are left out of the picture only while they are too thin to see, and railings later than edges @webgl", async ({ game, page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await game.open({ path: "/index.html?scale=1" }); await game.driveOut();
  // the last three jump across the town, then zoom in as Photo Mode does, then come back
  const fronts = await game.eval(() => { const n = []; scene.traverse((m) => { if (/^OldQuay/.test(m.name)) n.push([...(m.userData.fronts || [])].filter(Boolean).length); }); return n; });
  expect(Math.min(...fronts), "pieces marked as fronts").toBeGreaterThan(500);
  const r = await look(game, [[548, 39, 1, 0], [600, 39, 1, 0], [655, 20, 0, -1], [690, 11, -1, 0], [560, 160, 0, -1], [548, 39, 1, 0, 14], [548, 39, 1, 0]]);
  for (const s of r) {
    expect(s.main).toBeGreaterThan(0);
    expect(s.twice, "a piece drawn twice").toBe(0);
    expect(s.order, "a piece with its corners mixed up").toBe(0);
    expect(s.worst, "pixels across of the largest side of anything left out").toBeLessThan(1.6);
    // A balcony's bars are well under a pixel each at 25 m, and a row of them is still a railing.
    expect(s.bars, "pixels across of the largest front left out").toBeLessThan(.5);
  }
});

test("Old Quay draws under two thirds of its pieces from the gateway, and a third of them into the shadows @webgl", async ({ game, page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await game.open({ path: "/index.html?scale=1" }); await game.driveOut();
  const [gate] = await look(game, [[548, 39, 1, 0]]);
  expect(gate.main / gate.all).toBeLessThan(.65);
  expect(gate.shadow).toBeGreaterThan(20000);
  expect(gate.shadow / gate.all).toBeLessThan(.4);
  expect(gate.coarse, "pieces wider than 16 cm missing from the shadows").toBe(0);
});
