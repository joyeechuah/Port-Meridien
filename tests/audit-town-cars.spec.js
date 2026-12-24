const { test, expect } = require("./support/game");

// Faults seen in the town and on the cars in the check of 23 December, one test each.

test("no daylight shows at the back corners of the gym", async ({ game }) => {
  await game.open();
  const open = await game.eval(() => {
    const g = QUAY.gym, mid = (g.z0 + g.z1) / 2, ray = new THREE.Raycaster(), gym = [], out = [];
    scene.traverse((m) => { if (m.isMesh && /gym/i.test(m.name)) gym.push(m); });
    if (!gym.length) return ["no gym found"];
    // from just inside the door, the middle of the hall and near each corner
    for (const [ex, ez] of [[g.x0 + 4.5, mid], [g.x1 - 9, mid], [g.x1 - 5, mid + 8], [g.x1 - 5, mid - 8]]) for (const z of [g.z0, g.z1]) for (let x = g.x1 - 0.2; x < g.x1 + 0.005; x += 0.01) for (const y of [4.5, 5, 5.6]) {
      const eye = new THREE.Vector3(ex, g.y + 1.7, ez), to = new THREE.Vector3(x, g.y + y, z).sub(eye); ray.set(eye, to.clone().normalize()); ray.far = to.length() + 3;
      if (!ray.intersectObjects(gym, false).length) out.push([ex, +x.toFixed(2), y, +z.toFixed(1)].join(" "));
    }
    return out;
  });
  expect(open).toEqual([]);
});

test("nothing stands on the park's gravel, and no wild plant grows in its gateways", async ({ game }) => {
  await game.open();
  const r = await game.eval(() => {
    const firm = scene.getObjectByName("OliveTerracePaving").userData.firm, round = (v) => +v.toFixed(2);
    const court = (o) => Math.hypot(o.x - 852, o.z - 76) < 10.6;      // paved, with lamps round it
    const lamps = QUAY.kit.filter((k) => k.kind === "parkLamp" && !court(k)).map((k) => [k.x, k.z, round(firm(k.x, k.z))]);
    // a seat stands on the paving or on the lawn, with none of its corners on the other
    const seats = QUAY.park.benches.map((b) => {
      const sn = Math.sin(b.h), cs = Math.cos(b.h), at = [[-0.95, -0.34], [0.95, -0.34], [-0.95, 0.3], [0.95, 0.3]].map(([a, c]) => firm(b.x + a * cs + c * sn, b.z - a * sn + c * cs));
      return [b.x, b.z, round(Math.min(...at)), round(Math.max(...at))];
    });
    const M = new THREE.Matrix4(), v = new THREE.Vector3(), plants = [];
    scene.traverse((m) => {
      if (!m.isInstancedMesh) return;
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, M); v.setFromMatrixPosition(M).applyMatrix4(m.matrixWorld);
        if ((Math.abs(v.x - 852) < 2.6 && v.z > 32 && v.z < 46) || (v.x > 788 && v.x < 794 && Math.abs(v.z - 83) < 2.3)) plants.push([m.name || m.geometry.type, round(v.x), round(v.z)]);
      }
    });
    return { lamps, seats, plants };
  });
  expect(r.lamps.length).toBeGreaterThan(12);
  expect(r.lamps.filter((k) => k[2] > -0.2), "lamps on the gravel").toEqual([]);
  expect(r.seats.filter((b) => b[2] < 0 && b[3] > -0.1), "seats half on the gravel").toEqual([]);
  expect(r.plants, "plants in the gateways").toEqual([]);
});

