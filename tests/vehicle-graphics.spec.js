// Regression tests for Vehicle Graphics Modernization:
// - Outward-offset headlight/taillight glow shells (prevents curved-surface Z-fighting)
// - Shared brake rotor metallic texture & zero GPU resource leaks on rebuild/dispose
// - Continuous painted cabin roof rail above the B-pillar (no dark notch on side windows)
const { test, expect } = require("./support/game");

test.describe("vehicle graphics modernization", () => {
  test("every body type builds outward-offset light shells shared per shape with no GPU leaks", async ({ game }) => {
    await game.open();
    const res = await game.eval(() => {
      const T = __T;
      const built = [];
      const shellChecks = [];
      const seenShapes = new Set();
      for (const cd of T.CARS) {
        if (seenShapes.has(cd.shape)) continue;
        seenShapes.add(cd.shape);
        const a = T.buildHeroCar(cd, 0xcc2222);
        const b = T.buildHeroCar(cd, 0x2255aa);
        built.push(a, b);
        const bodyMesh = a.shell.children[0];
        const hlMesh = a.shell.children.find((m) => m.material === a.headM);
        const tlMesh = a.shell.children.find((m) => m.material === a.tailM);
        const hlB = b.shell.children.find((m) => m.material === b.headM);
        const tlB = b.shell.children.find((m) => m.material === b.tailM);
        shellChecks.push({
          shape: cd.shape,
          distinctHeadGeo: !!hlMesh && hlMesh.geometry !== bodyMesh.geometry,
          distinctTailGeo: !!tlMesh && tlMesh.geometry !== bodyMesh.geometry,
          sharedHeadGeo: !!hlMesh && !!hlB && hlMesh.geometry === hlB.geometry,
          sharedTailGeo: !!tlMesh && !!tlB && tlMesh.geometry === tlB.geometry,
          headVerts: hlMesh ? hlMesh.geometry.attributes.position.count : 0,
          tailVerts: tlMesh ? tlMesh.geometry.attributes.position.count : 0,
        });
      }
      for (const c of built) T.disposeHeroCar(c);
      const midGeo = T.renderer.info.memory.geometries;
      const midTex = T.renderer.info.memory.textures;
      for (let i = 0; i < 6; i++) {
        const c = T.buildHeroCar(T.CARS[i], 0x3377aa);
        T.disposeHeroCar(c);
      }
      return {
        shellChecks,
        geoDeltaAfterCycle: T.renderer.info.memory.geometries - midGeo,
        texDeltaAfterCycle: T.renderer.info.memory.textures - midTex,
      };
    });

    expect(res.shellChecks.length).toBe(6);
    for (const s of res.shellChecks) {
      expect(s.distinctHeadGeo, `${s.shape} headlight offset shell`).toBe(true);
      expect(s.distinctTailGeo, `${s.shape} taillight offset shell`).toBe(true);
      expect(s.sharedHeadGeo, `${s.shape} headlight shell shared`).toBe(true);
      expect(s.sharedTailGeo, `${s.shape} taillight shell shared`).toBe(true);
      expect(s.headVerts, `${s.shape} headlight vertices`).toBeGreaterThan(20);
      expect(s.tailVerts, `${s.shape} taillight vertices`).toBeGreaterThan(20);
    }
    expect(res.geoDeltaAfterCycle).toBe(0);
    expect(res.texDeltaAfterCycle).toBe(0);
  });

  test("the hatchback's and the SUV's cabins meet the deck behind them", async ({ game }) => {
    await game.open();
    const gaps = await game.eval(() => {
      const T = __T, out = {};
      for (const shape of ["hatch", "suv"]) {
        const K = T.carShape(T.PROF[shape], shape);
        out[shape] = Math.max(...[0.02, 0.08, 0.16, 0.24].map((d) => K.csec(K.cz0 + d)[1] - K.bp.top(K.cz0 + d)));
      }
      return out;
    });
    expect(gaps.hatch).toBeLessThanOrEqual(0.005);
    expect(gaps.suv).toBeLessThanOrEqual(0.005);
  });

  test("a roadster's windscreen is glass in a frame, and a roof colour goes on the frame", async ({ game }) => {
    await game.open();
    const r = await game.eval(() => {
      const T = __T, cd = T.CARS.find((c) => c.shape === "roadster"), car = T.buildHeroCar(cd, 0xffffff), S = car.refs.parts.screen;
      const white = T.buildHeroCar(cd, 0xffffff, Object.assign({}, T.MOD_STOCK, { roof: 2 })), pane = car.refs.tintMesh, hex = (c) => new THREE.Color(c).getHex();
      const out = {
        pane: pane.geometry === S.pane, clear: pane.material.transparent && pane.material.opacity < 1, frame: car.glass.geometry === S.frame,
        black: car.glass.material.color.getHex() === hex(SCREEN_FRAME), white: white.glass.material.color.getHex() === hex(MOD_ROOF[2]),
      };
      T.disposeHeroCar(car); T.disposeHeroCar(white);
      out.kept = S.pane.attributes.position.count > 50 && carShared().G.has(S.pane) && carShared().G.has(S.frame);
      return out;
    });
    expect(r).toEqual({ pane: true, clear: true, frame: true, black: true, white: true, kept: true });
  });

  test("the body's paint is worked out on the panels it is drawn on", async ({ game }) => {
    await game.open();
    const worst = await game.eval(() => {
      // paint each pixel with its own height, then read it back where the panel really is
      const T = __T, K = T.carShape(T.PROF.suv, "suv"), body = carParts(T.PROF.suv, "suv", 0).body, { NS, M, NU } = body.userData, p = body.attributes.position, seen = [];
      const TW = 256, t = paintSurface(K.z0, K.z1, K.sec, TW, NU * 4, true, (x, y, z, nx, ny, nz, o) => { seen.push([x, y]); }, body);
      const TH = t.col.image.height; let far = 0;
      for (let i = 2; i < 40; i++) for (let j = 0; j < TH; j += 3) {
        const g = ((i + 0.5) / TW) * NS, k = Math.floor(g), u = g - k, h = (j + 0.5) / (TH / NU), m = Math.min(NU - 1, Math.floor(h)), v = h - m;
        const at = (e, c) => { const a = (k + e) * M + m, q = c ? p.getY.bind(p) : p.getX.bind(p); return q(a) * (1 - v) + q(a + 1) * v; };
        const s = seen[i * TH + j];
        for (const c of [0, 1]) far = Math.max(far, Math.abs(at(0, c) * (1 - u) + at(1, c) * u - s[c]));
      }
      return far;
    });
    expect(worst).toBeLessThan(0.002);
  });

  test("closed cabins keep a continuous painted roof rail above the B-pillar", async ({ game }) => {
    await game.open();
    const res = await game.eval(() => {
      const T = __T;
      const out = {};
      for (const shape of ["gt", "hatch", "muscle", "super", "suv"]) {
        const pr = T.PROF[shape];
        const K = T.carShape(pr, shape);
        const paint = T.cabinPaint(K);
        const zB = K.cz0 + (K.cz1 - K.cz0) * 0.48;
        const topY = K.cp.top(zB);
        const rail = {};
        paint(K.halfW(zB) * 0.72, topY - 0.015, zB, 1, 0, 0, rail);
        const pillar = {};
        paint(K.halfW(zB) * 0.72, topY - 0.14, zB, 1, 0, 0, pillar);
        out[shape] = { railPainted: rail.c === 1, pillarDark: pillar.c < 0.05 };
      }
      return out;
    });
    for (const [shape, v] of Object.entries(res)) {
      expect(v.railPainted, `${shape} roof rail painted above B-pillar`).toBe(true);
      expect(v.pillarDark, `${shape} B-pillar stays dark below roof rail`).toBe(true);
    }
  });
});
