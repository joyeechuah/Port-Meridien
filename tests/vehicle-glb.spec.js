// Runtime verification for the opt-in ?models=glb experimental GT coupé prototype
// sharing the js/core.js GLB loader with the harbour boat:
// 1. Default mode (no ?models=glb) makes zero requests for GLTFLoader.js or any .glb
// 2. ?models=glb loads both hero-coupe-1.glb and harbour-boat-1.glb via a single GLTFLoader.js request,
//    skins GT cars with dynamic repainting, preserves wheels/physics, and compiles zero extra shaders
// 3. Network failure on hero-coupe-1.glb falls back cleanly to the procedural GT body while the boat still loads
const { test, expect } = require("./support/game");

const COUPE = "assets/models/hero-coupe-1.glb";
const BOAT = "assets/models/harbour-boat-1.glb";

test.describe("experimental GLB vehicle prototype (shared loader)", () => {
  test("default mode never fetches GLTFLoader.js or any .glb file", async ({ game, page }) => {
    const fetched = [];
    page.on("request", (req) => {
      if (/GLTFLoader|\.glb/i.test(req.url())) fetched.push(req.url());
    });
    await game.open();
    await game.waitState("GARAGE");
    expect(fetched).toEqual([]);
    const flag = await game.eval(() => __T.MODELS.on);
    expect(flag).toBe(false);
  });

  test("?models=glb loads hero-coupe-1.glb alongside harbour-boat-1.glb over one shared loader, supports repainting, and disposes cleanly", async ({ game, page }) => {
    const loaderReqs = [];
    page.on("request", (req) => {
      if (/GLTFLoader\.js/i.test(req.url())) loaderReqs.push(req.url());
    });
    await game.open({ path: "/index.html?models=glb" });
    await game.waitState("GARAGE");
    await page.waitForFunction(([coupe, boat]) => {
      const c = __T.MODELS.files.get(coupe);
      const b = __T.MODELS.files.get(boat);
      return c && c.state === "ready" && b && b.state === "ready";
    }, [COUPE, BOAT], { timeout: 20000 });

    expect(loaderReqs.length).toBe(1);

    const info = await game.eval(() => {
      const T = __T;
      const gtDef = T.CARS.find((c) => c.shape === "gt");
      const progsBefore = T.renderer.info.programs ? T.renderer.info.programs.length : 0;
      const car = T.buildHeroCar(gtDef, 0x2266aa);
      car.paint(0xcc3322);
      const paintedHex = car.bodyM.color.getHex();
      const shellChildren = car.shell.children.length;
      const wheelCount = car.wheels.length;
      const glbActive = car.glbActive;
      T.disposeHeroCar(car);
      // Rebuild once more to verify shared GLB buffers survived disposal
      const car2 = T.buildHeroCar(gtDef, 0x33aa55);
      const survived = car2.glbActive && car2.shell.children[0].geometry.attributes.position.count > 100;
      T.disposeHeroCar(car2);
      const progsAfter = T.renderer.info.programs ? T.renderer.info.programs.length : 0;
      return { glbActive, shellChildren, wheelCount, paintedHex, wantHex: new THREE.Color(0xcc3322).getHex(), survived, progsBefore, progsAfter, boatSkin: !!T.BOAT.skin };
    });

    expect(info.glbActive).toBe(true);
    expect(info.boatSkin).toBe(true);
    expect(info.shellChildren).toBe(2);
    expect(info.wheelCount).toBe(4);
    expect(info.paintedHex).toBe(info.wantHex);
    expect(info.survived).toBe(true);
    expect(info.progsAfter).toBe(info.progsBefore);
  });

  test("missing hero-coupe-1.glb falls back cleanly to the procedural GT car", async ({ game, page }) => {
    game.allowErrors.push(/404|Not Found|hero-coupe-1\.glb|Failed to load resource/i);
    await page.route("**/assets/models/hero-coupe-1.glb", (route) => route.fulfill({ status: 404, body: "missing" }));
    await game.open({ path: "/index.html?models=glb" });
    await game.waitState("GARAGE");
    await page.waitForFunction((coupe) => {
      const m = __T.MODELS.files.get(coupe);
      return m && m.state === "failed";
    }, COUPE, { timeout: 15000 });
    const fallback = await game.eval(() => {
      const T = __T;
      const gtDef = T.CARS.find((c) => c.shape === "gt");
      const car = T.buildHeroCar(gtDef, 0x2266aa);
      const ok = !car.glbActive && car.shell.children[0].geometry.attributes.position.count > 1000;
      T.disposeHeroCar(car);
      return ok;
    });
    expect(fallback).toBe(true);
  });
});
