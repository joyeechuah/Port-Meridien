// Real WebGL verification of GLB vehicle shader warm-up and first-draw readiness (@webgl).
// Unlike logic tests (where instrument.js stubs renderer.render()), @webgl tests run in the
// "webgl" project with genuine WebGL rendering via SwiftShader.
const { test, expect } = require("./support/game");

const GT = "/assets/models/vehicles/sports-coupe-2.glb";

test.describe("GLB vehicle real WebGL shader warm-up @webgl", () => {
  test("boot warm-up covers GT body, trim, glass and lamp replacement materials on first real draw @webgl", async ({ game, page }) => {
    await page.addInitScript(() => { window.__modelWait = 180000; });
    let release;
    const held = new Promise((res) => { release = res; });
    await page.route((u) => u.pathname === GT, async (r) => { await held; return r.continue().catch(() => {}); });

    await game.open({ render: true, path: "/index.html?scale=1&models=glb" });
    // Capture the true boot warm-up program snapshot BEFORE any procedural driving frames run
    const boot = await game.eval(() => {
      const T = __T;
      const matProgs = (m) => [...(T.renderer.properties.get(m).programs || new Map()).values()].map((p) => p.id);
      const W = T.CAR_GLB.warm;
      return {
        all: T.renderer.info.programs.map((p) => ({ id: p.id, name: p.name })),
        warm: W ? {
          paint: matProgs(W.paintBase),
          trim: matProgs(W.trimMat),
          glass: matProgs(W.glassMat),
        } : null,
      };
    });
    expect(boot.warm).not.toBeNull();
    expect(boot.warm.paint.length).toBeGreaterThan(0);
    expect(boot.warm.trim.length).toBeGreaterThan(0);
    expect(boot.warm.glass.length).toBeGreaterThan(0);

    await game.driveOut();
    await game.noRender();
    await game.park();

    // Up to six frames after the car moves, the game switches on the shadows of the plants round it (js/world.js
    // updateVegetation), and those need a shadow program of their own. On a slow machine that came just before the draw
    // below, and the plants' program was counted as the GT's. So let the place settle and draw it once while the GT's
    // model is still held back; drawing stays off from here to the GT's own draw, so any program built since is counted
    await game.frames(12);
    const scenery = await game.eval(() => {
      const T = __T, R = T.renderer, cam = T.camera;
      // Aim camera straight at the car from 7 m away
      window.__aim = () => {
        cam.position.set(T.P.x + 5, T.P.y + 2.2, T.P.z + 5);
        cam.lookAt(T.P.x, T.P.y + 0.8, T.P.z);
        cam.updateProjectionMatrix();
      };
      window.__aim();
      R.__draw(T.scene, cam);
      return R.info.programs.map((p) => p.id);
    });

    // Release delayed GT GLB so it swaps onto the live GT car in the scene
    release();
    await page.waitForFunction((url) => {
      const f = __T.MODELS.files.get(url);
      return f && f.state === "ready";
    }, GT.slice(1), { timeout: 30000 });

    // Place a GT GLB car directly in front of the active camera with night lights on, render genuinely, and inspect programs
    const after = await game.eval((scenery) => {
      const T = __T, R = T.renderer, cam = T.camera;
      const cd = T.CARS.find((c) => c.shape === "gt");
      const car = T.buildHeroCar(cd, 0x2266aa);
      car.headM.opacity = 1;
      car.tailM.opacity = 1;
      car.G.position.set(T.P.x, T.P.y, T.P.z);
      car.G.rotation.set(0, T.P.h, 0);
      T.scene.add(car.G);
      window.__aim();

      const body = car.shell.children.find((o) => o.isMesh && o.userData.glbPart === "Body");
      const trim = car.shell.children.find((o) => o.isMesh && o.userData.glbPart === "Trim");
      const glass = car.glass;
      const head = car.shell.children.find((o) => o.isMesh && o.material === car.headM);
      const tail = car.shell.children.find((o) => o.isMesh && o.material === car.tailM);
      const drawn = { body: 0, trim: 0, glass: 0, head: 0, tail: 0 };
      if (body) body.onBeforeRender = () => drawn.body++;
      if (trim) trim.onBeforeRender = () => drawn.trim++;
      if (glass) glass.onBeforeRender = () => drawn.glass++;
      if (head) head.onBeforeRender = () => drawn.head++;
      if (tail) tail.onBeforeRender = () => drawn.tail++;

      const idsBefore = new Set(scenery);
      R.__draw(T.scene, cam);
      const matProgs = (m) => m ? [...(R.properties.get(m).programs || new Map()).values()].map((p) => p.id) : [];
      const partProgs = {
        body: matProgs(body && body.material),
        trim: matProgs(trim && trim.material),
        glass: matProgs(glass && glass.material),
        head: matProgs(head && head.material),
        tail: matProgs(tail && tail.material),
      };
      const allAfter = R.info.programs.map((p) => ({ id: p.id, name: p.name }));
      const added = allAfter.filter((p) => !idsBefore.has(p.id));
      const glErr = R.getContext().getError();
      T.disposeHeroCar(car);
      return { drawn, partProgs, added, allAfterCount: allAfter.length, glErr };
    }, scenery);

    test.info().annotations.push({
      type: "shader-probe",
      description: JSON.stringify({ bootWarm: boot.warm, bootCount: boot.all.length, after }),
    });
    expect(after.glErr).toBe(0);
    expect(after.drawn.body).toBeGreaterThan(0);
    expect(after.drawn.trim).toBeGreaterThan(0);
    expect(after.drawn.glass).toBeGreaterThan(0);
    expect(after.drawn.head).toBeGreaterThan(0);
    expect(after.drawn.tail).toBeGreaterThan(0);
    const bootSet = new Set(boot.all.map((p) => p.id));
    for (const part of ["body", "trim", "glass", "head", "tail"]) {
      expect(after.partProgs[part].length, `GT ${part} must report active WebGL programs`).toBeGreaterThan(0);
      expect(after.partProgs[part].every((id) => bootSet.has(id)), `GT ${part} program must be warmed up at boot`).toBe(true);
    }
    expect(after.added).toEqual([]);
  });

  test("persisted Enhanced World preference renders GLB vehicle and rigged humanoid cleanly without URL flags @webgl", async ({ game, page }) => {
    await page.addInitScript(() => {
      window.__modelWait = 180000;
      localStorage.setItem("port-meridien-models", "world");
    });
    await game.open({ render: true, path: "/index.html?scale=1" });
    await game.driveOut();
    await game.park();
    await game.eval(() => { __T.footExit(); });
    await page.waitForFunction(() => __T.CHAR_GLB.ready === true, { timeout: 30000 });

    const probe = await game.eval(() => {
      const T = __T, R = T.renderer;
      R.render(T.scene, T.camera);
      const glErr = R.getContext().getError();
      return {
        mode: T.MODEL_STATE.mode,
        source: T.MODEL_STATE.source,
        charReady: T.CHAR_GLB.ready,
        activeClip: T.CHAR_GLB.active,
        glErr,
        programs: R.info.programs.length,
      };
    });
    expect(probe.mode).toBe("world");
    expect(probe.source).toBe("pref");
    expect(probe.charReady).toBe(true);
    expect(probe.glErr).toBe(0);
    expect(probe.programs).toBeGreaterThan(0);
  });
});
