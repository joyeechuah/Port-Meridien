// Regression tests for harbour shallow-sea & ground mosaic / banding / streak artefacts:
// 1. Terrain & sea shaders must use camera-snapped vertex-shader tile UVs rather than multiplying
//    raw [0,1] vUv by >100 in the fragment shader (which collapses into FP16/mediump mosaics
//    1.2 km east at the harbour on both the shallow sea and the beach ground).
// 2. Sea wave scroll uniforms (wO1, wO2) and shoreline foam UVs must stay bounded near [0, 1],
//    and foamTex vertical edges must fade cleanly to alpha=0 so offset.y clamping never streaks
//    parallel white bars across the shallow water.
// 3. Directional sun shadow frustum depth stays tight around the 220 m light distance to avoid
//    concentric shadow-acne rings on the pier pilings and shaded beach under the harbour pier.
const { test, expect } = require("./support/game");

test.describe("harbour surface precision and foam/shadow regressions", () => {
  test("terrain, sea, foam and Harbour Square keep UVs bounded and foam borders transparent", async ({ game }) => {
    await game.open();
    await game.driveOut();

    const res = await game.eval(() => {
      const T = __T;
      const terr = T.scene.children.find(
        (c) => c.isMesh && c.geometry && c.geometry.parameters && c.geometry.parameters.width === 2800
      );
      const sea = T.scene.children.find(
        (c) => c.isMesh && c.geometry && c.geometry.parameters && c.geometry.parameters.width === 9000
      );
      const terrHook = terr && terr.material && terr.material.onBeforeCompile ? terr.material.onBeforeCompile.toString() : "";
      const seaHook = sea && sea.material && sea.material.onBeforeCompile ? sea.material.onBeforeCompile.toString() : "";

      // Advance sea clock far into a long session to verify scroll offsets remain wrapped in [0, 1).
      const prevSeaT = seaT;
      updateSea(10000);
      const wO1 = [seaU.wO1.value.x, seaU.wO1.value.y];
      const wO2 = [seaU.wO2.value.x, seaU.wO2.value.y];
      const foamOffX = foam && foam.material && foam.material.map ? foam.material.map.offset.x : -1;
      seaT = prevSeaT;
      updateSea(0);

      // Measure foam mesh max |U| across the full 6.6 km island perimeter.
      const fUv = foam.geometry.attributes.uv;
      let maxFoamU = 0;
      for (let i = 0; i < fUv.count; i++) maxFoamU = Math.max(maxFoamU, Math.abs(fUv.getX(i)));

      // Inspect top and bottom pixel rows of foamTex canvas: both must be alpha=0 for ClampToEdgeWrapping.
      const fc = foam.material.map.image;
      const fctx = fc.getContext("2d");
      const topRow = fctx.getImageData(0, 0, fc.width, 1).data;
      const botRows = fctx.getImageData(0, fc.height - 4, fc.width, 4).data;
      let maxTopAlpha = 0, maxBotAlpha = 0;
      for (let i = 3; i < topRow.length; i += 4) maxTopAlpha = Math.max(maxTopAlpha, topRow[i]);
      for (let i = 3; i < botRows.length; i += 4) maxBotAlpha = Math.max(maxBotAlpha, botRows[i]);

      // Harbour Square paving UVs should stay centered near 0 rather than ~82.
      const maxUv = (mesh) => {
        const a = mesh.geometry.attributes.uv;
        let most = 0;
        for (let i = 0; i < a.count; i++) most = Math.max(most, Math.abs(a.getX(i)), Math.abs(a.getY(i)));
        return most;
      };
      const plaza = T.scene.children.find((c) => c.name === "HarbourSquarePaving");
      const maxPlazaUv = plaza ? maxUv(plaza) : 0;
      // The park's and the gym's textured meshes: their coordinates once ran into the thousands.
      const townUv = ["OliveTerraceBuilt", "HarbourIronGym"].map((name) => {
        const mesh = T.scene.children.find((c) => c.name === name);
        return [name, mesh ? maxUv(mesh) : Infinity];
      });

      return {
        terrUsesCamSnap: terrHook.includes("cameraPosition") && terrHook.includes("vGroundUvA"),
        terrHasLargeFragUvMul: /vUv\s*\*/.test(terrHook),
        seaUsesCamSnap: seaHook.includes("cameraPosition") && seaHook.includes("vSeaUv1") && seaHook.includes("vSeaUv2"),
        seaHasLargeFragUvMul: /vUv\s*\*/.test(seaHook),
        seaRotatesRipple: seaHook.includes("mat2("),
        wO1,
        wO2,
        foamOffX,
        maxFoamU,
        maxTopAlpha,
        maxBotAlpha,
        hasPlaza: !!plaza,
        maxPlazaUv,
        townUv,
        shadowRange: sun.shadow.camera.far - sun.shadow.camera.near,
      };
    });

    expect(res.terrUsesCamSnap).toBe(true);
    expect(res.terrHasLargeFragUvMul).toBe(false);
    expect(res.seaUsesCamSnap).toBe(true);
    expect(res.seaHasLargeFragUvMul).toBe(false);
    expect(res.seaRotatesRipple).toBe(true);

    for (const v of [...res.wO1, ...res.wO2, res.foamOffX]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(res.maxFoamU).toBeLessThan(3);
    expect(res.maxTopAlpha).toBe(0);
    expect(res.maxBotAlpha).toBe(0);
    expect(res.hasPlaza).toBe(true);
    expect(res.maxPlazaUv).toBeLessThan(16);
    for (const [name, most] of res.townUv) expect(most, name).toBeLessThan(64);
    expect(res.shadowRange).toBeLessThanOrEqual(450);
  });

  test("@webgl compiled terrain and sea shaders avoid large vUv multipliers and compile cleanly", async ({ game }) => {
    await game.open();
    await game.driveOut();

    const glRes = await game.eval(() => {
      const T = __T;
      const gl = T.renderer.getContext();
      const progs = T.renderer.info.programs || [];
      let terrFound = false, seaFound = false;
      let largeUvInFrag = false;
      for (const p of progs) {
        const fs = p.fragmentShader ? gl.getShaderSource(p.fragmentShader) : "";
        if (fs.includes("vGroundUvA")) {
          terrFound = true;
          if (/vUv\s*\*\s*\d{2,}/.test(fs)) largeUvInFrag = true;
        }
        if (fs.includes("vSeaUv1") && fs.includes("vSeaUv2")) {
          seaFound = true;
          if (/vUv\s*\*\s*\d{2,}/.test(fs)) largeUvInFrag = true;
        }
      }
      return {
        glErr: gl.getError(),
        terrFound,
        seaFound,
        largeUvInFrag,
      };
    });

    expect(glRes.glErr).toBe(0);
    expect(glRes.terrFound).toBe(true);
    expect(glRes.seaFound).toBe(true);
    expect(glRes.largeUvInFrag).toBe(false);
  });
});
