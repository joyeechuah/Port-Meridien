const { test, expect } = require("./support/game");

test("a 130 km/h rear-corner graze clears a dry-stone wall seam", async ({ game }) => {
  await game.open();
  const result = await game.eval(() => {
    const { P, TRAFFIC } = __T;
    for (const car of TRAFFIC) car.wx = car.wz = 1e6;
    const x = 4096, z = 4096, h = .45;
    wallRun([-8, 0, 8].map(d => ({ x, z: z + d, gy: meshH(x, z + d), rx: 1, rz: 0 })), 1);
    Object.assign(P, { x: x + 2.10, z: z + 1.6, h, vx: -2, vz: 36, damage: 0, damageT: 0, scrape: 0 });
    collidePlayer();
    const rearCorner = P.x - .95 * Math.cos(P.h) - 2.25 * Math.sin(P.h);
    return { clearance: rearCorner - x - .32, forward: P.vz, damage: P.damage, scrape: P.scrape };
  });
  expect(result.clearance).toBeGreaterThanOrEqual(0);
  expect(result.scrape).toBeGreaterThan(0);
  expect(result.forward).toBeGreaterThan(34);
  expect(result.damage).toBe(0);
});

test("markings stop where another ribbon covers them and resume beyond the merge", async ({ game }) => {
  await game.open();
  const marks = await game.eval(() => {
    const x = 4096, z = 4096, node = (x, z, r = 0) => ({ x, z, y: 5, r, adj: [] });
    const join = node(x, z, 10), approach = node(x, z - 100), straight = node(x, z + 140), branch = node(x + 21, z + 140);
    const edge = (a, b, type) => {
      const pts = Array.from({ length: 36 }, (_, i) => ({
        x: a.x + (b.x - a.x) * i / 35, z: a.z + (b.z - a.z) * i / 35,
      }));
      makeEdge(pts, pts.map(() => 5), type, 0, a, b);
    };
    EDGES.length = NODES.length = 0;
    RGRID.clear();
    NODES.push(join, approach, straight, branch);
    edge(approach, join, "country");
    edge(join, straight, "country");
    edge(join, branch, "highway");
    buildRoadGrid();
    buildRoadMeshes();
    const pos = scene.children.findLast(m => m.material?.polygonOffsetUnits === -20).geometry.attributes.position;
    const has = (o, from, to) => Array.from({ length: pos.count }, (_, i) => i).some(i =>
      Math.abs(pos.getX(i) - x - o) < .11 && pos.getZ(i) - z >= from && pos.getZ(i) - z <= to);
    return { centerInMerge: has(0, 28, 44), edgeInMerge: has(4.35, 28, 44),
      oppositeEdge: has(-4.35, 52, 60), centerBeyond: has(0, 112, 132), edgeBeyond: has(4.35, 112, 132) };
  });
  expect(marks).toEqual({ centerInMerge: false, edgeInMerge: false, oppositeEdge: true, centerBeyond: true, edgeBeyond: true });
});

test("leaning trunks block at bumper height, and both wall faces and caps reach the terrain", async ({ game }) => {
  await game.open();
  const result = await game.eval(() => {
    const x = 4096, z = 4096;
    const trees = [vegPine, vegOlive].map((plant, i) => {
      const px = x + i * 60;
      plant(px, z, meshH(px, z), .65);
      let collider;
      obstaclesNear(px, z, 1, o => { if (o.c && Math.abs(o.x - px) < 1 && Math.abs(o.z - z) < 1) collider = o; });
      return { r: collider.r, shift: Math.hypot(collider.x - px, collider.z - z) };
    });
    let slope = 0, sx, sz;
    for (let px = -345; px < -165; px += 7) for (let pz = -245; pz < -110; pz += 7) {
      const crossfall = Math.abs(meshH(px - .32, pz) - meshH(px + .32, pz));
      if (crossfall > slope) { slope = crossfall; sx = px; sz = pz; }
    }
    const pts = [0, 5].map(d => ({ x: sx, z: sz + d, gy: meshH(sx, sz + d), rx: 1, rz: 0 }));
    const wall = rtl(sx, sz).wall, start = wall.P.length;
    wallRun(pts, 1);
    const floor = pts.map(p => Math.min(meshH(p.x - .32, p.z), meshH(p.x + .32, p.z)));
    const lower = [];
    for (let i = start; i < wall.P.length; i += 3) {
      const station = wall.P[i + 2] === sz ? 0 : 1;
      if (wall.P[i + 1] < floor[station] - .49) lower.push(station);
    }
    return { trees, lower, slope };
  });
  for (const { r, shift } of result.trees) {
    expect(r).toBeGreaterThanOrEqual(.55);
    expect(shift).toBeGreaterThan(.03);
  }
  // Two side quads and two caps each have a pair of lower vertices.
  expect(result.slope).toBeGreaterThan(.07);
  expect(result.lower.sort()).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
});

test.describe("mobile portrait", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("an instanced crown dithers in the chase sightline with the same draw count @webgl", async ({ game, page }) => {
    await game.open({ path: "/index.html?perf" });
    await game.driveOut();
    await game.park();
    const pixels = await game.eval(() => {
      const material = scene.children.find(m => m.userData.layer === "crown").material;
      const world = new THREE.Scene();
      world.background = new THREE.Color(0xff00ff);
      world.add(new THREE.AmbientLight(0xffffff, 1));
      const patch = new THREE.PlaneGeometry(6, 6);
      const crown = new THREE.InstancedMesh(patch, material, 1);
      world.add(crown);
      const gl = new THREE.WebGLRenderer();
      gl.setSize(64, 64);
      const eye = new THREE.PerspectiveCamera(50, 1, .1, 50);
      eye.position.set(0, 0, 8);
      const sample = z => {
        crown.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, z));
        crown.instanceMatrix.needsUpdate = true;
        gl.render(world, eye);
        const ctx = gl.getContext(), rgba = new Uint8Array(32 * 32 * 4);
        ctx.readPixels(16, 16, 32, 32, ctx.RGBA, ctx.UNSIGNED_BYTE, rgba);
        let open = 0;
        for (let i = 0; i < rgba.length; i += 4) if (rgba[i] === 255 && rgba[i + 1] === 0) open++;
        return { open, draws: gl.info.render.calls, tris: gl.info.render.triangles };
      };
      // Capture the material's shared uniforms via its regular compile hook.
      const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
      material.onBeforeCompile(shader, gl);
      const { uCamPos, uCarPos } = shader.uniforms;
      const savedEye = uCamPos?.value.clone(), savedTarget = uCarPos?.value.clone();
      uCamPos?.value.copy(eye.position);
      uCarPos?.value.set(0, 0, 0);
      const between = sample(4), beyond = sample(-1);
      if (savedEye) uCamPos.value.copy(savedEye);
      if (savedTarget) uCarPos.value.copy(savedTarget);
      patch.dispose();
      gl.dispose();
      return { between, beyond };
    });
    expect(pixels.between.open).toBeGreaterThan(300);
    expect(pixels.between.open).toBeLessThan(1024);
    expect(pixels.beyond.open).toBe(0);
    expect(pixels.between).toMatchObject({ draws: 1, tris: 2 });
    expect(pixels.beyond).toMatchObject({ draws: 1, tris: 2 });
    await game.withRender();
    await expect(page.locator("#perf")).toContainText(/draws [1-9]\d* +tris [1-9]/);
    await page.screenshot({ path: test.info().outputPath("mobile-portrait.png") });
  });
});