test("the names over the shops keep their proportions, however wide the board", async ({ game }) => {
  await game.open();
  const r = await game.eval(() => {
    const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let signs = 0;
    scene.traverse((m) => {
      if (!/^OldQuay/.test(m.name)) return;
      const { position: p, uv, quayPart } = m.geometry.attributes;
      for (let i = 0; i + 3 < p.count; i++) {
        // each name is four corners of its own: bottom left, bottom right, top right, top left
        if (![0, 1, 2, 3].every((k) => quayPart.getX(i + k) === 9)) continue;
        const du = uv.getX(i + 1) - uv.getX(i), dv = uv.getY(i + 2) - uv.getY(i + 1);
        if (Math.abs(dv - 0.125) > 1e-4 || du < 0.01 || Math.abs(uv.getY(i) - uv.getY(i + 1)) > 1e-6) continue;
        a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); signs++;
        // the map is 1024 by 512, with the letters squeezed to half their width
        const stretch = (a.distanceTo(b) / b.distanceTo(c)) / ((du * 2048) / (dv * 512)); if (Math.abs(stretch - 1) > 0.05) out.push(+stretch.toFixed(2));
        i += 3;
      }
    });
    return { signs, out: out.sort((x, y) => y - x) };
  });
  expect(r.signs).toBeGreaterThan(60);
  expect(r.out).toEqual([]);
});

test("the clock's numerals stand apart from each other", async ({ game }) => {
  await game.open();
  const lit = await game.eval(() => {
    const c = quaySignMap().image, d = c.getContext("2d").getImageData(0, 384, 128, 128).data, out = [];
    for (let i = 0; i < 12; i++) for (let r = 38; r <= 50; r++) {
      const t = (i + 0.5) * Math.PI / 6, k = (Math.round(64 - Math.cos(t) * r) * 128 + Math.round(64 + Math.sin(t) * r)) * 4;
      if (d[k] > 90) out.push([i || 12, i + 1, r, d[k]]);
    }
    return out;
  });
  expect(lit).toEqual([]);
});

const enhanced = async (game, page) => {
  await game.open({ path: "/index.html?models=glb" });
  await page.waitForFunction(() => Object.keys(CAR_GLB_SPECS).every((k) => __T.CAR_GLB.models[k]), null, { timeout: 60000 });
};

test("an Enhanced car's exhaust tips are dark inside, with no reflector showing through", async ({ game, page }) => {
  await enhanced(game, page);
  const r = await game.eval(() => {
    const T = __T, ray = new THREE.Raycaster(), back = new THREE.Vector3(0, 0, 1), at = new THREE.Vector3(), out = [], seen = {}; let tips = 0;
    for (const cd of T.CARS) for (const exh of [0, 1, 2, 3]) {
      const M = T.CAR_GLB.models[cd.shape], key = cd.shape + " " + ["stock", "twin", "quad", "centre"][exh]; if (!M || seen[key]) continue; seen[key] = true;
      const car = T.buildHeroCar(cd, 0x997744, Object.assign({}, MOD_STOCK, { exh })), black = car.shell.children.filter((o) => o.geometry.type === "CircleGeometry" && o.material === car.refs.Mt.black);
      const parts = [...black, ...car.shell.children.filter((o) => o.geometry === M.bodyGeo || o.geometry === M.trimGeo)];
      car.G.position.set(0, 0, 0); car.G.rotation.set(0, 0, 0); car.G.updateMatrixWorld(true);
      for (const t of car.refs.tips) {
        tips++; t.getWorldPosition(at); const R = t.geometry.parameters.radiusTop * 0.8, x = at.x, y = at.y;
        for (let i = 0; i < 8; i++) {
          ray.set(new THREE.Vector3(x + Math.cos(i * Math.PI / 4) * R, y + Math.sin(i * Math.PI / 4) * R, -6), back); ray.far = 12;
          const hit = ray.intersectObjects(parts, false)[0]; if (!hit || !black.includes(hit.object)) { out.push(key); break; }
        }
      }
      T.disposeHeroCar(car);
    }
    return { tips, out: [...new Set(out)] };
  });
  expect(r.tips).toBeGreaterThan(50);
  expect(r.out).toEqual([]);
});

test("every car in Enhanced traffic has its Enhanced body", async ({ game, page }) => {
  await enhanced(game, page);
  const classic = await game.eval(() => TRAFFIC.filter((t) => !t.c.glbActive).map((t) => (t.cop ? "police" : t.shape)));
  expect(classic).toEqual([]);
});
