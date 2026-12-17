// Regression test for missing lower legs & feet on the Auto Gallery forecourt:
// buildDealer() places a 46x16 m forecourt slab at (DEALER.x, y+0.04, DEALER.z-28) with top = y+0.28.
// Verify that walking across the entire forecourt and entrance (plus Harbour Hall's apron) keeps
// footGround, Classic shoe soles, and Enhanced World foot bones at or above the rendered slab surface.
const { test, expect } = require("./support/game");

test.describe("Auto Gallery forecourt on-foot ground contact", () => {
  test("Classic shoe soles stay on top of the forecourt slab across all bays, piers and the entrance", async ({ game }) => {
    await game.open();
    await game.driveOut();

    const res = await game.eval(() => {
      const T = __T;
      P.x = 700; P.z = 41; P.v = 0; P.vx = 0; P.vz = 0; P.y = surfH(700, 41);
      pc.G.position.set(P.x, P.y, P.z);
      footExit();

      const slabTop = meshH(DEALER.x, DEALER.z) + 0.28;
      // Collect forecourt slab & bay-stripe meshes for exact downward raycasts.
      const slabMeshes = [];
      T.scene.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.visible) return;
        if (FOOT.m.G.getObjectById(o.id) || pc.G.getObjectById(o.id)) return;
        const g = o.geometry;
        if (!g || !g.parameters) return;
        if ((g.parameters.width === 46 && g.parameters.depth === 16) ||
            (Math.abs(g.parameters.width - 0.14) < 0.01 && g.parameters.depth === 6)) {
          o.updateMatrixWorld(true);
          slabMeshes.push(o);
        }
      });

      const rc = new THREE.Raycaster();
      const down = new THREE.Vector3(0, -1, 0);
      const v = new THREE.Vector3();
      const samples = [
        [701, 50], [707, 58], [709, 60.5], [716, 62],
        [722, 49], [722, 54], [722, 58], [722, 62.5],
        [728, 58], [731, 57.5], [737, 60.5], [743, 50],
      ];

      const sunk = [];
      let minSoleClearance = Infinity;
      for (const [x, z] of samples) {
        FOOT.x = x; FOOT.z = z; FOOT.v = 0;
        FOOT.y = footGround(x, z);
        for (let i = 0; i < 6; i++) footUpdate(0.016);
        FOOT.m.G.updateMatrixWorld(true);

        let minMeshY = Infinity;
        FOOT.m.G.traverse((o) => {
          if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes.position) return;
          const pos = o.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
            if (v.y < minMeshY) minMeshY = v.y;
          }
        });

        rc.set(new THREE.Vector3(x, slabTop + 1.0, z), down);
        const hits = rc.intersectObjects(slabMeshes, false);
        const surfY = hits.length ? hits[0].point.y : slabTop;
        const clearance = minMeshY - surfY;
        if (clearance < minSoleClearance) minSoleClearance = clearance;
        if (FOOT.y < slabTop - 0.005 || clearance < -0.01) {
          sunk.push({ x, z, footY: +FOOT.y.toFixed(4), surfY: +surfY.toFixed(4), minMeshY: +minMeshY.toFixed(4) });
        }
      }

      // Also verify stepping onto the forecourt from the avenue side (z: 46.5 -> 49.5) climbs onto the slab cleanly,
      // and verify the Harbour Hall south flush apron at (655, 87).
      FOOT.x = 722; FOOT.z = 46.5; FOOT.y = footGround(722, 46.5);
      const beforeStepY = FOOT.y;
      for (let z = 47.0; z <= 49.5; z += 0.5) {
        const g = footGround(722, z, FOOT.y);
        if (g - FOOT.y < 0.6) { FOOT.z = z; FOOT.y = Math.max(g, FOOT.y); }
      }
      const hallApronDelta = footGround(655, 87) - (meshH(655, 135.5) + 0.01);

      return {
        slabMeshCount: slabMeshes.length,
        slabTop: +slabTop.toFixed(4),
        sunk,
        minSoleClearance: +minSoleClearance.toFixed(4),
        steppedUp: FOOT.z >= 49.5 && FOOT.y >= slabTop - 0.005 && FOOT.y > beforeStepY + 0.2,
        hallApronOk: hallApronDelta >= -0.005,
      };
    });

    expect(res.slabMeshCount).toBeGreaterThanOrEqual(9);
    expect(res.sunk).toEqual([]);
    expect(res.minSoleClearance).toBeGreaterThanOrEqual(-0.01);
    expect(res.steppedUp).toBe(true);
    expect(res.hallApronOk).toBe(true);
  });

  test("Enhanced World foot bones stay above the Auto Gallery forecourt slab", async ({ game }) => {
    await game.open({ path: "/index.html?models=glb&char=glb" });
    await game.driveOut();

    const res = await game.eval(async () => {
      const m = __T.MODELS;
      if (m && m.files) {
        const t0 = performance.now();
        while (performance.now() - t0 < 30000) {
          let busy = false;
          for (const [, f] of m.files) if (f.state === "loading" || f.state === "pending") busy = true;
          if (!busy) break;
          await new Promise((r) => setTimeout(r, 50));
        }
      }
      P.x = 700; P.z = 41; P.v = 0; P.vx = 0; P.vz = 0; P.y = surfH(700, 41);
      pc.G.position.set(P.x, P.y, P.z);
      footExit();

      const slabTop = meshH(DEALER.x, DEALER.z) + 0.28;
      const v = new THREE.Vector3();
      const spots = [[731, 57.5], [722, 58], [709, 60.5]];
      const bad = [];
      let foundBones = 0;
      for (const [x, z] of spots) {
        FOOT.x = x; FOOT.z = z; FOOT.v = 0;
        FOOT.y = footGround(x, z);
        for (let i = 0; i < 6; i++) footUpdate(0.016);
        FOOT.m.G.updateMatrixWorld(true);
        FOOT.m.G.traverse((o) => {
          if (o.isBone && /^(FootL|FootR)$/i.test(o.name)) {
            foundBones++;
            o.getWorldPosition(v);
            if (v.y < slabTop + 0.04) bad.push({ x, z, bone: o.name, y: +v.y.toFixed(4), slabTop: +slabTop.toFixed(4) });
          }
        });
      }
      return { foundBones, bad };
    });

    expect(res.foundBones).toBe(6);
    expect(res.bad).toEqual([]);
  });
});
